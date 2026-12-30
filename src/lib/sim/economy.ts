/**
 * FACTORY EMPIRE — Phase 7: 제품 판매 · 품질 등급 · 시장/경기 · 은행 대출/신용도 · 법인세
 * 모두 결정적(같은 날·같은 상태 → 항상 같은 결과) 순수 계산이며 React/Three 비의존.
 */
import { PRODUCTS, type ProductDef } from "./constants";
import { formatWon } from "./format";
import { hash01 } from "./machines";
import {
  getEffectiveDemandMultiplier,
  getEffectiveMaterialPrice,
  getEventDemandMult,
  getEventMaterialMult,
  getMarketCostMult,
  getMarketRanking,
  getPlayerMarketRank,
  type MarketRankingRow,
} from "./market";
import { getResearchModifiers } from "./research";
import { appendLog, cloneState } from "./stateUtils";
import type {
  EconomyState,
  FactoryEmpireState,
  FinanceOp,
  FinanceState,
  MarketCycle,
  MarketEventLogEntry,
  ProductId,
  QualityGrade,
} from "./types";

/* ────────────────────────── 품질 등급 (S / A / B) ────────────────────────── */
export const QUALITY_GRADE_MULTIPLIER: Record<QualityGrade, number> = { S: 1.12, A: 1.0, B: 0.92 };
export const QUALITY_GRADE_LABEL: Record<QualityGrade, string> = {
  S: "S등급 · 출하 단가 +12%",
  A: "A등급 · 기준 단가",
  B: "B등급 · 출하 단가 −8%",
};
/** 품질 등급을 재판정하는 검사 표본 수 (이 수만큼 검사하면 최근 불량률로 등급 판정 후 구간 초기화) */
export const QUALITY_WINDOW = 100;
/** 품질 숙련도 보정 후 불량률 ≤ 2.0% → S, ≤ 4.5% → A, 초과 → B */
export const QUALITY_S_MAX = 0.02;
export const QUALITY_A_MAX = 0.045;
/** 품질검사 직원 평균 숙련도 100일 때 불량률을 50%까지 낮춰 등급 판정에 반영 */
export const QUALITY_SKILL_WEIGHT = 0.5;
export const QUALITY_INITIAL_GRADE: QualityGrade = "A";

/* ────────────────────────── 시장 가격 · 경기 사이클 ────────────────────────── */
export const MARKET = {
  materialBase: 4_500,
  materialMin: 3_800,
  materialMax: 5_400,
  demandBase: 1.0,
  demandMin: 0.9,
  demandMax: 1.15,
  firstCycleLength: 3,
  /** 일별 원자재 시세 변동 폭 (±2%) */
  dailyMaterialJitter: 0.04,
  /** 일별 수요 배율 변동 폭 (±2%) */
  dailyDemandJitter: 0.04,
} as const;

export const CYCLE_META: Record<MarketCycle, { label: string; materialFactor: number; demandBase: number }> = {
  stable: { label: "안정", materialFactor: 1.0, demandBase: 1.0 },
  boom: { label: "호황", materialFactor: 1.1, demandBase: 1.1 },
  recession: { label: "침체", materialFactor: 0.9, demandBase: 0.94 },
};

export const CYCLE_ORDER: MarketCycle[] = ["stable", "boom", "recession"];

/* ────────────────────────── 은행 대출 · 신용도 · 세금 ────────────────────────── */
export const FINANCE = {
  baseCredit: 70,
  creditMin: 0,
  creditMax: 100,
  /** 신용도 100 → 연 4.5% / 신용도 0 → 연 8.5% (선형) */
  rateAtMaxCredit: 4.5,
  rateAtZeroCredit: 8.5,
  /** 총 대출 잔액 한도 */
  maxLoanBalance: 80_000_000,
  /** 일일 이자 = 잔액 × 연이율 ÷ 365 */
  interestDivisor: 365,
  /** 주간 간이 법인세율 (과세표준 = 주간 매출 − 주간 비용(세금 제외), 흑자일 때만) */
  taxRate: 0.1,
  taxPeriodDays: 7,
  firstTaxDay: 8,
  /** 이 금액 이하로 자금이 떨어지면 파산 위험 경고 (강제 게임오버 없음) */
  bankruptcyThreshold: -5_000_000,
  /** 대출 100만원당 신용도 하락 */
  creditDropPerMillionBorrowed: 0.2,
  /** 원금 100만원 상환당 신용도 상승 */
  creditGainPerMillionRepaid: 0.5,
  /** 이자 정상 납부 1일당 신용도 상승 */
  creditDailyOnTime: 0.2,
  /** 자금 부족(연체) 1일당 신용도 하락 */
  creditDailyOverdue: -2.5,
  /** 무대출 상태 정상 운영 1일당 신용도 회복 */
  creditDailyRecovery: 0.1,
  /** 부분 상환 단위 */
  partialRepayUnit: 1_000_000,
} as const;

export const LOAN_TIERS: { id: string; amount: number; label: string; minCredit: number }[] = [
  { id: "loan-10", amount: 10_000_000, label: "₩1,000만", minCredit: 20 },
  { id: "loan-25", amount: 25_000_000, label: "₩2,500만", minCredit: 40 },
  { id: "loan-50", amount: 50_000_000, label: "₩5,000만", minCredit: 60 },
];

/* ────────────────────────── 공용 수학 ────────────────────────── */
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/* ────────────────────────── 제품 카탈로그 ────────────────────────── */
export const PRODUCT_BY_ID: Record<ProductId, ProductDef> = PRODUCTS.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<ProductId, ProductDef>,
);

export function getProduct(productId: string): ProductDef | undefined {
  return (PRODUCT_BY_ID as Record<string, ProductDef>)[productId];
}

/** 현재 활성 생산품 (알 수 없으면 기본 HB-100) */
export function getActiveProduct(s: Pick<FactoryEmpireState, "production">): ProductDef {
  return getProduct(s.production.productId) ?? PRODUCTS[0];
}

/** 제품 생산 해금 조건 확인 — 필요한 설비가 설치되어 있는지 */
export function getProductUnlock(
  s: Pick<FactoryEmpireState, "machines">,
  productId: ProductId,
): { unlocked: boolean; reason?: string } {
  const p = getProduct(productId);
  if (!p) return { unlocked: false, reason: "알 수 없는 제품입니다" };
  const unlock = p.unlock;
  if (unlock.kind === "none") return { unlocked: true };
  const has = s.machines.some((m) => unlock.kinds.includes(m.kind));
  if (has) return { unlocked: true };
  return { unlocked: false, reason: `${unlock.label} 설치 필요` };
}

/** 수요 배율·품질 등급 배율을 반영한 실제 출하 단가 */
export interface EffectivePrice {
  productId: ProductId;
  code: string;
  /** 기준 단가 */
  base: number;
  /** 오늘 수요 배율 (0.90 ~ 1.15) */
  demandMult: number;
  /** 현재 품질 등급 */
  grade: QualityGrade;
  /** 품질 등급 배율 (S 1.12 / A 1.0 / B 0.92) */
  gradeMult: number;
  /** Phase 10: 완료 기술 단가 배율 (출하 단가 +%, 없으면 1) */
  researchPriceMult: number;
  /** 실제 개당 출하 단가 (반올림) */
  unitPrice: number;
  batchSize: number;
  batchRevenue: number;
}

export function getEffectiveUnitPrice(
  s: Pick<FactoryEmpireState, "production" | "economy" | "research"> & { market?: FactoryEmpireState["market"] },
  productId?: ProductId,
): EffectivePrice {
  const p = productId ? getProduct(productId) ?? PRODUCTS[0] : getActiveProduct(s);
  // Phase 13: 돌발 이벤트(특수 수주 붐 ×1.18 · 경쟁사 덤핑 공세 ×0.88)가 수요 배율에 실제 반영된다
  const demandMult = s.market ? getEffectiveDemandMultiplier({ economy: s.economy, market: s.market }) : s.economy.demandMultiplier;
  const grade = s.economy.qualityGrade;
  const gradeMult = QUALITY_GRADE_MULTIPLIER[grade];
  // Phase 10: 합금 가공 최적화(+6%) · 정밀 나노 코팅(+12%) → 출하 단가 배율
  const researchPriceMult = getResearchModifiers(s).priceMult;
  const unitPrice = Math.round(p.unitPrice * demandMult * gradeMult * researchPriceMult);
  return {
    productId: p.id,
    code: p.code,
    base: p.unitPrice,
    demandMult,
    grade,
    gradeMult,
    researchPriceMult,
    unitPrice,
    batchSize: p.batchSize,
    batchRevenue: unitPrice * p.batchSize,
  };
}

export interface ProductMargin {
  productId: ProductId;
  code: string;
  /** 기준 단가 */
  basePrice: number;
  /** 현재 적용 출하 단가 (수요·품질 배율 반영) */
  unitPrice: number;
  demandMult: number;
  grade: QualityGrade;
  /** 원자재 투입량 (개) */
  rawPerUnit: number;
  /** 오늘 시세 기준 원자재비 = rawPerUnit × materialPrice */
  materialCost: number;
  processingCost: number;
  assemblyCost: number;
  /** 변동 원가 합계 */
  unitCost: number;
  /** 개당 마진 = 적용 단가 − 변동 원가 */
  margin: number;
  rate: number;
  batchSize: number;
  batchRevenue: number;
  /** Phase 10: 완료 기술 단가 배율 */
  researchPriceMult: number;
}

export function getProductMargin(
  s: Pick<FactoryEmpireState, "production" | "economy" | "research"> & { market?: FactoryEmpireState["market"] },
  productId?: ProductId,
): ProductMargin {
  const p = productId ? getProduct(productId) ?? PRODUCTS[0] : getActiveProduct(s);
  const eff = getEffectiveUnitPrice(s, p.id);
  // Phase 13: 원자재 공급난 ×1.20 · 관세 인하 ×0.85가 오늘 원자재비에 실제 반영된다
  const materialUnit = s.market ? getEffectiveMaterialPrice({ economy: s.economy, market: s.market }) : s.economy.materialPrice;
  const materialCost = p.rawPerUnit * materialUnit;
  const unitCost = materialCost + p.processingCost + p.assemblyCost;
  const margin = eff.unitPrice - unitCost;
  return {
    productId: p.id,
    code: p.code,
    basePrice: p.unitPrice,
    unitPrice: eff.unitPrice,
    demandMult: eff.demandMult,
    grade: eff.grade,
    rawPerUnit: p.rawPerUnit,
    materialCost,
    processingCost: p.processingCost,
    assemblyCost: p.assemblyCost,
    unitCost,
    margin,
    rate: eff.unitPrice > 0 ? margin / eff.unitPrice : 0,
    batchSize: p.batchSize,
    batchRevenue: eff.batchRevenue,
    researchPriceMult: eff.researchPriceMult,
  };
}

export interface EconomyOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
}

/**
 * 활성 생산품 전환 — 제품별 완제품 재고를 서로 바꿔 넣는다.
 * (활성 제품 재고 = inventory.finishedGoods, 비활성 제품 재고 = productStock[id])
 */
export function switchProduct(state: FactoryEmpireState, productId: ProductId): EconomyOpResult {
  const p = getProduct(productId);
  if (!p) return { ok: false, reason: "알 수 없는 제품입니다", state };
  const cur = getActiveProduct(state);
  if (cur.id === p.id) return { ok: false, reason: `이미 ${p.code} 생산 중입니다`, state };
  const unlock = getProductUnlock(state, productId);
  if (!unlock.unlocked) return { ok: false, reason: `${p.name} 생산 불가 — ${unlock.reason}`, state };
  const draft = cloneState(state);
  // 완제품 재고 교체
  draft.productStock[cur.id] = draft.inventory.finishedGoods;
  draft.inventory.finishedGoods = draft.productStock[p.id] ?? 0;
  draft.productStock[p.id] = 0;
  // 모든 제품 키를 유지 (키 순서 = PRODUCTS 순서)
  draft.production.productId = p.id;
  const msg = `생산품 전환 — ${p.code} ${p.shortName} (${p.machineHint} · 개당 ${formatWon(getEffectiveUnitPrice(draft, p.id).unitPrice)} · 보관 재고 ${draft.inventory.finishedGoods}개)`;
  appendLog(draft, "production", msg);
  return { ok: true, state: draft, message: msg };
}

/* ────────────────────────── 경기 사이클 · 시세 (결정적 시드) ────────────────────────── */
export function cycleLengthFor(index: number): number {
  if (index <= 0) return MARKET.firstCycleLength;
  return hash01(index, 21, 701) < 0.5 ? 3 : 5;
}

export function cycleTypeFor(index: number): MarketCycle {
  if (index <= 0) return "stable";
  const r = hash01(index, 22, 702);
  return r < 0.4 ? "stable" : r < 0.7 ? "boom" : "recession";
}

export interface CycleInfo {
  index: number;
  cycle: MarketCycle;
  startDay: number;
  endDay: number;
}

/** 해당 일차가 속한 경기 사이클 (1일차부터 결정적 순서로 3일/5일 주기) */
export function getCycleAtDay(day: number): CycleInfo {
  const d = Math.max(1, Math.floor(day));
  let start = 1;
  let idx = 0;
  for (;;) {
    const len = cycleLengthFor(idx);
    if (d < start + len) {
      return { index: idx, cycle: cycleTypeFor(idx), startDay: start, endDay: start + len - 1 };
    }
    start += len;
    idx += 1;
  }
}

/** 해당 일차 원자재 시세 (원/개) — 1일차는 기준가 ₩4,500, 이후 ₩3,800 ~ ₩5,400 */
export function getMaterialPriceForDay(day: number): number {
  if (day <= 1) return MARKET.materialBase;
  const info = getCycleAtDay(day);
  const jitter = (hash01(day, 23, 703) - 0.5) * MARKET.dailyMaterialJitter;
  const raw = MARKET.materialBase * CYCLE_META[info.cycle].materialFactor * (1 + jitter);
  return clamp(Math.round(raw / 10) * 10, MARKET.materialMin, MARKET.materialMax);
}

/** 해당 일차 완제품 수요 배율 — 1일차는 ×1.00, 이후 ×0.90 ~ ×1.15 */
export function getDemandMultiplierForDay(day: number): number {
  if (day <= 1) return MARKET.demandBase;
  const info = getCycleAtDay(day);
  const jitter = (hash01(day, 24, 704) - 0.5) * MARKET.dailyDemandJitter;
  return clamp(round3(CYCLE_META[info.cycle].demandBase * (1 + jitter)), MARKET.demandMin, MARKET.demandMax);
}

export interface MarketDay {
  cycle: MarketCycle;
  cycleStartDay: number;
  cycleEndDay: number;
  materialPrice: number;
  demandMultiplier: number;
}

export function getMarketForDay(day: number): MarketDay {
  const info = getCycleAtDay(day);
  return {
    cycle: info.cycle,
    cycleStartDay: info.startDay,
    cycleEndDay: info.endDay,
    materialPrice: getMaterialPriceForDay(day),
    demandMultiplier: getDemandMultiplierForDay(day),
  };
}

/** 자정(일차 증가)마다 시장·경기 상태를 새 일차 값으로 갱신 (draft 내부 변이) */
export function applyMarketDay(s: FactoryEmpireState, day: number): void {
  const m = getMarketForDay(day);
  s.economy.cycle = m.cycle;
  s.economy.cycleStartDay = m.cycleStartDay;
  s.economy.cycleEndDay = m.cycleEndDay;
  s.economy.materialPrice = m.materialPrice;
  s.economy.demandMultiplier = m.demandMultiplier;
}

/* ────────────────────────── 품질 등급 판정 ────────────────────────── */
/** 재직 품질검사(품질관리) 직원 평균 숙련도 — 없으면 0 */
export function getQualityStaffSkill(s: Pick<FactoryEmpireState, "employees">): number {
  const q = s.employees.filter((e) => e.role === "quality");
  if (q.length === 0) return 0;
  return q.reduce((a, e) => a + e.skill, 0) / q.length;
}

/** 품질 숙련도 보정 계수 (숙련도 100 → 0.5 · 0 → 1.0) */
export function getQualityDefectAdjustment(qualitySkill: number): number {
  return 1 - (clamp(qualitySkill, 0, 100) / 100) * QUALITY_SKILL_WEIGHT;
}

/** 최근 구간 불량률과 품질검사 숙련도로 품질 등급 판정 (순수 함수) · Phase 10: thresholdRelax 만큼 S/A 기준 완화 */
export function evaluateQualityGrade(windowDefects: number, windowInspected: number, qualitySkill: number, thresholdRelax = 0): QualityGrade {
  if (!(windowInspected > 0)) return QUALITY_INITIAL_GRADE;
  const rate = windowDefects / windowInspected;
  const adjusted = rate * getQualityDefectAdjustment(qualitySkill);
  const relax = 1 + Math.max(0, thresholdRelax);
  if (adjusted <= QUALITY_S_MAX * relax) return "S";
  if (adjusted <= QUALITY_A_MAX * relax) return "A";
  return "B";
}

/** 품질 검사 1건 기록 — 구간(QUALITY_WINDOW)이 차면 등급을 재판정하고 구간을 초기화한다 */
export function recordInspection(
  s: FactoryEmpireState,
  isDefect: boolean,
): { evaluated: boolean; grade?: QualityGrade; changed?: boolean } {
  const e = s.economy;
  e.qWindowInspected += 1;
  if (isDefect) e.qWindowDefects += 1;
  if (e.qWindowInspected < QUALITY_WINDOW) return { evaluated: false };
  const skill = getQualityStaffSkill(s);
  const defects = e.qWindowDefects;
  const inspected = e.qWindowInspected;
  const prev = e.qualityGrade;
  // Phase 10: 정밀 나노 코팅 — S/A 등급 기준 완화
  const relax = getResearchModifiers(s).qualityThresholdRelax;
  const next = evaluateQualityGrade(defects, inspected, skill, relax);
  e.qualityGrade = next;
  e.qWindowInspected = 0;
  e.qWindowDefects = 0;
  if (next !== prev) {
    const pct = next === "S" ? "+12%" : next === "B" ? "−8%" : "기준";
    appendLog(
      s,
      "production",
      `품질 등급 ${prev} → ${next} (최근 ${inspected}개 중 불량 ${defects}개 · 품질검사 숙련도 ${skill.toFixed(0)}${relax > 0 ? ` · 기술 기준 완화 +${Math.round(relax * 100)}%` : ""}) — 출하 단가 ${pct} 적용`,
    );
  }
  return { evaluated: true, grade: next, changed: next !== prev };
}

/* ────────────────────────── 신용도 · 대출 ────────────────────────── */
/** 신용도(0~100) → 연이율(4.5% ~ 8.5%, 0.1% 단위) */
export function getInterestRate(creditScore: number): number {
  const c = clamp(creditScore, FINANCE.creditMin, FINANCE.creditMax);
  const rate = FINANCE.rateAtZeroCredit - (c / 100) * (FINANCE.rateAtZeroCredit - FINANCE.rateAtMaxCredit);
  return round1(clamp(rate, FINANCE.rateAtMaxCredit, FINANCE.rateAtZeroCredit));
}

export function getCreditLabel(creditScore: number): { label: string; tone: "good" | "info" | "warn" | "bad" } {
  if (creditScore >= 80) return { label: "우수", tone: "good" };
  if (creditScore >= 60) return { label: "양호", tone: "info" };
  if (creditScore >= 40) return { label: "보통", tone: "warn" };
  if (creditScore >= 20) return { label: "주의", tone: "warn" };
  return { label: "위험", tone: "bad" };
}

/** 일일 대출 이자 = 잔액 × 연이율 ÷ 365 (반올림) */
export function getDailyInterest(s: Pick<FactoryEmpireState, "finance">): number {
  const bal = s.finance.loanBalance;
  if (bal <= 0) return 0;
  return Math.round((bal * (getInterestRate(s.finance.creditScore) / 100)) / FINANCE.interestDivisor);
}

/** 파산 위험 경고 조건 — 자금이 −₩5,000,000 이하 */
export function isBankruptcyRisk(s: Pick<FactoryEmpireState, "company">): boolean {
  return s.company.cash <= FINANCE.bankruptcyThreshold;
}

function financeCharge(s: FactoryEmpireState, key: "interest" | "tax", amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

export interface LoanOffer {
  id: string;
  amount: number;
  label: string;
  minCredit: number;
  /** 현재 신용도 기준 연이율 (%) */
  rate: number;
  /** 실행 시 일일 이자 */
  dailyInterest: number;
  enabled: boolean;
  reason?: string;
}

/** 대출 상품 3종 (₩1,000만 / ₩2,500만 / ₩5,000만) — 현재 신용도 기준 이자율·가능 여부 */
export function getLoanOffers(s: FactoryEmpireState): LoanOffer[] {
  const f = s.finance;
  const rate = getInterestRate(f.creditScore);
  return LOAN_TIERS.map((t) => {
    let reason: string | undefined;
    if (f.loanBalance + t.amount > FINANCE.maxLoanBalance) {
      reason = `한도 초과 (잔액 ${formatWon(f.loanBalance)} / 한도 ${formatWon(FINANCE.maxLoanBalance)})`;
    } else if (f.creditScore < t.minCredit) {
      reason = `신용도 ${t.minCredit} 이상 필요 (현재 ${f.creditScore.toFixed(1)})`;
    }
    return {
      ...t,
      rate,
      dailyInterest: Math.round((t.amount * (rate / 100)) / FINANCE.interestDivisor),
      enabled: !reason,
      reason,
    };
  });
}

export interface RepayPlan {
  balance: number;
  partialAmount: number;
  partialEnabled: boolean;
  partialReason?: string;
  fullAmount: number;
  fullEnabled: boolean;
  fullReason?: string;
}

export function getRepayPlan(s: FactoryEmpireState): RepayPlan {
  const bal = s.finance.loanBalance;
  const partialAmount = Math.min(FINANCE.partialRepayUnit, bal);
  const partialReason =
    bal <= 0 ? "상환할 대출이 없습니다" : s.company.cash < partialAmount ? `자금 부족 (필요 ${formatWon(partialAmount)})` : undefined;
  const fullReason = bal <= 0 ? "상환할 대출이 없습니다" : s.company.cash < bal ? `자금 부족 (필요 ${formatWon(bal)})` : undefined;
  return {
    balance: bal,
    partialAmount,
    partialEnabled: !partialReason,
    partialReason,
    fullAmount: bal,
    fullEnabled: !fullReason,
    fullReason,
  };
}

/** 은행 대출 실행 — 자금 증가 · 잔액/누적 증가 · 신용도 소폭 하락 */
export function takeLoan(state: FactoryEmpireState, amount: number): EconomyOpResult {
  const tier = LOAN_TIERS.find((t) => t.amount === amount);
  if (!tier) return { ok: false, reason: "지원하지 않는 대출 금액입니다", state };
  const f = state.finance;
  if (f.loanBalance + amount > FINANCE.maxLoanBalance) {
    return {
      ok: false,
      reason: `대출 한도 초과 (잔액 ${formatWon(f.loanBalance)} / 한도 ${formatWon(FINANCE.maxLoanBalance)})`,
      state,
    };
  }
  if (f.creditScore < tier.minCredit) {
    return { ok: false, reason: `신용도 부족 (${tier.label} 대출은 신용도 ${tier.minCredit} 이상 필요 · 현재 ${f.creditScore.toFixed(1)})`, state };
  }
  const draft = cloneState(state);
  const df = draft.finance;
  const before = df.creditScore;
  const rateBefore = getInterestRate(before);
  df.loanBalance += amount;
  df.totalBorrowed += amount;
  df.loanCount += 1;
  df.creditScore = round1(clamp(before - (amount / 1_000_000) * FINANCE.creditDropPerMillionBorrowed, FINANCE.creditMin, FINANCE.creditMax));
  draft.company.cash += amount;
  const rateAfter = getInterestRate(df.creditScore);
  const msg = `은행 대출 실행 — ${formatWon(amount)} 입금 (연이율 ${rateBefore.toFixed(1)}% → ${rateAfter.toFixed(1)}% · 잔액 ${formatWon(df.loanBalance)} · 신용도 ${before.toFixed(1)} → ${df.creditScore.toFixed(1)})`;
  appendLog(draft, "finance", msg, amount);
  return { ok: true, state: draft, message: msg };
}

/** 대출 원금 상환 (부분 금액 또는 "full") — 자금 감소 · 잔액/누적 상환 증가 · 신용도 상승 */
export function repayLoan(state: FactoryEmpireState, amountOrFull: number | "full"): EconomyOpResult {
  const f = state.finance;
  if (f.loanBalance <= 0) return { ok: false, reason: "상환할 대출이 없습니다", state };
  const pay = amountOrFull === "full" ? f.loanBalance : Math.min(Math.floor(amountOrFull), f.loanBalance);
  if (!(pay > 0) || !Number.isFinite(pay)) return { ok: false, reason: "상환 금액이 올바르지 않습니다", state };
  if (state.company.cash < pay) {
    return { ok: false, reason: `자금이 부족합니다 (상환액 ${formatWon(pay)} · 보유 ${formatWon(state.company.cash)})`, state };
  }
  const draft = cloneState(state);
  const df = draft.finance;
  const before = df.creditScore;
  draft.company.cash -= pay;
  df.loanBalance -= pay;
  df.totalRepaid += pay;
  df.creditScore = round1(clamp(before + (pay / 1_000_000) * FINANCE.creditGainPerMillionRepaid, FINANCE.creditMin, FINANCE.creditMax));
  const msg = `대출 원금 상환 — ${formatWon(pay)} (잔액 ${formatWon(df.loanBalance)} · 신용도 ${before.toFixed(1)} → ${df.creditScore.toFixed(1)})`;
  appendLog(draft, "finance", msg, -pay);
  return { ok: true, state: draft, message: msg };
}

export function applyFinanceOp(state: FactoryEmpireState, op: FinanceOp): EconomyOpResult {
  if (op.type === "take-loan") return takeLoan(state, op.amount);
  if (op.type === "repay-loan") return repayLoan(state, op.amount);
  return { ok: false, reason: "알 수 없는 재무 조작입니다", state };
}

/** 다음 주간 법인세 정산 일차 (day 1~7 → 8, 8~14 → 15, …) */
export function getNextTaxDay(day: number): number {
  const d = Math.max(1, Math.floor(day));
  return FINANCE.firstTaxDay + FINANCE.taxPeriodDays * Math.floor(Math.max(0, d - (FINANCE.firstTaxDay - FINANCE.taxPeriodDays)) / FINANCE.taxPeriodDays);
}

/**
 * 주간 법인세 정산 (7일마다 자정) — 과세표준 = 주간 매출 − 주간 비용(세금 제외).
 * 흑자일 때만 간이 세율 10% 부과, 결손이면 0원. 정산 후 기준점 갱신.
 */
export function settleWeeklyTax(s: FactoryEmpireState): number {
  const e = s.economy;
  const c = s.company;
  const revenue = c.totalRevenue - e.taxLastRevenue;
  const expense = c.totalExpenses - c.expenseBreakdown.tax - e.taxLastExpense;
  const taxable = revenue - expense;
  const tax = taxable > 0 ? Math.round(taxable * FINANCE.taxRate) : 0;
  const periodEndDay = s.clock.day - 1;
  if (tax > 0) {
    financeCharge(s, "tax", tax);
    appendLog(
      s,
      "finance",
      `주간 법인세 정산 — 과세표준 ${formatWon(taxable)} × ${Math.round(FINANCE.taxRate * 100)}% = ${formatWon(tax)} (${periodEndDay}일차 마감)`,
      -tax,
    );
  } else {
    appendLog(s, "finance", `주간 법인세 정산 — 과세표준 ${formatWon(Math.max(0, taxable))} (결손·과세 없음) · 0원 (${periodEndDay}일차 마감)`);
  }
  e.lastTaxAmount = tax;
  e.taxLastRevenue = c.totalRevenue;
  e.taxLastExpense = c.totalExpenses - c.expenseBreakdown.tax;
  e.taxSettlements += 1;
  e.nextTaxDay = getNextTaxDay(s.clock.day);
  return tax;
}

/**
 * 자정 재무 처리 (일차 증가 직후 · 임대료/유지보수/급여 차감 뒤 호출):
 * 1) 일일 대출 이자 자동 납부 → expenseBreakdown.interest
 * 2) 주간 법인세 정산 → expenseBreakdown.tax
 * 3) 신용도 변동 (정상 납부 상승 / 자금 부족 연체 하락 / 무대출 회복)
 * 4) 파산 위험 경고 로그 (강제 게임오버 없음 — UI 경고 배지 + 안내)
 */
export function tickFinanceDay(s: FactoryEmpireState): void {
  const f = s.finance;
  const e = s.economy;
  // 1) 대출 이자
  if (f.loanBalance > 0) {
    const interest = getDailyInterest(s);
    if (interest > 0) {
      financeCharge(s, "interest", interest);
      appendLog(
        s,
        "finance",
        `대출 이자 일일 납부 — ${formatWon(interest)} (잔액 ${formatWon(f.loanBalance)} · 연이율 ${getInterestRate(f.creditScore).toFixed(1)}%)`,
        -interest,
      );
    }
  }
  // 2) 주간 법인세
  if (s.clock.day >= e.nextTaxDay) settleWeeklyTax(s);
  // 3) 신용도
  const overdue = s.company.cash < 0;
  if (f.loanBalance > 0) {
    if (overdue) {
      f.creditScore = round1(clamp(f.creditScore + FINANCE.creditDailyOverdue, FINANCE.creditMin, FINANCE.creditMax));
      appendLog(s, "finance", `자금 부족(${formatWon(s.company.cash)}) — 대출금 연체 위험 · 신용도 하락 (${f.creditScore.toFixed(1)})`);
    } else {
      f.creditScore = round1(clamp(f.creditScore + FINANCE.creditDailyOnTime, FINANCE.creditMin, FINANCE.creditMax));
    }
  } else if (overdue) {
    f.creditScore = round1(clamp(f.creditScore - 1.5, FINANCE.creditMin, FINANCE.creditMax));
  } else if (f.creditScore < FINANCE.creditMax) {
    f.creditScore = round1(clamp(f.creditScore + FINANCE.creditDailyRecovery, FINANCE.creditMin, FINANCE.creditMax));
  }
  // Phase 10: 친환경 자가발전(eco-power) — 자정 신용도 +0.2 추가
  const ecoCreditBonus = getResearchModifiers(s).creditDailyBonus;
  if (ecoCreditBonus > 0) {
    f.creditScore = round1(clamp(f.creditScore + ecoCreditBonus, FINANCE.creditMin, FINANCE.creditMax));
  }
  // 4) 파산 위험 경고 (기준 이하로 떨어질 때 1회 기록 · 회복 시 해제)
  const below = s.company.cash <= FINANCE.bankruptcyThreshold;
  if (below && !e.bankruptcyWarned) {
    e.bankruptcyWarned = true;
    appendLog(
      s,
      "finance",
      `⚠ 파산 위험 — 자금 ${formatWon(s.company.cash)} (기준 ${formatWon(FINANCE.bankruptcyThreshold)} 이하). 대출·원가 절감 등 구조조정이 필요합니다.`,
    );
  } else if (!below && e.bankruptcyWarned) {
    e.bankruptcyWarned = false;
  }
}

/* ────────────────────────── 초기값 (신규 게임 · 세이브 마이그레이션 공용) ────────────────────────── */
export function createInitialEconomy(day = 1): EconomyState {
  const m = getMarketForDay(day);
  return {
    cycle: m.cycle,
    cycleStartDay: m.cycleStartDay,
    cycleEndDay: m.cycleEndDay,
    materialPrice: m.materialPrice,
    demandMultiplier: m.demandMultiplier,
    qualityGrade: QUALITY_INITIAL_GRADE,
    qWindowInspected: 0,
    qWindowDefects: 0,
    nextTaxDay: getNextTaxDay(day),
    taxLastRevenue: 0,
    taxLastExpense: 0,
    lastTaxAmount: 0,
    taxSettlements: 0,
    bankruptcyWarned: false,
  };
}

export function createInitialFinance(): FinanceState {
  return { creditScore: FINANCE.baseCredit, loanBalance: 0, totalBorrowed: 0, totalRepaid: 0, loanCount: 0 };
}

export function createInitialProductStock(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of PRODUCTS) out[p.id] = 0;
  return out;
}

/** 시장·경기·품질 요약 (재무 모달 '시장·경기' 탭 · 생산 패널용) */
export interface MarketSummary {
  cycle: MarketCycle;
  cycleLabel: string;
  cycleStartDay: number;
  cycleEndDay: number;
  daysLeft: number;
  materialPrice: number;
  demandMultiplier: number;
  /** Phase 13: 돌발 이벤트까지 반영한 오늘 실제 원자재 시세 (원/개) */
  effectiveMaterialPrice: number;
  /** Phase 13: 돌발 이벤트까지 반영한 오늘 실제 완제품 수요 배율 */
  effectiveDemandMultiplier: number;
  /** Phase 13: 활성 이벤트의 원자재 시세 배율 (없으면 1) */
  eventMaterialMult: number;
  /** Phase 13: 활성 이벤트의 수요 배율 (없으면 1) */
  eventDemandMult: number;
  /** Phase 13: 전력·관리·유지비 배율 (피크 요금 ×1.25 · 긴급 절감 ×0.80 반영, 없으면 1) */
  marketCostMult: number;
  /** Phase 13: 한빛정밀 시장 점유율 (%) · 순위 (1~4위) */
  playerShare: number;
  playerRank: number;
  /** Phase 13: 점유율 내림차순 랭킹 (한빛정밀 + 경쟁기업 3곳) */
  ranking: MarketRankingRow[];
  /** Phase 13: 최근 돌발 이벤트 이력 (최신이 앞) */
  eventHistory: MarketEventLogEntry[];
  /** Phase 13: 누적 정부 제조 보조금 (원) */
  totalSubsidy: number;
  qualityGrade: QualityGrade;
  gradeMult: number;
  qualitySkill: number;
  windowInspected: number;
  windowDefects: number;
  windowRemaining: number;
  nextTaxDay: number;
  lastTaxAmount: number;
  taxSettlements: number;
}

export function getMarketSummary(s: FactoryEmpireState): MarketSummary {
  const e = s.economy;
  return {
    cycle: e.cycle,
    cycleLabel: CYCLE_META[e.cycle].label,
    cycleStartDay: e.cycleStartDay,
    cycleEndDay: e.cycleEndDay,
    daysLeft: Math.max(1, e.cycleEndDay - s.clock.day + 1),
    materialPrice: e.materialPrice,
    demandMultiplier: e.demandMultiplier,
    effectiveMaterialPrice: getEffectiveMaterialPrice(s),
    effectiveDemandMultiplier: getEffectiveDemandMultiplier(s),
    eventMaterialMult: getEventMaterialMult(s),
    eventDemandMult: getEventDemandMult(s),
    marketCostMult: getMarketCostMult(s),
    playerShare: s.market.playerShare,
    playerRank: getPlayerMarketRank(s),
    ranking: getMarketRanking(s),
    eventHistory: s.market.eventHistory.slice(),
    totalSubsidy: s.market.totalSubsidy,
    qualityGrade: e.qualityGrade,
    gradeMult: QUALITY_GRADE_MULTIPLIER[e.qualityGrade],
    qualitySkill: getQualityStaffSkill(s),
    windowInspected: e.qWindowInspected,
    windowDefects: e.qWindowDefects,
    windowRemaining: Math.max(0, QUALITY_WINDOW - e.qWindowInspected),
    nextTaxDay: e.nextTaxDay,
    lastTaxAmount: e.lastTaxAmount,
    taxSettlements: e.taxSettlements,
  };
}
