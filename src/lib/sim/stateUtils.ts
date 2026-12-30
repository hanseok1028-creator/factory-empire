/**
 * FACTORY EMPIRE — 상태 복제·이벤트 로그 공용 유틸 (engine ↔ economy 순환 참조 방지용 분리 모듈)
 */
import type { EventType, FactoryEmpireState } from "./types";

/** 상태 전체 깊은 복제 (불변 업데이트용) — 새 객체 필드를 추가하면 여기에도 반드시 추가한다 */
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
    economy: { ...s.economy },
    finance: { ...s.finance },
    productStock: { ...s.productStock },
    clients: s.clients.map((c) => ({ ...c, preferredProducts: [...c.preferredProducts] })),
    contracts: {
      offers: s.contracts.offers.map((o) => ({ ...o })),
      active: s.contracts.active.map((a) => ({ ...a })),
      offerSeq: s.contracts.offerSeq,
      contractSeq: s.contracts.contractSeq,
    },
    aiLogs: s.aiLogs.map((l) => ({ ...l })),
    dismissedProposals: s.dismissedProposals.slice(),
    research: {
      rp: s.research.rp,
      unlockedTechs: s.research.unlockedTechs.slice(),
      activeResearch: s.research.activeResearch ? { ...s.research.activeResearch } : null,
    },
    // Phase 11: 물류 · 창고 · 운송 — 운송 이력은 항목까지 깊은 복제
    logistics: {
      ...s.logistics,
      shipmentLogs: s.logistics.shipmentLogs.map((e) => ({ ...e })),
    },
    // Phase 12: 재무 · 회계 · 투자 — 일별 스냅샷·보유 상품은 항목까지 깊은 복제
    accounting: {
      ...s.accounting,
      dailySnapshots: s.accounting.dailySnapshots.map((d) => ({ ...d })),
      deposits: s.accounting.deposits.map((d) => ({ ...d })),
    },
    // Phase 13: 시장 · 경쟁기업 · 돌발 이벤트 — 경쟁사·활성 이벤트·이력은 항목까지 깊은 복제
    market: {
      ...s.market,
      competitors: s.market.competitors.map((c) => ({ ...c })),
      activeEvent: s.market.activeEvent ? { ...s.market.activeEvent } : null,
      eventHistory: s.market.eventHistory.map((e) => ({ ...e })),
    },
    // Phase 14: 기업 그룹 · 다중 공장 — 지점 공장은 항목까지 깊은 복제
    group: {
      ...s.group,
      plants: s.group.plants.map((p) => ({ ...p })),
    },
  };
}

/** 이벤트 로그 추가 (최신이 앞 · 최대 40건 보관) */
export function pushLog(s: FactoryEmpireState, type: EventType, message: string, amount?: number): void {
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
