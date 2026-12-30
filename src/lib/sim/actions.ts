import { PRODUCT } from "./constants";
import { appendLog, cloneState } from "./engine";
import { formatWon } from "./format";
import {
  getCycleTicksForLevel,
  getRepairCost,
  getUpgradeCost,
} from "./machines";
import type { FactoryEmpireState } from "./types";

type ExpenseKey = keyof FactoryEmpireState["company"]["expenseBreakdown"];

function charge(s: FactoryEmpireState, key: ExpenseKey, amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

/** 대형 셔터 출입문 열기/닫기 */
export function toggleShutter(state: FactoryEmpireState): FactoryEmpireState {
  const draft = cloneState(state);
  draft.facilities.shutterOpen = !draft.facilities.shutterOpen;
  appendLog(
    draft,
    "facility",
    draft.facilities.shutterOpen
      ? "대형 셔터 출입문 열림 — 상하차 도크 통행 개방"
      : "대형 셔터 출입문 닫힘 — 통행 차단",
  );
  return draft;
}

/** 기계 가동/정지 */
export function toggleMachine(state: FactoryEmpireState, machineId: string): FactoryEmpireState {
  const draft = cloneState(state);
  const m = draft.machines.find((x) => x.id === machineId);
  if (!m) return state;
  m.enabled = !m.enabled;
  appendLog(draft, "facility", `${m.name} ${m.enabled ? "가동 재개" : "가동 중지"}`);
  return draft;
}

/** Phase 5: 조작 결과 (실패 시 이유 포함) */
export interface MachineOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  cost?: number;
  message?: string;
}

/** Phase 5: 기계 수리·정비 — 실제 자금 차감, 내구도 100% 복구 · 고장 해제 */
export function repairMachine(state: FactoryEmpireState, machineId: string): MachineOpResult {
  const m = state.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: "수리할 기계를 찾을 수 없습니다", state };
  if (!m.broken && m.durability >= 100) {
    return { ok: false, reason: "정비가 필요하지 않습니다 (내구도 100%)", state };
  }
  const cost = getRepairCost(m);
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (수리비 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  const dm = draft.machines.find((x) => x.id === machineId)!;
  const wasBroken = dm.broken;
  charge(draft, "maintenance", cost);
  dm.durability = 100;
  dm.broken = false;
  dm.progressTicks = 0;
  const msg = `${dm.name} ${wasBroken ? "수리 완료 — 고장 해제" : "정비 완료"} · 내구도 100% 복구 (${formatWon(cost)})`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** Phase 5: 기계 업그레이드 (Lv 1→2→3) — 실제 자금 차감, 사이클 단축·불량률 감소·전력 효율 향상 */
export function upgradeMachine(state: FactoryEmpireState, machineId: string): MachineOpResult {
  const m = state.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: "업그레이드할 기계를 찾을 수 없습니다", state };
  const cost = getUpgradeCost(m);
  if (cost === null) {
    return { ok: false, reason: "이미 최대 레벨(Lv 3)입니다", state };
  }
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (업그레이드 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  const dm = draft.machines.find((x) => x.id === machineId)!;
  charge(draft, "capital", cost);
  dm.level = Math.min(3, dm.level + 1) as 1 | 2 | 3;
  dm.cycleTicks = getCycleTicksForLevel(dm.baseCycleTicks, dm.level);
  // 진행 중이던 사이클이 새 사이클 길이를 넘지 않도록 보정
  if (dm.progressTicks >= dm.cycleTicks) dm.progressTicks = dm.cycleTicks - 1;
  const msg = `${dm.name} 업그레이드 완료 — Lv ${dm.level} · 사이클 ${(dm.cycleTicks / 4).toFixed(2)}분 (${formatWon(cost)})`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** Phase 5: 원자재 수동 발주 — 50개 / 100개, 현재 단가(개당 ₩4,500) 반영 */
export function buyRawMaterial(state: FactoryEmpireState, qty: number): MachineOpResult {
  if (!Number.isInteger(qty) || qty <= 0) {
    return { ok: false, reason: "발주 수량이 올바르지 않습니다", state };
  }
  const cost = qty * PRODUCT.materialCost;
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (발주액 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  draft.inventory.rawMaterial += qty;
  draft.production.deliveriesReceived += 1;
  draft.production.manualOrders += 1;
  charge(draft, "material", cost);
  const msg = `원자재 ${qty}개 수동 발주 입고 — ${formatWon(cost)} (개당 ${formatWon(PRODUCT.materialCost)})`;
  appendLog(draft, "delivery", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** Phase 5: 원자재 자동 발주 토글 */
export function setAutoOrder(state: FactoryEmpireState, on: boolean): FactoryEmpireState {
  if (state.inventory.autoOrder === on) return state;
  const draft = cloneState(state);
  draft.inventory.autoOrder = on;
  appendLog(
    draft,
    "facility",
    on ? "원자재 자동 발주 켜짐 — 재고 20개 이하 시 100개 입고" : "원자재 자동 발주 꺼짐 — 수동 발주만 사용",
  );
  return draft;
}
