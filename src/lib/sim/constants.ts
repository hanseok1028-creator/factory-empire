import type { FacilityDef, MachineKind, GameSpeed, CameraMode, ShadowQuality, GraphicsPreset, ExpansionSide, PlaceableKind, ProductId, GroupTier, PlantId, PlantLevel } from "./types";

/* ────────────────────────── 시간 ────────────────────────── */
export const TICKS_PER_MINUTE = 4; // 1틱 = 0.25 게임 분
export const MINUTES_PER_DAY = 1440;
export const TICKS_PER_HOUR = 60 * TICKS_PER_MINUTE; // 240
export const TICKS_PER_DAY = 24 * TICKS_PER_HOUR; // 5760
export const START_TICK_OF_DAY = 8 * TICKS_PER_HOUR; // 08:00 시작
/** 1x 속도에서 실제 1초 동안 흐르는 게임 분 */
export const GAME_MINUTES_PER_REAL_SECOND = 1;

export const START_DATE = { year: 2026, month: 3, day: 2 } as const; // 월요일
export const WEEKDAYS_KR = ["일", "월", "화", "수", "목", "금", "토"] as const;

export const SPEED_OPTIONS: { value: GameSpeed; label: string; sub: string; icon: string }[] = [
  { value: 0, label: "일시정지", sub: "정지", icon: "pause" },
  { value: 1, label: "1x", sub: "보통", icon: "play" },
  { value: 4, label: "4x", sub: "빠름", icon: "ff" },
  { value: 10, label: "10x", sub: "매우 빠름", icon: "fff" },
];

export const CAMERA_MODES: { value: CameraMode; label: string; sub: string }[] = [
  { value: "first", label: "1인칭", sub: "현장 시점" },
  { value: "third", label: "3인칭", sub: "캐릭터 추적" },
  { value: "manage", label: "관리", sub: "조감 오빗" },
];

export const SHADOW_QUALITIES: { value: ShadowQuality; label: string; mapSize: number }[] = [
  { value: "low", label: "낮음", mapSize: 512 },
  { value: "medium", label: "보통", mapSize: 1024 },
  { value: "high", label: "높음", mapSize: 2048 },
];

/* ────────────────────────── 기업 · 경제 ────────────────────────── */
export const INITIAL_CASH = 50_000_000;

export const COMPANY_INITIAL = {
  name: "한빛정밀",
  factoryName: "한빛정밀 제1공장",
  tier: 1,
  tierLabel: "소규모 임대 공장",
  foundedDate: "2026-03-02",
  representative: "대표 1명 (오너)",
  address: "경기도 화성시 산업로 17-3 · 제1공장동 (임대 24m × 16m)",
  leaseArea: 384, // ㎡ (24×16)
} as const;

/** Phase 7: 생산 가능한 제품 정의 (원자재 투입량·판매가·마진·배치 개별) */
export interface ProductDef {
  id: ProductId;
  code: string;
  name: string;
  shortName: string;
  spec: string;
  description: string;
  /** 기준 판매 단가 (수요 배율·품질 등급 배율 적용 전) */
  unitPrice: number;
  /** 기준 원자재 단가 (원/개, 개당 기준 시세) */
  materialCost: number;
  /** 완제품 1개당 원자재 투입량 (개) */
  rawPerUnit: number;
  /** 1공정 가공비 */
  processingCost: number;
  /** 2공정 조립비 */
  assemblyCost: number;
  batchSize: number;
  /** 설비 적합 안내 */
  machineHint: string;
  /** 생산 해금 조건 — 필요한 설비 종류 */
  unlock: { kind: "none" } | { kind: "machine"; kinds: MachineKind[]; label: string };
}

export const PRODUCTS: ProductDef[] = [
  {
    id: "hb-100",
    code: "HB-100",
    name: "HB-100 정밀 브래킷",
    shortName: "정밀 브래킷",
    spec: "탄소강 3.2T · CNC 절단 → 자동 조립 · 2차 정밀도 ±0.05mm",
    unitPrice: 15_000,
    materialCost: 4_500,
    rawPerUnit: 1,
    processingCost: 1_500,
    assemblyCost: 3_000,
    batchSize: 5,
    machineHint: "CNC 절단 → 자동 조립",
    unlock: { kind: "none" },
    description:
      "산업용 모터·감속기 하우징에 체결되는 정밀 브래킷. 절단기에서 판재를 절단하고 조립기에서 체결·검사까지 마쳐 완성된다.",
  },
  {
    id: "hp-200",
    code: "HP-200",
    name: "HP-200 유압 하우징",
    shortName: "유압 하우징",
    spec: "고장력강 6.0T · 프레스/CNC 성형 → 정밀 조립 · 내압 210bar",
    unitPrice: 34_000,
    materialCost: 4_500,
    rawPerUnit: 2,
    processingCost: 3_600,
    assemblyCost: 6_400,
    batchSize: 4,
    machineHint: "프레스·CNC 성형 → 조립",
    unlock: { kind: "machine", kinds: ["press", "cnc"], label: "프레스 또는 CNC 가공기" },
    description:
      "유압 실린더용 고장력 하우징. 두꺼운 판재(원자재 2개)를 프레스·CNC로 성형해 단가가 높고, 프레스 또는 CNC 가공기 설치 후 생산할 수 있다.",
  },
  {
    id: "he-300",
    code: "HE-300",
    name: "HE-300 정밀 모듈",
    shortName: "정밀 모듈",
    spec: "합금강 3겹 적층 · 자동화 포장 라인 → 정밀 모듈 · 단가 최고",
    unitPrice: 62_000,
    materialCost: 4_500,
    rawPerUnit: 3,
    processingCost: 6_200,
    assemblyCost: 11_300,
    batchSize: 3,
    machineHint: "자동 포장기(자동화 라인) → 정밀 모듈",
    unlock: { kind: "machine", kinds: ["packager"], label: "자동 포장기" },
    description:
      "자동화 설비용 고부가 정밀 모듈. 원자재 3개를 겹쳐 가공하는 최고급 제품으로 단가가 가장 높으며, 자동 포장기 설치 후 생산할 수 있다.",
  },
];

/** 기본 생산품 (HB-100) — 기존 코드·테스트 호환용 별칭 */
export const PRODUCT = PRODUCTS[0];

export const ECONOMY = {
  rentPerDay: 240_000,
  utilitiesPerHour: 4_000,
  rawInitial: 120,
  cutPartsInitial: 12,
  finishedInitial: 3,
  reorderThreshold: 20,
  deliverySize: 100,
  rawCapacity: 150,
  cutPartsCapacity: 60,
  finishedCapacity: 60,
} as const;

export interface MachineDef {
  kind: MachineKind;
  name: string;
  model: string;
  maker: string;
  cycleMinutes: number;
  cycleTicks: number;
  powerKw: number;
  facilityId: string;
  machineId: string;
}

export const MACHINE_DEFS: Record<"cutter" | "assembler", MachineDef> = {
  cutter: {
    kind: "cutter",
    name: "CNC 절단기 #1",
    model: "HC-3015",
    maker: "한빛머시닝",
    cycleMinutes: 2.0,
    cycleTicks: 8,
    powerKw: 15,
    facilityId: "machine-cutter-1",
    machineId: "cutter-1",
  },
  assembler: {
    kind: "assembler",
    name: "자동 조립기 #1",
    model: "HA-200",
    maker: "한빛머시닝",
    cycleMinutes: 3.0,
    cycleTicks: 12,
    powerKw: 9,
    facilityId: "machine-assembler-1",
    machineId: "assembler-1",
  },
};

/* ────────────────────────── Phase 5: 설비 내구도 · 고장 · 업그레이드 · 품질 ────────────────────────── */
export const MACHINE_ECONOMY = {
  /** 내구도 최대값 (%) */
  durabilityMax: 100,
  /** 가동 1틱당 내구도 감소 (%p) — 0.0025 = 400틱(100게임분)마다 1%p */
  wearPerTick: 0.0025,
  /** 이 내구도 미만부터 고장 확률이 상승한다 */
  failThreshold: 60,
  /** 내구도 0에서의 틱당 고장 확률 */
  failBasePerTick: 0.006,
  /** Lv 1~3 고장 확률 배율 */
  levelFailFactor: [1, 0.8, 0.6] as const,
  /** Lv 1~3 사이클 타임 배율 (속도 향상) */
  levelCycleFactor: [1, 0.82, 0.68] as const,
  /** Lv 1~3 불량률 배율 */
  levelDefectFactor: [1, 0.75, 0.5] as const,
  /** Lv 1~3 전력 효율 배율 (소비 kW) */
  levelPowerFactor: [1, 0.9, 0.8] as const,
  /** Lv 1~3 일일 유지보수비 배율 */
  levelMaintenanceFactor: [1, 1.15, 1.3] as const,
  /** 업그레이드 비용 — 구매가 대비 (Lv1→2, Lv2→3) */
  upgradeCostRate: [0, 0.35, 0.55] as const,
  /** 수리 비용 — 구매가 대비 (내구도 100% 소실 기준) */
  repairBaseRate: 0.12,
  /** Lv 1~3 수리 비용 배율 */
  repairLevelFactor: [1, 1.2, 1.45] as const,
  /** 고장 기계 수리 가산 배율 */
  repairBrokenFactor: 1.5,
  /** 최소 수리비 */
  repairMinCost: 50_000,
  /** 산업용 전력 단가 (원 / kWh) */
  electricityWonPerKwh: 150,
  /** Lv1 · 내구도 100% 기준 불량률 (종류별) */
  defectBase: {
    cutter: 0.025,
    press: 0.03,
    cnc: 0.018,
    assembler: 0.035,
    packager: 0.03,
  } as Record<MachineKind, number>,
  /** 내구도 0%일 때 불량률 가산 배율 (1 + (100-내구도)/50) */
  defectWearDivisor: 50,
  /** 최대 불량률 상한 */
  defectRateCap: 0.5,
  /** 종류별 일일 유지보수비 (원) */
  maintenancePerDay: {
    cutter: 30_000,
    press: 26_000,
    cnc: 45_000,
    assembler: 24_000,
    packager: 18_000,
  } as Record<MachineKind, number>,
  /** 수동 원자재 발주 단위 (개) */
  manualOrderQuantities: [50, 100] as const,
} as const;

/* ────────────────────────── Phase 6: 직원 · 인사 시스템 ────────────────────────── */
export const EMPLOYEE_ROLES: { id: "production" | "quality" | "maintenance" | "office"; label: string; short: string; hatHex: number; hatLabel: string }[] = [
  { id: "production", label: "생산직", short: "생산", hatHex: 0xf6c71c, hatLabel: "노랑" },
  { id: "quality", label: "품질검사", short: "품질", hatHex: 0x2f7fe0, hatLabel: "파랑" },
  { id: "maintenance", label: "설비정비", short: "정비", hatHex: 0xf08a24, hatLabel: "주황" },
  { id: "office", label: "사무관리", short: "관리", hatHex: 0xeef2f5, hatLabel: "흰색" },
];

export const DEPARTMENTS: { id: "production" | "quality" | "maintenance" | "office"; label: string; role: "production" | "quality" | "maintenance" | "office" }[] = [
  { id: "production", label: "생산부", role: "production" },
  { id: "quality", label: "품질관리부", role: "quality" },
  { id: "maintenance", label: "설비보전", role: "maintenance" },
  { id: "office", label: "인사·사무", role: "office" },
];

export const RANKS = ["사원", "대리", "과장", "팀장"] as const;
export const PERSONALITIES = ["성실", "활발", "신중", "까다로움", "낙천적"] as const;
export const SHIFT_OPTIONS: { id: "day" | "night" | "rest"; label: string }[] = [
  { id: "day", label: "주간" },
  { id: "night", label: "야간" },
  { id: "rest", label: "휴식" },
];

export const EMPLOYEE_ECONOMY = {
  /** 1회 교육 비용 (원) */
  trainingCost: 150_000,
  trainingSkillGain: 12,
  trainingSatisfactionGain: 5,
  /** 급여 협상 인상률 */
  raiseRate: 0.1,
  raiseSatisfactionGain: 14,
  /** 해고 시 퇴직금 = 일 급여 × 일수 */
  severanceDays: 10,
  /** 지원자 풀 기본 인원 */
  applicantPoolSize: 4,
  /** 지원자 풀 최소 유지 인원 (채용 후 자동 충원) */
  applicantPoolMin: 4,
  skillMax: 100,
  efficiencyMin: 0.7,
  efficiencyMax: 1.4,
  /** 직급 인덱스(사원→대리→과장→팀장)별 승진 조건 */
  promotionSkill: [55, 72, 86] as const,
  promotionExpMonths: [12, 30, 60] as const,
  /** 승진 시 급여 인상률 */
  promotionSalaryRate: [1.15, 1.18, 1.22] as const,
  /** 직급별 효율 배율 */
  rankEfficiency: [1.0, 1.06, 1.12, 1.18] as const,
  /** 성격별 효율 배율 */
  personalityEfficiency: { 성실: 1.04, 활발: 1.02, 신중: 1.0, 까다로움: 0.94, 낙천적: 0.98 } as Record<string, number>,
  /** 시간당 피로도 변화 (틱당 = ÷240) */
  fatiguePerHourWork: 7.5,
  fatiguePerHourIdle: 3,
  fatiguePerHourRest: 9,
  /** 피로 휴식(휴게실) 진입/복귀 기준 */
  fatigueBreakEnter: 85,
  fatigueBreakExit: 50,
  /** 시간당 만족도 변화 */
  satisfactionDriftWork: 0.15,
  satisfactionDriftRest: 0.5,
  satisfactionPenaltyHighFatigue: 1.2,
  satisfactionPenaltyLowPay: 0.35,
  /** 퇴사 위험 조건 */
  dangerSatisfaction: 20,
  dangerFatigue: 99.5,
  /** 경고까지 지속 시간(게임 시간), 자발 퇴사까지 지속 시간(게임 시간) */
  warnHours: 4,
  quitHours: 10,
  /** 초기 직원 기본값 대비 희망 급여 계수 */
  roleBaseDaily: { production: 115_000, quality: 125_000, maintenance: 135_000, office: 110_000 } as Record<string, number>,
  rankBaseFactor: [1.0, 1.18, 1.4, 1.7] as const,
  /** 기계 인력 효과: 속도 = 1 + (평균효율 − 0.85) × weight (0.8~1.3) */
  speedEffBase: 0.85,
  speedEffWeight: 0.6,
  speedMin: 0.8,
  speedMax: 1.3,
  /** 불량률 배율 = 1.15 − 숙련도×0.0055 (0.6~1.25) */
  defectBase: 1.15,
  defectSkillSlope: 0.0055,
  defectMin: 0.6,
  defectMax: 1.25,
  /** 마모 배율 = 1.22 − 숙련도×0.0045 (0.75~1.25) */
  wearBase: 1.22,
  wearSkillSlope: 0.0045,
  wearMin: 0.75,
  wearMax: 1.25,
} as const;

/* ────────────────────────── 14단계 로드맵 ────────────────────────── */
export interface RoadmapPhase {
  phase: number;
  title: string;
  summary: string;
  status: "done" | "current" | "planned";
}

export const ROADMAP: RoadmapPhase[] = [
  { phase: 1, title: "프로젝트 구조 및 기술 검토", summary: "Next.js + Three.js + 결정적 시뮬레이션 코어 + 저장 아키텍처", status: "done" },
  { phase: 2, title: "현실형 3D 공장 & 플레이어 이동", summary: "한빛정밀 제1공장 내·외부, 관절형 캐릭터, WASD·조이스틱·AABB 충돌", status: "done" },
  { phase: 3, title: "카메라 3종 & 산업용 UI", summary: "1인칭·3인칭·관리 카메라, 상단·좌측·상세·하단 UI, 저장 슬롯", status: "done" },
  { phase: 4, title: "건설 · 부지 확장", summary: "터치 건설·배치 편집기, 동·북측 공장 증축, 모바일 우선 UI", status: "done" },
  { phase: 5, title: "기계 설비 투자 · 업그레이드", summary: "내구도·고장·정비, Lv1~3 업그레이드, 생산라인·재고·품질(불량률), 전력·유지보수", status: "done" },
  { phase: 6, title: "직원 채용 · 교육 · 승진 · 3D 작업자", summary: "개별 직원 데이터·성장, 채용·교육·승진·부서/기계 배치·급여 협상·해고, 기계별 인력 효과, 일일 급여 정산, 3D 작업자 NPC", status: "done" },
  { phase: 7, title: "제품 판매 · 품질 등급 · 경제 심화", summary: "다품종 3종 전환, 품질 등급(S/A/B) 단가 보너스, 원자재 시세·경기 사이클, 은행 대출·신용도·이자, 주간 법인세, 현금 흐름표, 파산 위험 경고", status: "done" },
  { phase: 8, title: "거래처 · 계약 · 수주", summary: "B2B 거래처 5곳, 결정적 수주 제안, 최대 3건 진행 계약, 수동 납품, 신뢰도·장기 거래처 보너스, 기한 초과 위약금", status: "done" },
  { phase: 9, title: "AI 경영 비서", summary: "실제 게임 상태 기반 결정적 업무 보고·제안 카드(수리·발주·교육·급여 협상·납품·생산품 전환) 승인 실행, 선택형 Gemini 직원 대화(미연결 시 정직 안내)", status: "done" },
  { phase: 10, title: "연구개발 · 기술 트리", summary: "자동화·소재·품질·공정·경영 3트랙 9개 기술 연구(RP·연구비·게임 시간)와 실제 효과 반영", status: "done" },
  { phase: 11, title: "물류 · 창고 · 운송", summary: "통합 창고 용량·확장(Lv1~4), 안전재고 자동 발주, 5톤 트럭 배차·운송비·급행 옵션, 최근 12건 운송 이력", status: "done" },
  { phase: 12, title: "재무 · 회계 · 투자", summary: "일별 재무 스냅샷(최근 30일), 재무 비율(순이익률·부채비율·ROE/ROA), 대차대조표·기업가치(EV), 기업 투자 상품 3종(MMF·채권형·산업 인덱스 펀드)", status: "done" },
  { phase: 13, title: "시장 · 경쟁 · 이벤트", summary: "경쟁기업 3곳과 한빛정밀 시장 점유율 랭킹(합계 100%), 돌발 시장 이벤트 6종(긍정·위기), 위기 대응 조치(비축·긴급 절감·보류)", status: "done" },
  { phase: 14, title: "다중 공장 · 기업 그룹 · 승급", summary: "기업 등급 5단계 자동 승급(스타트업 공방 → 글로벌 제조 제국 엔딩), 제2공장(안산)·제3공장(평택) 설립, 자동화 Lv1~3 업그레이드, 가동/일시중지, 자정 지점 수익 자동 반영", status: "done" },
];

/* ────────────────────────── Phase 14: 다중 공장 · 기업 그룹 · 승급 ────────────────────────── */
/** Phase 14: 지점 공장 정의 (제1공장 = 현재 3D 공장은 항상 가동 · 설립 대상 아님) */
export interface PlantDef {
  id: PlantId;
  /** 공장 이름 (예: 안산 자동화 제2공장) */
  name: string;
  /** 짧은 이름 (예: 제2공장) */
  shortName: string;
  location: string;
  description: string;
  /** 설립비 (원 · expenseBreakdown.capital · 고정자산 합산) */
  establishCost: number;
  /** 자동화 Lv1 기준 일일 순매출 (원) */
  baseDailyRevenue: number;
  /** 자동화 업그레이드 비용 [Lv1→2, Lv2→3] */
  upgradeCosts: [number, number];
  /** 자동화 레벨별 일일 매출 배율 [Lv1, Lv2, Lv3] */
  levelMult: [number, number, number];
  /** 선행 공장 id (제3공장은 제2공장 설립 후 해금) */
  requiresPlant: PlantId | null;
}

export const PLANT_DEFS: PlantDef[] = [
  {
    id: "plant-2",
    name: "안산 자동화 제2공장",
    shortName: "제2공장",
    location: "경기도 안산시 반월국가산업단지",
    description: "자동화 라인을 갖춘 제2공장. 별도 인력·원자재 없이 매일 자정 순매출이 기업 그룹 수익으로 입금됩니다.",
    establishCost: 35_000_000,
    baseDailyRevenue: 2_400_000,
    upgradeCosts: [12_000_000, 22_000_000],
    levelMult: [1, 1.4, 1.9],
    requiresPlant: null,
  },
  {
    id: "plant-3",
    name: "평택 스마트 제3공장",
    shortName: "제3공장",
    location: "경기도 평택시 포승산업단지",
    description: "스마트 팩토리 제3공장. 제2공장 설립 후 해금되며, 가동 시 매일 자정 더 큰 순매출이 입금됩니다.",
    establishCost: 80_000_000,
    baseDailyRevenue: 6_000_000,
    upgradeCosts: [28_000_000, 50_000_000],
    levelMult: [1, 1.4, 1.9],
    requiresPlant: "plant-2",
  },
];

export const PLANT_IDS: PlantId[] = ["plant-2", "plant-3"];

export const PLANT_BY_ID: Record<PlantId, PlantDef> = PLANT_DEFS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<PlantId, PlantDef>,
);

export const PLANT_LEVELS: PlantLevel[] = [1, 2, 3];

/** Phase 14: 기업 등급 5단계 정의 — EV · 점유율 · 완료 계약 · 완료 기술 · 보유 공장 수 조건 */
export interface GroupTierDef {
  tier: GroupTier;
  name: string;
  /** 필요 기업가치 EV (원 · 0 = 조건 없음) */
  evRequired: number;
  /** 필요 시장 점유율 (%, 0 = 조건 없음) */
  shareRequired: number;
  /** 필요 완료 계약 수 (0 = 조건 없음) */
  contractsRequired: number;
  /** 필요 완료 기술 수 (0 = 조건 없음) */
  techsRequired: number;
  /** 필요 보유 공장 수 (제1공장 포함 1~3) */
  plantsRequired: number;
  /** 승급 축하 보너스 (원 · totalRevenue 영업외수익으로 계상) */
  bonus: number;
  description: string;
}

export const GROUP_TIERS: GroupTierDef[] = [
  {
    tier: 1,
    name: "스타트업 공방",
    evRequired: 0,
    shareRequired: 0,
    contractsRequired: 0,
    techsRequired: 0,
    plantsRequired: 1,
    bonus: 0,
    description: "작은 임대 공장 한 동에서 출발한 창업 기업.",
  },
  {
    tier: 2,
    name: "중소 정밀 제조사",
    evRequired: 80_000_000,
    shareRequired: 0,
    contractsRequired: 0,
    techsRequired: 0,
    plantsRequired: 1,
    bonus: 2_000_000,
    description: "기업가치 ₩8,000만을 넘기면 중소 정밀 제조사로 승급합니다.",
  },
  {
    tier: 3,
    name: "강소 제조 기업",
    evRequired: 150_000_000,
    shareRequired: 28,
    contractsRequired: 2,
    techsRequired: 1,
    plantsRequired: 1,
    bonus: 5_000_000,
    description: "기업가치 ₩1억 5,000만 · 시장 점유율 28% 이상 · 완료 계약 2건 · 완료 기술 1개.",
  },
  {
    tier: 4,
    name: "중견 산업 그룹",
    evRequired: 300_000_000,
    shareRequired: 0,
    contractsRequired: 3,
    techsRequired: 2,
    plantsRequired: 2,
    bonus: 12_000_000,
    description: "기업가치 ₩3억 · 안산 자동화 제2공장 설립 · 완료 계약 3건 · 완료 기술 2개.",
  },
  {
    tier: 5,
    name: "글로벌 제조 제국",
    evRequired: 600_000_000,
    shareRequired: 38,
    contractsRequired: 5,
    techsRequired: 3,
    plantsRequired: 3,
    bonus: 30_000_000,
    description: "기업가치 ₩6억 · 평택 스마트 제3공장 설립 · 시장 점유율 38% 이상 · 완료 계약 5건 · 완료 기술 3개 — 최종 엔딩!",
  },
];

export const GROUP_TIER_BY_LEVEL: Record<GroupTier, GroupTierDef> = GROUP_TIERS.reduce(
  (acc, def) => {
    acc[def.tier] = def;
    return acc;
  },
  {} as Record<GroupTier, GroupTierDef>,
);

export const GROUP_ENGINE = {
  /** 최대 기업 등급 */
  maxTier: 5 as GroupTier,
  /** 엔딩 등급 (글로벌 제조 제국) */
  endingTier: 5 as GroupTier,
  /** 전체 보유 가능 공장 수 (제1공장 포함) */
  maxPlants: 3,
  /** 승급 조건 판정 시 점유율 등 소수 비교 여유 */
  shareEpsilon: 1e-9,
} as const;

/* ────────────────────────── 3D 공장 배치 (월드 좌표, 미터) ────────────────────────── */
export const FACTORY_LAYOUT = {
  building: { minX: -12, maxX: 12, minZ: -8, maxZ: 8, wallHeight: 7.0, roofY: 7.35 },
  wallThickness: 0.3,
  shutter: { x1: 3.5, x2: 8.5, height: 4.6, z: 8 },
  walkway: {
    horizontal: { x1: -11.4, x2: 4.2, z1: 1.7, z2: 3.0 },
    vertical: { x1: 2.8, x2: 4.2, z1: 1.7, z2: 9.6 },
  },
  hazardZones: {
    production: { x1: -5.9, x2: 3.0, z1: -5.9, z2: -2.8 },
    receiving: { x1: -11.4, x2: -6.4, z1: -7.4, z2: -3.6 },
    shipping: { x1: 5.1, x2: 9.5, z1: 2.4, z2: 6.9 },
  },
  lot: { minX: -14.2, maxX: 14.2, minZ: -9.6, maxZ: 27.5 },
  road: { z1: 19.2, z2: 26.8 },
  apron: { minX: -12.5, maxX: 12.5, minZ: 8, maxZ: 18.6 },
  parking: { minX: -11.8, maxX: -4.6, minZ: 10.9, maxZ: 17.8 },
  fence: { z: 17.95, gateX1: -1.6, gateX2: 3.0, xLeft: -14.5, xRight: 14.5 },
} as const;

/** 장비·집기 배치 (시뮬레이션·충돌·3D 공용) */
export const PLACEMENT = {
  cutter: { x: -3.7, z: -4.3, w: 3.0, d: 2.0, h: 2.75 },
  assembler: { x: 0.9, z: -4.3, w: 3.0, d: 2.0, h: 2.85 },
  conveyor: { x: -0.65, z: -4.3, w: 1.6, d: 0.7, h: 0.85 },
  workbench: { x: -9.0, z: 0.22, w: 3.0, d: 0.85, h: 0.92 },
  office: { minX: -11.5, maxX: -7.5, minZ: 3.5, maxZ: 7.5 },
  officeDoor: { x1: -8.9, x2: -7.9 },
  breakRoom: { minX: -6.8, maxX: -2.2, minZ: 3.9, maxZ: 7.5 },
  breakDoor: { x1: -5.25, x2: -4.25 },
  truck: { x: 6.7, z: 12.45, w: 2.5, d: 7.9 },
  cars: [
    { x: -10.9, z: 15.0, color: 0x2f4d73 },
    { x: -7.3, z: 15.0, color: 0x9aa3ac },
  ],
  streetlights: [
    { x: -13.4, z: 17.2 },
    { x: 4.4, z: 18.3 },
    { x: 13.2, z: 17.2 },
  ],
  columns: [-8.0, -2.6, 3.0, 8.5],
} as const;

/* ────────────────────────── 선택 가능한 시설 카탈로그 ────────────────────────── */
export const FACILITIES: FacilityDef[] = [
  {
    id: "machine-cutter-1",
    name: "CNC 절단기 #1",
    shortName: "절단기",
    category: "machine",
    categoryLabel: "기계",
    description:
      "탄소강 판재를 CNC로 절단해 브래킷의 전개 형상을 만드는 1공정 설비. 원자재를 1개 소비해 반제품(절단 부품) 1개를 생산한다.",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HC-3015" },
      { label: "정격 출력", value: "15 kW (380V 3상)" },
      { label: "가공 범위", value: "3,000 × 1,500 mm" },
      { label: "가공 소재", value: "탄소강 1.2 ~ 6.0T" },
      { label: "사이클 타임", value: "2.0분 / 개 (1틱 = 0.25분)" },
      { label: "설치일", value: "2026-03-02" },
    ],
    anchor: { x: -3.7, y: 1.5, z: -4.3 },
    position: { x: -3.7, z: -4.3 },
    phase: 2,
  },
  {
    id: "machine-assembler-1",
    name: "자동 조립기 #1",
    shortName: "조립기",
    category: "machine",
    categoryLabel: "기계",
    description:
      "절단 부품에 리벳·부싱을 체결하고 규격을 검사하는 2공정 설비. 반제품을 1개 소비해 완제품 HB-100을 1개 생산한다.",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HA-200" },
      { label: "정격 출력", value: "9 kW (공압 6 bar)" },
      { label: "작업 반경", value: "1,400 mm · 2죠 그리퍼" },
      { label: "검사 기능", value: "비전 치수 검사 (±0.05mm)" },
      { label: "사이클 타임", value: "3.0분 / 개 (1틱 = 0.25분)" },
      { label: "설치일", value: "2026-03-02" },
    ],
    anchor: { x: 0.9, y: 1.6, z: -4.3 },
    position: { x: 0.9, z: -4.3 },
    phase: 2,
  },
  {
    id: "zone-receiving",
    name: "원자재 입고 존",
    shortName: "원자재 존",
    category: "zone",
    categoryLabel: "구역",
    description:
      "탄소강 코일·판재와 포장 자재를 보관하는 구역. 재고가 20개 이하로 떨어지면 자동 발주로 100개가 입고된다.",
    specs: [
      { label: "면적", value: "5.0 × 3.8 m (19.0㎡)" },
      { label: "보관 정원", value: "150개" },
      { label: "보관 품목", value: "탄소강 3.2T 블랭크 · 포장재" },
      { label: "위치", value: "북서측 (북벽 랙 + 파렛트 2)" },
    ],
    anchor: { x: -8.9, y: 1.4, z: -5.5 },
    position: { x: -8.9, z: -5.5 },
    phase: 2,
  },
  {
    id: "zone-shipping",
    name: "완제품 출하 존",
    shortName: "출하 존",
    category: "zone",
    categoryLabel: "구역",
    description:
      "완제품 파렛트를 5개 단위 배치로 포장해 출하하는 구역. 배치가 완성되면 기본 판로(한빛기계상사)로 자동 출하·정산된다.",
    specs: [
      { label: "면적", value: "4.4 × 4.1 m (18.0㎡)" },
      { label: "파렛트", value: "4면 (1.3 × 1.3 m)" },
      { label: "출하 단위", value: "5개 / 배치 · 우드 파렛트" },
      { label: "위치", value: "남동측 (셔터 출입구 인접)" },
    ],
    anchor: { x: 7.3, y: 1.2, z: 4.6 },
    position: { x: 7.3, z: 4.6 },
    phase: 2,
  },
  {
    id: "room-office",
    name: "사무실",
    shortName: "사무실",
    category: "room",
    categoryLabel: "시설",
    description:
      "유리 파티션으로 구분된 대표 사무실. 생산 현황과 거래 내역을 모니터링하는 책상과 서류함이 배치되어 있다.",
    specs: [
      { label: "면적", value: "4.0 × 4.0 m (16.0㎡)" },
      { label: "파티션", value: "강화유리 10T · 알루미늄 프레임" },
      { label: "집기", value: "책상 · 의자 · 모니터 · 서류함 · 화이트보드" },
      { label: "사용 인원", value: "대표 1명" },
    ],
    anchor: { x: -9.5, y: 1.4, z: 5.5 },
    position: { x: -9.5, z: 5.5 },
    phase: 2,
  },
  {
    id: "room-break",
    name: "직원 휴게실",
    shortName: "휴게실",
    category: "room",
    categoryLabel: "시설",
    description:
      "현장 작업자가 휴식·식사하는 공간. 테이블 4석, 음료 자판기, 정수기, 사물함이 준비되어 있다.",
    specs: [
      { label: "면적", value: "4.6 × 3.6 m (16.6㎡)" },
      { label: "가구", value: "테이블 1 · 의자 4 · 사물함 4칸" },
      { label: "비품", value: "자판기 1 · 정수기 1 · 벽시계" },
      { label: "사용 인원", value: "현장 작업자 2명" },
    ],
    anchor: { x: -4.5, y: 1.3, z: 5.7 },
    position: { x: -4.5, z: 5.7 },
    phase: 2,
  },
  {
    id: "workbench-1",
    name: "작업대",
    shortName: "작업대",
    category: "facility",
    categoryLabel: "설비",
    description:
      "수공구와 게이지를 두고 소형 부품을 수작업으로 다듬는 철제 작업대. 바이스와 부품함이 고정되어 있다.",
    specs: [
      { label: "규격", value: "3.0 × 0.85 m · 높이 0.92 m" },
      { label: "상판", value: "적층 목재 40T · 강철 프레임" },
      { label: "비치 공구", value: "바이스 · 공구함 · 부품함 4" },
      { label: "위치", value: "서측 (원자재 존 남쪽)" },
    ],
    anchor: { x: -9.0, y: 1.1, z: 0.2 },
    position: { x: -9.0, z: 0.2 },
    phase: 2,
  },
  {
    id: "door-shutter",
    name: "대형 셔터 출입문",
    shortName: "셔터",
    category: "facility",
    categoryLabel: "시설",
    description:
      "차량·화물 통행용 전동 롤업 셔터. 열면 상하차 도크와 트럭으로 바로 이어지며, 닫으면 보행자가 통과할 수 없다.",
    specs: [
      { label: "규격", value: "폭 5.0 m × 높이 4.6 m" },
      { label: "구동", value: "전동 롤업 · 벽면 스위치" },
      { label: "재질", value: "컬러강판 슬랫 · 안전 광전센서" },
      { label: "위치", value: "남벽 동측 (출하 존 정면)" },
    ],
    anchor: { x: 6.0, y: 2.4, z: 8.0 },
    position: { x: 6.0, z: 8.0 },
    phase: 2,
  },
  {
    id: "zone-dock",
    name: "트럭 상하차 도크",
    shortName: "상하차 도크",
    category: "exterior",
    categoryLabel: "외부",
    description:
      "5톤 박스 트럭이 셔터 앞에 정차해 완제품을 싣는 야드 구역. 콘크리트 타설 바닥과 완충 범퍼가 설치되어 있다.",
    specs: [
      { label: "도크 폭", value: "5.0 m (셔터 정면)" },
      { label: "상차 차량", value: "5톤 박스 트럭 1대" },
      { label: "바닥", value: "철망 보강 콘크리트 200mm" },
      { label: "안전 설비", value: "휠 스토퍼 · 완충 범퍼" },
    ],
    anchor: { x: 6.5, y: 1.8, z: 12.0 },
    position: { x: 6.5, z: 12.0 },
    phase: 2,
  },
  {
    id: "zone-parking",
    name: "주차장",
    shortName: "주차장",
    category: "exterior",
    categoryLabel: "외부",
    description:
      "임직원·방문 차량용 야외 주차장. 4개 구획 중 2면에 승용차가 주차되어 있다.",
    specs: [
      { label: "구획", value: "4면 (2.0 × 5.2 m)" },
      { label: "바닥", value: "아스팔트 · 백색 차선 도색" },
      { label: "주차 차량", value: "승용차 2대" },
      { label: "위치", value: "야드 서측" },
    ],
    anchor: { x: -8.2, y: 1.0, z: 14.3 },
    position: { x: -8.2, z: 14.3 },
    phase: 2,
  },
];

export const FACILITY_BY_ID: Record<string, FacilityDef> = Object.fromEntries(
  FACILITIES.map((f) => [f.id, f]),
);

/** 좌측 메뉴 (건설 · 기계 · 생산 · 직원 · 연구) */
export interface LeftMenuDef {
  id: "construct" | "machine" | "production" | "staff" | "research";
  label: string;
  /** 이 메뉴에서 실제 동작하는 단계. 3단계(=Phase 3)까지면 활성 */
  activePhase: number;
  phaseTitle: string;
  phaseSummary: string[];
}

export const LEFT_MENUS: LeftMenuDef[] = [
  {
    id: "construct",
    label: "건설",
    activePhase: 4,
    phaseTitle: "Phase 4 구현 — 건설 · 부지 확장",
    phaseSummary: [
      "기계·시설 추가 설치 (터치 배치 모드)",
      "동쪽·북쪽 구역 공장 증축",
      "철거(50% 환급) 및 가동/중지 관리",
    ],
  },
  {
    id: "machine",
    label: "기계",
    activePhase: 5,
    phaseTitle: "Phase 5 구현 — 설비 내구도 · 정비 · 업그레이드",
    phaseSummary: [
      "기계별 내구도·고장·Lv1~3 업그레이드",
      "수리·정비 및 전력·유지보수 비용",
      "상태 비컨(초록·노랑·빨강)과 가동 애니메이션",
    ],
  },
  {
    id: "production",
    label: "생산",
    activePhase: 7,
    phaseTitle: "Phase 5·7 구현 — 생산라인 · 다품종 · 품질 등급 · 시세",
    phaseSummary: [
      "원자재 → 반제품 → 품질 검사 → 완제품 → 출하",
      "불량률 판정·불량품 수량 추적",
      "수동 원자재 발주(50/100개)와 자동 발주 토글",
    ],
  },
  {
    id: "staff",
    label: "직원",
    activePhase: 6,
    phaseTitle: "Phase 6 구현 — 채용 · 교육 · 승진 · 배치",
    phaseSummary: [
      "지원자 풀에서 채용·교육·승진·급여 협상·해고",
      "부서·기계 배치로 생산 속도·불량률·내구도 반영",
      "3D 작업자 NPC와 일일 급여 정산",
    ],
  },
  {
    id: "research",
    label: "연구",
    activePhase: 10,
    phaseTitle: "Phase 10 구현 — 연구개발 · 기술 트리",
    phaseSummary: [
      "자동화(속도·마모·고장) · 소재·품질(단가·불량·품질) · 공정·경영(비용·계약·신용) 3트랙 9기술",
      "자정 RP 적립 + 연구비로 연구 시작 · 게임 시간 진행 · 완료 시 즉시 효과 반영",
      "진행 중 취소 시 연구비 50% 환급 (RP 미환급)",
    ],
  },
];

/** 하단 바 (기업 관리 · 재무 · 거래처 · AI 보고 · 물류 · 통계 · 설정) */
export interface BottomMenuDef {
  id: "company" | "finance" | "contacts" | "ai" | "logistics" | "stats" | "settings";
  label: string;
  /** 이 메뉴가 실제 동작하는 단계. settings는 3단계부터 완전 동작 */
  activePhase: number;
  plannedPhase?: number;
}

export const BOTTOM_MENUS: BottomMenuDef[] = [
  { id: "company", label: "기업 관리", activePhase: 3 },
  { id: "finance", label: "재무", activePhase: 3 },
  { id: "contacts", label: "거래처", activePhase: 8 },
  { id: "ai", label: "AI 보고", activePhase: 9 },
  { id: "logistics", label: "물류", activePhase: 11 },
  { id: "stats", label: "통계", activePhase: 3 },
  { id: "settings", label: "설정", activePhase: 3 },
];

export const DEFAULT_SETTINGS = {
  cameraMode: "third" as CameraMode,
  graphics: "balanced" as GraphicsPreset,
  autosave: true,
  shadows: "medium" as ShadowQuality,
  sound: true,
  lookSensitivity: 1.0,
  fov: 58,
};

export const DEFAULT_SELECTED_FACILITY = "machine-cutter-1";


/* ────────────────────────── Phase 4: 그래픽 프리셋 (모바일 GPU·발열·배터리) ────────────────────────── */
export interface GraphicsProfile {
  preset: GraphicsPreset;
  label: string;
  sub: string;
  /** devicePixelRatio 상한 */
  pixelRatioCap: number;
  /** 그림자 사용 여부 */
  shadows: boolean;
  /** 그림자 해상도 (shadows=false면 0) */
  shadowMapSize: number;
  /** 렌더 프레임 상한 (FPS) */
  maxFps: number;
}

export const GRAPHICS_PROFILES: Record<GraphicsPreset, GraphicsProfile> = {
  saver: {
    preset: "saver",
    label: "절전",
    sub: "30fps · 해상도 1.0x · 그림자 끔",
    pixelRatioCap: 1.0,
    shadows: false,
    shadowMapSize: 0,
    maxFps: 30,
  },
  balanced: {
    preset: "balanced",
    label: "균형",
    sub: "60fps · 해상도 1.5x · 그림자 1024",
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    maxFps: 60,
  },
  quality: {
    preset: "quality",
    label: "고품질",
    sub: "60fps · 해상도 2.0x · 그림자 2048",
    pixelRatioCap: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    maxFps: 60,
  },
};

export const GRAPHICS_PRESETS: GraphicsPreset[] = ["saver", "balanced", "quality"];

export function getGraphicsProfile(preset: GraphicsPreset | undefined | null): GraphicsProfile {
  return GRAPHICS_PROFILES[preset ?? "balanced"] ?? GRAPHICS_PROFILES.balanced;
}

/* ────────────────────────── Phase 4: 부지 확장 (공장 증축) ────────────────────────── */
export interface ExpansionDef {
  side: ExpansionSide;
  name: string;
  description: string;
  cost: number;
  /** 가로(width, X축) / 세로(depth, Z축) 중 늘어나는 치수 */
  axis: "width" | "depth";
  before: number;
  after: number;
  direction: string;
}

export const BASE_BUILDING = {
  minX: -12,
  maxX: 12,
  minZ: -8,
  maxZ: 8,
  width: 24,
  depth: 16,
  wallHeight: 7.0,
  roofY: 7.35,
  area: 384,
} as const;

export const BASE_LOT = { minX: -14.2, maxX: 14.2, minZ: -9.6, maxZ: 27.5 } as const;

export const EXPANSIONS: Record<ExpansionSide, ExpansionDef> = {
  east: {
    side: "east",
    name: "동쪽 구역 확장",
    description: "동쪽 외벽을 8m 밀어내 바닥·벽·지붕·조명·충돌 경계를 확장합니다. 생산 설비를 추가로 배치할 수 있습니다.",
    cost: 12_000_000,
    axis: "width",
    before: 24,
    after: 32,
    direction: "동측 (+X) 8m",
  },
  north: {
    side: "north",
    name: "북쪽 구역 확장",
    description: "북쪽 외벽을 6m 밀어내 공장 세로 길이를 늘립니다. 바닥·벽·지붕·조명·충돌 경계가 함께 확장됩니다.",
    cost: 15_000_000,
    axis: "depth",
    before: 16,
    after: 22,
    direction: "북측 (−Z) 6m",
  },
};

export const EXPANSION_FIELDS: Record<ExpansionSide, { dx: number; dz: number }> = {
  east: { dx: 8, dz: 0 },
  north: { dx: 0, dz: -6 },
};

/* ────────────────────────── Phase 4: 설치 가능 항목 카탈로그 ────────────────────────── */
export interface PlaceableDef {
  kind: PlaceableKind;
  name: string;
  /** 여러 개 설치 시 뒤에 붙는 기본 이름 (예: "CNC 절단기 추가" → "CNC 절단기 #2") */
  baseName: string;
  category: "machine" | "facility";
  categoryLabel: string;
  price: number;
  /** 회전 0 기준 바닥 점유 크기 (w: X축, d: Z축, h: 높이) */
  w: number;
  d: number;
  h: number;
  description: string;
  /** 기계인 경우 생산 역할: cut = 자재→반제품, assemble = 반제품→완제품 */
  stage?: "cut" | "assemble";
  cycleTicks?: number;
  powerKw?: number;
  model?: string;
  specs: { label: string; value: string }[];
}

const MACHINE_SPEC_COMMON = "1틱 = 0.25 게임 분";

export const PLACEABLES: Record<PlaceableKind, PlaceableDef> = {
  cutter: {
    kind: "cutter",
    name: "절단기 추가",
    baseName: "CNC 절단기 추가",
    category: "machine",
    categoryLabel: "기계",
    price: 4_500_000,
    w: 3.0,
    d: 2.0,
    h: 2.75,
    description:
      "탄소강 판재를 CNC로 절단해 반제품(절단 부품)을 생산하는 절단 설비. 기존 절단기와 같은 1공정을 병렬로 담당합니다.",
    stage: "cut",
    cycleTicks: 8,
    powerKw: 15,
    model: "HC-3015",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HC-3015" },
      { label: "정격 출력", value: "15 kW (380V 3상)" },
      { label: "사이클 타임", value: `2.0분 / 개 (${MACHINE_SPEC_COMMON})` },
      { label: "역할", value: "1공정 · 원자재 → 반제품" },
    ],
  },
  press: {
    kind: "press",
    name: "프레스",
    baseName: "유압 프레스",
    category: "machine",
    categoryLabel: "기계",
    price: 3_800_000,
    w: 2.2,
    d: 2.0,
    h: 2.9,
    description:
      "판재를 금형으로 눌러 절단·성형하는 유압 프레스. 원자재를 반제품(성형 부품)으로 가공하는 1공정 설비입니다.",
    stage: "cut",
    cycleTicks: 10,
    powerKw: 11,
    model: "HP-220",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HP-220" },
      { label: "정격 출력", value: "11 kW (유압 210 bar)" },
      { label: "사이클 타임", value: `2.5분 / 개 (${MACHINE_SPEC_COMMON})` },
      { label: "역할", value: "1공정 · 원자재 → 반제품" },
    ],
  },
  cnc: {
    kind: "cnc",
    name: "CNC 가공기",
    baseName: "CNC 정밀 가공기",
    category: "machine",
    categoryLabel: "기계",
    price: 6_500_000,
    w: 2.6,
    d: 2.2,
    h: 2.8,
    description:
      "고속 5축 CNC로 판재를 정밀 가공하는 설비. 원자재를 빠르게 반제품으로 생산합니다.",
    stage: "cut",
    cycleTicks: 6,
    powerKw: 18,
    model: "HV-500",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HV-500" },
      { label: "정격 출력", value: "18 kW (5축)" },
      { label: "사이클 타임", value: `1.5분 / 개 (${MACHINE_SPEC_COMMON})` },
      { label: "역할", value: "1공정 · 원자재 → 반제품" },
    ],
  },
  assembler: {
    kind: "assembler",
    name: "조립기 추가",
    baseName: "자동 조립기 추가",
    category: "machine",
    categoryLabel: "기계",
    price: 5_200_000,
    w: 3.0,
    d: 2.0,
    h: 2.85,
    description:
      "절단 부품에 리벳·부싱을 체결하고 규격을 검사하는 2공정 설비. 반제품을 완제품으로 생산합니다.",
    stage: "assemble",
    cycleTicks: 12,
    powerKw: 9,
    model: "HA-200",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · HA-200" },
      { label: "정격 출력", value: "9 kW (공압 6 bar)" },
      { label: "사이클 타임", value: `3.0분 / 개 (${MACHINE_SPEC_COMMON})` },
      { label: "역할", value: "2공정 · 반제품 → 완제품" },
    ],
  },
  packager: {
    kind: "packager",
    name: "포장기",
    baseName: "자동 포장기",
    category: "machine",
    categoryLabel: "기계",
    price: 2_800_000,
    w: 2.4,
    d: 1.8,
    h: 2.1,
    description:
      "후공정 통합 설비. 반제품을 조립·포장·검사해 완제품으로 마무리하며, 조립기와 같은 2공정을 담당합니다.",
    stage: "assemble",
    cycleTicks: 9,
    powerKw: 6,
    model: "PK-180",
    specs: [
      { label: "제조사 / 모델", value: "한빛머시닝 · PK-180" },
      { label: "정격 출력", value: "6 kW (공압 6 bar)" },
      { label: "사이클 타임", value: `2.25분 / 개 (${MACHINE_SPEC_COMMON})` },
      { label: "역할", value: "2공정 · 반제품 → 완제품" },
    ],
  },
  rack: {
    kind: "rack",
    name: "원자재 보관 랙",
    baseName: "원자재 보관 랙",
    category: "facility",
    categoryLabel: "시설",
    price: 1_200_000,
    w: 2.4,
    d: 0.9,
    h: 2.1,
    description: "탄소강 블랭크와 포장 자재를 적재하는 3단 철제 보관 랙. 원자재 입고 존 옆에 두면 동선이 짧아집니다.",
    specs: [
      { label: "규격", value: "2.4 × 0.9 m · 높이 2.1 m" },
      { label: "적재 정원", value: "3단 · 파렛트 6박스" },
      { label: "재질", value: "강철 프레임 · 목재 선반" },
    ],
  },
  workbench: {
    kind: "workbench",
    name: "작업대",
    baseName: "작업대",
    category: "facility",
    categoryLabel: "시설",
    price: 600_000,
    w: 2.4,
    d: 0.85,
    h: 0.95,
    description: "수공구와 게이지를 두고 소형 부품을 다듬는 철제 작업대. 바이스와 공구함이 함께 설치됩니다.",
    specs: [
      { label: "규격", value: "2.4 × 0.85 m · 높이 0.95 m" },
      { label: "상판", value: "적층 목재 40T · 강철 프레임" },
      { label: "비치 공구", value: "바이스 · 공구함" },
    ],
  },
  vending: {
    kind: "vending",
    name: "휴게 자판기",
    baseName: "휴게 자판기",
    category: "facility",
    categoryLabel: "시설",
    price: 800_000,
    w: 0.95,
    d: 0.7,
    h: 1.9,
    description: "현장 작업자를 위한 음료 자판기. 휴게 공간이나 생산 라인 옆에 설치할 수 있습니다.",
    specs: [
      { label: "규격", value: "0.95 × 0.7 m · 높이 1.9 m" },
      { label: "수용", value: "음료 24종 · 냉장" },
      { label: "전원", value: "220V · 0.4 kW" },
    ],
  },
};

export const PLACEABLE_KINDS: PlaceableKind[] = [
  "cutter",
  "press",
  "cnc",
  "assembler",
  "packager",
  "rack",
  "workbench",
  "vending",
];

export const PLACEABLE_MACHINE_KINDS: MachineKind[] = ["cutter", "press", "cnc", "assembler", "packager"];

/** 기계 종류 → 생산 단계 (cut: 원자재→반제품, assemble: 반제품→완제품) */
export function getMachineStage(kind: MachineKind): "cut" | "assemble" {
  return kind === "cutter" || kind === "press" || kind === "cnc" ? "cut" : "assemble";
}

/** 철거 환급률 (구매가의 50%) */
export const DEMOLISH_REFUND_RATE = 0.5;

export function getExpansionCost(side: ExpansionSide): number {
  return EXPANSIONS[side].cost;
}
