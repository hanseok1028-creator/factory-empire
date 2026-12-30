import {
  COMPANY_INITIAL,
  DEMOLISH_REFUND_RATE,
  ECONOMY,
  FACILITIES,
  getMachineStage,
  INITIAL_CASH,
  MACHINE_ECONOMY,
  PLACEABLES,
  PRODUCT,
  START_DATE,
  TICKS_PER_HOUR,
  TICKS_PER_MINUTE,
  WEEKDAYS_KR,
} from "./constants";
import {
  getActiveProduct,
  getEffectiveUnitPrice,
  getProductMargin,
} from "./economy";
import { getFacilityDef } from "./construction";
import {
  getEffectiveDefectRate,
  getMachineWorkforce,
  getStaffSummary,
} from "./employees";
import { evaluateMachine } from "./engine";
import { formatDurationMinutes, formatNumber, formatPercent, formatWon } from "./format";
import {
  getBaseDefectRate,
  getCycleTicksForLevel,
  getDefectRate,
  getEffectivePowerKw,
  getMaintenancePerDay,
  getRepairCost,
  getUpgradeCost,
} from "./machines";
import { getResearchModifiers } from "./research";
import { getEffectiveMaterialPrice, getMarketCostMult } from "./market";
import type {
  FacilityDef,
  FacilityDetail,
  FactoryEmpireState,
  MachineOpsDetail,
  MachineState,
  ProcurementDetail,
  ProductId,
  RuntimeItem,
  Tone,
} from "./types";

/* ────────────────────────── 시계 · 날짜 ────────────────────────── */
export interface ClockView {
  year: number;
  month: number;
  dayOfMonth: number;
  weekday: string;
  dateLabel: string;
  hour: number;
  minute: number;
  timeLabel: string;
  minuteOfDay: number;
  day: number;
}

export function getClockView(s: Pick<FactoryEmpireState, "clock">): ClockView {
  const tickOfDay = s.clock.tickOfDay;
  const minuteOfDay = tickOfDay / TICKS_PER_MINUTE;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = Math.floor(minuteOfDay % 60);
  const d = new Date(Date.UTC(START_DATE.year, START_DATE.month - 1, START_DATE.day + (s.clock.day - 1)));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const dayOfMonth = d.getUTCDate();
  const weekday = WEEKDAYS_KR[d.getUTCDay()];
  return {
    year,
    month,
    dayOfMonth,
    weekday,
    dateLabel: `${year}년 ${month}월 ${dayOfMonth}일 (${weekday})`,
    hour,
    minute,
    timeLabel: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minuteOfDay,
    day: s.clock.day,
  };
}

/* ────────────────────────── 재무 ────────────────────────── */
export function getNetProfit(s: Pick<FactoryEmpireState, "company">): number {
  return s.company.totalRevenue - s.company.totalExpenses;
}

export function getProfitMargin(s: Pick<FactoryEmpireState, "company">): number {
  if (s.company.totalRevenue <= 0) return 0;
  return getNetProfit(s) / s.company.totalRevenue;
}

/** 개당 수익성 — 상태를 주면 오늘 시세·수요·품질 배율을 반영한 활성 제품(또는 지정 제품) 기준 */
export function getUnitMargin(
  s?: Pick<FactoryEmpireState, "production" | "economy" | "research">,
  productId?: ProductId,
): { revenue: number; cost: number; margin: number; rate: number } {
  if (s) {
    const m = getProductMargin(s, productId);
    return { revenue: m.unitPrice, cost: m.unitCost, margin: m.margin, rate: m.rate };
  }
  // 상태 없는 기존 호출: 기본 제품 기준가
  const cost = PRODUCT.rawPerUnit * PRODUCT.materialCost + PRODUCT.processingCost + PRODUCT.assemblyCost;
  const margin = PRODUCT.unitPrice - cost;
  return { revenue: PRODUCT.unitPrice, cost, margin, rate: margin / PRODUCT.unitPrice };
}

/* ────────────────────────── 기계 ────────────────────────── */
export function getMachineByFacility(s: FactoryEmpireState, facilityId: string): MachineState | undefined {
  return s.machines.find((m) => m.facilityId === facilityId);
}

export function getMachineByKind(s: FactoryEmpireState, kind: MachineState["kind"]): MachineState | undefined {
  return s.machines.find((m) => m.kind === kind);
}

export function getMachineStatus(
  s: FactoryEmpireState,
  m: MachineState,
): { status: "running" | "starved" | "blocked" | "off" | "broken"; label: string; tone: Tone } {
  const ev = evaluateMachine(s, m);
  switch (ev.status) {
    case "running":
      return { status: "running", label: "가동 중", tone: "good" };
    case "broken":
      return { status: "broken", label: "고장", tone: "bad" };
    case "starved":
      return {
        status: "starved",
        label: getMachineStage(m.kind) === "cut" ? "자재 부족" : "반제품 대기",
        tone: "warn",
      };
    case "blocked":
      return {
        status: "blocked",
        label: getMachineStage(m.kind) === "cut" ? "반제품 적재 초과" : "출하 대기",
        tone: "warn",
      };
    default:
      return { status: "off", label: "정지", tone: "neutral" };
  }
}

export function getMachineProgress(m: MachineState): number {
  return m.cycleTicks > 0 ? m.progressTicks / m.cycleTicks : 0;
}

/** 최근 1게임 시간(240틱)당 생산량 추정 — 최소 경과 시간으로 보정 */
export function getUnitsPerHour(s: FactoryEmpireState): number {
  const elapsedMinutes = s.clock.elapsedTicks / TICKS_PER_MINUTE;
  if (elapsedMinutes <= 0) return 0;
  const hours = Math.max(elapsedMinutes / 60, 1 / 60);
  return s.production.unitsProduced / Math.min(hours, elapsedMinutes / 60 || 1);
}

/** 시간당 생산량(최근 구간 평균) — 경과 1시간 미만이면 경과 시간 기준 */
export function getThroughputPerHour(s: FactoryEmpireState): number {
  const elapsedMinutes = s.clock.elapsedTicks / TICKS_PER_MINUTE;
  if (elapsedMinutes <= 0) return 0;
  const hours = Math.max(elapsedMinutes, 1) / 60;
  return s.production.unitsProduced / hours;
}

/* ────────────────────────── 시설 상세 ────────────────────────── */
function statusChip(label: string, tone: Tone): { label: string; tone: Tone } {
  return { label, tone };
}

/* ────────────────────────── Phase 5: 설비 상태·조작 정보 ────────────────────────── */
export function getMachineOpsDetail(s: FactoryEmpireState, m: MachineState): MachineOpsDetail {
  const repairCost = getRepairCost(m);
  const needsRepair = m.broken || m.durability < MACHINE_ECONOMY.durabilityMax;
  const repairReason = !needsRepair
    ? "정비 불필요 (내구도 100%)"
    : s.company.cash < repairCost
      ? `자금 부족 (${formatWon(repairCost)})`
      : undefined;
  const upgradeCost = getUpgradeCost(m);
  const nextLevel = m.level < 3 ? m.level + 1 : null;
  let upgradeReason: string | undefined;
  if (upgradeCost === null) upgradeReason = "최대 레벨 (Lv 3)";
  else if (s.company.cash < upgradeCost) upgradeReason = `자금 부족 (${formatWon(upgradeCost)})`;
  const wf = getMachineWorkforce(s, m.id);
  const mods = getResearchModifiers(s);
  return {
    machineId: m.id,
    level: m.level,
    maxLevel: 3,
    durability: m.durability,
    broken: m.broken,
    powerKw: getEffectivePowerKw(m),
    basePowerKw: m.powerKw,
    defectRate: Math.min(MACHINE_ECONOMY.defectRateCap, (wf.count > 0 ? getEffectiveDefectRate(s, m) : getDefectRate(m)) * mods.defectMult),
    baseDefectRate: getBaseDefectRate(m.kind),
    workforce: {
      count: wf.count,
      names: wf.names,
      speedFactor: wf.speedFactor,
      defectMultiplier: wf.defectMultiplier,
      wearMultiplier: wf.wearMultiplier,
    },
    repairCost,
    repairDisabled: !needsRepair || s.company.cash < repairCost,
    repairReason,
    upgradeCost,
    upgradeDisabled: upgradeCost === null || s.company.cash < upgradeCost,
    upgradeReason,
    nextLevel,
    nextCycleTicks: nextLevel ? getCycleTicksForLevel(m.baseCycleTicks, nextLevel) : null,
    maintenancePerDay: Math.round(getMaintenancePerDay(m) * mods.maintenanceMult),
  };
}

function durabilityTone(m: MachineState): Tone {
  if (m.broken || m.durability < 30) return "bad";
  if (m.durability < 60) return "warn";
  return "good";
}

/** 기계 상세 패널의 실시간 현황 행 (기본 기계·설치 기계 공용) */
function buildMachineRuntimeRows(
  s: FactoryEmpireState,
  m: MachineState,
  extra: RuntimeItem[] = [],
): RuntimeItem[] {
  const isCut = getMachineStage(m.kind) === "cut";
  const wf = getMachineWorkforce(s, m.id);
  const mods = getResearchModifiers(s);
  const defectRate = Math.min(MACHINE_ECONOMY.defectRateCap, (wf.count > 0 ? getEffectiveDefectRate(s, m) : getDefectRate(m)) * mods.defectMult);
  return [
    {
      label: "담당 작업자",
      value: wf.count > 0 ? `${wf.names.join(", ")} (${wf.count}명)` : "미배정 — 자동 운전",
      tone: wf.count > 0 ? "good" : undefined,
    },
    {
      label: "인력 효과",
      value:
        wf.count > 0
          ? `속도 ×${wf.speedFactor.toFixed(2)} · 불량 ×${wf.defectMultiplier.toFixed(2)} · 마모 ×${wf.wearMultiplier.toFixed(2)}`
          : "배정 없음 — 기준 속도·불량·마모",
      tone: wf.count > 0 ? "info" : undefined,
    },
    {
      label: "내구도",
      value: `${m.durability.toFixed(1)}%${m.broken ? " · 고장" : m.durability < 60 ? " · 정비 권장" : ""}`,
      tone: durabilityTone(m),
    },
    { label: "고장 상태", value: m.broken ? "고장 — 생산 중단 · 수리 필요" : "정상", tone: m.broken ? "bad" : "good" },
    {
      label: "업그레이드",
      value: `Lv ${m.level} / 3${m.level >= 3 ? " (최대)" : ""}`,
      tone: m.level > 1 ? "info" : undefined,
    },
    {
      label: "전력 소비",
      value: `${getEffectivePowerKw(m).toFixed(1)} kW${m.level > 1 ? ` (Lv1 ${m.powerKw}kW 대비 효율 향상)` : ""}`,
    },
    {
      label: "불량률",
      value: `${(defectRate * 100).toFixed(2)}% (기본 ${(getBaseDefectRate(m.kind) * 100).toFixed(2)}%)`,
      tone: defectRate > getBaseDefectRate(m.kind) * 1.2 ? "warn" : m.level > 1 ? "good" : undefined,
    },
    { label: "일 유지보수비", value: `${formatWon(Math.round(getMaintenancePerDay(m) * mods.maintenanceMult))} / 일` },
    { label: "현재 사이클", value: `${m.progressTicks} / ${m.cycleTicks} 틱 (${formatPercent(getMachineProgress(m))})` },
    { label: "사이클 타임", value: `${(m.cycleTicks / TICKS_PER_MINUTE).toFixed(2)}분 / 개` },
    { label: "누적 가공", value: `${formatNumber(m.unitsDone)}개` },
    { label: "누적 가동", value: formatDurationMinutes(m.runtimeTicks / TICKS_PER_MINUTE) },
    {
      label: isCut ? "투입 자재 / 산출 반제품" : "투입 반제품 / 산출 완제품",
      value: isCut
        ? `자재 ${formatNumber(s.inventory.rawMaterial)}개 → 반제품 ${formatNumber(s.inventory.cutParts)}개`
        : `반제품 ${formatNumber(s.inventory.cutParts)}개 → 완제품 ${formatNumber(s.inventory.finishedGoods)}개`,
    },
    ...extra,
  ];
}

function getPlacedDetail(s: FactoryEmpireState, builtId: string, def: FacilityDef): FacilityDetail | null {
  const obj = s.built.find((b) => b.id === builtId);
  if (!obj) return null;
  const pd = PLACEABLES[obj.kind];
  const refund = Math.floor(obj.purchasePrice * DEMOLISH_REFUND_RATE);
  const base = { def, placed: true };
  const demolish = {
    id: "demolish" as const,
    label: `철거 · 50% 환급 ${formatWon(refund)}`,
    targetId: obj.id,
    refund,
  };
  if (obj.machineId) {
    const m = s.machines.find((x) => x.id === obj.machineId);
    if (!m) return null;
    const mood = getMachineStatus(s, m);
    const progress = getMachineProgress(m);
    const ops = getMachineOpsDetail(s, m);
    const runtime = buildMachineRuntimeRows(s, m, [
      { label: "설치 위치", value: `X ${obj.x.toFixed(1)}m · Z ${obj.z.toFixed(1)}m · ${obj.rot * 90}°` },
      { label: "구매가 · 예상 환급", value: `${formatWon(obj.purchasePrice)} · ${formatWon(refund)}` },
    ]);
    return {
      ...base,
      statusLabel: mood.label,
      statusTone: mood.tone,
      runtime,
      progress: { value: progress, label: `${Math.round(progress * 100)}%` },
      action: {
        id: "toggle-machine",
        label: m.enabled ? "가동 중지" : "가동 재개",
        targetId: m.id,
        disabled: m.broken,
        reason: m.broken ? "고장 상태에서는 가동할 수 없습니다 — 먼저 수리하세요" : undefined,
      },
      machineOps: ops,
      warning: m.broken
        ? `${m.name} 고장 — 내구도 ${Math.round(m.durability)}%. 수리(정비) 후 가동할 수 있습니다.`
        : m.durability < 30
          ? `${m.name} 내구도 ${Math.round(m.durability)}% — 고장 위험이 높습니다. 정비를 권장합니다.`
          : undefined,
      demolish,
    };
  }
  return {
    ...base,
    statusLabel: "정상",
    statusTone: "good",
    runtime: [
      { label: "설치 항목", value: pd.name },
      { label: "설치 위치", value: `X ${obj.x.toFixed(1)}m · Z ${obj.z.toFixed(1)}m · ${obj.rot * 90}°` },
      { label: "설치일", value: `${obj.installedDay}일차` },
      { label: "구매가", value: formatWon(obj.purchasePrice) },
      { label: "철거 환급 (50%)", value: formatWon(refund) },
    ],
    demolish,
  };
}

export function getFacilityDetail(s: FactoryEmpireState, id: string): FacilityDetail | null {
  const def = getFacilityDef(s, id);
  if (!def) return null;
  if (s.built.some((b) => b.id === id)) return getPlacedDetail(s, id, def);

  const base = { def };
  switch (id) {
    case "machine-cutter-1":
    case "machine-assembler-1": {
      const m = s.machines.find((x) => x.facilityId === id);
      if (!m) return null;
      const mood = getMachineStatus(s, m);
      const progress = getMachineProgress(m);
      const ops = getMachineOpsDetail(s, m);
      const runtime = buildMachineRuntimeRows(s, m);
      return {
        ...base,
        statusLabel: mood.label,
        statusTone: mood.tone,
        runtime,
        progress: { value: progress, label: `${Math.round(progress * 100)}%` },
        action: {
          id: "toggle-machine",
          label: m.enabled ? "가동 중지" : "가동 재개",
          targetId: m.id,
          disabled: m.broken,
          reason: m.broken ? "고장 상태에서는 가동할 수 없습니다 — 먼저 수리하세요" : undefined,
        },
        machineOps: ops,
        warning: m.broken
          ? `${m.name} 고장 — 내구도 ${Math.round(m.durability)}%. 수리(정비) 후 가동할 수 있습니다.`
          : m.durability < 30
            ? `${m.name} 내구도 ${Math.round(m.durability)}% — 고장 위험이 높습니다. 정비를 권장합니다.`
            : undefined,
      };
    }
    case "zone-receiving": {
      const raw = s.inventory.rawMaterial;
      const auto = s.inventory.autoOrder;
      // Phase 13: 돌발 이벤트까지 반영된 오늘 유효 시세
      const unitPrice = getEffectiveMaterialPrice(s);
      const prod = getActiveProduct(s);
      const chip =
        raw < prod.rawPerUnit
          ? statusChip("재고 없음 · 생산 정지", "bad")
          : raw <= ECONOMY.reorderThreshold && auto
            ? statusChip("발주 임박", "warn")
            : raw <= ECONOMY.reorderThreshold && !auto
              ? statusChip("수동 발주 필요", "warn")
              : raw <= ECONOMY.reorderThreshold + 20
                ? statusChip("재고 주의", "warn")
                : statusChip("정상", "good");
      const makeBuy = (qty: number): ProcurementDetail["buy50"] => {
        const cost = qty * unitPrice;
        return {
          qty,
          cost,
          disabled: s.company.cash < cost,
          reason: s.company.cash < cost ? `자금 부족 (${formatWon(cost)})` : undefined,
        };
      };
      const procurement: ProcurementDetail = {
        autoOrder: auto,
        unitPrice,
        rawQty: raw,
        rawCapacity: ECONOMY.rawCapacity,
        buy50: makeBuy(MACHINE_ECONOMY.manualOrderQuantities[0]),
        buy100: makeBuy(MACHINE_ECONOMY.manualOrderQuantities[1]),
      };
      return {
        ...base,
        statusLabel: chip.label,
        statusTone: chip.tone,
        runtime: [
          { label: "원자재 재고", value: `${formatNumber(raw)}개 / ${ECONOMY.rawCapacity}개`, tone: chip.tone },
          {
            label: "자동 발주",
            value: auto ? `켜짐 — ${ECONOMY.reorderThreshold}개 이하 시 ${ECONOMY.deliverySize}개 입고` : "꺼짐 — 수동 발주만",
            tone: auto ? "good" : "warn",
          },
          { label: "오늘 원자재 시세", value: `${formatWon(unitPrice)} / 개 (기준 ₩4,500)` },
          { label: "입고 단위 · 단가", value: `${ECONOMY.deliverySize}개 · ${formatWon(unitPrice)} / 개` },
          { label: "활성 제품 투입량", value: `${prod.code} 1개당 원자재 ${prod.rawPerUnit}개` },
          { label: "누적 입고", value: `${s.production.deliveriesReceived}회 (수동 ${s.production.manualOrders}회)` },
          { label: "현재 부족 시", value: raw < prod.rawPerUnit ? "자재 부족으로 1공정(절단) 정지" : "원자재 정상 공급", tone: raw < prod.rawPerUnit ? "bad" : "good" },
        ],
        procurement,
      };
    }
    case "zone-shipping": {
      const prod = getActiveProduct(s);
      const eff = getEffectiveUnitPrice(s, prod.id);
      const fin = s.inventory.finishedGoods;
      const remain = prod.batchSize - fin;
      const full = fin >= prod.batchSize;
      const chip = full ? statusChip("출하 가능", "good") : statusChip("배치 적재 중", "info");
      return {
        ...base,
        statusLabel: chip.label,
        statusTone: chip.tone,
        runtime: [
          { label: "활성 제품", value: `${prod.code} ${prod.shortName} · 배치 ${prod.batchSize}개` },
          { label: "완제품 재고", value: `${fin}개 / 배치 ${prod.batchSize}개` },
          { label: "다음 출하까지", value: `${remain}개 남음` },
          { label: "누적 출하", value: `${formatNumber(s.production.unitsShipped)}개 (${s.production.batchesShipped}배치)` },
          {
            label: "적용 출하 단가",
            value: `${formatWon(eff.unitPrice)} / 개 (기준 ${formatWon(eff.base)} × 수요 ${eff.demandMult.toFixed(2)} × 품질 ${eff.grade} ${eff.gradeMult.toFixed(2)})`,
            tone: eff.unitPrice >= eff.base ? "good" : "warn",
          },
          { label: "배치당 매출", value: formatWon(eff.batchRevenue) },
          { label: "최근 배치 매출", value: formatWon(s.production.lastBatchRevenue) },
        ],
        progress: { value: fin / prod.batchSize, label: `${fin}/${prod.batchSize}` },
      };
    }
    case "room-office":
      return {
        ...base,
        statusLabel: "정상",
        statusTone: "good",
        runtime: [
          { label: "사용 인원", value: COMPANY_INITIAL.representative },
          { label: "사무관리 인원", value: `${s.employees.filter((e) => e.role === "office").length}명` },
          { label: "경과 일수", value: `${s.clock.day}일차 (${getClockView(s).dateLabel})` },
          { label: "집기", value: "책상 · 의자 · 모니터 · 서류함 · 화이트보드" },
          { label: "현재 상태", value: "대표 재실" },
        ],
      };
    case "room-break": {
      const staff = getStaffSummary(s);
      return {
        ...base,
        statusLabel: "정상",
        statusTone: "good",
        runtime: [
          { label: "사용 인원", value: `현장 작업자 ${staff.count}명 (재직)` },
          { label: "휴식 중", value: `${staff.restingCount}명 · 평균 피로도 ${staff.avgFatigue.toFixed(0)}%` },
          { label: "가구", value: "테이블 1 · 의자 4 · 사물함 4칸" },
          { label: "비품", value: "자판기 1 · 정수기 1 · 벽시계" },
          { label: "정리 상태", value: "양호" },
        ],
      };
    }
    case "workbench-1":
      return {
        ...base,
        statusLabel: "정리됨",
        statusTone: "good",
        runtime: [
          { label: "비치 공구", value: "바이스 1 · 공구함 1 · 부품함 4" },
          { label: "정리 상태", value: "공구 제자리" },
          { label: "용도", value: "소형 부품 수작업 · 게이지 측정" },
        ],
      };
    case "door-shutter": {
      const open = s.facilities.shutterOpen;
      return {
        ...base,
        statusLabel: open ? "열림" : "닫힘",
        statusTone: open ? "good" : "neutral",
        runtime: [
          { label: "셔터 상태", value: open ? "열림 — 차량·보행자 통행 가능" : "닫힘 — 통행 차단", tone: open ? "good" : "neutral" },
          { label: "개방 높이", value: open ? "4.6 m (전개)" : "0 m" },
          { label: "최근 조작", value: "수동 스위치 (상세 패널)" },
        ],
        action: {
          id: "toggle-shutter",
          label: open ? "셔터 닫기" : "셔터 열기",
        },
      };
    }
    case "zone-dock": {
      const open = s.facilities.shutterOpen;
      return {
        ...base,
        statusLabel: open ? "상하차 가능" : "대기",
        statusTone: open ? "good" : "info",
        runtime: [
          { label: "상차 트럭", value: "5톤 박스 트럭 1대 정차 중" },
          { label: "셔터 상태", value: open ? "열림" : "닫힘", tone: open ? "good" : "neutral" },
          { label: "연결 셔터", value: "대형 셔터 출입문 (폭 5.0 m)" },
          { label: "누적 출하 배치", value: `${s.production.batchesShipped}배치 (${formatNumber(s.production.unitsShipped)}개)` },
        ],
      };
    }
    case "zone-parking":
      return {
        ...base,
        statusLabel: "여유",
        statusTone: "good",
        runtime: [
          { label: "주차 차량", value: "2대 / 4면 (점유율 50%)" },
          { label: "주차 차량 정보", value: "승용 세단 2대 (임직원)" },
          { label: "출입", value: "남측 정문 게이트 경유" },
        ],
      };
    default:
      return null;
  }
}

/* ────────────────────────── 목록 · 요약 ────────────────────────── */
export function getMachinesByFacility(s: FactoryEmpireState) {
  return s.machines
    .map((m) => {
      const def = getFacilityDef(s, m.facilityId);
      return def ? { def, machine: m, status: getMachineStatus(s, m) } : null;
    })
    .filter((x): x is { def: FacilityDef; machine: MachineState; status: ReturnType<typeof getMachineStatus> } => !!x);
}

export function getFinanceSummary(s: FactoryEmpireState) {
  const b = s.company.expenseBreakdown;
  const revenue = s.company.totalRevenue;
  const expenses = s.company.totalExpenses;
  const profit = revenue - expenses;
  const rows = [
    { key: "material", label: "원자재비", amount: b.material },
    { key: "processing", label: "가공비 (1공정·소매품)", amount: b.processing },
    { key: "assembly", label: "조립비 (2공정·공압)", amount: b.assembly },
    { key: "utilities", label: "관리·기본 전기료", amount: b.utilities },
    { key: "power", label: "설비 전력비 (실측 kWh)", amount: b.power ?? 0 },
    { key: "maintenance", label: "정비·유지보수비", amount: b.maintenance ?? 0 },
    { key: "research", label: "연구개발비 (기술 연구)", amount: b.research ?? 0 },
    { key: "logistics", label: "물류·운송비 (창고·트럭)", amount: b.logistics ?? 0 },
    { key: "payroll", label: "인건비 (급여·채용·교육)", amount: b.payroll ?? 0 },
    { key: "rent", label: "임대료", amount: b.rent },
    { key: "interest", label: "대출 이자", amount: b.interest ?? 0 },
    { key: "tax", label: "법인세 (주간 정산)", amount: b.tax ?? 0 },
    { key: "penalty", label: "계약 위약금", amount: b.penalty ?? 0 },
    { key: "capital", label: "시설·기계 투자", amount: b.capital ?? 0 },
  ];
  // Phase 7: 현금 흐름표 — 영업(매출−비용) + 재무(대출 실행−원금 상환) + Phase 12: 투자(가입−해지·만기) = 순현금흐름
  const borrowed = s.finance.totalBorrowed;
  const repaid = s.finance.totalRepaid;
  // Phase 12: 투자 활동 — 가입은 현금 유출(비용 아님), 해지·만기는 현금 유입
  const invested = s.accounting?.totalInvested ?? 0;
  const withdrawn = s.accounting?.totalWithdrawn ?? 0;
  const investingNet = invested - withdrawn;
  const netCashFlow = profit + borrowed - repaid - investingNet;
  const closingCash = s.company.cash;
  return {
    revenue,
    expenses,
    profit,
    rows,
    margin: revenue > 0 ? profit / revenue : 0,
    financing: { borrowed, repaid, net: borrowed - repaid },
    investing: { invested, withdrawn, net: investingNet },
    openingCash: INITIAL_CASH,
    netCashFlow,
    closingCash,
    /** 현금 불변식: 기초 + 영업이익 + 대출실행 − 원금상환 − 순투자 = 기말 자금 */
    cashBalanced: Math.abs(INITIAL_CASH + netCashFlow - closingCash) < 1e-6,
  };
}

/* ────────────────────────── Phase 5: 생산·설비 지표 ────────────────────────── */

/** 설비 가동률 (0~1) — 전체 기계의 누적 가동 틱 ÷ (기계 수 × 경과 틱) */
export function getUtilization(s: FactoryEmpireState): number {
  if (s.clock.elapsedTicks <= 0 || s.machines.length === 0) return 0;
  const runtime = s.machines.reduce((n, m) => n + m.runtimeTicks, 0);
  return Math.max(0, Math.min(1, runtime / (s.machines.length * s.clock.elapsedTicks)));
}

/** 누적 실측 불량률 (불량품 ÷ 품질 검사 수) */
export function getObservedDefectRate(s: FactoryEmpireState): number {
  return s.production.inspected > 0 ? s.production.defects / s.production.inspected : 0;
}

/** 현재 설비(2공정 이상) 기준 평균 불량률 (0~1) — Phase 10 비전 품질검사 반영 */
export function getAverageDesignDefectRate(s: FactoryEmpireState): number {
  const asm = s.machines.filter((m) => getMachineStage(m.kind) === "assemble");
  if (asm.length === 0) return 0;
  const mods = getResearchModifiers(s);
  const avg =
    asm.reduce((n, m) => n + (getMachineWorkforce(s, m.id).count > 0 ? getEffectiveDefectRate(s, m) : getDefectRate(m)), 0) /
    asm.length;
  return Math.min(MACHINE_ECONOMY.defectRateCap, avg * mods.defectMult);
}

/** 현재 가동 중인 기계들의 전력 소비 합계 (kW) */
export function getCurrentPowerKw(s: FactoryEmpireState): number {
  return s.machines.reduce((n, m) => n + (getMachineStatus(s, m).status === "running" ? getEffectivePowerKw(m) : 0), 0);
}

/** 전체 보유 기계의 유효 전력 소비 합계 (kW) */
export function getTotalRatedPowerKw(s: FactoryEmpireState): number {
  return s.machines.reduce((n, m) => n + getEffectivePowerKw(m), 0);
}

/** 일일 유지보수비 합계 (원/일) — Phase 10 친환경 자가발전 −35% · Phase 13 전력 피크 요금 등 돌발 이벤트 배율 반영 */
export function getDailyMaintenanceCost(s: FactoryEmpireState): number {
  const total = s.machines.reduce((n, m) => n + getMaintenancePerDay(m), 0);
  const base = Math.round(total * getResearchModifiers(s).maintenanceMult);
  const mkt = getMarketCostMult(s);
  return mkt === 1 ? base : Math.round(base * mkt);
}

/** 고장 상태인 기계 목록 */
export function getBrokenMachines(s: FactoryEmpireState): MachineState[] {
  return s.machines.filter((m) => m.broken);
}

/** 시간당 예상 전력비 (현재 가동 기준, 원/h) — Phase 10 친환경 자가발전 −35% · Phase 13 돌발 이벤트 배율 반영 */
export function getPowerCostPerHour(s: FactoryEmpireState): number {
  const base = Math.round(getCurrentPowerKw(s) * MACHINE_ECONOMY.electricityWonPerKwh * getResearchModifiers(s).powerCostMult);
  const mkt = getMarketCostMult(s);
  return mkt === 1 ? base : Math.round(base * mkt);
}

/** 경과 시간(게임 분) */
export function getElapsedMinutes(s: FactoryEmpireState): number {
  return s.clock.elapsedTicks / TICKS_PER_MINUTE;
}

/** 경과 게임 시간(시) */
export function getElapsedHours(s: FactoryEmpireState): number {
  return s.clock.elapsedTicks / TICKS_PER_HOUR;
}
