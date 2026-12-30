/**
 * FACTORY EMPIRE — Phase 13: 돌발 이벤트 위기 대응 조치 (플레이어 조작)
 *
 *  - 원자재 비축 할인 구매(stockpile): 원자재 100개를 오늘 유효 시세의 85%로 즉시 구매
 *      → 재고 +100 · 원자재비(비용) 차감 · 현금 차감 · 이벤트 로그 · 이력 response 갱신
 *  - 긴급 절감 모드(austerity): 재편성 비용 ₩150,000 지불 → 이벤트 기간 전력·관리·유지비 ×0.80 추가 절감
 *      (getMarketCostMult 가 activeEvent.response === "austerity" 일 때 ×0.80 적용)
 *  - 대응 보류(hold): 비용·효과 없이 기록만 남김
 *  모든 조치 후에는 상태 유효성(param 검증)과 현금 불변식을 유지한다.
 */
import { formatWon } from "./format";
import { getWarehouseUsage } from "./logistics";
import {
  getActiveMarketEventDef,
  getEffectiveMaterialPrice,
  MARKET_ENGINE,
  MARKET_EVENT_BY_ID,
  MARKET_RESPONSES,
} from "./market";
import { appendLog, cloneState } from "./stateUtils";
import type { FactoryEmpireState, MarketEventResponse, MarketOp } from "./types";

export interface MarketOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  cost?: number;
}

export interface MarketEventResponseOption {
  type: MarketEventResponse;
  label: string;
  description: string;
  /** 즉시 차감 비용 (stockpile = 구매액 · austerity = 재편성 비용 · hold = 0) */
  cost: number;
  disabled: boolean;
  reason?: string;
}

export interface MarketEventView {
  id: string;
  name: string;
  kind: "positive" | "crisis";
  kindLabel: string;
  /** 효과 한 줄 */
  effectText: string;
  description: string;
  startDay: number;
  endDay: number;
  /** 오늘 포함 남은 일수 (1 이상) */
  daysLeft: number;
  response: MarketEventResponse | null;
  responseLabel: string | null;
  /** 이 이벤트에 고를 수 있는 대응 조치 (이미 대응했으면 빈 배열) */
  options: MarketEventResponseOption[];
}

/** 원자재 비축 할인 구매 견적 — 오늘 유효 시세 × 85% (10원 단위 반올림) × 100개 */
export function getStockpileQuote(s: Pick<FactoryEmpireState, "economy" | "market">): {
  qty: number;
  effectiveUnitPrice: number;
  unitPrice: number;
  cost: number;
} {
  const qty = MARKET_ENGINE.stockpileQty;
  const effectiveUnitPrice = getEffectiveMaterialPrice(s);
  const unitPrice = Math.round((effectiveUnitPrice * MARKET_ENGINE.stockpileDiscount) / 10) * 10;
  return { qty, effectiveUnitPrice, unitPrice, cost: qty * unitPrice };
}

/** 활성 돌발 이벤트의 UI 뷰 (대응 옵션의 가능 여부·사유 포함) — 활성 이벤트가 없으면 null */
export function getMarketEventView(s: FactoryEmpireState): MarketEventView | null {
  const ev = s.market.activeEvent;
  if (!ev) return null;
  const def = MARKET_EVENT_BY_ID[ev.id];
  if (!def) return null;
  const daysLeft = Math.max(1, ev.endDay - s.clock.day + 1);
  const options: MarketEventResponseOption[] = [];
  if (ev.response === null) {
    for (const type of def.responses) {
      const meta = MARKET_RESPONSES[type];
      let cost = 0;
      let disabled = false;
      let reason: string | undefined;
      if (type === "stockpile") {
        const q = getStockpileQuote(s);
        cost = q.cost;
        const usage = getWarehouseUsage(s);
        if (usage.total + q.qty > usage.capacity) {
          disabled = true;
          reason = `창고 한도 초과 (${usage.total}/${usage.capacity}개 · ${q.qty}개 비축 불가)`;
        } else if (s.company.cash < q.cost) {
          disabled = true;
          reason = `자금 부족 (필요 ${formatWon(q.cost)} · 보유 ${formatWon(s.company.cash)})`;
        }
      } else if (type === "austerity") {
        cost = MARKET_ENGINE.austerityCost;
        if (s.company.cash < cost) {
          disabled = true;
          reason = `자금 부족 (필요 ${formatWon(cost)} · 보유 ${formatWon(s.company.cash)})`;
        }
      }
      options.push({ type, label: meta.label, description: meta.description, cost, disabled, reason });
    }
  }
  return {
    id: ev.id,
    name: def.name,
    kind: def.kind,
    kindLabel: def.kind === "crisis" ? "위기" : "긍정",
    effectText: def.effectText,
    description: def.description,
    startDay: ev.startDay,
    endDay: ev.endDay,
    daysLeft,
    response: ev.response,
    responseLabel: ev.response ? MARKET_RESPONSES[ev.response].label : null,
    options,
  };
}

/** 이벤트 이력에서 해당 시퀀스(evt-N) 항목의 대응 조치를 갱신 (draft 내부 변이) */
function recordHistoryResponse(s: FactoryEmpireState, seq: number, response: MarketEventResponse): void {
  const id = `evt-${seq}`;
  const entry = s.market.eventHistory.find((e) => e.id === id);
  if (entry) entry.response = response;
}

/** 위기 대응 조치 실행 — 현재 활성 이벤트 1건에 대해 1회만 선택 가능 */
export function respondMarketEvent(state: FactoryEmpireState, response: MarketEventResponse): MarketOpResult {
  const ev = state.market.activeEvent;
  if (!ev) return { ok: false, reason: "활성 돌발 이벤트가 없습니다", state };
  const def = MARKET_EVENT_BY_ID[ev.id];
  if (!def) return { ok: false, reason: "알 수 없는 돌발 이벤트입니다", state };
  if (!def.responses.includes(response)) {
    return { ok: false, reason: `${def.name}에는 '${MARKET_RESPONSES[response].label}' 대응을 선택할 수 없습니다`, state };
  }
  if (ev.response !== null) {
    return { ok: false, reason: `이미 대응을 완료했습니다 (${MARKET_RESPONSES[ev.response].label})`, state };
  }

  if (response === "stockpile") {
    const q = getStockpileQuote(state);
    const usage = getWarehouseUsage(state);
    if (usage.total + q.qty > usage.capacity) {
      return { ok: false, reason: `창고 한도 초과 (${usage.total}/${usage.capacity}개 · ${q.qty}개 비축 불가)`, state };
    }
    if (state.company.cash < q.cost) {
      return { ok: false, reason: `자금이 부족합니다 (비축 ${formatWon(q.cost)} · 보유 ${formatWon(state.company.cash)})`, state };
    }
    const draft = cloneState(state);
    draft.market.activeEvent!.response = "stockpile";
    draft.inventory.rawMaterial += q.qty;
    // 원자재비(비용)로 계상 — 현금 불변식 유지
    draft.company.expenseBreakdown.material += q.cost;
    draft.company.totalExpenses += q.cost;
    draft.company.cash -= q.cost;
    recordHistoryResponse(draft, ev.seq, "stockpile");
    const msg = `위기 대응 — 원자재 비축 할인 구매: ${q.qty}개 × ${formatWon(q.unitPrice)} = ${formatWon(q.cost)} (오늘 유효 시세 ${formatWon(q.effectiveUnitPrice)}/개의 85% · ${def.name})`;
    appendLog(draft, "market", msg, -q.cost);
    return { ok: true, state: draft, message: msg, cost: q.cost };
  }

  if (response === "austerity") {
    const cost = MARKET_ENGINE.austerityCost;
    if (state.company.cash < cost) {
      return { ok: false, reason: `자금이 부족합니다 (긴급 절감 재편성 ${formatWon(cost)} · 보유 ${formatWon(state.company.cash)})`, state };
    }
    const draft = cloneState(state);
    draft.market.activeEvent!.response = "austerity";
    // 재편성 비용 — 유지보수·정비 비용으로 계상 (현금 불변식 유지)
    draft.company.expenseBreakdown.maintenance += cost;
    draft.company.totalExpenses += cost;
    draft.company.cash -= cost;
    recordHistoryResponse(draft, ev.seq, "austerity");
    const msg = `위기 대응 — 긴급 절감 모드: 재편성 비용 ${formatWon(cost)} · 이벤트 기간(${ev.endDay}일차까지) 전력·관리·유지비 ×${MARKET_ENGINE.austerityMult.toFixed(2)} 추가 절감 (${def.name})`;
    appendLog(draft, "market", msg, -cost);
    return { ok: true, state: draft, message: msg, cost };
  }

  // hold — 대응 보류 (비용·효과 없음)
  const draft = cloneState(state);
  draft.market.activeEvent!.response = "hold";
  recordHistoryResponse(draft, ev.seq, "hold");
  const msg = `위기 대응 — 대응 보류: ${def.name} 이벤트가 ${ev.endDay}일차까지 진행됩니다 (별도 조치 없음)`;
  appendLog(draft, "market", msg);
  return { ok: true, state: draft, message: msg };
}

/** 시장 조작 디스패처 */
export function applyMarketOp(state: FactoryEmpireState, op: MarketOp): MarketOpResult {
  if (op.type === "respond") return respondMarketEvent(state, op.response);
  return { ok: false, reason: "알 수 없는 시장 조작입니다", state };
}

/** 활성 위기 이벤트가 있는지 (HUD 경고 칩 · AI 경고용) */
export function getActiveCrisisEvent(s: FactoryEmpireState): { id: string; name: string; effectText: string; endDay: number; responded: boolean } | null {
  const ev = s.market.activeEvent;
  if (!ev) return null;
  const def = getActiveMarketEventDef(s);
  if (!def || def.kind !== "crisis") return null;
  return { id: ev.id, name: def.name, effectText: def.effectText, endDay: ev.endDay, responded: ev.response !== null };
}
