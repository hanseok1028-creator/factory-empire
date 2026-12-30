/**
 * FACTORY EMPIRE — Phase 14: 다중 공장 · 기업 그룹 · 승급 (순수 결정적 모듈)
 *
 *  - 기업 등급 5단계 (GROUP_TIERS):
 *      1 스타트업 공방 → 2 중소 정밀 제조사 → 3 강소 제조 기업 → 4 중견 산업 그룹 → 5 글로벌 제조 제국(엔딩)
 *      승급 조건: 기업가치(EV) · 시장 점유율 · 완료 계약 · 완료 기술 · 보유 공장 수.
 *      자정 정산이 끝난 뒤(그리고 설립·업그레이드 조작 직후) 조건을 자동 확인해 승급하면
 *      축하 이벤트 로그 + 보너스(현금 · totalRevenue 영업외수익 계상 → 현금 불변식 유지)를 지급한다.
 *  - 다중 공장 (group.plants):
 *      제1공장(한빛정밀 제1공장 · 현재 3D 공장)은 항상 가동. group.plants 에는 설립된 지점 공장만 담는다.
 *        plant-2  안산 자동화 제2공장  설립비 ₩35,000,000 · Lv1 일 ₩2,400,000
 *        plant-3  평택 스마트 제3공장  설립비 ₩80,000,000 · Lv1 일 ₩6,000,000 (제2공장 설립 후 해금)
 *      설립비·업그레이드비는 expenseBreakdown.capital 로 계상하고 지점 공장 장부가(고정자산)로
 *      대차대조표·EV에 반영한다 (현금 감소 = 자산 증가 → 순자산 불변).
 *      매일 자정 가동 중인 지점 공장의 일일 순매출을 현금 · totalRevenue · group.totalPlantRevenue 에
 *      자동 반영한다 (원자재 소모·비용 없음 → 현금 불변식 유지).
 *  - 엔딩: 5단계 글로벌 제조 제국 달성 시 endingAchieved = true · 축하 로그. 강제 종료는 없고 계속 플레이한다.
 */
import { GROUP_TIERS, GROUP_TIER_BY_LEVEL, PLANT_BY_ID, PLANT_DEFS } from "./constants";
import { formatWon } from "./format";
import { getValuation } from "./accounting";
import { appendLog, cloneState } from "./stateUtils";
import type {
  FactoryEmpireState,
  GroupOp,
  GroupState,
  GroupTier,
  PlantId,
  PlantLevel,
  PlantState,
} from "./types";
import type { GroupTierDef, PlantDef } from "./constants";

/* ────────────────────────── 초기값 ────────────────────────── */

export function createInitialGroup(): GroupState {
  return {
    tier: 1,
    plants: [],
    totalPlantRevenue: 0,
    endingAchieved: false,
  };
}

/* ────────────────────────── 카탈로그 조회 ────────────────────────── */

export function getGroupTierDef(tier: GroupTier): GroupTierDef {
  return GROUP_TIER_BY_LEVEL[tier] ?? GROUP_TIERS[0];
}

export function getGroupTierName(tier: GroupTier): string {
  return getGroupTierDef(tier).name;
}

export function isPlantId(v: unknown): v is PlantId {
  return v === "plant-2" || v === "plant-3";
}

export function isPlantLevel(v: unknown): v is PlantLevel {
  return v === 1 || v === 2 || v === 3;
}

/* ────────────────────────── 지점 공장 계산 ────────────────────────── */

/** 자동화 레벨별 일일 매출 배율 (Lv1 1.0 · Lv2 1.4 · Lv3 1.9) */
export function getPlantLevelMult(def: PlantDef, level: PlantLevel): number {
  return def.levelMult[level - 1] ?? 1;
}

/** 지점 공장 일일 순매출 (원) = Lv1 기준 일매출 × 레벨 배율 (반올림) */
export function getPlantDailyRevenue(def: PlantDef, level: PlantLevel): number {
  return Math.round(def.baseDailyRevenue * getPlantLevelMult(def, level));
}

/** 다음 레벨 업그레이드 비용 (Lv3 이면 null) */
export function getPlantUpgradeCost(def: PlantDef, level: PlantLevel): number | null {
  if (level >= 3) return null;
  return def.upgradeCosts[level - 1];
}

/** 지점 공장 장부가 = 설립비 + 현재 레벨까지 지불한 업그레이드비 (고정자산·대차대조표 반영) */
export function getPlantBookValue(def: PlantDef, level: PlantLevel): number {
  let sum = def.establishCost;
  for (let lv = 1; lv < level; lv++) sum += def.upgradeCosts[lv - 1];
  return sum;
}

/** 설립된 지점 공장 1곳의 장부가 */
export function getPlantStateBookValue(p: PlantState): number {
  const def = PLANT_BY_ID[p.id];
  return def ? getPlantBookValue(def, p.level) : 0;
}

/** 전체 보유 공장 수 (제1공장 포함 1~3) */
export function getPlantsEstablishedCount(s: Pick<FactoryEmpireState, "group">): number {
  return 1 + s.group.plants.length;
}

/** 오늘 가동 중인 지점 공장의 일일 순매출 합계 (원/일) */
export function getActivePlantDailyRevenue(s: Pick<FactoryEmpireState, "group">): number {
  let total = 0;
  for (const p of s.group.plants) {
    if (!p.active) continue;
    const def = PLANT_BY_ID[p.id];
    if (def) total += getPlantDailyRevenue(def, p.level);
  }
  return total;
}

export function findPlant(s: Pick<FactoryEmpireState, "group">, id: PlantId): PlantState | undefined {
  return s.group.plants.find((p) => p.id === id);
}

/* ────────────────────────── 기업 등급 승급 조건 ────────────────────────── */

export type TierRequirementKey = "ev" | "share" | "contracts" | "techs" | "plants";

export interface TierRequirement {
  key: TierRequirementKey;
  label: string;
  /** 현재 수치 (표시·검증용) */
  current: number;
  /** 필요 수치 */
  required: number;
  currentLabel: string;
  requiredLabel: string;
  met: boolean;
  /** 0~1 진행률 (상한 1) */
  ratio: number;
}

/** 완료 계약 합계 (거래처 5곳의 completedContracts 합) */
export function getCompletedContractsTotal(s: Pick<FactoryEmpireState, "clients">): number {
  return s.clients.reduce((n, c) => n + c.completedContracts, 0);
}

/** 완료 기술 수 */
export function getCompletedTechCount(s: Pick<FactoryEmpireState, "research">): number {
  return s.research.unlockedTechs.length;
}

function ratioOf(current: number, required: number): number {
  if (required <= 0) return 1;
  return Math.max(0, Math.min(1, current / required));
}

/**
 * 해당 등급의 승급 조건 목록을 평가한다 (순수).
 * 조건이 없는 항목은 목록에 넣지 않는다 — 1단계(기본 등급)는 빈 목록.
 */
export function evaluateTierRequirements(
  s: Pick<FactoryEmpireState, "clients" | "research" | "group" | "market">,
  tierDef: GroupTierDef,
  enterpriseValue: number,
): TierRequirement[] {
  const reqs: TierRequirement[] = [];
  if (tierDef.evRequired > 0) {
    reqs.push({
      key: "ev",
      label: "기업가치 (EV)",
      current: enterpriseValue,
      required: tierDef.evRequired,
      currentLabel: formatWon(Math.max(0, Math.round(enterpriseValue))),
      requiredLabel: formatWon(tierDef.evRequired),
      met: enterpriseValue >= tierDef.evRequired,
      ratio: ratioOf(enterpriseValue, tierDef.evRequired),
    });
  }
  if (tierDef.shareRequired > 0) {
    reqs.push({
      key: "share",
      label: "시장 점유율",
      current: s.market.playerShare,
      required: tierDef.shareRequired,
      currentLabel: `${s.market.playerShare.toFixed(1)}%`,
      requiredLabel: `${tierDef.shareRequired}%`,
      met: s.market.playerShare >= tierDef.shareRequired - 1e-9,
      ratio: ratioOf(s.market.playerShare, tierDef.shareRequired),
    });
  }
  if (tierDef.contractsRequired > 0) {
    const done = getCompletedContractsTotal(s);
    reqs.push({
      key: "contracts",
      label: "완료 계약",
      current: done,
      required: tierDef.contractsRequired,
      currentLabel: `${done}건`,
      requiredLabel: `${tierDef.contractsRequired}건`,
      met: done >= tierDef.contractsRequired,
      ratio: ratioOf(done, tierDef.contractsRequired),
    });
  }
  if (tierDef.techsRequired > 0) {
    const techs = getCompletedTechCount(s);
    reqs.push({
      key: "techs",
      label: "완료 기술",
      current: techs,
      required: tierDef.techsRequired,
      currentLabel: `${techs}개`,
      requiredLabel: `${tierDef.techsRequired}개`,
      met: techs >= tierDef.techsRequired,
      ratio: ratioOf(techs, tierDef.techsRequired),
    });
  }
  if (tierDef.plantsRequired > 1) {
    const count = getPlantsEstablishedCount(s);
    reqs.push({
      key: "plants",
      label: `제${tierDef.plantsRequired}공장 설립`,
      current: count,
      required: tierDef.plantsRequired,
      currentLabel: `보유 공장 ${count}곳`,
      requiredLabel: `${tierDef.plantsRequired}곳`,
      met: count >= tierDef.plantsRequired,
      ratio: ratioOf(count, tierDef.plantsRequired),
    });
  }
  return reqs;
}

/** 해당 등급의 모든 승급 조건 충족 여부 (순수) */
export function isTierEligible(
  s: Pick<FactoryEmpireState, "clients" | "research" | "group" | "market">,
  tierDef: GroupTierDef,
  enterpriseValue: number,
): boolean {
  return evaluateTierRequirements(s, tierDef, enterpriseValue).every((r) => r.met);
}

export interface TierPromotion {
  from: GroupTier;
  to: GroupTier;
  /** 합산 축하 보너스 (원 · totalRevenue 영업외수익 계상) */
  bonus: number;
  /** 최종 도달 등급명 */
  tierName: string;
  /** 이번 승급으로 5단계 엔딩에 도달했는지 */
  ending: boolean;
  /** 승급한 등급 단계 목록 */
  steps: GroupTier[];
}

/**
 * 자동 승급 체크 (draft 내부 변이).
 *  - 현재 등급의 다음 등급부터 조건(EV·점유율·완료 계약·완료 기술·공장 수)을 확인해
 *    충족하는 만큼 승급한다 (보너스 입금 → EV 재계산 → 연속 승급 가능).
 *  - 승급 시 group 이벤트 로그 + 보너스(totalRevenue 영업외수익) 지급.
 *  - 5단계 도달 시 endingAchieved = true + 엔딩 로그 (강제 종료 없음).
 *  - 승급이 없으면 null.
 */
export function checkTierUpgrade(s: FactoryEmpireState, enterpriseValue?: number): TierPromotion | null {
  const from = s.group.tier;
  if (from >= 5) return null;
  let ev = enterpriseValue ?? getValuation(s).enterpriseValue;
  let cur: GroupTier = from;
  let bonus = 0;
  const steps: GroupTier[] = [];
  while (cur < 5) {
    const nextTier = (cur + 1) as GroupTier;
    const def = getGroupTierDef(nextTier);
    if (!isTierEligible(s, def, ev)) break;
    cur = nextTier;
    steps.push(cur);
    s.group.tier = cur;
    if (def.bonus > 0) {
      // 승급 보너스 — 현금 유입을 totalRevenue(영업외수익)에 계상해 현금 불변식 유지
      s.company.cash += def.bonus;
      s.company.totalRevenue += def.bonus;
      bonus += def.bonus;
      appendLog(
        s,
        "group",
        `🏆 기업 승급 — ${def.name} (${getGroupTierName((cur - 1) as GroupTier)} → ${def.name}) · 축하 보너스 ${formatWon(def.bonus)} 입금`,
        def.bonus,
      );
    } else {
      appendLog(s, "group", `🏆 기업 승급 — ${def.name}`);
    }
    if (cur === 5) {
      s.group.endingAchieved = true;
      appendLog(
        s,
        "group",
        `🏆 글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩! 기업가치 ${formatWon(Math.round(ev))} · 보유 공장 ${getPlantsEstablishedCount(s)}곳 · 계속 플레이 가능`,
      );
    }
    // 보너스 반영 후 EV 재계산 (연속 승급 판정)
    ev = getValuation(s).enterpriseValue;
  }
  if (steps.length === 0) return null;
  return {
    from,
    to: cur,
    bonus,
    tierName: getGroupTierName(cur),
    ending: s.group.endingAchieved,
    steps,
  };
}

/* ────────────────────────── 자정 정산 ────────────────────────── */

/**
 * 자정 지점 공장 수익 적립 (draft 내부 변이 · 자정 직후 호출):
 *  - 가동 중(active)인 지점 공장마다 일일 순매출을 현금 · totalRevenue · totalPlantRevenue 에 반영.
 *  - 총 적립액(원) 반환. 원자재 소모·비용 없음 → 현금 불변식 유지.
 */
export function accruePlantRevenue(s: FactoryEmpireState): number {
  let total = 0;
  const closingDay = s.clock.day - 1;
  for (const p of s.group.plants) {
    if (!p.active) continue;
    const def = PLANT_BY_ID[p.id];
    if (!def) continue;
    const rev = getPlantDailyRevenue(def, p.level);
    if (rev <= 0) continue;
    s.company.cash += rev;
    s.company.totalRevenue += rev;
    s.group.totalPlantRevenue += rev;
    total += rev;
    appendLog(
      s,
      "group",
      `지점 공장 일일 순매출 — ${p.name} Lv${p.level} ${formatWon(rev)} 입금 (${closingDay}일차 마감)`,
      rev,
    );
  }
  return total;
}

/** 자정 마무리: 기업 등급 자동 승급 체크 (tickAccountingDay 뒤 호출 — 최신 일별 스냅샷 반영된 EV) */
export function tickGroupDay(s: FactoryEmpireState): TierPromotion | null {
  return checkTierUpgrade(s, getValuation(s).enterpriseValue);
}

/* ────────────────────────── 기업 그룹 조작 ────────────────────────── */

export interface GroupOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  cost?: number;
  promotion?: TierPromotion | null;
}

type ExpenseKey = keyof FactoryEmpireState["company"]["expenseBreakdown"];

function charge(s: FactoryEmpireState, key: ExpenseKey, amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

/** 지점 공장 설립 — 설립비 capital 계상 · Lv1 가동 상태로 group.plants 에 추가 · 즉시 승급 체크 */
export function establishPlant(state: FactoryEmpireState, plantId: PlantId): GroupOpResult {
  const def = PLANT_BY_ID[plantId];
  if (!def) return { ok: false, reason: "알 수 없는 공장입니다", state };
  if (findPlant(state, plantId)) return { ok: false, reason: `${def.shortName}은(는) 이미 설립되었습니다`, state };
  if (def.requiresPlant && !findPlant(state, def.requiresPlant)) {
    const pre = PLANT_BY_ID[def.requiresPlant];
    return { ok: false, reason: `${pre.shortName} 설립 후 해금됩니다`, state };
  }
  const cost = def.establishCost;
  if (state.company.cash < cost) {
    return {
      ok: false,
      reason: `자금이 부족합니다 (${def.shortName} 설립비 ${formatWon(cost)} · 보유 ${formatWon(state.company.cash)})`,
      state,
    };
  }
  const draft = cloneState(state);
  charge(draft, "capital", cost);
  const plant: PlantState = {
    id: def.id,
    name: def.name,
    active: true,
    level: 1,
    establishedDay: draft.clock.day,
  };
  draft.group.plants.push(plant);
  const daily = getPlantDailyRevenue(def, 1);
  appendLog(
    draft,
    "group",
    `지점 공장 설립 — ${def.name} (설립비 ${formatWon(cost)} · 자동화 Lv1 · 일일 순매출 ${formatWon(daily)} · ${def.location})`,
    -cost,
  );
  const promotion = checkTierUpgrade(draft);
  let message = `${def.shortName} 설립 완료 — ${def.name} (${formatWon(cost)})`;
  if (promotion) message += ` · 🏆 기업 승급: ${promotion.tierName}${promotion.bonus > 0 ? ` (+${formatWon(promotion.bonus)})` : ""}`;
  return { ok: true, state: draft, message, cost, promotion };
}

/** 지점 공장 자동화 업그레이드 (Lv1→2→3) — 비용 capital 계상 · 일일 순매출 상승 */
export function upgradePlant(state: FactoryEmpireState, plantId: PlantId): GroupOpResult {
  const def = PLANT_BY_ID[plantId];
  const plant = findPlant(state, plantId);
  if (!def || !plant) return { ok: false, reason: "설립된 공장을 찾을 수 없습니다", state };
  const cost = getPlantUpgradeCost(def, plant.level);
  if (cost === null) return { ok: false, reason: `${def.shortName}은(는) 이미 최고 레벨(Lv 3)입니다`, state };
  if (state.company.cash < cost) {
    return {
      ok: false,
      reason: `자금이 부족합니다 (${def.shortName} 자동화 Lv${plant.level + 1} 업그레이드 ${formatWon(cost)} · 보유 ${formatWon(state.company.cash)})`,
      state,
    };
  }
  const draft = cloneState(state);
  charge(draft, "capital", cost);
  const dp = findPlant(draft, plantId)!;
  dp.level = (dp.level + 1) as PlantLevel;
  const daily = getPlantDailyRevenue(def, dp.level);
  const msg = `${def.name} 자동화 업그레이드 완료 — Lv${dp.level} · 일일 순매출 ${formatWon(daily)} (${formatWon(cost)})`;
  appendLog(draft, "group", msg, -cost);
  const promotion = checkTierUpgrade(draft);
  let message = msg;
  if (promotion) message += ` · 🏆 기업 승급: ${promotion.tierName}${promotion.bonus > 0 ? ` (+${formatWon(promotion.bonus)})` : ""}`;
  return { ok: true, state: draft, message, cost, promotion };
}

/** 지점 공장 가동/일시중지 토글 — 일시중지 중에는 자정 수익 0 */
export function togglePlant(state: FactoryEmpireState, plantId: PlantId): GroupOpResult {
  const def = PLANT_BY_ID[plantId];
  const plant = findPlant(state, plantId);
  if (!def || !plant) return { ok: false, reason: "설립된 공장을 찾을 수 없습니다", state };
  const draft = cloneState(state);
  const dp = findPlant(draft, plantId)!;
  dp.active = !dp.active;
  const daily = getPlantDailyRevenue(def, dp.level);
  const msg = dp.active
    ? `${def.name} 가동 재개 — 일일 순매출 ${formatWon(daily)}/일`
    : `${def.name} 가동 일시중지 — 자정 수익 0원 (재개 시 일일 ${formatWon(daily)}/일)`;
  appendLog(draft, "group", msg);
  return { ok: true, state: draft, message: msg, promotion: null };
}

/** 기업 그룹 조작 디스패처 */
export function applyGroupOp(state: FactoryEmpireState, op: GroupOp): GroupOpResult {
  if (op.type === "establish") return establishPlant(state, op.plantId);
  if (op.type === "upgrade") return upgradePlant(state, op.plantId);
  if (op.type === "toggle") return togglePlant(state, op.plantId);
  return { ok: false, reason: "알 수 없는 기업 그룹 조작입니다", state };
}

/* ────────────────────────── 요약 (UI · AI 보고용) ────────────────────────── */

export interface PlantView {
  /** UI 키·data-testid 용 — plant-1(본사) · plant-2 · plant-3 */
  key: "plant-1" | PlantId;
  /** 지점 공장 id (본사 공장은 null) */
  id: PlantId | null;
  name: string;
  shortName: string;
  location: string;
  description: string;
  /** 제1공장(본사 3D 공장) 여부 — 항상 가동 */
  isHome: boolean;
  established: boolean;
  active: boolean;
  level: PlantLevel;
  establishedDay: number | null;
  /** 지금 이 공장이 내는 일일 순매출 (미설립·일시중지 = 0) */
  dailyRevenue: number;
  /** 가동 시 일일 순매출 (레벨 반영) */
  potentialDailyRevenue: number;
  bookValue: number;
  /** 다음 레벨 업그레이드 비용 (최고 레벨·미설립 = null) */
  nextUpgradeCost: number | null;
  nextLevel: PlantLevel | null;
  establishCost: number;
  /** 선행 공장 미설립으로 잠김 */
  locked: boolean;
  lockedReason?: string;
  /** 지금 설립 가능한지 (자금 포함) */
  canEstablish: boolean;
  establishReason?: string;
  upgradeDisabled: boolean;
  upgradeReason?: string;
  toggleDisabled: boolean;
  toggleReason?: string;
}

export interface GroupSummary {
  tier: GroupTier;
  tierName: string;
  tierDef: GroupTierDef;
  nextTier: GroupTier | null;
  nextTierName: string | null;
  nextTierDef: GroupTierDef | null;
  enterpriseValue: number;
  marketShare: number;
  completedContracts: number;
  techCount: number;
  /** 보유 공장 수 (제1공장 포함 1~3) */
  plantCount: number;
  /** 가동 중인 지점 공장 수 */
  activeBranchCount: number;
  /** 오늘 가동 지점 일일 순매출 합계 */
  dailyPlantRevenue: number;
  totalPlantRevenue: number;
  endingAchieved: boolean;
  /** 다음 등급 승급 조건 목록 (최종 등급이면 빈 배열) */
  requirements: TierRequirement[];
  /** 다음 등급 조건 전부 충족 (다음 자정 승급 예정) */
  nextTierReady: boolean;
  /** 다음 등급까지 조건 평균 진행률 0~100 (최종 등급 = 100) */
  progressPct: number;
  /** 5단계 중 현재 등급 위치 진행률 0~100 ((tier−1)/4) */
  tierStepPct: number;
  plants: PlantView[];
  maxPlants: number;
  /** 누적 공장 설립·업그레이드 투자 (expenseBreakdown.capital) */
  capital: number;
}

/** 기업 그룹 요약 (UI · AI 보고 · 검증 공용) — enterpriseValue 미지정 시 현재 EV 로 계산 */
export function getGroupSummary(s: FactoryEmpireState, enterpriseValue?: number): GroupSummary {
  const ev = enterpriseValue ?? getValuation(s).enterpriseValue;
  const tier = s.group.tier;
  const tierDef = getGroupTierDef(tier);
  const nextTier = tier < 5 ? ((tier + 1) as GroupTier) : null;
  const nextTierDef = nextTier !== null ? getGroupTierDef(nextTier) : null;
  const requirements = nextTierDef ? evaluateTierRequirements(s, nextTierDef, ev) : [];
  const nextTierReady = nextTierDef ? requirements.every((r) => r.met) : false;
  const progressPct =
    nextTierDef === null
      ? 100
      : requirements.length === 0
        ? 100
        : Math.round((requirements.reduce((n, r) => n + r.ratio, 0) / requirements.length) * 100);
  const plants: PlantView[] = [];
  // 제1공장 — 현재 3D 공장 (항상 가동 · 설립 대상 아님)
  plants.push({
    key: "plant-1",
    id: null,
    name: "한빛정밀 제1공장",
    shortName: "제1공장",
    location: "경기도 화성시 산업로 17-3",
    description: "현재 플레이 중인 3D 본사 공장. 직접 생산·출하하며 항상 가동합니다.",
    isHome: true,
    established: true,
    active: true,
    level: 1,
    establishedDay: 1,
    dailyRevenue: 0,
    potentialDailyRevenue: 0,
    bookValue: 0,
    nextUpgradeCost: null,
    nextLevel: null,
    establishCost: 0,
    locked: false,
    canEstablish: false,
    upgradeDisabled: true,
    toggleDisabled: true,
  });
  for (const def of PLANT_DEFS) {
    const p = findPlant(s, def.id);
    const potential = getPlantDailyRevenue(def, p ? p.level : 1);
    const pre = def.requiresPlant ? PLANT_BY_ID[def.requiresPlant] : null;
    const locked = !!pre && !findPlant(s, pre.id);
    if (!p) {
      const cashShort = s.company.cash < def.establishCost;
      plants.push({
        key: def.id,
        id: def.id,
        name: def.name,
        shortName: def.shortName,
        location: def.location,
        description: def.description,
        isHome: false,
        established: false,
        active: false,
        level: 1,
        establishedDay: null,
        dailyRevenue: 0,
        potentialDailyRevenue: potential,
        bookValue: 0,
        nextUpgradeCost: null,
        nextLevel: null,
        establishCost: def.establishCost,
        locked,
        lockedReason: locked && pre ? `${pre.shortName} 설립 후 해금` : undefined,
        canEstablish: !locked && !cashShort,
        establishReason: locked
          ? pre
            ? `${pre.shortName} 설립 후 해금됩니다`
            : undefined
          : cashShort
            ? `자금 부족 (보유 ${formatWon(s.company.cash)} · 필요 ${formatWon(def.establishCost)})`
            : undefined,
        upgradeDisabled: true,
        upgradeReason: "설립 후 업그레이드 가능",
        toggleDisabled: true,
        toggleReason: "설립 후 가동 가능",
      });
      continue;
    }
    const nextCost = getPlantUpgradeCost(def, p.level);
    const cashShort = nextCost !== null && s.company.cash < nextCost;
    plants.push({
      key: def.id,
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      location: def.location,
      description: def.description,
      isHome: false,
      established: true,
      active: p.active,
      level: p.level,
      establishedDay: p.establishedDay,
      dailyRevenue: p.active ? potential : 0,
      potentialDailyRevenue: potential,
      bookValue: getPlantBookValue(def, p.level),
      nextUpgradeCost: nextCost,
      nextLevel: nextCost === null ? null : ((p.level + 1) as PlantLevel),
      establishCost: def.establishCost,
      locked: false,
      canEstablish: false,
      upgradeDisabled: nextCost === null || cashShort,
      upgradeReason:
        nextCost === null
          ? "이미 최고 레벨(Lv 3)입니다"
          : cashShort
            ? `자금 부족 (보유 ${formatWon(s.company.cash)} · 필요 ${formatWon(nextCost)})`
            : undefined,
      toggleDisabled: false,
    });
  }
  return {
    tier,
    tierName: tierDef.name,
    tierDef,
    nextTier,
    nextTierName: nextTierDef ? nextTierDef.name : null,
    nextTierDef,
    enterpriseValue: Math.round(ev),
    marketShare: s.market.playerShare,
    completedContracts: getCompletedContractsTotal(s),
    techCount: getCompletedTechCount(s),
    plantCount: getPlantsEstablishedCount(s),
    activeBranchCount: s.group.plants.filter((p) => p.active).length,
    dailyPlantRevenue: getActivePlantDailyRevenue(s),
    totalPlantRevenue: s.group.totalPlantRevenue,
    endingAchieved: s.group.endingAchieved,
    requirements,
    nextTierReady,
    progressPct,
    tierStepPct: Math.round(((tier - 1) / 4) * 100),
    plants,
    maxPlants: 3,
    capital: s.company.expenseBreakdown.capital,
  };
}
