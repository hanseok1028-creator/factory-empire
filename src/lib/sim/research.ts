/**
 * FACTORY EMPIRE — Phase 10: 연구개발 · 기술 트리 (순수 결정적 모듈)
 *
 *  - 연구 포인트(RP): 자정 정산마다 기본 +10 RP + 품질·생산 직원 평균 숙련도 보너스 + 가동 중 설비 보너스 누적.
 *    RP 는 현금·원장(expenseBreakdown / totalExpenses)과 완전히 분리되어 현금 불변식에 영향을 주지 않는다.
 *  - 기술 3트랙 × 9노드 (자동화 / 소재·품질 / 공정·경영): 선행 기술 · 연구비(자금) · RP · 게임 시간(시간) 소요.
 *  - 한 번에 1개 기술만 연구(activeResearch). 게임 틱이 흐르면 남은 시간이 줄고, 0 이 되면 완료(해금 + 로그).
 *  - 완료된 기술은 getResearchModifiers(state) 로 속도·마모·고장·불량률·단가·품질 기준·관리비·
 *    계약 금액·위약금·유지보수/전력비·신용도 계산에 실제 반영된다.
 *  - 진행 중 취소 시 연구비 50% 환급(원장 차감으로 현금 불변식 유지) · RP 는 미환급.
 * 모두 React/Three 비의존 순수 함수이며 상태 변경은 cloneState(draft) 안에서만 한다.
 */
import { TICKS_PER_HOUR } from "./constants";
import { formatWon } from "./format";
import { appendLog, cloneState } from "./stateUtils";
import type {
  ActiveResearch,
  FactoryEmpireState,
  ResearchModifiers,
  ResearchOp,
  ResearchState,
  ResearchTechDef,
  ResearchTrack,
} from "./types";

/* ────────────────────────── 규칙 상수 ────────────────────────── */
export const RESEARCH = {
  /** 자정 기본 적립 RP */
  baseDailyRp: 10,
  /** 품질·생산 직원 평균 숙련도 ÷ 이 값 (100 → +10 RP) */
  staffSkillDivisor: 10,
  staffBonusCap: 10,
  /** 가동 중(가동 & 미고장) 설비 1대당 RP */
  rpPerRunningMachine: 2,
  machineBonusCap: 10,
  /** 연구 취소 시 연구비 환급률 (RP 는 미환급) */
  cancelRefundRate: 0.5,
  /** 신규 게임 · v0.9.0 세이브 마이그레이션 기본 RP */
  initialRp: 20,
  /** RP 상한 (저장 검증용) */
  maxRp: 10_000_000,
} as const;

export const RESEARCH_TRACKS: { id: ResearchTrack; key: "automation" | "materials" | "process"; desc: string }[] = [
  { id: "자동화", key: "automation", desc: "속도 · 마모 · 고장" },
  { id: "소재·품질", key: "materials", desc: "단가 · 불량 · 품질" },
  { id: "공정·경영", key: "process", desc: "비용 · 계약 · 신용" },
];

/** 3트랙 × 9개 기술 카탈로그 (티어 1→2→3 선행 체인) */
export const TECH_DEFS: ResearchTechDef[] = [
  /* ── 자동화 ── */
  {
    id: "auto-feeder",
    name: "자동 공급 장치",
    track: "자동화",
    tier: 1,
    costCash: 800_000,
    costRp: 20,
    durationHours: 6,
    requires: [],
    effectLabel: "생산 속도 +12%",
    effects: { speedBonus: 0.12 },
    description: "절단·조립 라인에 자동 공급 피더를 달아 빈 사이클을 줄이고 모든 설비의 생산 속도를 높인다.",
  },
  {
    id: "predictive-maint",
    name: "예지 보전 센서",
    track: "자동화",
    tier: 2,
    costCash: 1_500_000,
    costRp: 40,
    durationHours: 10,
    requires: ["auto-feeder"],
    effectLabel: "기계 마모율 −25%",
    effects: { wearReduction: 0.25 },
    description: "진동·온도 센서로 마모를 조기에 감지해 설비 내구도 소모를 줄인다.",
  },
  {
    id: "smart-factory",
    name: "스마트 팩토리 관제",
    track: "자동화",
    tier: 3,
    costCash: 3_200_000,
    costRp: 70,
    durationHours: 16,
    requires: ["predictive-maint"],
    effectLabel: "전 설비 속도 +20% · 고장 확률 −35%",
    effects: { speedBonus: 0.2, failureReduction: 0.35 },
    description: "전 설비를 중앙 관제해 가동 속도를 더 높이고 고장 확률을 크게 낮춘다.",
  },
  /* ── 소재·품질 ── */
  {
    id: "alloy-opt",
    name: "합금 가공 최적화",
    track: "소재·품질",
    tier: 1,
    costCash: 900_000,
    costRp: 20,
    durationHours: 6,
    requires: [],
    effectLabel: "출하 단가 +6%",
    effects: { priceBonus: 0.06 },
    description: "합금 배합과 가공 조건을 최적화해 같은 제품도 더 높은 단가에 출하한다.",
  },
  {
    id: "vision-qc",
    name: "비전 품질검사",
    track: "소재·품질",
    tier: 2,
    costCash: 1_700_000,
    costRp: 40,
    durationHours: 10,
    requires: ["alloy-opt"],
    effectLabel: "불량률 −35%",
    effects: { defectReduction: 0.35 },
    description: "머신 비전 카메라로 전수 검사하고 공정 조건을 보정해 불량 발생을 줄인다.",
  },
  {
    id: "nano-coating",
    name: "정밀 나노 코팅",
    track: "소재·품질",
    tier: 3,
    costCash: 3_500_000,
    costRp: 70,
    durationHours: 16,
    requires: ["vision-qc"],
    effectLabel: "출하 단가 +12% · S등급 기준 완화",
    effects: { priceBonus: 0.12, qualityThresholdRelax: 0.25 },
    description: "나노 코팅으로 내식·내마모성을 높여 프리미엄 단가를 받고 S등급 판정 기준을 완화한다.",
  },
  /* ── 공정·경영 ── */
  {
    id: "lean-ops",
    name: "린 생산 관리",
    track: "공정·경영",
    tier: 1,
    costCash: 700_000,
    costRp: 20,
    durationHours: 6,
    requires: [],
    effectLabel: "관리·전기료 −20%",
    effects: { overheadReduction: 0.2 },
    description: "낭비 요소를 제거하는 린 운영으로 매시간 부과되는 관리·기본 전기료를 절감한다.",
  },
  {
    id: "erp-sync",
    name: "ERP 공정 동기화",
    track: "공정·경영",
    tier: 2,
    costCash: 1_400_000,
    costRp: 40,
    durationHours: 10,
    requires: ["lean-ops"],
    effectLabel: "계약 납품 금액 +8% · 위약금 −25%",
    effects: { contractBonus: 0.08, penaltyReduction: 0.25 },
    description: "주문·생산·납품 데이터를 ERP 로 동기화해 계약 금액을 높이고 기한 초과 위약금을 줄인다.",
  },
  {
    id: "eco-power",
    name: "친환경 자가발전",
    track: "공정·경영",
    tier: 3,
    costCash: 3_000_000,
    costRp: 70,
    durationHours: 16,
    requires: ["erp-sync"],
    effectLabel: "유지보수/전력비 −35% · 기업 신용도 자정 +0.2",
    effects: { powerReduction: 0.35, creditDailyBonus: 0.2 },
    description: "자가발전 설비로 전력비·유지보수비를 줄이고 친환경 경영 실적으로 신용도를 높인다.",
  },
];

export const TECH_BY_ID: Record<string, ResearchTechDef> = TECH_DEFS.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<string, ResearchTechDef>,
);

export const TECH_COUNT = TECH_DEFS.length;

/* ────────────────────────── 초기값 ────────────────────────── */
export function createInitialResearch(): ResearchState {
  return { rp: RESEARCH.initialRp, unlockedTechs: [], activeResearch: null };
}

/* ────────────────────────── 수정자 (실제 효과 수치) ────────────────────────── */
function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

export function getResearchModifiers(state: Pick<FactoryEmpireState, "research">): ResearchModifiers {
  const unlocked = state.research?.unlockedTechs ?? [];
  let speedBonus = 0;
  let wearReduction = 0;
  let failureReduction = 0;
  let priceBonus = 0;
  let defectReduction = 0;
  let qualityThresholdRelax = 0;
  let overheadReduction = 0;
  let contractBonus = 0;
  let penaltyReduction = 0;
  let powerReduction = 0;
  let creditDailyBonus = 0;
  for (const id of unlocked) {
    const def = TECH_BY_ID[id];
    if (!def) continue;
    const e = def.effects;
    if (e.speedBonus) speedBonus += e.speedBonus;
    if (e.wearReduction) wearReduction += e.wearReduction;
    if (e.failureReduction) failureReduction += e.failureReduction;
    if (e.priceBonus) priceBonus += e.priceBonus;
    if (e.defectReduction) defectReduction += e.defectReduction;
    if (e.qualityThresholdRelax) qualityThresholdRelax += e.qualityThresholdRelax;
    if (e.overheadReduction) overheadReduction += e.overheadReduction;
    if (e.contractBonus) contractBonus += e.contractBonus;
    if (e.penaltyReduction) penaltyReduction += e.penaltyReduction;
    if (e.powerReduction) powerReduction += e.powerReduction;
    if (e.creditDailyBonus) creditDailyBonus += e.creditDailyBonus;
  }
  const cap = (v: number) => Math.min(0.9, Math.max(0, v));
  const wear = cap(wearReduction);
  const failure = cap(failureReduction);
  const defect = cap(defectReduction);
  const overhead = cap(overheadReduction);
  const penalty = cap(penaltyReduction);
  const power = cap(powerReduction);
  return {
    unlockedCount: unlocked.length,
    speedBonus: round4(speedBonus),
    speedMult: round4(1 + speedBonus),
    wearReduction: round4(wear),
    wearMult: round4(1 - wear),
    failureReduction: round4(failure),
    failureMult: round4(1 - failure),
    priceBonus: round4(priceBonus),
    priceMult: round4(1 + priceBonus),
    defectReduction: round4(defect),
    defectMult: round4(1 - defect),
    qualityThresholdRelax: round4(qualityThresholdRelax),
    qualityThresholdMult: round4(1 + qualityThresholdRelax),
    overheadReduction: round4(overhead),
    utilitiesMult: round4(1 - overhead),
    contractBonus: round4(contractBonus),
    penaltyReduction: round4(penalty),
    penaltyMult: round4(1 - penalty),
    powerReduction: round4(power),
    maintenanceMult: round4(1 - power),
    powerCostMult: round4(1 - power),
    creditDailyBonus: round4(creditDailyBonus),
  };
}

/* ────────────────────────── 자정 RP 적립 ────────────────────────── */
/** 가동 중 설비 수 — 가동(enabled) & 미고장(broken=false) */
export function getRunningMachineCount(s: Pick<FactoryEmpireState, "machines">): number {
  let n = 0;
  for (const m of s.machines) if (m.enabled && !m.broken) n += 1;
  return n;
}

/** 품질·생산 직원 평균 숙련도 (연구 인력 보너스 기준) */
export function getResearchStaffSkill(s: Pick<FactoryEmpireState, "employees">): { count: number; avgSkill: number } {
  const list = s.employees.filter((e) => e.role === "quality" || e.role === "production");
  if (list.length === 0) return { count: 0, avgSkill: 0 };
  return { count: list.length, avgSkill: list.reduce((n, e) => n + e.skill, 0) / list.length };
}

export interface DailyResearchRp {
  /** 오늘 자정 적립 합계 = base + staffBonus + machineBonus */
  total: number;
  base: number;
  staffBonus: number;
  machineBonus: number;
  staffCount: number;
  staffAvgSkill: number;
  runningMachines: number;
}

/** 자정 1회 적립 RP 산출 (순수) — 기본 10 + 숙련도 보너스(평균÷10, 최대 10) + 가동 설비(대당 2, 최대 10) */
export function getDailyResearchRp(s: Pick<FactoryEmpireState, "employees" | "machines">): DailyResearchRp {
  const staff = getResearchStaffSkill(s);
  const staffBonus = Math.min(RESEARCH.staffBonusCap, Math.round(staff.avgSkill / RESEARCH.staffSkillDivisor));
  const runningMachines = getRunningMachineCount(s);
  const machineBonus = Math.min(RESEARCH.machineBonusCap, runningMachines * RESEARCH.rpPerRunningMachine);
  const base = RESEARCH.baseDailyRp;
  return {
    total: base + staffBonus + machineBonus,
    base,
    staffBonus,
    machineBonus,
    staffCount: staff.count,
    staffAvgSkill: staff.avgSkill,
    runningMachines,
  };
}

/** 자정 정산: RP 적립 + 이벤트 로그 (현금·원장 불변 — RP 만 증가) */
export function accrueResearchDay(s: FactoryEmpireState): number {
  const d = getDailyResearchRp(s);
  s.research.rp += d.total;
  appendLog(
    s,
    "info",
    `연구 포인트 +${d.total} RP 적립 — 기본 ${d.base} + 품질·생산 숙련 +${d.staffBonus}(평균 ${d.staffAvgSkill.toFixed(0)}) + 가동 설비 ${d.runningMachines}대 +${d.machineBonus} · 누적 ${s.research.rp} RP`,
  );
  return d.total;
}

/* ────────────────────────── 연구 진행 (매 틱) ────────────────────────── */
export function getResearchProgress(r: Pick<ActiveResearch, "remainingHours" | "totalHours">): number {
  if (!(r.totalHours > 0)) return 1;
  return Math.min(1, Math.max(0, 1 - r.remainingHours / r.totalHours));
}

/**
 * 게임 틱 1회만큼 연구 진행 (tickOnce 에서 매 틱 호출).
 * 남은 시간이 0 이 되면 완료: unlockedTechs 추가 · activeResearch null · 이벤트 로그.
 */
export function tickResearch(s: FactoryEmpireState): { completed: string | null } {
  const r = s.research.activeResearch;
  if (!r) return { completed: null };
  r.remainingHours -= 1 / TICKS_PER_HOUR;
  if (r.remainingHours > 1e-6) return { completed: null };
  r.remainingHours = 0;
  const techId = r.techId;
  const def = TECH_BY_ID[techId];
  s.research.activeResearch = null;
  if (def && !s.research.unlockedTechs.includes(techId)) {
    s.research.unlockedTechs.push(techId);
    appendLog(
      s,
      "info",
      `연구 완료 — ${def.name} (${def.track} · ${def.effectLabel}) · 누적 완료 ${s.research.unlockedTechs.length}/${TECH_COUNT} · 연구개발비 ${formatWon(s.company.expenseBreakdown.research)}`,
    );
  }
  return { completed: techId };
}

/* ────────────────────────── 시작 · 취소 ────────────────────────── */
export interface ResearchActionResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  cost?: number;
  refund?: number;
}

/** 시작 불가 사유 (null 이면 시작 가능) — UI 버튼 비활성·이유 표시와 액션 검증이 공용 */
export function getTechStartBlock(s: FactoryEmpireState, techId: string): string | null {
  const def = TECH_BY_ID[techId];
  if (!def) return "알 수 없는 기술입니다";
  if (s.research.unlockedTechs.includes(techId)) return "이미 완료한 기술입니다";
  if (s.research.activeResearch) {
    const cur = TECH_BY_ID[s.research.activeResearch.techId];
    return `다른 연구가 진행 중입니다 (${cur?.name ?? s.research.activeResearch.techId}) — 완료 또는 취소 후 시작하세요`;
  }
  const missing = def.requires.filter((id) => !s.research.unlockedTechs.includes(id));
  if (missing.length > 0) {
    return `선행 기술 필요: ${missing.map((id) => TECH_BY_ID[id]?.name ?? id).join(", ")}`;
  }
  if (s.research.rp < def.costRp) return `연구 포인트 부족 (필요 ${def.costRp} RP · 보유 ${s.research.rp} RP)`;
  if (s.company.cash < def.costCash) {
    return `자금 부족 (필요 ${formatWon(def.costCash)} · 보유 ${formatWon(s.company.cash)})`;
  }
  return null;
}

/** 연구 시작 — 선행 기술 · 자금(costCash) · RP(costRp) 확인 후 차감, 게임 시간 진행 시작 */
export function startResearch(state: FactoryEmpireState, techId: string): ResearchActionResult {
  const def = TECH_BY_ID[techId];
  if (!def) return { ok: false, reason: "알 수 없는 기술입니다", state };
  const block = getTechStartBlock(state, techId);
  if (block) return { ok: false, reason: block, state };
  const draft = cloneState(state);
  draft.company.expenseBreakdown.research += def.costCash;
  draft.company.totalExpenses += def.costCash;
  draft.company.cash -= def.costCash;
  draft.research.rp -= def.costRp;
  draft.research.activeResearch = { techId, remainingHours: def.durationHours, totalHours: def.durationHours };
  const msg = `연구 시작 — ${def.name} (${def.track} · ${def.effectLabel}) · 연구비 ${formatWon(def.costCash)} + ${def.costRp} RP · 소요 ${def.durationHours}게임시간`;
  appendLog(draft, "info", msg, -def.costCash);
  return { ok: true, state: draft, message: msg, cost: def.costCash };
}

/** 연구 취소 — 연구비 50% 환급(원장 차감으로 현금 불변식 유지) · RP 미환급 */
export function cancelResearch(state: FactoryEmpireState): ResearchActionResult {
  const r = state.research.activeResearch;
  if (!r) return { ok: false, reason: "진행 중인 연구가 없습니다", state };
  const def = TECH_BY_ID[r.techId];
  const refund = def ? Math.floor(def.costCash * RESEARCH.cancelRefundRate) : 0;
  const draft = cloneState(state);
  draft.research.activeResearch = null;
  if (refund > 0) {
    draft.company.cash += refund;
    draft.company.expenseBreakdown.research = Math.max(0, draft.company.expenseBreakdown.research - refund);
    draft.company.totalExpenses = Math.max(0, draft.company.totalExpenses - refund);
  }
  const msg = `연구 취소 — ${def?.name ?? r.techId} · 연구비 50% 환급 ${formatWon(refund)} (RP ${def?.costRp ?? 0} 미환급)`;
  appendLog(draft, "info", msg, refund);
  return { ok: true, state: draft, message: msg, refund };
}

/** 연구 조작 디스패처 */
export function applyResearchOp(state: FactoryEmpireState, op: ResearchOp): ResearchActionResult {
  if (op.type === "start") return startResearch(state, op.techId);
  if (op.type === "cancel") return cancelResearch(state);
  return { ok: false, reason: "알 수 없는 연구 조작입니다", state };
}
