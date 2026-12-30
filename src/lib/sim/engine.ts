import { ECONOMY, getMachineStage, MACHINE_ECONOMY, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE } from "./constants";
import { applyMarketDay, getActiveProduct, getEffectiveUnitPrice, recordInspection, tickFinanceDay } from "./economy";
import { getReservedQuantity, tickContractsDay } from "./clients";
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
import { accrueResearchDay, getResearchModifiers, tickResearch } from "./research";
import { dispatchTransport, processAutoOrder, tickLogistics, tickLogisticsDay } from "./logistics";
import { getMarketCostMult, tickMarketDay } from "./market";
import { getValuation, tickAccountingDay } from "./accounting";
import { accruePlantRevenue, tickGroupDay } from "./group";
import { appendLog, cloneState, pushLog } from "./stateUtils";
import type { FactoryEmpireState, MachineState } from "./types";

// 기존 import 경로 호환을 위한 재수출
export { appendLog, cloneState } from "./stateUtils";

/** 최대 1회 advance에서 처리할 틱 수 (안전 상한) */
const MAX_TICKS_PER_ADVANCE = 20000;

type ExpenseKey = keyof FactoryEmpireState["company"]["expenseBreakdown"];

function charge(s: FactoryEmpireState, key: ExpenseKey, amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

/** 기계 상태 판정 (UI·상세 패널과 동일 규칙) — 활성 제품의 원자재 투입량 반영 */
export function evaluateMachine(
  s: Pick<FactoryEmpireState, "inventory" | "clock" | "settings" | "production">,
  m: MachineState,
): { status: "running" | "starved" | "blocked" | "off" | "broken"; canRun: boolean } {
  if (m.broken) return { status: "broken", canRun: false };
  if (!m.enabled) return { status: "off", canRun: false };
  const prod = getActiveProduct(s);
  if (getMachineStage(m.kind) === "cut") {
    if (s.inventory.rawMaterial < prod.rawPerUnit) return { status: "starved", canRun: false };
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

  // ── 자정: 일자 증가 + 시장·경기 갱신 + 일 임대료 + 유지보수비 + 급여 + 이자·법인세·신용도 ──
  if (clock.tickOfDay >= TICKS_PER_DAY) {
    clock.tickOfDay = 0;
    clock.day += 1;
    // Phase 7: 결정적 시장·경기 갱신 (원자재 시세 · 수요 배율 · 사이클)
    applyMarketDay(s, clock.day);
    // Phase 14: 가동 중인 지점 공장 일일 순매출 적립 (현금 · totalRevenue · totalPlantRevenue — 현금 불변식 유지)
    accruePlantRevenue(s);
    // Phase 10: 자정 연구 포인트(RP) 적립 — 기본 + 품질·생산 숙련 + 가동 설비 (현금·원장 불변)
    accrueResearchDay(s);
    const rent = ECONOMY.rentPerDay;
    charge(s, "rent", rent);
    pushLog(s, "finance", `임대료 일할 부과 (${clock.day - 1}일차 마감)`, -rent);
    // Phase 5: 설비 일일 유지보수비 (모든 보유 기계 합산) · Phase 10: 친환경 자가발전 −35% · Phase 13: 전력 피크 요금 등 돌발 이벤트 배율
    let maintenance = 0;
    for (const m of s.machines) maintenance += getMaintenancePerDay(m);
    const maintenanceMult = getResearchModifiers(s).maintenanceMult;
    if (maintenanceMult !== 1) maintenance = Math.round((maintenance * maintenanceMult) / 100) * 100;
    const marketCostMult = getMarketCostMult(s);
    if (marketCostMult !== 1) maintenance = Math.round(maintenance * marketCostMult);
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
    // Phase 11: 트럭 일일 유류·유지비 (보유 트럭 수 × ₩6,000) → expenseBreakdown.logistics
    // (주간 법인세 정산 전에 비용으로 반영되도록 tickFinanceDay 보다 먼저 부과)
    tickLogisticsDay(s);
    // Phase 7: 일일 대출 이자 납부 · 주간 법인세 정산 · 신용도 변동 · 파산 위험 경고
    tickFinanceDay(s);
    // Phase 8: 거래처 계약 기한 초과 정산 (위약금 · 신뢰도 −12 · 신용도 −1.5) + 제안 풀 보충
    tickContractsDay(s);
    // Phase 13: 돌발 시장 이벤트 만료·발생(보조금 즉시 입금)·시장 점유율 재계산 (합계 100.0)
    // (만료 이벤트는 이 자정의 마감 비용까지 적용된 뒤 해제되고, 새 이벤트는 이 자정부터 효력)
    tickMarketDay(s, getValuation(s).enterpriseValue);
  }

  // ── Phase 11: 운송 이력 도착 처리 (arriveTick 도달 시 완료) ──
  tickLogistics(s);

  // ── Phase 10: 연구 진행 (게임 시간 경과 → 남은 시간 감소 · 0이 되면 완료·해금) ──
  tickResearch(s);

  // ── Phase 6: 직원 피로·만족도·효율 갱신 + 매시 상태 판정(휴식·퇴사 위험) ──
  tickEmployees(s);

  // Phase 10: 완료 기술 수정자 (속도·마모·고장·불량률·비용)
  const mods = getResearchModifiers(s);

  // ── 매시 정각: 관리·전기료 + 설비 전력비 (실측 kWh) — Phase 13: 전력 피크 요금 등 돌발 이벤트 배율 반영 ──
  if (clock.tickOfDay % TICKS_PER_HOUR === 0) {
    const evCostMult = getMarketCostMult(s);
    const util = Math.round(ECONOMY.utilitiesPerHour * mods.utilitiesMult * evCostMult);
    charge(s, "utilities", util);
    // powerKwTicks(kW·틱) ÷ 시간당 틱 수(240) = 지난 1시간 소비 전력량(kWh)
    const kwh = s.production.powerKwTicks / TICKS_PER_HOUR;
    s.production.powerKwTicks = 0;
    s.production.powerKwh += kwh;
    const powerCost = Math.round(kwh * MACHINE_ECONOMY.electricityWonPerKwh * mods.powerCostMult * evCostMult);
    if (powerCost > 0) {
      charge(s, "power", powerCost);
    }
  }

  // ── 원자재 자동 발주(입고) — Phase 11: 안전재고 · 창고 한도 · 운송비 · 급행 옵션 반영 ──
  processAutoOrder(s);

  // ── 기계 가공 ──
  for (let mi = 0; mi < s.machines.length; mi++) {
    const m = s.machines[mi];
    const ev = evaluateMachine(s, m);
    if (!ev.canRun) continue;

    // Phase 6: 배정 직원 효과 (배정 없으면 모두 1.0 — 기존 동작 유지)
    const wf = getMachineWorkforce(s, m.id);

    // Phase 5: 가동 시 내구도 서서히 감소(직원 숙련도·Phase 10 예지 보전에 따라 마모 배율) + 전력 누적
    m.durability = Math.max(0, m.durability - MACHINE_ECONOMY.wearPerTick * wf.wearMultiplier * mods.wearMult);
    s.production.powerKwTicks += getEffectivePowerKw(m);

    // Phase 5: 내구도가 낮을수록 고장 확률 상승 (결정적 시드 난수) · Phase 10 스마트 팩토리 관제 −35%
    const pFail = getFailureChance(m) * mods.failureMult;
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
    // Phase 10: 자동화 기술(자동 공급 장치 +12% · 스마트 팩토리 관제 +20%)을 속도 배율에 곱한다
    const speedFactor = wf.speedFactor * mods.speedMult;
    let step = 1;
    if (speedFactor !== 1) {
      const r = hash01(clock.elapsedTicks, mi, 7);
      if (speedFactor > 1) step = 1 + (r < speedFactor - 1 ? 1 : 0);
      else step = r < speedFactor ? 1 : 0;
    }
    m.runtimeTicks += 1;
    if (step === 0) continue;
    m.progressTicks += step;
    if (m.progressTicks < m.cycleTicks) continue;

    m.progressTicks = 0;
    m.unitsDone += 1;

    if (getMachineStage(m.kind) === "cut") {
      // Phase 7: 활성 제품별 원자재 투입량 · 가공비
      const prod = getActiveProduct(s);
      s.inventory.rawMaterial -= prod.rawPerUnit;
      s.inventory.cutParts += 1;
      charge(s, "processing", prod.processingCost);
    } else {
      // 2공정: 반제품 → 품질 검사(불량률 판정) → 완제품
      const prod = getActiveProduct(s);
      s.inventory.cutParts -= 1;
      s.production.inspected += 1;
      charge(s, "assembly", prod.assemblyCost);
      // Phase 6: 배정 직원 숙련도에 따른 불량률 배율 반영 · Phase 10 비전 품질검사 −35%
      const baseDefectRate = wf.count > 0 ? getEffectiveDefectRate(s, m) : getDefectRate(m);
      const defectRate = Math.min(MACHINE_ECONOMY.defectRateCap, baseDefectRate * mods.defectMult);
      const isDefect = hash01(clock.elapsedTicks, mi, 2) < defectRate;
      // Phase 7: 품질 검사 구간 누적 → 구간이 차면 최근 불량률·품질 숙련도로 등급(S/A/B) 재판정
      recordInspection(s, isDefect);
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

        // 배치 단위 자동 출하·정산 (Phase 7: 제품별 배치·수요 배율·품질 등급 배율 반영)
        // Phase 8: 진행 중 계약이 요구하는 수량은 자동 출하에서 유보하고, 잉여분만 배치 출하한다
        const reservedQty = getReservedQuantity(s, prod.id);
        while (s.inventory.finishedGoods >= reservedQty + prod.batchSize) {
          s.inventory.finishedGoods -= prod.batchSize;
          const eff = getEffectiveUnitPrice(s, prod.id);
          const amount = prod.batchSize * eff.unitPrice;
          s.production.unitsShipped += prod.batchSize;
          s.production.batchesShipped += 1;
          s.production.lastBatchRevenue = amount;
          s.company.totalRevenue += amount;
          s.company.cash += amount;
          // Phase 11: 배치 출하 운송비 — 차량 수·급행 옵션 반영, expenseBreakdown.logistics + 운송 이력
          const { quote } = dispatchTransport(s, "batch_shipment", prod.batchSize, `${prod.code} ${prod.batchSize}개 배치`);
          pushLog(
            s,
            "shipment",
            `${prod.code} ${prod.batchSize}개 출하 — ${formatWon(amount)} 입금 (품질 ${eff.grade} · 수요 ×${eff.demandMult.toFixed(2)} · 개당 ${formatWon(eff.unitPrice)} · 운송비 ${formatWon(quote.cost)}${quote.express ? " · 급행" : ""})`,
            amount,
          );
        }
      }
    }
  }

  // ── Phase 12: 자정 틱 마무리 — 투자 상품 이자·평가손익·만기 상환 + 일별 재무 스냅샷 ──
  // (자정 정산·당일 마지막 가공까지 끝난 뒤의 기말 현금·부채·기업가치를 기록한다)
  if (clock.tickOfDay === 0) {
    tickAccountingDay(s);
    // Phase 14: 자정 기업 등급 자동 승급 체크 (최신 일별 스냅샷 반영된 EV · 완료 계약 · 완료 기술 · 공장 수)
    tickGroupDay(s);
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
    s.company.expenseBreakdown.interest,
    s.company.expenseBreakdown.tax,
    s.company.expenseBreakdown.penalty,
    s.company.expenseBreakdown.research,
    s.company.expenseBreakdown.logistics,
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
    // Phase 7: 시장·경기·품질·금융
    s.economy.cycleStartDay,
    s.economy.cycleEndDay,
    s.economy.materialPrice,
    s.economy.demandMultiplier,
    s.economy.qWindowInspected,
    s.economy.qWindowDefects,
    s.economy.nextTaxDay,
    s.economy.taxLastRevenue,
    s.economy.taxLastExpense,
    s.economy.lastTaxAmount,
    s.economy.taxSettlements,
    s.finance.creditScore,
    s.finance.loanBalance,
    s.finance.totalBorrowed,
    s.finance.totalRepaid,
    s.finance.loanCount,
    ...Object.values(s.productStock),
    // Phase 8: 거래처 · 계약
    ...s.clients.flatMap((c) => [c.trust, c.completedContracts, c.failedContracts]),
    s.contracts.offerSeq,
    s.contracts.contractSeq,
    ...s.contracts.offers.flatMap((o) => [o.quantity, o.deadlineDays, o.baseAmount, o.penalty]),
    ...s.contracts.active.flatMap((a) => [a.quantity, a.amount, a.penalty, a.acceptedDay, a.dueDay]),
    // Phase 9: AI 제안 이력
    ...s.aiLogs.flatMap((l) => [l.tick, l.day, ...(l.cost !== undefined ? [l.cost] : []), ...(l.amount !== undefined ? [l.amount] : [])]),
    // Phase 10: 연구개발
    s.research.rp,
    ...(s.research.activeResearch ? [s.research.activeResearch.remainingHours, s.research.activeResearch.totalHours] : []),
    // Phase 11: 물류 · 창고 · 운송
    s.logistics.warehouseLevel,
    s.logistics.safetyStock,
    s.logistics.truckCount,
    ...s.logistics.shipmentLogs.flatMap((l) => [l.qty, l.departTick, l.arriveTick, l.cost]),
    // Phase 12: 재무 · 회계 · 투자 (일별 스냅샷 · 보유 상품 · 누적 투자)
    s.accounting.totalInvested,
    s.accounting.totalWithdrawn,
    s.accounting.totalInvestmentIncome,
    s.accounting.lastCloseRevenue,
    s.accounting.lastCloseExpenses,
    ...s.accounting.dailySnapshots.flatMap((d) => [d.day, d.revenue, d.expenses, d.netProfit, d.cash, d.loanBalance, d.enterpriseValue]),
    ...s.accounting.deposits.flatMap((d) => [d.principal, d.openedDay, d.openedTick, d.accrued, ...(d.maturityDay !== null ? [d.maturityDay] : [])]),
    // Phase 13: 시장 · 경쟁 · 돌발 이벤트
    s.market.playerShare,
    ...s.market.competitors.flatMap((c) => [c.share, c.priceIndex, c.qualityScore, c.growthDelta]),
    ...(s.market.activeEvent ? [s.market.activeEvent.startDay, s.market.activeEvent.endDay, s.market.activeEvent.seq] : []),
    s.market.totalSubsidy,
    s.market.nextEventSeq,
    s.market.lastEventDay,
    ...s.market.eventHistory.flatMap((e) => [e.startDay, e.endDay, ...(e.amount !== undefined ? [e.amount] : [])]),
    // Phase 14: 기업 그룹 · 다중 공장
    s.group.tier,
    s.group.totalPlantRevenue,
    ...s.group.plants.flatMap((p) => [p.level, p.establishedDay]),
  ];
  return nums.every((n) => Number.isFinite(n));
}
