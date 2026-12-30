import { ECONOMY, getMachineStage, MACHINE_ECONOMY, PRODUCT, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE } from "./constants";
import {
  getDailyPayrollTotal,
  getEffectiveDefectRate,
  getMachineWorkforce,
  tickEmployees,
} from "./employees";
import { formatWon } from "./format";
import {
  getDefectRate,
  getEffectivePowerKw,
  getFailureChance,
  getMaintenancePerDay,
  hash01,
} from "./machines";
import type { EventType, FactoryEmpireState, MachineState } from "./types";

/** 최대 1회 advance에서 처리할 틱 수 (안전 상한) */
const MAX_TICKS_PER_ADVANCE = 20000;

export function cloneState(s: FactoryEmpireState): FactoryEmpireState {
  return {
    ...s,
    company: {
      ...s.company,
      expenseBreakdown: { ...s.company.expenseBreakdown },
    },
    clock: { ...s.clock },
    machines: s.machines.map((m) => ({ ...m })),
    inventory: { ...s.inventory },
    production: { ...s.production },
    facilities: { ...s.facilities },
    eventLog: s.eventLog.slice(),
    settings: { ...s.settings },
    built: s.built.map((b) => ({ ...b })),
    expansion: { ...s.expansion },
    employees: s.employees.map((e) => ({ ...e })),
    applicants: s.applicants.map((a) => ({ ...a })),
  };
}

function pushLog(s: FactoryEmpireState, type: EventType, message: string, amount?: number): void {
  const entry = {
    id: s.nextEventId,
    tick: s.clock.elapsedTicks,
    type,
    message,
    ...(amount !== undefined ? { amount } : {}),
  };
  s.nextEventId += 1;
  s.eventLog.unshift(entry);
  if (s.eventLog.length > 40) s.eventLog.length = 40;
}

/** 외부(시설 조작 액션 등)에서 이벤트 로그를 추가할 때 사용 */
export function appendLog(s: FactoryEmpireState, type: EventType, message: string, amount?: number): void {
  pushLog(s, type, message, amount);
}

type ExpenseKey = keyof FactoryEmpireState["company"]["expenseBreakdown"];

function charge(s: FactoryEmpireState, key: ExpenseKey, amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

/** 기계 상태 판정 (UI·상세 패널과 동일 규칙) */
export function evaluateMachine(
  s: Pick<FactoryEmpireState, "inventory" | "clock" | "settings">,
  m: MachineState,
): { status: "running" | "starved" | "blocked" | "off" | "broken"; canRun: boolean } {
  if (m.broken) return { status: "broken", canRun: false };
  if (!m.enabled) return { status: "off", canRun: false };
  if (getMachineStage(m.kind) === "cut") {
    if (s.inventory.rawMaterial <= 0) return { status: "starved", canRun: false };
    if (s.inventory.cutParts >= ECONOMY.cutPartsCapacity) return { status: "blocked", canRun: false };
    return { status: "running", canRun: true };
  }
  // 조립·포장 (2공정)
  if (s.inventory.cutParts <= 0) return { status: "starved", canRun: false };
  if (s.inventory.finishedGoods >= ECONOMY.finishedCapacity) return { status: "blocked", canRun: false };
  return { status: "running", canRun: true };
}

/**
 * 정확히 1틱(0.25 게임 분) 진행. 모든 계산은 정수 카운터 기반이라
 * 같은 총 게임 시간이면 프레임 분할과 무관하게 동일한 결과가 나온다.
 */
function tickOnce(s: FactoryEmpireState): void {
  const clock = s.clock;
  clock.elapsedTicks += 1;
  clock.tickOfDay += 1;

  // ── 자정: 일자 증가 + 일 임대료 + 설비 유지보수비 ──
  if (clock.tickOfDay >= TICKS_PER_DAY) {
    clock.tickOfDay = 0;
    clock.day += 1;
    const rent = ECONOMY.rentPerDay;
    charge(s, "rent", rent);
    pushLog(s, "finance", `임대료 일할 부과 (${clock.day - 1}일차 마감)`, -rent);
    // Phase 5: 설비 일일 유지보수비 (모든 보유 기계 합산)
    let maintenance = 0;
    for (const m of s.machines) maintenance += getMaintenancePerDay(m);
    if (maintenance > 0) {
      charge(s, "maintenance", maintenance);
      pushLog(s, "finance", `설비 유지보수비 ${s.machines.length}대 일괄 부과 (${clock.day - 1}일차 마감)`, -maintenance);
    }
    // Phase 6: 일일 직원 급여 정산 (일급 + 월급÷30 합계 → expenseBreakdown.payroll)
    const payroll = getDailyPayrollTotal(s);
    if (payroll > 0) {
      charge(s, "payroll", payroll);
      pushLog(s, "finance", `직원 급여 ${s.employees.length}명 일일 정산 (${clock.day - 1}일차 마감)`, -payroll);
    }
  }

  // ── Phase 6: 직원 피로·만족도·효율 갱신 + 매시 상태 판정(휴식·퇴사 위험) ──
  tickEmployees(s);

  // ── 매시 정각: 관리·전기료 + 설비 전력비 (실측 kWh) ──
  if (clock.tickOfDay % TICKS_PER_HOUR === 0) {
    const util = ECONOMY.utilitiesPerHour;
    charge(s, "utilities", util);
    // powerKwTicks(kW·틱) ÷ 시간당 틱 수(240) = 지난 1시간 소비 전력량(kWh)
    const kwh = s.production.powerKwTicks / TICKS_PER_HOUR;
    s.production.powerKwTicks = 0;
    s.production.powerKwh += kwh;
    const powerCost = Math.round(kwh * MACHINE_ECONOMY.electricityWonPerKwh);
    if (powerCost > 0) {
      charge(s, "power", powerCost);
    }
  }

  // ── 원자재 자동 발주(입고) — 자동 발주 토글이 켜져 있을 때만 ──
  if (s.inventory.autoOrder && s.inventory.rawMaterial <= ECONOMY.reorderThreshold) {
    const qty = ECONOMY.deliverySize;
    const cost = qty * PRODUCT.materialCost;
    s.inventory.rawMaterial += qty;
    s.production.deliveriesReceived += 1;
    charge(s, "material", cost);
    pushLog(s, "delivery", `원자재 ${qty}개 자동 입고 — ${formatWon(cost)}`, -cost);
  }

  // ── 기계 가공 ──
  for (let mi = 0; mi < s.machines.length; mi++) {
    const m = s.machines[mi];
    const ev = evaluateMachine(s, m);
    if (!ev.canRun) continue;

    // Phase 6: 배정 직원 효과 (배정 없으면 모두 1.0 — 기존 동작 유지)
    const wf = getMachineWorkforce(s, m.id);

    // Phase 5: 가동 시 내구도 서서히 감소(직원 숙련도에 따라 마모 배율) + 전력 누적
    m.durability = Math.max(0, m.durability - MACHINE_ECONOMY.wearPerTick * wf.wearMultiplier);
    s.production.powerKwTicks += getEffectivePowerKw(m);

    // Phase 5: 내구도가 낮을수록 고장 확률 상승 (결정적 시드 난수)
    const pFail = getFailureChance(m);
    if (pFail > 0 && hash01(clock.elapsedTicks, mi, 1) < pFail) {
      m.broken = true;
      m.progressTicks = 0;
      pushLog(
        s,
        "production",
        `${m.name} 고장 — 내구도 ${Math.round(m.durability)}% · 생산 중단 (수리 필요)`,
      );
      continue;
    }

    // Phase 6: 직원 효율 → 생산 속도 (정수 진행 틱 유지, 결정적 난수로 0/1/2틱 진행)
    let step = 1;
    if (wf.count > 0 && wf.speedFactor !== 1) {
      const r = hash01(clock.elapsedTicks, mi, 7);
      if (wf.speedFactor > 1) step = 1 + (r < wf.speedFactor - 1 ? 1 : 0);
      else step = r < wf.speedFactor ? 1 : 0;
    }
    m.runtimeTicks += 1;
    if (step === 0) continue;
    m.progressTicks += step;
    if (m.progressTicks < m.cycleTicks) continue;

    m.progressTicks = 0;
    m.unitsDone += 1;

    if (getMachineStage(m.kind) === "cut") {
      s.inventory.rawMaterial -= 1;
      s.inventory.cutParts += 1;
      charge(s, "processing", PRODUCT.processingCost);
    } else {
      // 2공정: 반제품 → 품질 검사(불량률 판정) → 완제품
      s.inventory.cutParts -= 1;
      s.production.inspected += 1;
      charge(s, "assembly", PRODUCT.assemblyCost);
      // Phase 6: 배정 직원 숙련도에 따른 불량률 배율 반영
      const defectRate = wf.count > 0 ? getEffectiveDefectRate(s, m) : getDefectRate(m);
      const isDefect = hash01(clock.elapsedTicks, mi, 2) < defectRate;
      if (isDefect) {
        s.production.defects += 1;
        pushLog(
          s,
          "production",
          `${m.name} 품질 검사 불량 1개 — 폐기 처리 (설비 불량률 ${(defectRate * 100).toFixed(1)}%)`,
        );
      } else {
        s.inventory.finishedGoods += 1;
        s.production.unitsProduced += 1;

        // 배치 단위 자동 출하·정산
        while (s.inventory.finishedGoods >= PRODUCT.batchSize) {
          s.inventory.finishedGoods -= PRODUCT.batchSize;
          const amount = PRODUCT.batchSize * PRODUCT.unitPrice;
          s.production.unitsShipped += PRODUCT.batchSize;
          s.production.batchesShipped += 1;
          s.production.lastBatchRevenue = amount;
          s.company.totalRevenue += amount;
          s.company.cash += amount;
          pushLog(s, "shipment", `완제품 ${PRODUCT.batchSize}개 출하 — ${formatWon(amount)} 입금`, amount);
        }
      }
    }
  }
}

/**
 * 게임 분(gameMinutes)만큼 시뮬레이션 진행.
 * clock.carry에 이월분을 누적하고 0.25분 단위 틱을 정확히 소화한다.
 */
export function advance(state: FactoryEmpireState, gameMinutes: number): FactoryEmpireState {
  if (!(gameMinutes > 0) || !Number.isFinite(gameMinutes)) {
    return state;
  }
  const total = state.clock.carry + gameMinutes;
  let ticks = Math.floor(total * TICKS_PER_MINUTE + 1e-6);
  if (ticks <= 0) {
    // 틱 없이 이월분만 갱신
    return { ...state, clock: { ...state.clock, carry: total } };
  }
  if (ticks > MAX_TICKS_PER_ADVANCE) ticks = MAX_TICKS_PER_ADVANCE;
  const draft = cloneState(state);
  draft.clock.carry = Math.max(0, total - ticks / TICKS_PER_MINUTE);
  for (let i = 0; i < ticks; i++) tickOnce(draft);
  return draft;
}

/** 틱 단위 직접 진행 (테스트·결정적 시뮬레이션용) */
export function advanceTicks(state: FactoryEmpireState, ticks: number): FactoryEmpireState {
  const n = Math.max(0, Math.floor(ticks));
  if (n === 0) return state;
  const draft = cloneState(state);
  for (let i = 0; i < n; i++) tickOnce(draft);
  return draft;
}

/** 실제 경과 시간(초)과 배속 → 진행할 게임 분 */
export function gameMinutesFor(realSeconds: number, speed: number, minutesPerRealSecond = 1): number {
  if (!(realSeconds > 0) || !(speed > 0)) return 0;
  return realSeconds * speed * minutesPerRealSecond;
}

/** 모든 수치가 유한한지 검사 (저장 전 무결성 확인) */
export function isStateFinite(s: FactoryEmpireState): boolean {
  const nums: number[] = [
    s.company.cash,
    s.company.totalRevenue,
    s.company.totalExpenses,
    s.company.expenseBreakdown.material,
    s.company.expenseBreakdown.processing,
    s.company.expenseBreakdown.assembly,
    s.company.expenseBreakdown.utilities,
    s.company.expenseBreakdown.rent,
    s.company.expenseBreakdown.capital,
    s.company.expenseBreakdown.power,
    s.company.expenseBreakdown.maintenance,
    s.company.expenseBreakdown.payroll,
    s.clock.day,
    s.clock.tickOfDay,
    s.clock.elapsedTicks,
    s.clock.carry,
    s.clock.speed,
    s.inventory.rawMaterial,
    s.inventory.cutParts,
    s.inventory.finishedGoods,
    s.production.unitsProduced,
    s.production.unitsShipped,
    s.production.batchesShipped,
    s.production.deliveriesReceived,
    s.production.lastBatchRevenue,
    s.production.defects,
    s.production.inspected,
    s.production.manualOrders,
    s.production.powerKwh,
    s.production.powerKwTicks,
    ...s.machines.flatMap((m) => [
      m.progressTicks,
      m.cycleTicks,
      m.baseCycleTicks,
      m.unitsDone,
      m.runtimeTicks,
      m.durability,
      m.level,
      m.powerKw,
    ]),
    ...s.built.flatMap((b) => [b.x, b.z, b.rot, b.purchasePrice, b.installedDay]),
    ...s.employees.flatMap((e) => [e.age, e.salary, e.experience, e.skill, e.efficiency, e.satisfaction, e.fatigue, e.dangerHours, e.hiredDay]),
    ...s.applicants.flatMap((a) => [a.age, a.expectedSalary, a.signingBonus, a.skill, a.experience]),
    s.applicantSeq,
  ];
  return nums.every((n) => Number.isFinite(n));
}
