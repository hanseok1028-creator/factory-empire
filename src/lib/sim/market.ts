/**
 * FACTORY EMPIRE — Phase 13: 시장 · 경쟁기업 · 돌발 이벤트 (순수 결정적 모듈)
 *
 *  - 경쟁기업 3곳(대성정밀 · 서진테크 · 미래산업)과 한빛정밀의 시장 점유율을
 *    자정마다 결정적으로 재계산한다 (한빛정밀 기업가치 · 품질등급 · 완료 계약 · 완료 기술 수
 *    vs 경쟁사 성장률). 점유율은 0.1% 단위 최대잉여법 배분으로 합계가 정확히 100.0 이 된다.
 *  - 돌발 시장 이벤트(긍정 3 · 위기 3)가 결정적 시드로 하루 최대 1건 발생해 1~2일 지속된다.
 *      special_orders   특수 수주 붐          수요 배율 ×1.18
 *      gov_subsidy      정부 제조 보조금      즉시 지원금 ₩1,500,000 (totalRevenue 에 계상)
 *      tariff_cut       원자재 수입 관세 인하  원자재 시세 ×0.85
 *      material_shortage 원자재 공급난        원자재 시세 ×1.20
 *      power_peak       전력 피크 요금        전력·유지비 ×1.25
 *      rival_dumping    경쟁사 덤핑 공세      수요 배율 ×0.88
 *  - 위기 대응 조치(원자재 비축 할인 구매 · 긴급 절감 모드 · 대응 보류)는 marketActions.ts.
 *  - 이 모듈은 economy/accounting/engine 을 import 하지 않는다 (단방향 의존).
 *    기업가치(EV)는 호출자(engine · initialState · saveManager)가 인자로 넘긴다.
 */
import { formatWon } from "./format";
import { hash01 } from "./machines";
import { appendLog } from "./stateUtils";
import type {
  ActiveMarketEvent,
  CompetitorState,
  CompetitorStyle,
  FactoryEmpireState,
  MarketEventId,
  MarketEventKind,
  MarketEventLogEntry,
  MarketEventResponse,
  MarketState,
  QualityGrade,
  Tone,
} from "./types";

/* ────────────────────────── 규칙 상수 ────────────────────────── */

export const MARKET_ENGINE = {
  /** 한빛정밀 점유율 점수 = base + sqrt(EV/100만) × evWeight + 품질 보너스 + 완료 계약×contractWeight + 기술×techWeight */
  playerBaseScore: 20,
  evDivisor: 1_000_000,
  evWeight: 12,
  qualityBonus: { S: 30, A: 0, B: -22 } as Record<QualityGrade, number>,
  contractWeight: 2.5,
  techWeight: 4,
  /** 첫 돌발 이벤트가 발생할 수 있는 최소 일차 */
  firstEventDay: 3,
  /** 첫 이벤트가 아직 없으면 이 일차에 반드시 발생 */
  firstEventForceDay: 5,
  /** 직전 이벤트 종료 후 최소 휴식 일수 */
  minGapDays: 2,
  /** 평소 날마다 돌발 이벤트가 발생할 확률 (결정적 시드) */
  spawnChance: 0.45,
  /** 이벤트 최대 지속 일수 (1~2일) */
  maxDurationDays: 2,
  /** 이력 최대 보관 건수 */
  maxHistory: 10,
  /** 정부 제조 보조금 (원) */
  subsidy: 1_500_000,
  /** 원자재 비축 할인 구매 수량 */
  stockpileQty: 100,
  /** 비축 할인율 (오늘 유효 시세의 85%) */
  stockpileDiscount: 0.85,
  /** 긴급 절감 모드 재편성 비용 (원) */
  austerityCost: 150_000,
  /** 긴급 절감 모드 추가 절감 배율 (전력·관리·유지비 ×0.80) */
  austerityMult: 0.8,
  /** 한빛정밀 기준 가격 지수 */
  playerPriceIndex: 100,
  /** 경쟁사 가격 지수 범위 · 일별 지터 폭 */
  priceIndexMin: 70,
  priceIndexMax: 140,
  priceJitter: 6,
  qualityJitter: 6,
  /** 이력·상태 검증용 점유율 단위 (0.1%) */
  shareUnits: 1000,
} as const;

/** 점유율 배분·검증 공용 결정적 시드 */
export const MARKET_SEEDS = {
  spawn: 1330,
  roll: 1331,
  duration: 1332,
  priceJitter: 1333,
  qualityJitter: 1334,
} as const;

export const PLAYER_MARKET_ID = "hanbit" as const;
export const PLAYER_MARKET_NAME = "한빛정밀";

/* ────────────────────────── 경쟁기업 카탈로그 ────────────────────────── */

export interface CompetitorDef {
  id: string;
  name: string;
  style: CompetitorStyle;
  styleLabel: string;
  description: string;
  /** 1일차 기준 점수 */
  baseScore: number;
  /** 하루 성장률 (복리) */
  growthRate: number;
  basePriceIndex: number;
  baseQuality: number;
}

export const COMPETITOR_DEFS: CompetitorDef[] = [
  {
    id: "daesung",
    name: "대성정밀",
    style: "price",
    styleLabel: "가격 공세형",
    description: "저가 물량 공세로 점유율을 밀어붙이는 대형 정밀부품 업체. 가격 지수는 낮지만 품질 점수는 평범합니다.",
    baseScore: 120,
    growthRate: 0.004,
    basePriceIndex: 88,
    baseQuality: 68,
  },
  {
    id: "seojin",
    name: "서진테크",
    style: "premium",
    styleLabel: "고품질 프리미엄형",
    description: "높은 품질과 브랜드로 고단가 시장을 지키는 업체. 성장은 완만하지만 품질 점수가 가장 높습니다.",
    baseScore: 115,
    growthRate: 0.003,
    basePriceIndex: 118,
    baseQuality: 92,
  },
  {
    id: "mirae",
    name: "미래산업",
    style: "tech",
    styleLabel: "기술 혁신형",
    description: "자동화·신소재 기술 투자로 빠르게 성장하는 업체. 성장률이 가장 높습니다.",
    baseScore: 110,
    growthRate: 0.005,
    basePriceIndex: 104,
    baseQuality: 82,
  },
];

export const COMPETITOR_BY_ID: Record<string, CompetitorDef> = COMPETITOR_DEFS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<string, CompetitorDef>,
);

/* ────────────────────────── 돌발 이벤트 카탈로그 ────────────────────────── */

export interface MarketEventDef {
  id: MarketEventId;
  name: string;
  kind: MarketEventKind;
  /** 완제품 수요 배율 (1 = 변화 없음) */
  demandMult: number;
  /** 원자재 시세 배율 (1 = 변화 없음) */
  materialMult: number;
  /** 전력·관리·유지비 배율 (1 = 변화 없음) */
  costMult: number;
  /** 즉시 현금 유입 (원) */
  subsidy: number;
  /** 효과 한 줄 요약 */
  effectText: string;
  description: string;
  /** 이 이벤트에 고를 수 있는 대응 조치 */
  responses: MarketEventResponse[];
}

export const MARKET_EVENT_IDS: MarketEventId[] = [
  "special_orders",
  "gov_subsidy",
  "tariff_cut",
  "material_shortage",
  "power_peak",
  "rival_dumping",
];

export const MARKET_EVENTS: MarketEventDef[] = [
  {
    id: "special_orders",
    name: "특수 수주 붐",
    kind: "positive",
    demandMult: 1.18,
    materialMult: 1,
    costMult: 1,
    subsidy: 0,
    effectText: "완제품 수요 배율 ×1.18",
    description: "분기말 특수 수주가 몰려 완제품 출하 단가가 오릅니다. 생산·출하를 최대로 돌릴 기회입니다.",
    responses: [],
  },
  {
    id: "gov_subsidy",
    name: "정부 제조 보조금",
    kind: "positive",
    demandMult: 1,
    materialMult: 1,
    costMult: 1,
    subsidy: MARKET_ENGINE.subsidy,
    effectText: "즉시 지원금 ₩1,500,000 입금",
    description: "정부 제조업 지원 정책으로 보조금이 즉시 입금됩니다(매출로 계상). 설비·기술 투자에 활용하세요.",
    responses: [],
  },
  {
    id: "tariff_cut",
    name: "원자재 수입 관세 인하",
    kind: "positive",
    demandMult: 1,
    materialMult: 0.85,
    costMult: 1,
    subsidy: 0,
    effectText: "원자재 시세 ×0.85",
    description: "수입 관세 인하로 원자재 시세가 15% 내려갑니다. 싼값에 비축해 둘 좋은 기회입니다.",
    responses: ["stockpile"],
  },
  {
    id: "material_shortage",
    name: "원자재 공급난",
    kind: "crisis",
    demandMult: 1,
    materialMult: 1.2,
    costMult: 1,
    subsidy: 0,
    effectText: "원자재 시세 ×1.20",
    description: "공급망 병목으로 원자재 시세가 20% 치솟습니다. 할인 비축 또는 긴급 절감으로 대응하세요.",
    responses: ["stockpile", "austerity", "hold"],
  },
  {
    id: "power_peak",
    name: "전력 피크 요금",
    kind: "crisis",
    demandMult: 1,
    materialMult: 1,
    costMult: 1.25,
    subsidy: 0,
    effectText: "전력·관리·유지비 ×1.25",
    description: "하계 전력 수요 급증으로 전력·관리·유지비가 25% 오릅니다. 긴급 절감 모드로 버틸 수 있습니다.",
    responses: ["austerity", "hold"],
  },
  {
    id: "rival_dumping",
    name: "경쟁사 덤핑 공세",
    kind: "crisis",
    demandMult: 0.88,
    materialMult: 1,
    costMult: 1,
    subsidy: 0,
    effectText: "완제품 수요 배율 ×0.88 · 대성정밀 가격 지수 −8",
    description: "대성정밀이 저가 덤핑으로 시장을 흔들어 완제품 수요가 12% 줄어듭니다. 원가를 낮춰 맞서세요.",
    responses: ["austerity", "hold"],
  },
];

export const MARKET_EVENT_BY_ID: Record<MarketEventId, MarketEventDef> = MARKET_EVENTS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<MarketEventId, MarketEventDef>,
);

export function isMarketEventId(v: unknown): v is MarketEventId {
  return typeof v === "string" && (MARKET_EVENT_IDS as string[]).includes(v);
}

/** 위기 대응 조치 라벨·설명 */
export const MARKET_RESPONSES: Record<MarketEventResponse, { label: string; shortLabel: string; description: string }> = {
  stockpile: {
    label: "원자재 비축 할인 구매",
    shortLabel: "비축",
    description: "원자재 100개를 오늘 유효 시세의 85%로 즉시 비축합니다.",
  },
  austerity: {
    label: "긴급 절감 모드",
    shortLabel: "절감",
    description: "재편성 비용을 들여 이벤트 기간 전력·관리·유지비를 ×0.80 더 줄입니다.",
  },
  hold: {
    label: "대응 보류",
    shortLabel: "보류",
    description: "별도 조치 없이 이벤트가 끝날 때까지 기다립니다.",
  },
};

export const MARKET_RESPONSE_IDS: MarketEventResponse[] = ["stockpile", "austerity", "hold"];

export function isMarketResponse(v: unknown): v is MarketEventResponse {
  return typeof v === "string" && (MARKET_RESPONSE_IDS as string[]).includes(v);
}

export function eventKindLabel(kind: MarketEventKind): string {
  return kind === "crisis" ? "위기" : "긍정";
}

export function eventKindTone(kind: MarketEventKind): Tone {
  return kind === "crisis" ? "bad" : "good";
}

/* ────────────────────────── 초기값 ────────────────────────── */

export function createInitialMarket(): MarketState {
  return {
    competitors: COMPETITOR_DEFS.map((def) => ({
      id: def.id,
      name: def.name,
      style: def.style,
      share: 0,
      priceIndex: def.basePriceIndex,
      qualityScore: def.baseQuality,
      growthDelta: 0,
    })),
    playerShare: 0,
    activeEvent: null,
    eventHistory: [],
    totalSubsidy: 0,
    nextEventSeq: 1,
    lastEventDay: 0,
  };
}

/* ────────────────────────── 돌발 이벤트 효과 (실시간 조회) ────────────────────────── */

/** 현재 활성 돌발 이벤트 정의 (없으면 null) */
export function getActiveMarketEventDef(s: Pick<FactoryEmpireState, "market">): MarketEventDef | null {
  const ev = s.market.activeEvent;
  if (!ev) return null;
  return MARKET_EVENT_BY_ID[ev.id] ?? null;
}

/** 활성 이벤트의 원자재 시세 배율 (없으면 1) */
export function getEventMaterialMult(s: Pick<FactoryEmpireState, "market">): number {
  return getActiveMarketEventDef(s)?.materialMult ?? 1;
}

/** 활성 이벤트의 수요 배율 (없으면 1) */
export function getEventDemandMult(s: Pick<FactoryEmpireState, "market">): number {
  return getActiveMarketEventDef(s)?.demandMult ?? 1;
}

/** 활성 이벤트의 전력·관리·유지비 배율 — 긴급 절감 모드 선택 시 ×0.80 추가 (없으면 1) */
export function getMarketCostMult(s: Pick<FactoryEmpireState, "market">): number {
  const ev = s.market.activeEvent;
  if (!ev) return 1;
  const def = MARKET_EVENT_BY_ID[ev.id];
  if (!def) return 1;
  let mult = def.costMult;
  if (ev.response === "austerity") mult *= MARKET_ENGINE.austerityMult;
  return mult;
}

/** 오늘 실제 적용되는 원자재 시세 (원/개) — 기본 시세 × 이벤트 배율, 10원 단위 반올림 */
export function getEffectiveMaterialPrice(s: Pick<FactoryEmpireState, "economy" | "market">): number {
  const mult = getEventMaterialMult(s);
  if (mult === 1) return s.economy.materialPrice;
  return Math.round((s.economy.materialPrice * mult) / 10) * 10;
}

/** 오늘 실제 적용되는 완제품 수요 배율 — 기본 수요 × 이벤트 배율, 소수 3자리 */
export function getEffectiveDemandMultiplier(s: Pick<FactoryEmpireState, "economy" | "market">): number {
  const mult = getEventDemandMult(s);
  if (mult === 1) return s.economy.demandMultiplier;
  return Math.round(s.economy.demandMultiplier * mult * 1000) / 1000;
}

/* ────────────────────────── 결정적 발생 규칙 ────────────────────────── */

/** 해당 일차에 돌발 이벤트가 발생하는지 (직전 이벤트 종료 일차 기준 · 결정적) */
export function shouldSpawnMarketEvent(day: number, lastEventDay: number): boolean {
  const d = Math.floor(day);
  if (d < MARKET_ENGINE.firstEventDay) return false;
  if (d - lastEventDay < MARKET_ENGINE.minGapDays) return false;
  if (lastEventDay === 0 && d >= MARKET_ENGINE.firstEventForceDay) return true;
  return hash01(d, 40, MARKET_SEEDS.spawn) < MARKET_ENGINE.spawnChance;
}

/** 해당 일차에 발생할 이벤트 종류 (결정적) */
export function rollMarketEventId(day: number): MarketEventId {
  const d = Math.max(1, Math.floor(day));
  const r = hash01(d, 41, MARKET_SEEDS.roll);
  const idx = Math.min(MARKET_EVENT_IDS.length - 1, Math.floor(r * MARKET_EVENT_IDS.length));
  return MARKET_EVENT_IDS[idx];
}

/** 해당 일차 이벤트의 지속 일수 (1~2일 · 결정적) */
export function rollMarketEventDuration(day: number): number {
  const d = Math.max(1, Math.floor(day));
  return hash01(d, 42, MARKET_SEEDS.duration) < 0.5 ? 1 : MARKET_ENGINE.maxDurationDays;
}

/* ────────────────────────── 경쟁사 · 점유율 ────────────────────────── */

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** 경쟁사 점수 (일차에 따라 복리 성장) */
export function getCompetitorScore(def: CompetitorDef, day: number): number {
  const d = Math.max(1, Math.floor(day));
  return def.baseScore * Math.pow(1 + def.growthRate, d - 1);
}

/** 한빛정밀 시장 점수 — 기업가치 · 품질등급 · 완료 계약 · 완료 기술 수 반영 */
export function getPlayerMarketScore(
  s: Pick<FactoryEmpireState, "economy" | "clients" | "research">,
  enterpriseValue: number,
): number {
  const ev = Math.max(0, enterpriseValue);
  const evScore = Math.sqrt(ev / MARKET_ENGINE.evDivisor) * MARKET_ENGINE.evWeight;
  const qBonus = MARKET_ENGINE.qualityBonus[s.economy.qualityGrade] ?? 0;
  const completed = s.clients.reduce((n, c) => n + c.completedContracts, 0);
  const techs = s.research.unlockedTechs.length;
  return Math.max(1, MARKET_ENGINE.playerBaseScore + evScore + qBonus + completed * MARKET_ENGINE.contractWeight + techs * MARKET_ENGINE.techWeight);
}

/**
 * 0.1%(1000단위) 최대잉여법 배분 — 반올림 오차를 큰 소수부 순으로 흡수해
 * 합계가 정확히 100.0 이 되도록 하는 순수 함수. 동점은 입력 순서 우선.
 */
export function distributeShares(scores: { id: string; score: number }[]): Record<string, number> {
  const total = scores.reduce((n, x) => n + Math.max(0, x.score), 0);
  const units = MARKET_ENGINE.shareUnits;
  const out: Record<string, number> = {};
  if (!(total > 0)) {
    for (const sc of scores) out[sc.id] = 0;
    return out;
  }
  const exact = scores.map((x) => (Math.max(0, x.score) / total) * units);
  const floors = exact.map((v) => Math.floor(v + 1e-9));
  let remaining = units - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < order.length && remaining > 0; k++) {
    floors[order[k].i] += 1;
    remaining -= 1;
  }
  scores.forEach((sc, i) => {
    out[sc.id] = floors[i] / 10;
  });
  return out;
}

/** 경쟁사 가격 지수 — 스타일 기준값 + 일별 결정적 지터 (덤핑 공세 중 대성정밀 −8) */
export function getCompetitorPriceIndex(def: CompetitorDef, day: number, activeEventId: MarketEventId | null): number {
  const d = Math.max(1, Math.floor(day));
  const jitter = (hash01(d, 44, MARKET_SEEDS.priceJitter) - 0.5) * MARKET_ENGINE.priceJitter;
  let v = def.basePriceIndex + jitter;
  if (activeEventId === "rival_dumping" && def.id === "daesung") v -= 8;
  return round1(clamp(v, MARKET_ENGINE.priceIndexMin, MARKET_ENGINE.priceIndexMax));
}

/** 경쟁사 품질 점수 — 기준값 + 일별 결정적 지터 */
export function getCompetitorQualityScore(def: CompetitorDef, day: number): number {
  const d = Math.max(1, Math.floor(day));
  const jitter = (hash01(d, 45, MARKET_SEEDS.qualityJitter) - 0.5) * MARKET_ENGINE.qualityJitter;
  return round1(clamp(def.baseQuality + jitter, 0, 100));
}

/**
 * 자정 시장 점유율 재계산 (draft 내부 변이).
 *  - 한빛정밀 점수(기업가치·품질·완료 계약·기술)와 경쟁사 점수(성장률)를 비교해 점유율을 배분.
 *  - 합계 = 정확히 100.0 (0.1% 단위).
 *  - recordDelta=true 이면 경쟁사 growthDelta = 새 점유율 − 직전 점유율.
 */
export function recalcMarketShares(s: FactoryEmpireState, enterpriseValue: number, recordDelta = true): void {
  const m = s.market;
  const day = Math.max(1, Math.floor(s.clock.day));
  const playerScore = getPlayerMarketScore(s, enterpriseValue);
  const scores = [
    { id: PLAYER_MARKET_ID, score: playerScore },
    ...COMPETITOR_DEFS.map((def) => ({ id: def.id, score: getCompetitorScore(def, day) })),
  ];
  const shares = distributeShares(scores);
  m.playerShare = shares[PLAYER_MARKET_ID] ?? 0;
  for (const c of m.competitors) {
    const def = COMPETITOR_BY_ID[c.id];
    const prev = c.share;
    const next = shares[c.id] ?? 0;
    c.share = next;
    c.growthDelta = recordDelta && prev > 0 ? round1(next - prev) : 0;
    if (def) {
      c.priceIndex = getCompetitorPriceIndex(def, day, m.activeEvent?.id ?? null);
      c.qualityScore = getCompetitorQualityScore(def, day);
    }
  }
}

/** 점유율 합계(0.1% 단위 정수) — 검증·표시 공용 */
export function marketShareUnitsSum(s: Pick<FactoryEmpireState, "market">): number {
  let units = Math.round(s.market.playerShare * 10);
  for (const c of s.market.competitors) units += Math.round(c.share * 10);
  return units;
}

/* ────────────────────────── 돌발 이벤트 — 자정 처리 ────────────────────────── */

/**
 * 돌발 이벤트 1건을 결정적으로 발생시킨다 (자정 틱 · 테스트 공용).
 *  - activeEvent 설정 · 이력 추가(최신이 앞, 최대 10건) · lastEventDay = endDay · nextEventSeq +1
 *  - 정부 제조 보조금은 즉시 현금 입금 + totalRevenue(영업외수익)에 계상 → 현금 불변식 유지
 */
export function spawnMarketEvent(s: FactoryEmpireState, day: number, id: MarketEventId, duration: number): void {
  const m = s.market;
  const def = MARKET_EVENT_BY_ID[id];
  const dur = Math.min(MARKET_ENGINE.maxDurationDays, Math.max(1, Math.floor(duration)));
  const endDay = day + dur - 1;
  const seq = m.nextEventSeq;
  m.nextEventSeq += 1;
  m.lastEventDay = endDay;
  m.activeEvent = { id, startDay: day, endDay, response: null, seq };

  const entry: MarketEventLogEntry = {
    id: `evt-${seq}`,
    eventId: id,
    name: def.name,
    kind: def.kind,
    startDay: day,
    endDay,
    response: null,
    effectSummary: def.effectText,
    ...(def.subsidy > 0 ? { amount: def.subsidy } : {}),
  };
  m.eventHistory = [entry, ...m.eventHistory].slice(0, MARKET_ENGINE.maxHistory);

  if (def.subsidy > 0) {
    // 정부 보조금 — 현금 유입을 totalRevenue(영업외수익)에 정직하게 계상해 현금 불변식 유지
    s.company.cash += def.subsidy;
    s.company.totalRevenue += def.subsidy;
    m.totalSubsidy += def.subsidy;
    appendLog(
      s,
      "market",
      `돌발 이벤트 — ${def.name}: 정부 제조 보조금 ${formatWon(def.subsidy)} 입금 (${day}~${endDay}일차 · 매출로 계상 · ${def.effectText})`,
      def.subsidy,
    );
  } else if (def.kind === "crisis") {
    appendLog(
      s,
      "market",
      `⚠ 돌발 이벤트 — ${def.name}: ${def.effectText} (${day}~${endDay}일차 · 시장·경기 탭에서 대응 조치 가능)`,
    );
  } else {
    appendLog(s, "market", `돌발 이벤트 — ${def.name}: ${def.effectText} (${day}~${endDay}일차)`);
  }
}

/**
 * 자정(일차 증가)마다 호출: ① 만료 이벤트 해제 ② 새 이벤트 결정적 발생(+보조금 즉시 입금)
 * ③ 시장 점유율 재계산. enterpriseValue 는 호출자가 계산해 넘긴다(accounting 비의존).
 */
export function tickMarketDay(s: FactoryEmpireState, enterpriseValue: number): void {
  const m = s.market;
  const day = s.clock.day;

  // ① 만료 — 종료 일차까지 효과 적용, 다음 자정에 해제
  if (m.activeEvent && day > m.activeEvent.endDay) {
    const def = MARKET_EVENT_BY_ID[m.activeEvent.id];
    const ev = m.activeEvent;
    appendLog(
      s,
      "market",
      `돌발 이벤트 종료 — ${def?.name ?? ev.id} (${ev.startDay}~${ev.endDay}일차${ev.response ? ` · 대응 ${MARKET_RESPONSES[ev.response].label}` : ""})`,
    );
    m.activeEvent = null;
  }

  // ② 신규 발생 — 활성 이벤트가 없을 때만 하루 최대 1건
  if (!m.activeEvent && shouldSpawnMarketEvent(day, m.lastEventDay)) {
    spawnMarketEvent(s, day, rollMarketEventId(day), rollMarketEventDuration(day));
  }

  // ③ 시장 점유율 재계산 — 합계 100.0
  recalcMarketShares(s, enterpriseValue, true);
}

/* ────────────────────────── 요약 (UI · AI 보고용) ────────────────────────── */

export interface MarketRankingRow {
  id: string;
  name: string;
  isPlayer: boolean;
  share: number;
  rank: number;
  styleLabel: string;
  growthDelta: number;
  priceIndex: number;
  qualityScore: number;
}

/** 점유율 내림차순 랭킹 (동점 시 한빛정밀 → 경쟁사 정의 순서) */
export function getMarketRanking(s: FactoryEmpireState): MarketRankingRow[] {
  const order: Record<string, number> = { [PLAYER_MARKET_ID]: 0, daesung: 1, seojin: 2, mirae: 3 };
  const rows: Omit<MarketRankingRow, "rank">[] = [
    {
      id: PLAYER_MARKET_ID,
      name: PLAYER_MARKET_NAME,
      isPlayer: true,
      share: s.market.playerShare,
      styleLabel: "내 기업 · 종합 제조",
      growthDelta: 0,
      priceIndex: MARKET_ENGINE.playerPriceIndex,
      qualityScore: Math.round(MARKET_ENGINE.qualityBonus[s.economy.qualityGrade] + 70),
    },
    ...s.market.competitors.map((c) => ({
      id: c.id,
      name: c.name,
      isPlayer: false,
      share: c.share,
      styleLabel: COMPETITOR_BY_ID[c.id]?.styleLabel ?? "",
      growthDelta: c.growthDelta,
      priceIndex: c.priceIndex,
      qualityScore: c.qualityScore,
    })),
  ];
  rows.sort((a, b) => b.share - a.share || (order[a.id] ?? 9) - (order[b.id] ?? 9));
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** 한빛정밀 순위 (1~4위) */
export function getPlayerMarketRank(s: FactoryEmpireState): number {
  return getMarketRanking(s).find((r) => r.isPlayer)?.rank ?? 4;
}
