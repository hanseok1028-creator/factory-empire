/**
 * FACTORY EMPIRE — Phase 12: 재무 · 회계 · 투자 심화 (순수 결정적 모듈)
 *
 *  - 일별 재무 스냅샷(dailySnapshots · 최근 30일): 자정 정산이 끝난 직후
 *    { day(마감 일차), revenue·expenses(일 증분), netProfit, cash, loanBalance, enterpriseValue } 기록.
 *  - 재무 비율 & 기업가치 평가:
 *      순이익률(%), 부채비율(%), ROE·ROA, 유동자산(현금 + 재고 시가 + 투자 상품 평가액),
 *      고정자산(설비 + 창고 + 트럭 + 부지), 순자산(자본 = 자산 − 부채),
 *      기업가치(EV = 순자산 + 최근 일이익×10 + 거래처 신뢰도 보너스).
 *  - 기업 투자 상품 3종 (investDeposit / withdrawDeposit):
 *      mmf         수시 입출금 MMF   · 연 3.2% · 중도 해지 손실 없음
 *      bond        안정 채권형       · 연 5.4% · 7일 만기, 중도 해지 시 원금만 반환
 *      stock-index 산업 인덱스 펀드   · 경기 사이클 연동 일일 평가손익 · 중도 환매 가능
 *    자정 정산 시 이자·평가손익 반영(만기 채권은 원금+이자 자동 상환).
 *  - 현금 불변식: cash = INITIAL_CASH + 매출 − 비용 + 대출실행 − 원금상환 − (totalInvested − totalWithdrawn).
 *  - 모든 계산은 결정적이며 React/Three 비의존. 상태 변경은 cloneState(draft) 안에서만 한다.
 */
import { EXPANSIONS, INITIAL_CASH, PLACEABLES, PLANT_BY_ID } from "./constants";
import { formatSignedWon, formatWon } from "./format";
import { getActiveProduct, getCycleAtDay, getEffectiveUnitPrice, PRODUCT_BY_ID } from "./economy";
import { hash01 } from "./machines";
import { LOGISTICS, WAREHOUSE_LEVELS } from "./logistics";
import { getEffectiveMaterialPrice } from "./market";
import { appendLog, cloneState } from "./stateUtils";
import type {
  AccountingOp,
  AccountingState,
  DailySnapshot,
  Deposit,
  FactoryEmpireState,
  InvestmentProductId,
  MachineKind,
} from "./types";

/* ────────────────────────── 규칙 상수 ────────────────────────── */

export const ACCOUNTING = {
  /** 일별 스냅샷 최대 보관 일수 */
  snapshotCap: 30,
  /** 동시 보유 투자 상품 최대 건수 */
  maxDeposits: 12,
  /** 가입 단위 (₩100만 / ₩500만) */
  investTiers: [1_000_000, 5_000_000] as readonly number[],
  /** MMF 연이율 (%) */
  mmfAnnualRatePct: 3.2,
  /** 채권형 연이율 (%) */
  bondAnnualRatePct: 5.4,
  /** 채권형 만기 (일) */
  bondTermDays: 7,
  daysPerYear: 365,
  /** 기업가치 = 순자산 + 최근 일이익 × 배수 */
  evProfitMultiple: 10,
  /** 거래처 신뢰도 보너스: 평균 신뢰도 50 기준 1점당 ±₩200,000 */
  trustBaseline: 50,
  trustBonusPerPoint: 200_000,
  /** 기본 부지 가치 (확장 투자금은 별도 가산) */
  baseLotValue: 10_000_000,
  /** 기계 장부가 = 취득가 × (0.5 + 0.5 × 내구도/100) */
  machineValueFloor: 0.5,
  /** 산업 인덱스 펀드 일일 수익률 — 경기 사이클 연동 + 결정적 지터 */
  stockIndex: {
    boomDailyRate: 0.0016,
    stableDailyRate: 0.0004,
    recessionDailyRate: -0.0018,
    jitterAmplitude: 0.0024,
  },
  /** 누적 이자·평가손익 상한/하한 (원금 대비 배수) — 검증·클램프 공용 */
  accruedMaxRatio: 2,
  accruedMinRatio: -1,
} as const;

export interface InvestmentProductDef {
  id: InvestmentProductId;
  name: string;
  shortName: string;
  /** 연이율 (%) — 산업 인덱스 펀드는 0 (변동) */
  annualRatePct: number;
  /** 만기 일수 (없으면 null) */
  termDays: number | null;
  rateLabel: string;
  riskLabel: "낮음" | "보통" | "높음";
  description: string;
}

export const INVESTMENT_PRODUCT_IDS: InvestmentProductId[] = ["mmf", "bond", "stock-index"];

export const INVESTMENT_PRODUCTS: InvestmentProductDef[] = [
  {
    id: "mmf",
    name: "수시 입출금 MMF",
    shortName: "MMF",
    annualRatePct: ACCOUNTING.mmfAnnualRatePct,
    termDays: null,
    rateLabel: `연 ${ACCOUNTING.mmfAnnualRatePct.toFixed(1)}% · 수시 입출금`,
    riskLabel: "낮음",
    description: "언제든 넣고 뺄 수 있는 머니마켓펀드. 매일 자정 이자가 누적되며 중도 해지 손실이 없습니다.",
  },
  {
    id: "bond",
    name: "안정 채권형",
    shortName: "채권",
    annualRatePct: ACCOUNTING.bondAnnualRatePct,
    termDays: ACCOUNTING.bondTermDays,
    rateLabel: `연 ${ACCOUNTING.bondAnnualRatePct.toFixed(1)}% · ${ACCOUNTING.bondTermDays}일 만기`,
    riskLabel: "낮음",
    description: `${ACCOUNTING.bondTermDays}일 만기 정기 투자 상품. 만기까지 보유하면 약정 이자를 받고, 중도 해지하면 원금만 반환됩니다.`,
  },
  {
    id: "stock-index",
    name: "산업 인덱스 펀드",
    shortName: "인덱스",
    annualRatePct: 0,
    termDays: null,
    rateLabel: "경기 연동 변동 수익",
    riskLabel: "높음",
    description: "경기 사이클(호황·안정·침체)에 연동해 매일 평가손익이 변동하는 주식형 펀드. 중도 환매 시 평가액으로 정산합니다.",
  },
];

export function getInvestmentProduct(id: string): InvestmentProductDef | undefined {
  return INVESTMENT_PRODUCTS.find((p) => p.id === id);
}

/* ────────────────────────── 초기값 · 마이그레이션 ────────────────────────── */

export function createInitialAccounting(): AccountingState {
  return {
    dailySnapshots: [],
    deposits: [],
    totalInvested: 0,
    totalWithdrawn: 0,
    totalInvestmentIncome: 0,
    lastCloseRevenue: 0,
    lastCloseExpenses: 0,
  };
}

/* ────────────────────────── 투자 상품 가치 · 수익률 ────────────────────────── */

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** 보유 상품 현재 평가액 = 원금 + 누적 이자·평가손익 (0 이상) */
export function getDepositCurrentValue(d: Pick<Deposit, "principal" | "accrued">): number {
  return Math.max(0, d.principal + d.accrued);
}

/** MMF·채권 일일 이자 (원) = 원금 × 연이율 ÷ 365 (반올림) */
export function getDepositDailyInterest(d: Pick<Deposit, "product" | "principal">): number {
  if (d.product === "mmf") return Math.round((d.principal * (ACCOUNTING.mmfAnnualRatePct / 100)) / ACCOUNTING.daysPerYear);
  if (d.product === "bond") return Math.round((d.principal * (ACCOUNTING.bondAnnualRatePct / 100)) / ACCOUNTING.daysPerYear);
  return 0;
}

/** 산업 인덱스 펀드 해당 일차 수익률 (경기 사이클 연동 + 결정적 지터) */
export function getStockIndexDailyRate(day: number): number {
  const info = getCycleAtDay(day);
  const base =
    info.cycle === "boom"
      ? ACCOUNTING.stockIndex.boomDailyRate
      : info.cycle === "recession"
        ? ACCOUNTING.stockIndex.recessionDailyRate
        : ACCOUNTING.stockIndex.stableDailyRate;
  const jitter = (hash01(Math.max(1, Math.floor(day)), 31, 801) - 0.5) * ACCOUNTING.stockIndex.jitterAmplitude;
  return base + jitter;
}

/** 채권형 만기 일차 (가입일 + 7일) */
export function getBondMaturityDay(openedDay: number): number {
  return openedDay + ACCOUNTING.bondTermDays;
}

/** 채권형 만기까지 남은 일수 (이미 만기면 0) */
export function getDepositMaturityLeft(d: Pick<Deposit, "maturityDay">, day: number): number | null {
  if (d.maturityDay === null) return null;
  return Math.max(0, d.maturityDay - day);
}

/* ────────────────────────── 기업가치 평가 · 대차대조표 ────────────────────────── */

const MACHINE_BASE_PRICE: Record<MachineKind, number> = {
  cutter: PLACEABLES.cutter.price,
  assembler: PLACEABLES.assembler.price,
  press: PLACEABLES.press.price,
  cnc: PLACEABLES.cnc.price,
  packager: PLACEABLES.packager.price,
};

export interface ValuationDetails {
  /** 현금 (보유 자금) */
  cash: number;
  /** 원자재 시가 = 원자재 × 오늘 시세 */
  rawValue: number;
  /** 반제품 시가 = 반제품 × (원자재 투입비 + 가공비) */
  cutPartsValue: number;
  /** 완제품 시가 = 활성 제품 재고 × 오늘 적용 출하 단가 */
  finishedValue: number;
  /** 비활성 보관 제품 시가 (productStock) */
  storedValue: number;
  /** 재고 시가 합계 */
  inventoryValue: number;
  /** 투자 상품(예금) 평가액 합계 */
  depositValue: number;
  /** 유동자산 = 현금 + 재고 시가 + 투자 상품 */
  currentAssets: number;
  /** 설비 = 기계 장부가(내구도 반영) + 설치 비품 */
  machineValue: number;
  /** 창고 장부가 (확장 투자 누적) */
  warehouseValue: number;
  /** 트럭 장부가 (보유 대수 × ₩3,500,000) */
  truckValue: number;
  /** 부지 가치 = 기본 부지 + 동·북 확장 투자금 */
  landValue: number;
  /** Phase 14: 지점 공장 장부가 = 설립비 + 업그레이드 투자 누적 (제2·3공장) */
  plantValue: number;
  /** 고정자산 = 설비 + 창고 + 트럭 + 부지 + 지점 공장 */
  fixedAssets: number;
  /** 자산 합계 = 유동자산 + 고정자산 */
  totalAssets: number;
  /** 부채 = 대출 잔액 */
  liabilities: number;
  /** 순자산(자본) = 자산 − 부채 */
  equity: number;
  /** 거래처 신뢰도 보너스 (평균 신뢰도 − 50) × ₩200,000 */
  trustBonus: number;
  /** 기업가치 산정에 쓰인 최근 일이익 (최신 스냅샷 순이익, 없으면 0) */
  latestDailyProfit: number;
  /** 기업가치 EV = 순자산 + 최근 일이익×10 + 거래처 신뢰도 보너스 */
  enterpriseValue: number;
}

/** 기업가치 산정용 최근 일이익 — 최신 일별 스냅샷의 순이익 (없으면 0) */
export function getLatestDailyProfit(s: Pick<FactoryEmpireState, "accounting">): number {
  const snaps = s.accounting.dailySnapshots;
  return snaps.length > 0 ? snaps[snaps.length - 1].netProfit : 0;
}

function getAverageTrust(s: Pick<FactoryEmpireState, "clients">): number {
  if (s.clients.length === 0) return ACCOUNTING.trustBaseline;
  return s.clients.reduce((n, c) => n + c.trust, 0) / s.clients.length;
}

/** 창고 장부가 — 현재 레벨까지 지불한 확장 투자금 합계 */
export function getWarehouseBookValue(level: number): number {
  let sum = 0;
  for (const w of WAREHOUSE_LEVELS) {
    if (w.level < level) sum += w.upgradeCost;
  }
  return sum;
}

/** 대차대조표 · 기업가치 평가 (순수) — dailyProfitOverride 는 자정 스냅샷 기록 시 당일 순이익 주입용 */
export function getValuation(s: FactoryEmpireState, dailyProfitOverride?: number): ValuationDetails {
  const prod = getActiveProduct(s);
  // Phase 13: 돌발 이벤트(원자재 공급난 ×1.20 · 관세 인하 ×0.85)가 반영된 오늘 유효 시세로 재고를 평가한다
  const matPrice = getEffectiveMaterialPrice(s);
  const rawValue = s.inventory.rawMaterial * matPrice;
  const cutPartsValue = s.inventory.cutParts * (matPrice * prod.rawPerUnit + prod.processingCost);
  const activeUnit = getEffectiveUnitPrice(s, prod.id).unitPrice;
  const finishedValue = s.inventory.finishedGoods * activeUnit;
  let storedValue = 0;
  for (const p of Object.values(PRODUCT_BY_ID)) {
    if (p.id === prod.id) continue;
    const qty = s.productStock[p.id] ?? 0;
    if (qty > 0) storedValue += qty * getEffectiveUnitPrice(s, p.id).unitPrice;
  }
  const inventoryValue = rawValue + cutPartsValue + finishedValue + storedValue;
  let depositValue = 0;
  for (const d of s.accounting.deposits) depositValue += getDepositCurrentValue(d);
  const currentAssets = s.company.cash + inventoryValue + depositValue;

  let machineValue = 0;
  const builtByMachine = new Map<string, number>();
  for (const b of s.built) {
    if (b.machineId) builtByMachine.set(b.machineId, b.purchasePrice);
    else machineValue += b.purchasePrice;
  }
  for (const m of s.machines) {
    const base = builtByMachine.get(m.id) ?? MACHINE_BASE_PRICE[m.kind] ?? 0;
    const factor = ACCOUNTING.machineValueFloor + (1 - ACCOUNTING.machineValueFloor) * (clamp(m.durability, 0, 100) / 100);
    machineValue += Math.round(base * factor);
  }
  const warehouseValue = getWarehouseBookValue(s.logistics.warehouseLevel);
  const truckValue = s.logistics.truckCount * LOGISTICS.truck.price;
  const landValue =
    ACCOUNTING.baseLotValue + (s.expansion.east ? EXPANSIONS.east.cost : 0) + (s.expansion.north ? EXPANSIONS.north.cost : 0);
  // Phase 14: 지점 공장 장부가 (설립비 + 업그레이드 투자 누적) — 설립비·업그레이드비는 capital 로 계상되어
  // 현금 감소만큼 자산이 늘어나므로 순자산·EV가 그대로 보존된다.
  let plantValue = 0;
  for (const p of s.group.plants) {
    const def = PLANT_BY_ID[p.id];
    if (!def) continue;
    plantValue += def.establishCost;
    for (let lv = 1; lv < p.level; lv++) plantValue += def.upgradeCosts[lv - 1];
  }
  const fixedAssets = machineValue + warehouseValue + truckValue + landValue + plantValue;
  const totalAssets = currentAssets + fixedAssets;
  const liabilities = s.finance.loanBalance;
  const equity = totalAssets - liabilities;
  const trustBonus = Math.round((getAverageTrust(s) - ACCOUNTING.trustBaseline) * ACCOUNTING.trustBonusPerPoint);
  const latestDailyProfit = dailyProfitOverride ?? getLatestDailyProfit(s);
  const enterpriseValue = equity + latestDailyProfit * ACCOUNTING.evProfitMultiple + trustBonus;
  return {
    cash: s.company.cash,
    rawValue,
    cutPartsValue,
    finishedValue,
    storedValue,
    inventoryValue,
    depositValue,
    currentAssets,
    machineValue,
    warehouseValue,
    truckValue,
    landValue,
    plantValue,
    fixedAssets,
    totalAssets,
    liabilities,
    equity,
    trustBonus,
    latestDailyProfit,
    enterpriseValue,
  };
}

export interface FinancialRatios {
  /** 순이익률 (%) = 누적 순이익 ÷ 누적 매출 × 100 */
  netProfitMarginPct: number;
  /** 부채비율 (%) = 부채 ÷ 순자산 × 100 — 자본잠식(순자산 ≤ 0)이면 null */
  debtRatioPct: number | null;
  /** ROE (%) = 누적 순이익 ÷ 순자산 × 100 — 자본잠식이면 null */
  roePct: number | null;
  /** ROA (%) = 누적 순이익 ÷ 총자산 × 100 — 총자산 ≤ 0 이면 null */
  roaPct: number | null;
}

/** 재무 비율 (순수) */
export function getFinancialRatios(s: FactoryEmpireState, valuation?: ValuationDetails): FinancialRatios {
  const v = valuation ?? getValuation(s);
  const profit = s.company.totalRevenue - s.company.totalExpenses;
  const revenue = s.company.totalRevenue;
  return {
    netProfitMarginPct: revenue > 0 ? round1((profit / revenue) * 100) : 0,
    debtRatioPct: v.equity > 0 ? round1((v.liabilities / v.equity) * 100) : null,
    roePct: v.equity > 0 ? round1((profit / v.equity) * 100) : null,
    roaPct: v.totalAssets > 0 ? round1((profit / v.totalAssets) * 100) : null,
  };
}

/* ────────────────────────── 투자 조작 ────────────────────────── */

export interface AccountingOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  amount?: number;
}

function nextDepositId(deposits: Deposit[]): string {
  let max = 0;
  for (const d of deposits) {
    const m = /^dep-(\d+)$/.exec(d.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `dep-${max + 1}`;
}

/** 투자 상품 가입 — 현금 차감(비용 아님) · totalInvested 증가 · 보유 상품 추가 */
export function investDeposit(state: FactoryEmpireState, productId: InvestmentProductId, amount: number): AccountingOpResult {
  const def = getInvestmentProduct(productId);
  if (!def) return { ok: false, reason: "알 수 없는 투자 상품입니다", state };
  if (!Number.isFinite(amount) || !ACCOUNTING.investTiers.includes(amount)) {
    return { ok: false, reason: "가입 금액은 ₩1,000,000 또는 ₩5,000,000만 가능합니다", state };
  }
  const acc = state.accounting;
  if (acc.deposits.length >= ACCOUNTING.maxDeposits) {
    return { ok: false, reason: `보유 투자 상품이 최대 ${ACCOUNTING.maxDeposits}건입니다`, state };
  }
  if (state.company.cash < amount) {
    return {
      ok: false,
      reason: `자금이 부족합니다 (가입 금액 ${formatWon(amount)} · 보유 ${formatWon(state.company.cash)})`,
      state,
    };
  }
  const draft = cloneState(state);
  const da = draft.accounting;
  const id = nextDepositId(da.deposits);
  const maturityDay = def.id === "bond" ? getBondMaturityDay(draft.clock.day) : null;
  da.deposits.push({
    id,
    product: def.id,
    principal: amount,
    openedDay: draft.clock.day,
    openedTick: draft.clock.elapsedTicks,
    maturityDay,
    accrued: 0,
  });
  da.totalInvested += amount;
  draft.company.cash -= amount;
  const msg = `투자 상품 가입 — ${def.name} ${formatWon(amount)} (${def.rateLabel}${maturityDay !== null ? ` · 만기 ${maturityDay}일차` : ""})`;
  appendLog(draft, "finance", msg, -amount);
  return { ok: true, state: draft, message: msg, amount };
}

/** 투자 상품 해지 — MMF·인덱스는 평가액, 채권형 중도 해지는 원금만 반환 */
export function withdrawDeposit(state: FactoryEmpireState, depositId: string): AccountingOpResult {
  const d = state.accounting.deposits.find((x) => x.id === depositId);
  if (!d) return { ok: false, reason: "해지할 투자 상품을 찾을 수 없습니다", state };
  const def = getInvestmentProduct(d.product);
  let payout: number;
  let realized: number;
  let note = "";
  if (d.product === "bond") {
    // 만기 전 해지 — 약정 이자 미지급, 원금만 반환
    payout = d.principal;
    realized = 0;
    note = " · 중도 해지로 이자 미지급";
  } else {
    payout = getDepositCurrentValue(d);
    realized = payout - d.principal;
    if (d.product === "stock-index") note = ` · 평가${realized >= 0 ? "이익" : "손실"} ${formatWon(Math.abs(realized))}`;
    else note = ` · 이자 ${formatWon(Math.max(0, realized))}`;
  }
  const draft = cloneState(state);
  const da = draft.accounting;
  draft.company.cash += payout;
  da.totalWithdrawn += payout;
  da.totalInvestmentIncome += realized;
  da.deposits = da.deposits.filter((x) => x.id !== depositId);
  const msg = `투자 상품 해지 — ${def?.name ?? d.product} ${formatWon(payout)} 입금 (원금 ${formatWon(d.principal)}${note})`;
  appendLog(draft, "finance", msg, payout);
  return { ok: true, state: draft, message: msg, amount: payout };
}

/** 재무 · 투자 조작 디스패처 */
export function applyAccountingOp(state: FactoryEmpireState, op: AccountingOp): AccountingOpResult {
  if (op.type === "invest") return investDeposit(state, op.product, op.amount);
  if (op.type === "withdraw") return withdrawDeposit(state, op.depositId);
  return { ok: false, reason: "알 수 없는 재무 조작입니다", state };
}

/* ────────────────────────── 자정 정산 ────────────────────────── */

/**
 * 자정 재무 정산 (일차 증가 · 임대료/유지비/급여/트럭/이자/세금/계약 정산 뒤 호출):
 *  1) 보유 투자 상품 일일 이자·평가손익 반영 (MMF·채권 이자 누적, 인덱스 펀드 경기 연동 평가)
 *  2) 채권형 만기 도래 → 원금 + 이자 자동 상환 (현금 입금 · totalWithdrawn/totalInvestmentIncome 갱신)
 *  3) 일별 스냅샷 기록 (마감 일차 = clock.day − 1 · 일 증분 매출/비용 · 기말 현금/부채/기업가치)
 */
export function tickAccountingDay(s: FactoryEmpireState): DailySnapshot {
  const closingDay = s.clock.day - 1;
  const acc = s.accounting;
  let dailyIncome = 0;
  const maturedIds: string[] = [];

  for (const d of acc.deposits) {
    if (d.product === "stock-index") {
      const rate = getStockIndexDailyRate(closingDay);
      const base = d.principal + d.accrued;
      const pnl = Math.round(base * rate);
      const next = clamp(d.accrued + pnl, d.principal * ACCOUNTING.accruedMinRatio, d.principal * ACCOUNTING.accruedMaxRatio);
      dailyIncome += next - d.accrued;
      d.accrued = next;
      continue;
    }
    // 채권형: 만기 도래 시 원금 + 누적 이자 자동 상환
    if (d.product === "bond" && d.maturityDay !== null && closingDay >= d.maturityDay) {
      const payout = d.principal + d.accrued;
      s.company.cash += payout;
      acc.totalWithdrawn += payout;
      acc.totalInvestmentIncome += d.accrued;
      maturedIds.push(d.id);
      appendLog(
        s,
        "finance",
        `채권형 만기 상환 — ${formatWon(d.principal)} + 이자 ${formatWon(d.accrued)} = ${formatWon(payout)} 입금 (${closingDay}일차 만기)`,
        payout,
      );
      continue;
    }
    // MMF·채권 일일 이자 누적
    const interest = getDepositDailyInterest(d);
    if (interest > 0) {
      const next = clamp(d.accrued + interest, 0, d.principal * ACCOUNTING.accruedMaxRatio);
      dailyIncome += next - d.accrued;
      d.accrued = next;
    }
  }
  if (maturedIds.length > 0) {
    acc.deposits = acc.deposits.filter((d) => !maturedIds.includes(d.id));
  }
  if (dailyIncome !== 0) {
    appendLog(
      s,
      "finance",
      `투자 일일 정산 — 이자·평가손익 ${formatSignedWon(dailyIncome)} (운용 상품 ${acc.deposits.length}건 · ${closingDay}일차 마감)`,
      dailyIncome,
    );
  }

  // 일별 스냅샷 (일 증분 매출/비용 · 기말 현금/부채/기업가치)
  const revenueDelta = s.company.totalRevenue - acc.lastCloseRevenue;
  const expenseDelta = s.company.totalExpenses - acc.lastCloseExpenses;
  const netProfit = revenueDelta - expenseDelta;
  const valuation = getValuation(s, netProfit);
  const snapshot: DailySnapshot = {
    day: closingDay,
    revenue: revenueDelta,
    expenses: expenseDelta,
    netProfit,
    cash: s.company.cash,
    loanBalance: s.finance.loanBalance,
    enterpriseValue: valuation.enterpriseValue,
  };
  acc.dailySnapshots = [...acc.dailySnapshots, snapshot].slice(-ACCOUNTING.snapshotCap);
  acc.lastCloseRevenue = s.company.totalRevenue;
  acc.lastCloseExpenses = s.company.totalExpenses;
  return snapshot;
}

/* ────────────────────────── 요약 (UI · AI 보고용) ────────────────────────── */

export interface DepositView extends Deposit {
  productName: string;
  productShort: string;
  currentValue: number;
  /** 평가손익 (누적 이자·평가손익) */
  unrealized: number;
  /** 채권형 만기까지 남은 일수 (없으면 null) */
  maturityLeftDays: number | null;
}

export interface AccountingSummary {
  valuation: ValuationDetails;
  ratios: FinancialRatios;
  snapshots: DailySnapshot[];
  deposits: DepositView[];
  totalInvested: number;
  totalWithdrawn: number;
  totalInvestmentIncome: number;
  /** 보유 상품 누적 평가손익 (미실현) */
  unrealizedIncome: number;
  /** 보유 상품 평가액 합계 */
  depositValue: number;
  /** 보유 상품 원금 합계 */
  depositPrincipal: number;
  /** MMF·채권 예상 일일 이자 합계 (인덱스 펀드 제외) */
  estimatedDailyInterest: number;
  maxDeposits: number;
  /** 현금 불변식: cash = 초기 + 매출 − 비용 + 대출 − 상환 − 순투자 */
  cashBalanced: boolean;
}

export function getAccountingSummary(s: FactoryEmpireState): AccountingSummary {
  const valuation = getValuation(s);
  const ratios = getFinancialRatios(s, valuation);
  const deposits: DepositView[] = s.accounting.deposits.map((d) => {
    const def = getInvestmentProduct(d.product);
    return {
      ...d,
      productName: def?.name ?? d.product,
      productShort: def?.shortName ?? d.product,
      currentValue: getDepositCurrentValue(d),
      unrealized: d.accrued,
      maturityLeftDays: getDepositMaturityLeft(d, s.clock.day),
    };
  });
  const depositValue = valuation.depositValue;
  const depositPrincipal = deposits.reduce((n, d) => n + d.principal, 0);
  const unrealizedIncome = deposits.reduce((n, d) => n + d.accrued, 0);
  const estimatedDailyInterest = deposits.reduce((n, d) => n + getDepositDailyInterest(d), 0);
  const investNet = s.accounting.totalInvested - s.accounting.totalWithdrawn;
  const expectedCash =
    INITIAL_CASH +
    s.company.totalRevenue -
    s.company.totalExpenses +
    s.finance.totalBorrowed -
    s.finance.totalRepaid -
    investNet;
  return {
    valuation,
    ratios,
    snapshots: s.accounting.dailySnapshots.slice(),
    deposits,
    totalInvested: s.accounting.totalInvested,
    totalWithdrawn: s.accounting.totalWithdrawn,
    totalInvestmentIncome: s.accounting.totalInvestmentIncome,
    unrealizedIncome,
    depositValue,
    depositPrincipal,
    estimatedDailyInterest,
    maxDeposits: ACCOUNTING.maxDeposits,
    cashBalanced: Math.abs(expectedCash - s.company.cash) < 1e-6,
  };
}
