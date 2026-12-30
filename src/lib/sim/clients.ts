/**
 * FACTORY EMPIRE — Phase 8: 거래처 · 수주 계약 · 납품 · 신뢰도
 * 결정적 시드(hash01) 기반 수주 제안 풀 · 계약 수락/납품/취소 · 자정 기한 초과 정산.
 * 모두 순수 계산이며 React/Three 비의존 (엔진·저장·UI 공용).
 */
import { PRODUCTS } from "./constants";
import { FINANCE, getProduct } from "./economy";
import { formatWon } from "./format";
import { hash01 } from "./machines";
import { getResearchModifiers } from "./research";
import { dispatchTransport, LOGISTICS } from "./logistics";
import { appendLog, cloneState } from "./stateUtils";
import type {
  ActiveContract,
  ClientScale,
  ClientState,
  ContractsOp,
  ContractsState,
  ContractOffer,
  FactoryEmpireState,
  ProductId,
  QualityGrade,
} from "./types";

/* ────────────────────────── 거래처 카탈로그 (고유 5곳) ────────────────────────── */
export interface ClientDef {
  id: string;
  name: string;
  industry: string;
  scale: ClientScale;
  preferredProducts: ProductId[];
  requiredQuality: QualityGrade;
}

export const CLIENT_DEFS: ClientDef[] = [
  {
    id: "daehan",
    name: "대한오토모티브",
    industry: "자동차 부품",
    scale: "대",
    preferredProducts: ["hb-100", "hp-200"],
    requiredQuality: "A",
  },
  {
    id: "sejin",
    name: "세진정밀",
    industry: "정밀 가공",
    scale: "중",
    preferredProducts: ["hp-200", "he-300"],
    requiredQuality: "A",
  },
  {
    id: "hangang",
    name: "한강로보틱스",
    industry: "로봇·자동화",
    scale: "중",
    preferredProducts: ["he-300"],
    requiredQuality: "S",
  },
  {
    id: "next",
    name: "넥스트모빌리티",
    industry: "전기차·모빌리티",
    scale: "소",
    preferredProducts: ["hb-100", "he-300"],
    requiredQuality: "B",
  },
  {
    id: "dongyang",
    name: "동양산업기계",
    industry: "산업기계",
    scale: "대",
    preferredProducts: ["hb-100", "hp-200", "he-300"],
    requiredQuality: "B",
  },
];

export const CLIENT_BY_ID: Record<string, ClientDef> = CLIENT_DEFS.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<string, ClientDef>,
);

export const CLIENT_SCALE_LABEL: Record<ClientScale, string> = { 소: "소형", 중: "중형", 대: "대형" };

/* ────────────────────────── 계약 규칙 상수 ────────────────────────── */
export const CONTRACTS = {
  /** 신규 거래처 기본 신뢰도 */
  baseTrust: 50,
  trustMin: 0,
  trustMax: 100,
  /** 이 신뢰도 이상이면 장기 거래처 (계약 단가 +8%) */
  longTermTrust: 80,
  longTermBonus: 0.08,
  /** 최대 동시 진행 계약 수 */
  maxActive: 3,
  /** 수주 제안 풀 크기 3~5건 유지 */
  poolMin: 3,
  poolMax: 5,
  /** 정상(품질 충족) 납품 시 신뢰도 상승 · 조기 납품(+3) */
  deliverTrustGain: 8,
  earlyTrustBonus: 3,
  /** 정상 납품 시 기업 신용도 상승 */
  deliverCreditGain: 0.5,
  /** 품질 미달 납품: 금액 −15% 감액 · 신뢰도 −6 */
  shortfallAmountFactor: 0.85,
  shortfallTrustLoss: 6,
  /** 기한 초과: 위약금 = 계약 기준 금액 × 20% · 신뢰도 −12 · 신용도 −1.5 */
  penaltyRate: 0.2,
  expireTrustLoss: 12,
  expireCreditLoss: 1.5,
  /** 납품 기한(일수) 2~5일 */
  minDeadlineDays: 2,
  maxDeadlineDays: 5,
  /** 수락 시점 기준 거래처 등급별 제안 수량 범위 */
  quantityRange: {
    소: [4, 10],
    중: [8, 18],
    대: [12, 28],
  } as Record<ClientScale, [number, number]>,
} as const;

export const QUALITY_RANK: Record<QualityGrade, number> = { B: 0, A: 1, S: 2 };

/** 현재 품질 등급이 요구 품질 이상인지 */
export function meetsRequiredQuality(current: QualityGrade, required: QualityGrade): boolean {
  return QUALITY_RANK[current] >= QUALITY_RANK[required];
}

/** 위약금 = 계약 기준 금액 × 20% (1,000원 단위 반올림) */
export function calcPenalty(baseAmount: number): number {
  return Math.round((baseAmount * CONTRACTS.penaltyRate) / 1000) * 1000;
}

/** 장기 거래처(신뢰도 80+) 계약 단가 +8% 보너스 */
export function applyLongTermBonus(baseAmount: number, isLongTerm: boolean): number {
  return isLongTerm ? Math.round(baseAmount * (1 + CONTRACTS.longTermBonus)) : baseAmount;
}

/** Phase 10: ERP 공정 동기화 — 계약 납품 금액 +8% (bonus 0 이면 그대로) */
export function applyContractBonus(amount: number, bonus: number): number {
  return bonus > 0 ? Math.round(amount * (1 + bonus)) : amount;
}

/** Phase 10: 계약 위약금 −25% (기한 초과 정산 시 실제 차감액) */
export function applyPenaltyReduction(penalty: number, reduction: number): number {
  return reduction > 0 ? Math.round(penalty * (1 - reduction)) : penalty;
}

/** 현재 거래처 상태(장기 거래처 +8%)와 ERP 기술(+8%)를 반영한 제안 금액 */
export function getOfferAmount(state: Pick<FactoryEmpireState, "clients" | "research">, offer: ContractOffer): number {
  const client = state.clients.find((c) => c.id === offer.clientId);
  return applyContractBonus(applyLongTermBonus(offer.baseAmount, !!client?.isLongTerm), getResearchModifiers(state).contractBonus);
}

/* ────────────────────────── 초기값 ────────────────────────── */
export function createInitialClients(): ClientState[] {
  return CLIENT_DEFS.map((d) => ({
    id: d.id,
    name: d.name,
    industry: d.industry,
    scale: d.scale,
    preferredProducts: [...d.preferredProducts],
    requiredQuality: d.requiredQuality,
    trust: CONTRACTS.baseTrust,
    isLongTerm: false,
    completedContracts: 0,
    failedContracts: 0,
  }));
}

/* ────────────────────────── 결정적 수주 제안 생성 ────────────────────────── */
/** 시퀀스 번호로부터 결정적 수주 제안 1건 생성 (같은 번호 → 항상 같은 제안) */
export function generateOffer(seq: number): ContractOffer {
  const client = CLIENT_DEFS[Math.floor(hash01(seq, 41, 845) * CLIENT_DEFS.length)];
  const pref = client.preferredProducts;
  const productId = pref[Math.floor(hash01(seq, 42, 846) * pref.length)];
  const product = PRODUCTS.find((p) => p.id === productId) ?? PRODUCTS[0];
  const [qMin, qMax] = CONTRACTS.quantityRange[client.scale];
  const quantity = qMin + Math.floor(hash01(seq, 43, 847) * (qMax - qMin + 1));
  const span = CONTRACTS.maxDeadlineDays - CONTRACTS.minDeadlineDays + 1;
  const deadlineDays = CONTRACTS.minDeadlineDays + Math.floor(hash01(seq, 44, 848) * span);
  // 계약 단가 배율 1.00 ~ 1.08 (2% 단위)
  const factor = 1 + Math.floor(hash01(seq, 45, 849) * 5) * 0.02;
  const baseAmount = Math.round((quantity * product.unitPrice * factor) / 1000) * 1000;
  return {
    id: `offer-${seq}`,
    clientId: client.id,
    productId,
    quantity,
    requiredQuality: client.requiredQuality,
    deadlineDays,
    baseAmount,
    penalty: calcPenalty(baseAmount),
  };
}

/** 제안 풀 목표 크기 (3~5건, 시퀀스 기반 결정적) */
export function getOfferPoolTarget(offerSeq: number): number {
  const span = CONTRACTS.poolMax - CONTRACTS.poolMin + 1;
  return CONTRACTS.poolMin + Math.floor(hash01(offerSeq, 46, 850) * span);
}

/** 제안 풀을 목표(3~5건)까지 결정적으로 채운다 (draft 내부 변이) */
export function ensureOfferPoolState(c: ContractsState): void {
  const target = getOfferPoolTarget(c.offerSeq);
  while (c.offers.length < target) {
    const offer = generateOffer(c.offerSeq);
    c.offerSeq += 1;
    c.offers.push(offer);
  }
}

export function createInitialContracts(): ContractsState {
  const c: ContractsState = { offers: [], active: [], offerSeq: 1, contractSeq: 1 };
  ensureOfferPoolState(c);
  return c;
}

/* ────────────────────────── 완제품 재고 (활성/보관 공용) ────────────────────────── */
/** 해당 제품의 납품 가능한 완제품 재고 — 활성 제품은 inventory.finishedGoods, 비활성은 productStock */
export function getProductFinishedStock(
  s: Pick<FactoryEmpireState, "production" | "inventory" | "productStock">,
  productId: string,
): number {
  if (s.production.productId === productId) return s.inventory.finishedGoods;
  return s.productStock[productId] ?? 0;
}

/** 진행 중인 계약이 해당 제품에 대해 요구하는 총 수량 (자동 배치 출하에서 확보/유보할 수량) */
export function getReservedQuantity(s: Pick<FactoryEmpireState, "contracts">, productId: string): number {
  let n = 0;
  for (const a of s.contracts.active) if (a.productId === productId) n += a.quantity;
  return n;
}

/* ────────────────────────── 조작 (수락 · 납품 · 취소) ────────────────────────── */
export interface ContractsOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function syncLongTerm(client: ClientState): void {
  client.isLongTerm = client.trust >= CONTRACTS.longTermTrust;
}

function productCode(productId: string): string {
  return getProduct(productId)?.code ?? productId;
}

/** 수주 제안 수락 — 진행 계약 등록 (최대 동시 3건) */
export function acceptOffer(state: FactoryEmpireState, offerId: string): ContractsOpResult {
  const c = state.contracts;
  const offer = c.offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: "수주 제안을 찾을 수 없습니다", state };
  if (c.active.some((a) => a.offerId === offer.id)) {
    return { ok: false, reason: "이미 수락한 제안입니다", state };
  }
  if (c.active.length >= CONTRACTS.maxActive) {
    return { ok: false, reason: `진행 중 계약이 최대 ${CONTRACTS.maxActive}건입니다 — 납품·취소 후 수락하세요`, state };
  }
  const client = state.clients.find((cl) => cl.id === offer.clientId);
  if (!client) return { ok: false, reason: "거래처를 찾을 수 없습니다", state };

  const draft = cloneState(state);
  const dc = draft.contracts;
  dc.offers = dc.offers.filter((o) => o.id !== offerId);
  const dcl = draft.clients.find((cl) => cl.id === client.id)!;
  const contractBonus = getResearchModifiers(state).contractBonus;
  const amount = applyContractBonus(applyLongTermBonus(offer.baseAmount, dcl.isLongTerm), contractBonus);
  const contract: ActiveContract = {
    id: `contract-${dc.contractSeq}`,
    offerId: offer.id,
    clientId: offer.clientId,
    productId: offer.productId,
    quantity: offer.quantity,
    requiredQuality: offer.requiredQuality,
    amount,
    penalty: offer.penalty,
    acceptedDay: draft.clock.day,
    dueDay: draft.clock.day + offer.deadlineDays,
  };
  dc.contractSeq += 1;
  dc.active.push(contract);
  ensureOfferPoolState(dc);
  const msg = `수주 계약 체결 — ${dcl.name} · ${productCode(offer.productId)} ${offer.quantity}개 · 계약금 ${formatWon(amount)} · 납품 기한 ${contract.dueDay}일차 (D-${offer.deadlineDays})${dcl.isLongTerm ? " · 장기 거래처 +8%" : ""}${contractBonus > 0 ? ` · ERP 동기화 +${Math.round(contractBonus * 100)}%` : ""}`;
  appendLog(draft, "contract", msg);
  return { ok: true, state: draft, message: msg };
}

/** 납품 실행 — 재고가 충분하면 즉시 납품·정산 (품질 충족: 전액 + 신뢰도 +8/조기 +3 + 신용도 +0.5 · 미달: −15% + 신뢰도 −6) */
export function deliverContract(state: FactoryEmpireState, contractId: string): ContractsOpResult {
  const contract = state.contracts.active.find((a) => a.id === contractId);
  if (!contract) return { ok: false, reason: "진행 중인 계약을 찾을 수 없습니다", state };
  const product = getProduct(contract.productId);
  if (!product) return { ok: false, reason: "알 수 없는 제품입니다", state };
  const stock = getProductFinishedStock(state, contract.productId);
  if (stock < contract.quantity) {
    return {
      ok: false,
      reason: `${product.code} 완제품 재고 부족 (${stock}/${contract.quantity}개) — 생산 후 다시 시도하세요`,
      state,
    };
  }
  const client = state.clients.find((cl) => cl.id === contract.clientId);
  if (!client) return { ok: false, reason: "거래처를 찾을 수 없습니다", state };

  const draft = cloneState(state);
  const dc = draft.contracts;
  // 완제품 재고 차감 (활성 제품이면 inventory.finishedGoods, 아니면 productStock)
  if (draft.production.productId === contract.productId) {
    draft.inventory.finishedGoods -= contract.quantity;
  } else {
    draft.productStock[contract.productId] = (draft.productStock[contract.productId] ?? 0) - contract.quantity;
  }
  const dcl = draft.clients.find((cl) => cl.id === client.id)!;
  const qualityMet = meetsRequiredQuality(draft.economy.qualityGrade, contract.requiredQuality);
  const early = draft.clock.day < contract.dueDay;
  const payout = qualityMet ? contract.amount : Math.round(contract.amount * CONTRACTS.shortfallAmountFactor);
  draft.company.totalRevenue += payout;
  draft.company.cash += payout;
  // Phase 11: 계약 납품 운송비 (차량 수·급행 옵션 반영) → expenseBreakdown.logistics + 운송 이력
  const { quote } = dispatchTransport(
    draft,
    "contract_delivery",
    contract.quantity,
    `${product.code} ${contract.quantity}개 → ${client.name}`,
  );
  const trustBefore = dcl.trust;
  if (qualityMet) {
    // Phase 11: 급행 운송은 정상 납품 시 신뢰도 +1 추가
    const expressBonus = quote.express ? LOGISTICS.transport.expressTrustBonus : 0;
    const gain = CONTRACTS.deliverTrustGain + (early ? CONTRACTS.earlyTrustBonus : 0) + expressBonus;
    dcl.trust = clamp(dcl.trust + gain, CONTRACTS.trustMin, CONTRACTS.trustMax);
    draft.finance.creditScore = round1(
      clamp(draft.finance.creditScore + CONTRACTS.deliverCreditGain, FINANCE.creditMin, FINANCE.creditMax),
    );
  } else {
    dcl.trust = clamp(dcl.trust - CONTRACTS.shortfallTrustLoss, CONTRACTS.trustMin, CONTRACTS.trustMax);
  }
  syncLongTerm(dcl);
  dcl.completedContracts += 1;
  dc.active = dc.active.filter((a) => a.id !== contractId);
  ensureOfferPoolState(dc);
  const transportNote = ` · 운송비 ${formatWon(quote.cost)}${quote.express ? ` · 급행(신뢰도 +${LOGISTICS.transport.expressTrustBonus})` : ""}`;
  const msg = qualityMet
    ? `계약 납품 완료 — ${dcl.name} · ${product.code} ${contract.quantity}개 · ${formatWon(payout)} 입금 (품질 ${draft.economy.qualityGrade} ≥ 요구 ${contract.requiredQuality}${early ? " · 조기 납품" : ""} · 신뢰도 ${trustBefore.toFixed(1)} → ${dcl.trust.toFixed(1)} · 신용도 +${CONTRACTS.deliverCreditGain}${transportNote})`
    : `품질 미달 납품 — ${dcl.name} · ${product.code} ${contract.quantity}개 · 현재 품질 ${draft.economy.qualityGrade} < 요구 ${contract.requiredQuality} · 계약금 −${Math.round((1 - CONTRACTS.shortfallAmountFactor) * 100)}% 감액 ${formatWon(payout)} 입금 (신뢰도 ${trustBefore.toFixed(1)} → ${dcl.trust.toFixed(1)}${transportNote})`;
  appendLog(draft, "shipment", msg, payout - quote.cost);
  return { ok: true, state: draft, message: msg };
}

/** 진행 계약 취소 — 위약금 없이 계약을 내린다 (신뢰도·자금 변동 없음) */
export function cancelContract(state: FactoryEmpireState, contractId: string): ContractsOpResult {
  const contract = state.contracts.active.find((a) => a.id === contractId);
  if (!contract) return { ok: false, reason: "진행 중인 계약을 찾을 수 없습니다", state };
  const client = state.clients.find((cl) => cl.id === contract.clientId);
  const draft = cloneState(state);
  const dc = draft.contracts;
  dc.active = dc.active.filter((a) => a.id !== contractId);
  ensureOfferPoolState(dc);
  const msg = `계약 취소 — ${client?.name ?? "거래처"} · ${productCode(contract.productId)} ${contract.quantity}개 (위약금 없음)`;
  appendLog(draft, "contract", msg);
  return { ok: true, state: draft, message: msg };
}

/** 조작 디스패처 */
export function applyContractsOp(state: FactoryEmpireState, op: ContractsOp): ContractsOpResult {
  if (op.type === "accept") return acceptOffer(state, op.offerId);
  if (op.type === "deliver") return deliverContract(state, op.contractId);
  if (op.type === "cancel") return cancelContract(state, op.contractId);
  return { ok: false, reason: "알 수 없는 계약 조작입니다", state };
}

/* ────────────────────────── 자정 정산: 기한 초과 위약금 ────────────────────────── */
/**
 * 자정(일차 증가 직후) 호출: 납품 기한(dueDay)이 지난 미납품 계약을 정산한다.
 * 위약금 차감(expenseBreakdown.penalty) + 신뢰도 −12 + 기업 신용도 −1.5 + 이벤트 로그.
 * 마지막에 수주 제안 풀을 3~5건으로 보충한다.
 */
export function tickContractsDay(s: FactoryEmpireState): void {
  const overdue = s.contracts.active.filter((a) => s.clock.day > a.dueDay);
  if (overdue.length > 0) {
    s.contracts.active = s.contracts.active.filter((a) => s.clock.day <= a.dueDay);
    // Phase 10: ERP 공정 동기화 — 위약금 −25%
    const penaltyReduction = getResearchModifiers(s).penaltyReduction;
    for (const a of overdue) {
      const client = s.clients.find((cl) => cl.id === a.clientId);
      const penalty = applyPenaltyReduction(a.penalty, penaltyReduction);
      s.company.expenseBreakdown.penalty += penalty;
      s.company.totalExpenses += penalty;
      s.company.cash -= penalty;
      if (client) {
        client.failedContracts += 1;
        client.trust = clamp(client.trust - CONTRACTS.expireTrustLoss, CONTRACTS.trustMin, CONTRACTS.trustMax);
        syncLongTerm(client);
      }
      s.finance.creditScore = round1(
        clamp(s.finance.creditScore - CONTRACTS.expireCreditLoss, FINANCE.creditMin, FINANCE.creditMax),
      );
      appendLog(
        s,
        "finance",
        `계약 기한 초과 — ${client?.name ?? "거래처"} · ${productCode(a.productId)} ${a.quantity}개 미납품 (기한 ${a.dueDay}일차) · 위약금 ${formatWon(penalty)} 차감${penaltyReduction > 0 ? ` (ERP −${Math.round(penaltyReduction * 100)}%)` : ""} (신뢰도 −${CONTRACTS.expireTrustLoss} · 신용도 −${CONTRACTS.expireCreditLoss})`,
        -penalty,
      );
    }
  }
  ensureOfferPoolState(s.contracts);
}

/* ────────────────────────── 조회 · 요약 ────────────────────────── */
/** 계약의 남은 일수 (dueDay − 오늘). 0 = 오늘 마감, 음수는 미납품 초과(자정 정산 대기) */
export function getContractDaysLeft(s: Pick<FactoryEmpireState, "clock">, c: ActiveContract): number {
  return c.dueDay - s.clock.day;
}

/** D-1 이하(오늘 마감 포함) 임박 계약 — 화면 경고 배지·거래처 탭 점 표시용 */
export function getDueSoonContracts(s: FactoryEmpireState): ActiveContract[] {
  return s.contracts.active.filter((a) => a.dueDay - s.clock.day <= 1);
}

export interface ContractsSummary {
  offerCount: number;
  activeCount: number;
  maxActive: number;
  dueSoonCount: number;
  completedTotal: number;
  failedTotal: number;
  avgTrust: number;
  longTermCount: number;
  penaltyPaid: number;
  active: ActiveContract[];
}

export function getContractsSummary(s: FactoryEmpireState): ContractsSummary {
  const clients = s.clients;
  const avgTrust = clients.length > 0 ? clients.reduce((n, c) => n + c.trust, 0) / clients.length : 0;
  return {
    offerCount: s.contracts.offers.length,
    activeCount: s.contracts.active.length,
    maxActive: CONTRACTS.maxActive,
    dueSoonCount: getDueSoonContracts(s).length,
    completedTotal: clients.reduce((n, c) => n + c.completedContracts, 0),
    failedTotal: clients.reduce((n, c) => n + c.failedContracts, 0),
    avgTrust,
    longTermCount: clients.filter((c) => c.isLongTerm).length,
    penaltyPaid: s.company.expenseBreakdown.penalty,
    active: s.contracts.active.slice(),
  };
}
