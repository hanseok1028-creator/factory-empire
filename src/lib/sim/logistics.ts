/**
 * FACTORY EMPIRE — Phase 11: 물류 · 창고 · 운송 (순수 결정적 모듈)
 *
 *  - 창고: 원자재·반제품·완제품·보관 제품을 합친 통합 창고 (Lv1 300 → Lv2 600 → Lv3 1,000 → Lv4 1,600개).
 *    한도를 넘는 발주는 제한·경고하고, 생산 유입은 기존 공정별 정원(원자재 150 · 반제품 60 · 완제품 60)으로
 *    이미 막혀 있어 기존 세이브가 안전하다. totalStored = raw + cutParts + finishedGoods + sum(productStock).
 *  - 안전재고: 원자재 목표치(기본 40 · 20~200). 자동 발주가 켜져 있으면 재고가 목표 미만일 때
 *    배송 단위(100개)의 배수로 안전재고를 채우는 만큼 발주한다 (창고 한도 내에서 부분 발주·초과 시 보류·경고).
 *  - 트럭: 기본 5톤 트럭 1대 · 최대 4대 · 1대당 ₩3,500,000. 5톤 1대 1회 적재 60개,
 *    1회 배차 비용 = 기본료 × 왕복 횟수(ceil(수량 ÷ (60 × 트럭 수))) + 개당 취급료.
 *    자정에 트럭 1대당 ₩6,000 일일 유류·유지비를 부과한다.
 *  - 운송 옵션: 일반(기준 · 15게임분) / 급행(운송비 ×1.45 · 5게임분 · 계약 납품 신뢰도 +1).
 *  - 출하·납품·원자재 발주 시 expenseBreakdown.logistics 에 실제 운송비를 기록하고
 *    최근 12건의 운송 이력(출발 시각·품목·수량·유형·운송비·완료 여부)을 남긴다.
 *  - 모든 계산은 결정적이며 React/Three 비의존. 상태 변경은 cloneState(draft) 안에서만 한다.
 */
import { ECONOMY, TICKS_PER_MINUTE } from "./constants";
import { formatWon } from "./format";
import { getEffectiveMaterialPrice } from "./market";
import { appendLog, cloneState } from "./stateUtils";
import type {
  FactoryEmpireState,
  LogisticsOp,
  LogisticsState,
  ShipmentLogEntry,
  TransportKind,
  WarehouseLevel,
} from "./types";

/* ────────────────────────── 규칙 상수 ────────────────────────── */

export interface WarehouseLevelDef {
  level: WarehouseLevel;
  capacity: number;
  /** 다음 레벨로 확장하는 비용 (최대 레벨이면 0) */
  upgradeCost: number;
}

export const WAREHOUSE_LEVELS: WarehouseLevelDef[] = [
  { level: 1, capacity: 300, upgradeCost: 2_000_000 },
  { level: 2, capacity: 600, upgradeCost: 4_500_000 },
  { level: 3, capacity: 1_000, upgradeCost: 8_000_000 },
  { level: 4, capacity: 1_600, upgradeCost: 0 },
];

export const TRANSPORT_KINDS: TransportKind[] = ["raw_order", "raw_delivery", "batch_shipment", "contract_delivery"];

export const TRANSPORT_RATES: Record<TransportKind, { label: string; base: number; perUnit: number }> = {
  raw_order: { label: "원자재 발주", base: 3_000, perUnit: 40 },
  raw_delivery: { label: "원자재 입고", base: 3_000, perUnit: 40 },
  batch_shipment: { label: "제품 출하", base: 1_200, perUnit: 60 },
  contract_delivery: { label: "계약 납품", base: 2_500, perUnit: 80 },
};

export const LOGISTICS = {
  maxWarehouseLevel: 4,
  safetyStock: { base: 40, min: 20, max: 200, step: 10 },
  truck: {
    baseCount: 1,
    maxCount: 4,
    price: 3_500_000,
    tonnage: 5,
    /** 5톤 트럭 1대 1회 적재 한도 (개) */
    capacityPerTrip: 60,
    /** 자정 일일 유류·유지비 (원/대/일) */
    upkeepPerDay: 6_000,
  },
  transport: {
    /** 급행 운송 배율 */
    expressMult: 1.45,
    /** 급행 운송 계약 납품 신뢰도 추가 보너스 */
    expressTrustBonus: 1,
    /** 표준 · 급행 운송 소요 게임 시간(분) */
    standardMinutes: 15,
    expressMinutes: 5,
    /** 운송 이력 최대 보관 건수 */
    logCap: 12,
  },
} as const;

/* ────────────────────────── 초기값 · 마이그레이션 ────────────────────────── */

export function createInitialLogistics(): LogisticsState {
  return {
    warehouseLevel: 1,
    safetyStock: LOGISTICS.safetyStock.base,
    truckCount: LOGISTICS.truck.baseCount,
    expressMode: false,
    shipmentLogs: [],
  };
}

/* ────────────────────────── 창고 ────────────────────────── */

export function getWarehouseLevelDef(level: number): WarehouseLevelDef {
  return WAREHOUSE_LEVELS.find((l) => l.level === level) ?? WAREHOUSE_LEVELS[0];
}

export function getWarehouseCapacity(s: Pick<FactoryEmpireState, "logistics">): number {
  return getWarehouseLevelDef(s.logistics?.warehouseLevel ?? 1).capacity;
}

/** 다음 레벨 확장 비용 (최대 레벨이면 null) */
export function getWarehouseUpgradeCost(level: number): number | null {
  const def = getWarehouseLevelDef(level);
  if (def.level >= LOGISTICS.maxWarehouseLevel) return null;
  return def.upgradeCost;
}

export interface WarehouseUsage {
  level: WarehouseLevel;
  raw: number;
  cutParts: number;
  finishedGoods: number;
  /** 비활성 제품 보관 재고 합계 (productStock) */
  storedProducts: number;
  /** 통합 창고 사용량 = raw + cutParts + finishedGoods + sum(productStock) */
  total: number;
  capacity: number;
  /** 사용률 0~1 (한도 초과 시 1 초과 가능) */
  ratio: number;
  /** 사용률 (%) — 소수점 1자리 반올림 */
  usagePct: number;
  remaining: number;
  full: boolean;
}

export function getWarehouseUsage(
  s: Pick<FactoryEmpireState, "inventory" | "productStock" | "logistics">,
): WarehouseUsage {
  const raw = s.inventory.rawMaterial;
  const cutParts = s.inventory.cutParts;
  const finishedGoods = s.inventory.finishedGoods;
  const storedProducts = Object.values(s.productStock ?? {}).reduce(
    (n, v) => n + (typeof v === "number" && Number.isFinite(v) ? v : 0),
    0,
  );
  const total = raw + cutParts + finishedGoods + storedProducts;
  const capacity = getWarehouseCapacity(s);
  const ratio = capacity > 0 ? total / capacity : 0;
  return {
    level: (s.logistics?.warehouseLevel ?? 1) as WarehouseLevel,
    raw,
    cutParts,
    finishedGoods,
    storedProducts,
    total,
    capacity,
    ratio,
    usagePct: Math.round(ratio * 1000) / 10,
    remaining: Math.max(0, capacity - total),
    full: total >= capacity,
  };
}

/* ────────────────────────── 트럭 · 운송비 ────────────────────────── */

export interface TransportQuote {
  kind: TransportKind;
  typeLabel: string;
  qty: number;
  truckCount: number;
  /** 왕복 배차 횟수 = ceil(수량 ÷ (60 × 트럭 수)) */
  trips: number;
  baseCost: number;
  unitCost: number;
  express: boolean;
  expressMult: number;
  /** 최종 운송비 (원) */
  cost: number;
  transitMinutes: number;
  transitTicks: number;
}

/** 운송비 견적 (순수) — 트럭 대수(적재 효율)·급행 옵션 반영 */
export function getTransportQuote(
  s: Pick<FactoryEmpireState, "logistics">,
  kind: TransportKind,
  qty: number,
  expressOverride?: boolean,
): TransportQuote {
  const trucks = Math.max(1, Math.floor(s.logistics?.truckCount ?? LOGISTICS.truck.baseCount));
  const express = expressOverride ?? !!s.logistics?.expressMode;
  const rate = TRANSPORT_RATES[kind];
  const q = Math.max(1, Math.floor(qty));
  const perTrip = LOGISTICS.truck.capacityPerTrip * trucks;
  const trips = Math.max(1, Math.ceil(q / perTrip));
  const baseCost = rate.base * trips;
  const unitCost = rate.perUnit * q;
  const expressMult = express ? LOGISTICS.transport.expressMult : 1;
  const cost = Math.round((baseCost + unitCost) * expressMult);
  const transitMinutes = express ? LOGISTICS.transport.expressMinutes : LOGISTICS.transport.standardMinutes;
  return {
    kind,
    typeLabel: rate.label,
    qty: q,
    truckCount: trucks,
    trips,
    baseCost,
    unitCost,
    express,
    expressMult,
    cost,
    transitMinutes,
    transitTicks: transitMinutes * TICKS_PER_MINUTE,
  };
}

export function getTransportCost(
  s: Pick<FactoryEmpireState, "logistics">,
  kind: TransportKind,
  qty: number,
  expressOverride?: boolean,
): number {
  return getTransportQuote(s, kind, qty, expressOverride).cost;
}

/** 자정 일일 유류·유지비 (원/일) = 트럭 수 × ₩6,000 */
export function getDailyLogisticsCost(s: Pick<FactoryEmpireState, "logistics">): number {
  return Math.max(0, s.logistics?.truckCount ?? 0) * LOGISTICS.truck.upkeepPerDay;
}

/** 운송 중(미도착) 건수 — 배차 슬롯 사용량 */
export function getInTransitCount(s: Pick<FactoryEmpireState, "logistics">): number {
  return (s.logistics?.shipmentLogs ?? []).filter((e) => !e.completed).length;
}

/** 물류·운송비를 원장에 기록 (현금 불변식 유지) */
export function chargeLogistics(s: FactoryEmpireState, amount: number): void {
  if (!(amount > 0)) return;
  s.company.expenseBreakdown.logistics += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

/** 운송 이력 1건 추가 (최신이 앞 · 최대 12건) — draft 내부 변이 */
export function pushShipmentLog(s: FactoryEmpireState, quote: TransportQuote, label: string): ShipmentLogEntry {
  const departTick = s.clock.elapsedTicks;
  const entry: ShipmentLogEntry = {
    kind: quote.kind,
    typeLabel: quote.typeLabel,
    label,
    qty: quote.qty,
    departTick,
    arriveTick: departTick + quote.transitTicks,
    cost: quote.cost,
    express: quote.express,
    completed: quote.transitTicks <= 0,
  };
  s.logistics.shipmentLogs = [entry, ...s.logistics.shipmentLogs].slice(0, LOGISTICS.transport.logCap);
  return entry;
}

export interface DispatchResult {
  quote: TransportQuote;
  entry: ShipmentLogEntry;
}

/**
 * 운송 배차: 운송비를 expenseBreakdown.logistics 에 기록하고 운송 이력을 남긴다 (draft 내부 변이).
 * 출하·납품·원자재 발주가 모두 이 함수를 거친다.
 */
export function dispatchTransport(
  s: FactoryEmpireState,
  kind: TransportKind,
  qty: number,
  label: string,
  expressOverride?: boolean,
): DispatchResult {
  const quote = getTransportQuote(s, kind, qty, expressOverride);
  chargeLogistics(s, quote.cost);
  const entry = pushShipmentLog(s, quote, label);
  return { quote, entry };
}

/* ────────────────────────── 자정 · 틱 처리 ────────────────────────── */

/** 매 틱: 도착 시각이 지난 운송 이력을 완료(true)로 표시한다 */
export function tickLogistics(s: FactoryEmpireState): void {
  const logs = s.logistics.shipmentLogs;
  for (let i = 0; i < logs.length; i++) {
    const e = logs[i];
    if (!e.completed && s.clock.elapsedTicks >= e.arriveTick) e.completed = true;
  }
}

/** 자정: 트럭 일일 유류·유지비 부과 → expenseBreakdown.logistics */
export function tickLogisticsDay(s: FactoryEmpireState): number {
  const cost = getDailyLogisticsCost(s);
  if (cost > 0) {
    chargeLogistics(s, cost);
    appendLog(
      s,
      "finance",
      `트럭 ${s.logistics.truckCount}대 일일 유류·유지비 ${formatWon(cost)} (${s.clock.day - 1}일차 마감 · 대당 ${formatWon(LOGISTICS.truck.upkeepPerDay)})`,
      -cost,
    );
  }
  return cost;
}

/* ────────────────────────── 자동 발주 (안전재고 · 창고 한도) ────────────────────────── */

/** 안전재고를 채우는 배송 단위(100개) 배수 발주량 (순수) */
export function getAutoOrderQty(s: Pick<FactoryEmpireState, "logistics" | "inventory">): number {
  const need = s.logistics.safetyStock - s.inventory.rawMaterial;
  if (need <= 0) return 0;
  return Math.ceil(need / ECONOMY.deliverySize) * ECONOMY.deliverySize;
}

/**
 * 엔진 틱의 원자재 자동 발주 처리 (draft 내부 변이).
 *  - 자동 발주가 켜져 있고 원자재가 안전재고 미만일 때만 발주한다.
 *  - 창고 한도를 넘으면 남은 공간만큼만 부분 발주하고, 공간이 없으면 보류 + 하루 1회 경고 로그.
 *  - 원자재비(material) + 운송비(logistics) 를 실제 차감하고 운송 이력을 남긴다.
 */
export function processAutoOrder(s: FactoryEmpireState): { ordered: number; blocked: boolean } {
  if (!s.inventory.autoOrder) return { ordered: 0, blocked: false };
  if (s.inventory.rawMaterial >= s.logistics.safetyStock) return { ordered: 0, blocked: false };

  const desired = getAutoOrderQty(s);
  if (desired <= 0) return { ordered: 0, blocked: false };

  const usage = getWarehouseUsage(s);
  const qty = Math.min(desired, usage.remaining);
  if (qty <= 0) {
    // 매 틱 같은 경고가 쌓이지 않도록 직전 로그가 창고 만재 경고면 생략
    const last = s.eventLog[0];
    if (!last || !last.message.startsWith("⚠ 창고 만재")) {
      appendLog(
        s,
        "delivery",
        `⚠ 창고 만재 (${usage.total}/${usage.capacity}개) — 원자재 자동 발주 보류 · 창고 확장이 필요합니다`,
      );
    }
    return { ordered: 0, blocked: true };
  }

  // Phase 13: 원자재 공급난 ×1.20 · 관세 인하 ×0.85가 자동 발주 단가에도 적용
  const unitPrice = getEffectiveMaterialPrice(s);
  const materialCost = qty * unitPrice;
  s.inventory.rawMaterial += qty;
  s.production.deliveriesReceived += 1;
  s.company.expenseBreakdown.material += materialCost;
  s.company.totalExpenses += materialCost;
  s.company.cash -= materialCost;

  const { quote } = dispatchTransport(s, "raw_delivery", qty, `원자재 ${qty}개`);
  const partial = qty < desired ? ` · 창고 한도로 ${desired}개 중 ${qty}개 부분 입고` : "";
  appendLog(
    s,
    "delivery",
    `원자재 ${qty}개 자동 입고 — ${formatWon(materialCost)} (시세 ${formatWon(unitPrice)}/개 · 안전재고 ${s.logistics.safetyStock}개 · 운송비 ${formatWon(quote.cost)}${quote.express ? " · 급행" : ""})${partial}`,
    -(materialCost + quote.cost),
  );
  return { ordered: qty, blocked: false };
}

/* ────────────────────────── 조작 (확장 · 트럭 · 안전재고 · 급행) ────────────────────────── */

export interface LogisticsOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  cost?: number;
}

/** 창고 확장 (Lv1→2 ₩2,000,000 · Lv2→3 ₩4,500,000 · Lv3→4 ₩8,000,000) — 투자비(capital)로 기록 */
export function upgradeWarehouse(state: FactoryEmpireState): LogisticsOpResult {
  const l = state.logistics;
  const cost = getWarehouseUpgradeCost(l.warehouseLevel);
  if (cost === null) return { ok: false, reason: "이미 최대 레벨(Lv4 · 1,600개)입니다", state };
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (창고 확장 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  draft.company.expenseBreakdown.capital += cost;
  draft.company.totalExpenses += cost;
  draft.company.cash -= cost;
  draft.logistics.warehouseLevel = (draft.logistics.warehouseLevel + 1) as WarehouseLevel;
  const next = getWarehouseLevelDef(draft.logistics.warehouseLevel);
  const msg = `창고 확장 완료 — Lv${next.level} 수용 ${next.capacity}개 (${formatWon(cost)})`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** 트럭 추가 구매 (5톤 트럭 1대 ₩3,500,000 · 최대 4대) — 투자비(capital)로 기록 */
export function buyTruck(state: FactoryEmpireState): LogisticsOpResult {
  const l = state.logistics;
  if (l.truckCount >= LOGISTICS.truck.maxCount) {
    return { ok: false, reason: `트럭이 이미 최대 ${LOGISTICS.truck.maxCount}대입니다`, state };
  }
  const cost = LOGISTICS.truck.price;
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (트럭 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  draft.company.expenseBreakdown.capital += cost;
  draft.company.totalExpenses += cost;
  draft.company.cash -= cost;
  draft.logistics.truckCount += 1;
  const msg = `트럭 추가 구매 — 5톤 트럭 ${draft.logistics.truckCount}대 보유 (${formatWon(cost)} · 일일 유지비 ${formatWon(getDailyLogisticsCost(draft))}/일)`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** 원자재 안전재고 목표치 설정 (20~200 · 10개 단위로 반올림) */
export function setSafetyStock(state: FactoryEmpireState, value: number): LogisticsOpResult {
  if (!Number.isFinite(value)) return { ok: false, reason: "안전재고 값이 올바르지 않습니다", state };
  const { min, max, step } = LOGISTICS.safetyStock;
  const snapped = Math.min(max, Math.max(min, Math.round(value / step) * step));
  if (snapped === state.logistics.safetyStock) {
    return { ok: true, state, message: `원자재 안전재고 목표 ${snapped}개 (변동 없음)` };
  }
  const draft = cloneState(state);
  draft.logistics.safetyStock = snapped;
  const msg = `원자재 안전재고 목표 ${state.logistics.safetyStock}개 → ${snapped}개 (자동 발주 기준 · 20~200개)`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 운송 옵션 전환 — 일반(기준) / 급행(운송비 ×1.45 · 소요 시간 1/3 · 계약 신뢰도 +1) */
export function setExpressMode(state: FactoryEmpireState, enabled: boolean): LogisticsOpResult {
  if (state.logistics.expressMode === enabled) {
    return { ok: true, state, message: enabled ? "이미 급행 운송 모드입니다" : "이미 일반 운송 모드입니다" };
  }
  const draft = cloneState(state);
  draft.logistics.expressMode = enabled;
  const msg = enabled
    ? `운송 옵션: 급행 운송 — 운송비 ×${LOGISTICS.transport.expressMult} · 소요 ${LOGISTICS.transport.expressMinutes}게임분 · 계약 납품 신뢰도 +${LOGISTICS.transport.expressTrustBonus}`
    : `운송 옵션: 일반 운송 — 기준 운송비 · 소요 ${LOGISTICS.transport.standardMinutes}게임분`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 물류 조작 디스패처 */
export function applyLogisticsOp(state: FactoryEmpireState, op: LogisticsOp): LogisticsOpResult {
  if (op.type === "upgrade-warehouse") return upgradeWarehouse(state);
  if (op.type === "buy-truck") return buyTruck(state);
  if (op.type === "set-safety-stock") return setSafetyStock(state, op.value);
  if (op.type === "set-express") return setExpressMode(state, op.enabled);
  return { ok: false, reason: "알 수 없는 물류 조작입니다", state };
}

/* ────────────────────────── 요약 ────────────────────────── */

export interface LogisticsSummary {
  warehouseLevel: WarehouseLevel;
  capacity: number;
  nextLevel: WarehouseLevel | null;
  nextCapacity: number | null;
  upgradeCost: number | null;
  upgradeEnabled: boolean;
  upgradeReason?: string;
  usage: WarehouseUsage;
  safetyStock: number;
  safetyMin: number;
  safetyMax: number;
  safetyStep: number;
  autoOrder: boolean;
  autoOrderQty: number;
  truckCount: number;
  maxTrucks: number;
  truckPrice: number;
  truckEnabled: boolean;
  truckReason?: string;
  expressMode: boolean;
  expressMult: number;
  inTransit: number;
  slots: number;
  logisticsExpense: number;
  dailyUpkeep: number;
  logs: ShipmentLogEntry[];
}

export function getLogisticsSummary(s: FactoryEmpireState): LogisticsSummary {
  const l = s.logistics;
  const usage = getWarehouseUsage(s);
  const def = getWarehouseLevelDef(l.warehouseLevel);
  const nextLevel = l.warehouseLevel < LOGISTICS.maxWarehouseLevel ? ((l.warehouseLevel + 1) as WarehouseLevel) : null;
  const nextDef = nextLevel ? getWarehouseLevelDef(nextLevel) : null;
  const upgradeCost = getWarehouseUpgradeCost(l.warehouseLevel);
  let upgradeReason: string | undefined;
  if (upgradeCost === null) upgradeReason = "최대 레벨 (Lv4)";
  else if (s.company.cash < upgradeCost) upgradeReason = `자금 부족 (필요 ${formatWon(upgradeCost)})`;
  let truckReason: string | undefined;
  if (l.truckCount >= LOGISTICS.truck.maxCount) truckReason = "최대 4대";
  else if (s.company.cash < LOGISTICS.truck.price) truckReason = `자금 부족 (필요 ${formatWon(LOGISTICS.truck.price)})`;
  return {
    warehouseLevel: l.warehouseLevel,
    capacity: def.capacity,
    nextLevel,
    nextCapacity: nextDef ? nextDef.capacity : null,
    upgradeCost,
    upgradeEnabled: upgradeReason === undefined,
    upgradeReason,
    usage,
    safetyStock: l.safetyStock,
    safetyMin: LOGISTICS.safetyStock.min,
    safetyMax: LOGISTICS.safetyStock.max,
    safetyStep: LOGISTICS.safetyStock.step,
    autoOrder: s.inventory.autoOrder,
    autoOrderQty: getAutoOrderQty(s),
    truckCount: l.truckCount,
    maxTrucks: LOGISTICS.truck.maxCount,
    truckPrice: LOGISTICS.truck.price,
    truckEnabled: truckReason === undefined,
    truckReason,
    expressMode: l.expressMode,
    expressMult: LOGISTICS.transport.expressMult,
    inTransit: getInTransitCount(s),
    slots: l.truckCount,
    logisticsExpense: s.company.expenseBreakdown.logistics,
    dailyUpkeep: getDailyLogisticsCost(s),
    logs: l.shipmentLogs.slice(),
  };
}
