/**
 * FACTORY EMPIRE — 시뮬레이션 코어 타입 정의
 * 모든 상태는 JSON 직렬화 가능한 순수 데이터이며, 결정적(deterministic) 틱 엔진이 갱신한다.
 */

export type GameSpeed = 0 | 1 | 4 | 10;
export type CameraMode = "first" | "third" | "manage";
export type ShadowQuality = "low" | "medium" | "high";
export type MachineKind = "cutter" | "assembler" | "press" | "cnc" | "packager";
export type GraphicsPreset = "saver" | "balanced" | "quality";
export type ExpansionSide = "east" | "north";
export type PlaceableKind =
  | "cutter"
  | "press"
  | "cnc"
  | "assembler"
  | "packager"
  | "rack"
  | "workbench"
  | "vending";
export type MachineStatus = "running" | "idle" | "starved" | "blocked" | "off" | "broken";
export type FacilityCategory = "machine" | "zone" | "room" | "facility" | "exterior";
export type Tone = "good" | "warn" | "bad" | "neutral" | "info";

/* ────────────────────────── Phase 7: 제품 · 품질 등급 · 시장 · 금융 ────────────────────────── */
export type ProductId = "hb-100" | "hp-200" | "he-300";
export type QualityGrade = "S" | "A" | "B";
export type MarketCycle = "stable" | "boom" | "recession";

/** Phase 7: 시장·경기·품질 등급 상태 (모두 결정적) */
export interface EconomyState {
  /** 현재 경기 사이클 (안정 / 호황 / 침체) */
  cycle: MarketCycle;
  /** 현재 사이클 시작 일차 (포함) */
  cycleStartDay: number;
  /** 현재 사이클 종료 일차 (포함) — 다음 날 새 사이클 */
  cycleEndDay: number;
  /** 오늘 원자재 시세 (원/개) — 3,800 ~ 5,400 */
  materialPrice: number;
  /** 오늘 완제품 수요 배율 — 0.90 ~ 1.15 */
  demandMultiplier: number;
  /** 최근 품질 검사 구간으로 판정한 품질 등급 (S +12% / A 0% / B −8%) */
  qualityGrade: QualityGrade;
  /** 현재 품질 등급 판정 구간의 누적 검사/불량 수 (구간이 차면 등급 재판정 후 초기화) */
  qWindowInspected: number;
  qWindowDefects: number;
  /** 다음 주간 법인세 정산 일차 */
  nextTaxDay: number;
  /** 직전 세금 정산 시점의 누적 매출 (구간 손익 계산 기준) */
  taxLastRevenue: number;
  /** 직전 세금 정산 시점의 누적 비용(세금 제외) */
  taxLastExpense: number;
  /** 직전 정산 법인세 */
  lastTaxAmount: number;
  /** 누적 세금 정산 횟수 */
  taxSettlements: number;
  /** 파산 위험 경고 로그를 이미 남겼는지 (자금이 기준 위로 회복되면 해제) */
  bankruptcyWarned: boolean;
}

/** Phase 7: 은행 대출 · 기업 신용도 상태 */
export interface FinanceState {
  /** 기업 신용도 0~100 (기본 70) */
  creditScore: number;
  /** 대출 잔액 (원) */
  loanBalance: number;
  /** 누적 대출 실행액 (원) */
  totalBorrowed: number;
  /** 누적 원금 상환액 (원) */
  totalRepaid: number;
  /** 누적 대출 실행 횟수 */
  loanCount: number;
}

/* ────────────────────────── Phase 9: AI 경영 비서 (결정적 보고·제안) ────────────────────────── */
export type AiProposalKind =
  | "repair_machine"
  | "buy_raw"
  | "train_employee"
  | "negotiate_salary"
  | "deliver_contract"
  | "switch_product";

export type AiLogStatus = "approved" | "dismissed";

/** Phase 9: 승인·보류한 AI 제안의 처리 이력 1건 (최신이 앞) */
export interface AiLogEntry {
  /** 결정적 제안 id — `${kind}:${targetId}:d${day}` */
  proposalId: string;
  kind: AiProposalKind;
  /** 담당 직원 (재직 직원이 없을 때만 null) */
  employeeId: string | null;
  employeeName: string;
  title: string;
  status: AiLogStatus;
  /** 처리 시점의 clock.elapsedTicks */
  tick: number;
  /** 처리 시점의 일차 */
  day: number;
  message: string;
  cost?: number;
  amount?: number;
}

/* ────────────────────────── Phase 10: 연구개발 · 기술 트리 ────────────────────────── */
export type ResearchTrack = "자동화" | "소재·품질" | "공정·경영";

/** Phase 10: 기술 1종의 수치 효과 (모두 가산 합산, 배율은 research.ts 가 계산) */
export interface ResearchTechEffects {
  /** 생산 속도 + (예: 0.12 = +12%) */
  speedBonus?: number;
  /** 기계 마모율 − (예: 0.25 = −25%) */
  wearReduction?: number;
  /** 고장 확률 − */
  failureReduction?: number;
  /** 출하 단가 + */
  priceBonus?: number;
  /** 불량률 − */
  defectReduction?: number;
  /** S/A 품질 등급 기준 완화 (+) */
  qualityThresholdRelax?: number;
  /** 관리·전기료 − */
  overheadReduction?: number;
  /** 계약 납품 금액 + */
  contractBonus?: number;
  /** 위약금 − */
  penaltyReduction?: number;
  /** 유지보수·전력비 − */
  powerReduction?: number;
  /** 자정 신용도 추가 상승 (+0.2) */
  creditDailyBonus?: number;
}

/** Phase 10: 연구 기술 노드 1개 (결정적 카탈로그) */
export interface ResearchTechDef {
  id: string;
  name: string;
  track: ResearchTrack;
  tier: 1 | 2 | 3;
  /** 연구비 (원) — 시작 시 자금 차감 */
  costCash: number;
  /** 필요 연구 포인트 (RP) — 시작 시 차감 */
  costRp: number;
  /** 소요 게임 시간 (시간) */
  durationHours: number;
  /** 선행 기술 id 목록 (모두 완료되어야 시작 가능) */
  requires: string[];
  /** 효과 한 줄 요약 */
  effectLabel: string;
  effects: ResearchTechEffects;
  description: string;
}

/** Phase 10: 진행 중인 연구 1건 (한 번에 1개만) */
export interface ActiveResearch {
  techId: string;
  /** 남은 게임 시간 (시간) */
  remainingHours: number;
  /** 시작 시점의 총 소요 시간 (시간) */
  totalHours: number;
}

/** Phase 10: 연구개발 상태 (RP · 완료 기술 · 진행 중 연구) */
export interface ResearchState {
  /** 연구 포인트 (자정 정산으로 적립) */
  rp: number;
  /** 완료한 기술 id (획득 순서) */
  unlockedTechs: string[];
  /** 진행 중인 연구 (없으면 null) */
  activeResearch: ActiveResearch | null;
}

/** Phase 10: 연구 조작 (시작 · 취소) */
export type ResearchOp = { type: "start"; techId: string } | { type: "cancel" };

/** Phase 10: 완료 기술을 실제 계산에 반영하기 위한 수정자 묶음 (getResearchModifiers 산출) */
export interface ResearchModifiers {
  unlockedCount: number;
  speedBonus: number;
  /** 생산 속도 배율 (1 + speedBonus) */
  speedMult: number;
  wearReduction: number;
  /** 마모 배율 (1 − wearReduction) */
  wearMult: number;
  failureReduction: number;
  /** 고장 확률 배율 */
  failureMult: number;
  priceBonus: number;
  /** 출하 단가 배율 */
  priceMult: number;
  defectReduction: number;
  /** 불량률 배율 */
  defectMult: number;
  qualityThresholdRelax: number;
  /** S/A 등급 기준 배율 (1 + relax) */
  qualityThresholdMult: number;
  overheadReduction: number;
  /** 관리·전기료 배율 */
  utilitiesMult: number;
  contractBonus: number;
  penaltyReduction: number;
  /** 위약금 배율 */
  penaltyMult: number;
  powerReduction: number;
  /** 유지보수비 배율 */
  maintenanceMult: number;
  /** 전력비 배율 */
  powerCostMult: number;
  /** 자정 신용도 추가 상승 */
  creditDailyBonus: number;
}

/* ────────────────────────── Phase 11: 물류 · 창고 · 운송 ────────────────────────── */
export type TransportKind = "raw_order" | "raw_delivery" | "batch_shipment" | "contract_delivery";
export type WarehouseLevel = 1 | 2 | 3 | 4;

/** Phase 11: 운송 이력 1건 (최신이 앞) */
export interface ShipmentLogEntry {
  kind: TransportKind;
  /** 유형 라벨 (예: 원자재 입고 · 제품 출하 · 계약 납품) */
  typeLabel: string;
  /** 품목 라벨 (예: '원자재 100개' · 'HB-100 5개 배치') */
  label: string;
  qty: number;
  /** 출발 시각 (clock.elapsedTicks) */
  departTick: number;
  /** 도착 예정 시각 (clock.elapsedTicks) */
  arriveTick: number;
  /** 운송비 (원) */
  cost: number;
  /** 급행 운송 여부 */
  express: boolean;
  /** 도착 완료 여부 (엔진 틱이 도착 시각에 true 로 갱신) */
  completed: boolean;
}

/** Phase 11: 물류 · 창고 · 운송 상태 */
export interface LogisticsState {
  /** 창고 레벨 1~4 (수용 300 / 600 / 1,000 / 1,600개) */
  warehouseLevel: WarehouseLevel;
  /** 원자재 안전재고 목표치 (20~200, 기본 40) */
  safetyStock: number;
  /** 보유 트럭 대수 1~4 (기본 5톤 트럭 1대) */
  truckCount: number;
  /** 급행 운송 모드 (운송비 ×1.45 · 소요 시간 1/3 · 계약 신뢰도 +1) */
  expressMode: boolean;
  /** 최근 운송 이력 (최신이 앞 · 최대 12건) */
  shipmentLogs: ShipmentLogEntry[];
}

/** Phase 11: 물류 조작 */
export type LogisticsOp =
  | { type: "upgrade-warehouse" }
  | { type: "buy-truck" }
  | { type: "set-safety-stock"; value: number }
  | { type: "set-express"; enabled: boolean };

/* ────────────────────────── Phase 12: 재무 · 회계 · 투자 ────────────────────────── */
export type InvestmentProductId = "mmf" | "bond" | "stock-index";

/** Phase 12: 일별 재무 스냅샷 1건 (자정 정산 직후 기록) */
export interface DailySnapshot {
  /** 마감 일차 (해당 일자 영업이 끝난 날 = 자정 직전 일차) */
  day: number;
  /** 일 증분 매출 (원) */
  revenue: number;
  /** 일 증분 비용 (원) */
  expenses: number;
  /** 일 순이익 = revenue − expenses */
  netProfit: number;
  /** 기말 보유 자금 (원) */
  cash: number;
  /** 기말 대출 잔액 (원) */
  loanBalance: number;
  /** 기말 기업가치 (EV = 순자산 + 최근 일이익×10 + 거래처 신뢰도 보너스) */
  enterpriseValue: number;
}

/** Phase 12: 투자 상품 보유 1건 */
export interface Deposit {
  /** 'dep-1' … */
  id: string;
  product: InvestmentProductId;
  /** 원금 (₩1,000,000 / ₩5,000,000) */
  principal: number;
  openedDay: number;
  openedTick: number;
  /** 만기 일차 (채권형 = 가입일 + 7일 · 나머지 null) */
  maturityDay: number | null;
  /** 누적 이자·평가손익 (원) — 산업 인덱스 펀드는 음수 가능 */
  accrued: number;
}

/** Phase 12: 재무 · 회계 · 투자 상태 */
export interface AccountingState {
  /** 최근 30일 일별 재무 스냅샷 (오래된 순) */
  dailySnapshots: DailySnapshot[];
  /** 보유 투자 상품 (최대 12건) */
  deposits: Deposit[];
  /** 누적 투자 가입액 (원) */
  totalInvested: number;
  /** 누적 해지·만기 상환액 (원 · 원금+실현손익) */
  totalWithdrawn: number;
  /** 누적 실현 투자손익 (원 · 해지·만기 시 확정, 음수 가능) */
  totalInvestmentIncome: number;
  /** 직전 마감 스냅샷 시점의 누적 매출 (일 증분 계산 기준) */
  lastCloseRevenue: number;
  /** 직전 마감 스냅샷 시점의 누적 비용 (일 증분 계산 기준) */
  lastCloseExpenses: number;
}

/** Phase 12: 재무 · 투자 조작 */
export type AccountingOp =
  | { type: "invest"; product: InvestmentProductId; amount: number }
  | { type: "withdraw"; depositId: string };

/* ────────────────────────── Phase 13: 시장 · 경쟁기업 · 돌발 이벤트 ────────────────────────── */
export type CompetitorStyle = "price" | "premium" | "tech";

/** Phase 13: 경쟁기업 1곳 (결정적 상태) */
export interface CompetitorState {
  /** 'daesung' | 'seojin' | 'mirae' */
  id: string;
  name: string;
  style: CompetitorStyle;
  /** 시장 점유율 (%) — 소수 1자리 · 한빛정밀과 합쳐 100.0 */
  share: number;
  /** 가격 지수 (한빛정밀 기준 100 · 낮을수록 저가 공세) */
  priceIndex: number;
  /** 품질 점수 0~100 */
  qualityScore: number;
  /** 직전 자정 대비 점유율 변동 (%p) */
  growthDelta: number;
}

/** Phase 13: 돌발 시장 이벤트 id 6종 (긍정 3 · 위기 3) */
export type MarketEventId =
  | "special_orders"
  | "gov_subsidy"
  | "tariff_cut"
  | "material_shortage"
  | "power_peak"
  | "rival_dumping";

export type MarketEventKind = "positive" | "crisis";

/** Phase 13: 위기 대응 조치 — 원자재 비축 할인 구매 / 긴급 절감 모드 / 대응 보류 */
export type MarketEventResponse = "stockpile" | "austerity" | "hold";

/** Phase 13: 현재 활성 돌발 이벤트 1건 */
export interface ActiveMarketEvent {
  id: MarketEventId;
  /** 발생 일차 (자정에 발생) */
  startDay: number;
  /** 종료 일차 (포함) — 이 일차까지 효과 적용, 다음 자정에 해제 */
  endDay: number;
  /** 플레이어가 선택한 대응 조치 (없으면 null) */
  response: MarketEventResponse | null;
  /** 발생 시퀀스 — 이력 id `evt-${seq}` */
  seq: number;
}

/** Phase 13: 돌발 이벤트 이력 1건 (최신이 앞) */
export interface MarketEventLogEntry {
  id: string; // 'evt-1' …
  eventId: MarketEventId;
  name: string;
  kind: MarketEventKind;
  startDay: number;
  endDay: number;
  response: MarketEventResponse | null;
  effectSummary: string;
  /** 정부 보조금 등 즉시 현금 유입 (원) */
  amount?: number;
}

/** Phase 13: 시장 · 경쟁 · 돌발 이벤트 상태 */
export interface MarketState {
  /** 경쟁기업 3곳 (고정 순서: 대성정밀 · 서진테크 · 미래산업) */
  competitors: CompetitorState[];
  /** 한빛정밀 시장 점유율 (%) — 소수 1자리 */
  playerShare: number;
  /** 현재 활성 돌발 이벤트 (없으면 null) */
  activeEvent: ActiveMarketEvent | null;
  /** 최근 이벤트 이력 (최신이 앞 · 최대 10건) */
  eventHistory: MarketEventLogEntry[];
  /** 누적 정부 제조 보조금 (원) — totalRevenue 에도 계상 */
  totalSubsidy: number;
  /** 다음 이벤트 시퀀스 번호 */
  nextEventSeq: number;
  /** 마지막 이벤트 종료 일차 (이력이 없으면 0) */
  lastEventDay: number;
}

/** Phase 13: 위기 대응 조작 */
export type MarketOp = { type: "respond"; response: MarketEventResponse };

/* ────────────────────────── Phase 14: 다중 공장 · 기업 그룹 · 승급 ────────────────────────── */
/** 기업 등급 5단계: 1 스타트업 공방 → 5 글로벌 제조 제국(엔딩) */
export type GroupTier = 1 | 2 | 3 | 4 | 5;
/** 지점 공장 id — 제1공장(현재 3D 공장)은 항상 가동이며 group.plants 에는 지점 공장만 담는다 */
export type PlantId = "plant-2" | "plant-3";
/** 지점 공장 자동화 레벨 1~3 */
export type PlantLevel = 1 | 2 | 3;

/** Phase 14: 설립된 지점 공장 1곳 */
export interface PlantState {
  id: PlantId;
  name: string;
  /** 가동 여부 (일시중지 시 일일 수익 0 · 재개 가능) */
  active: boolean;
  /** 자동화 레벨 1~3 */
  level: PlantLevel;
  /** 설립 일차 */
  establishedDay: number;
}

/** Phase 14: 기업 그룹 상태 (기업 등급 · 지점 공장 · 누적 지점 수익 · 엔딩) */
export interface GroupState {
  /** 기업 등급 1~5 */
  tier: GroupTier;
  /** 설립된 지점 공장 (제2공장 → 제3공장 순 · 미설립이면 없음) */
  plants: PlantState[];
  /** 누적 지점 공장 수익 (원 · totalRevenue 에도 계상) */
  totalPlantRevenue: number;
  /** 5단계 글로벌 제조 제국(엔딩) 달성 여부 — tier === 5 와 항상 일치 */
  endingAchieved: boolean;
}

/** Phase 14: 기업 그룹 조작 (설립 · 업그레이드 · 가동 토글) */
export type GroupOp =
  | { type: "establish"; plantId: PlantId }
  | { type: "upgrade"; plantId: PlantId }
  | { type: "toggle"; plantId: PlantId };

/* ────────────────────────── Phase 8: 거래처 · 계약 · 납품 ────────────────────────── */
export type ClientScale = "소" | "중" | "대";

/** Phase 8: B2B 거래처 상태 */
export interface ClientState {
  id: string; // 'daehan' | 'sejin' | 'hangang' | 'next' | 'dongyang'
  name: string;
  industry: string;
  scale: ClientScale;
  /** 선호 제품 (제안 풀에서 이 중 하나가 선택된다) */
  preferredProducts: ProductId[];
  /** 요구 품질 등급 (이 등급 이상이어야 전액 납품) */
  requiredQuality: QualityGrade;
  /** 신뢰도 0~100 (기본 50) */
  trust: number;
  /** 장기 거래처 보너스 (신뢰도 80 이상 → 계약 단가 +8%) */
  isLongTerm: boolean;
  completedContracts: number;
  failedContracts: number;
}

/** Phase 8: 수주 제안 (결정적 시드 생성 풀) */
export interface ContractOffer {
  id: string; // 'offer-1' …
  clientId: string;
  productId: ProductId;
  quantity: number;
  requiredQuality: QualityGrade;
  /** 납품 기한 (수락일로부터 일수) */
  deadlineDays: number;
  /** 계약 금액 (장기 거래처 +8% 보너스 적용 전 기준 금액) */
  baseAmount: number;
  /** 위약금 (기한 초과 시 차감) */
  penalty: number;
}

/** Phase 8: 진행 중인 수주 계약 */
export interface ActiveContract {
  id: string; // 'contract-1' …
  offerId: string;
  clientId: string;
  productId: ProductId;
  quantity: number;
  requiredQuality: QualityGrade;
  /** 수락 시점에 확정된 계약 금액 (장기 거래처 +8% 포함) */
  amount: number;
  /** 기한 초과 시 위약금 */
  penalty: number;
  acceptedDay: number;
  /** 이 날짜까지 납품하면 정상 (다음 날 자정에 초과 처리) */
  dueDay: number;
}

/** Phase 8: 수주 제안 풀 · 진행 계약 · 시퀀스 */
export interface ContractsState {
  offers: ContractOffer[];
  active: ActiveContract[];
  /** 다음 수주 제안 id 번호 */
  offerSeq: number;
  /** 다음 계약 id 번호 */
  contractSeq: number;
}

/* ────────────────────────── Phase 6: 직원(인사) 시스템 ────────────────────────── */
export type EmployeeRole = "production" | "quality" | "maintenance" | "office";
export type EmployeeRank = "사원" | "대리" | "과장" | "팀장";
/** 부서 id: 생산부 / 품질관리부 / 설비보전 / 인사·사무 */
export type DepartmentId = "production" | "quality" | "maintenance" | "office";
export type EmployeePayType = "daily" | "monthly";
export type EmployeePersonality = "성실" | "활발" | "신중" | "까다로움" | "낙천적";
export type EmployeeShift = "day" | "night" | "rest";
export type EmployeeStatus = "working" | "resting" | "idle" | "resign_risk";

/** Phase 6: 개별 직원 상태 */
export interface EmployeeState {
  id: string; // 'emp-1' …
  name: string;
  age: number;
  role: EmployeeRole;
  rank: EmployeeRank;
  department: DepartmentId;
  /** 일급(daily)은 원/일, 월급(monthly)은 원/월 */
  salary: number;
  payType: EmployeePayType;
  /** 경력 개월 */
  experience: number;
  /** 숙련도 0~100 */
  skill: number;
  /** 업무 능력 0.7~1.4 (숙련도·직급·만족도·피로도·성격으로 산출) */
  efficiency: number;
  personality: EmployeePersonality;
  /** 만족도 0~100 */
  satisfaction: number;
  /** 피로도 0~100 */
  fatigue: number;
  shift: EmployeeShift;
  /** 배정된 기계 id (없으면 null) */
  assignedMachineId: string | null;
  status: EmployeeStatus;
  /** 피로 휴식(휴게실) 중 여부 */
  onBreak: boolean;
  /** 퇴사 위험(피로 100 지속 또는 만족도 20 미만 지속) 누적 게임 시간 */
  dangerHours: number;
  hiredDay: number;
}

/** Phase 6: 채용 지원자 (결정적 시드 생성 풀) */
export interface ApplicantState {
  id: string; // 'app-1' …
  name: string;
  age: number;
  role: EmployeeRole;
  rank: EmployeeRank;
  department: DepartmentId;
  payType: EmployeePayType;
  /** 희망 급여 (payType 단위 — 일급은 원/일, 월급은 원/월) */
  expectedSalary: number;
  /** 채용 계약금 (원) */
  signingBonus: number;
  skill: number;
  experience: number;
  personality: EmployeePersonality;
}

/** Phase 6: 직원 상세 시트 데이터 */
export interface EmployeeDetailView {
  employee: EmployeeState;
  roleLabel: string;
  departmentLabel: string;
  statusLabel: string;
  statusTone: Tone;
  dailyPay: number;
  expectedDailyPay: number;
  assignedMachineName: string | null;
  nextRank: EmployeeRank | null;
  promoteReady: boolean;
  promoteSkillNeed: number | null;
  promoteExpNeed: number | null;
  trainCost: number;
  trainDisabled: boolean;
  trainReason?: string;
  raiseTarget: number;
  raiseTargetDaily: number;
  fireSeverance: number;
  fireDisabled: boolean;
  fireReason?: string;
  warning?: string;
}

/** Phase 6: 직원 상세 시트·직원 패널에서 실행하는 조작 */
export type StaffOp =
  | { type: "hire"; applicantId: string }
  | { type: "train"; employeeId: string }
  | { type: "promote"; employeeId: string }
  | { type: "raise"; employeeId: string }
  | { type: "fire"; employeeId: string }
  | { type: "assign-machine"; employeeId: string; machineId: string | null }
  | { type: "assign-dept"; employeeId: string; department: DepartmentId }
  | { type: "set-shift"; employeeId: string; shift: EmployeeShift };

export interface SpecItem {
  label: string;
  value: string;
}

export interface RuntimeItem {
  label: string;
  value: string;
  tone?: Tone;
}

export interface FacilityDef {
  id: string;
  name: string;
  shortName: string;
  category: FacilityCategory;
  categoryLabel: string;
  description: string;
  specs: SpecItem[];
  /** 3D 씬에서 카메라 투영·하이라이트 기준점 (월드 좌표, 미터) */
  anchor: { x: number; y: number; z: number };
  /** 평면 중심 좌표 (미터) */
  position: { x: number; z: number };
  /** 구현 완료 단계 */
  phase: number;
}

export type EventType =
  | "system"
  | "info"
  | "delivery"
  | "shipment"
  | "finance"
  | "facility"
  | "production"
  | "contract"
  | "market"
  | "group";

export interface EventLogEntry {
  id: number;
  /** 기록 시점의 clock.elapsedTicks */
  tick: number;
  type: EventType;
  message: string;
  /** 재무 이벤트의 부호 있는 금액(원). 양수 = 수입, 음수 = 지출 */
  amount?: number;
}

export interface MachineState {
  id: string; // 'cutter-1' | 'assembler-1' | 'm-built-1' …
  facilityId: string; // FacilityDef.id 와 연결
  kind: MachineKind;
  name: string;
  enabled: boolean;
  /** 현재 사이클 진행 틱 (0 .. cycleTicks) */
  progressTicks: number;
  /** 1 사이클에 필요한 틱 수 (1틱 = 0.25 게임 분) — 업그레이드 반영 */
  cycleTicks: number;
  /** Phase 5: 업그레이드 전 기준 사이클 틱 (Lv 별 cycleTicks 계산 기준) */
  baseCycleTicks: number;
  /** 누적 가공 수량 (불량 포함) */
  unitsDone: number;
  /** 누적 가동 틱 */
  runtimeTicks: number;
  /** Phase 5: 내구도 0~100 (%) */
  durability: number;
  /** Phase 5: 고장 상태 — 생산 중단, 수리 필요 */
  broken: boolean;
  /** Phase 5: 업그레이드 레벨 1~3 */
  level: 1 | 2 | 3;
  /** Phase 5: 정격 전력 소비량 (kW, Lv1 기준) */
  powerKw: number;
}

export interface CompanyState {
  name: string;
  factoryName: string;
  tier: number;
  foundedDate: string;
  cash: number;
  totalRevenue: number;
  totalExpenses: number;
  expenseBreakdown: {
    material: number;
    processing: number;
    assembly: number;
    utilities: number;
    rent: number;
    /** Phase 4: 시설·기계 설치 및 부지 확장 투자 (철거 환급 시 차감) */
    capital: number;
    /** Phase 5: 설비 전력비 (가동 중 기계 실측 kWh × 단가) */
    power: number;
    /** Phase 5: 정비·수리비 + 일일 유지보수비 */
    maintenance: number;
    /** Phase 6: 인건비 (일일 급여 정산 + 채용 계약금 + 교육비 + 퇴직금) */
    payroll: number;
    /** Phase 7: 대출 이자 (일일 자동 납부) */
    interest: number;
    /** Phase 7: 법인세 (주간 간이 정산) */
    tax: number;
    /** Phase 8: 거래처 계약 기한 초과 위약금 */
    penalty: number;
    /** Phase 10: 연구개발비 (기술 연구 시작 시 차감 · 취소 시 50% 환급 차감) */
    research: number;
    /** Phase 11: 물류·운송비 (출하·납품·원자재 발주 운송비 + 트럭 일일 유지비) */
    logistics: number;
  };
}

/** Phase 4: 공장 증축(부지 확장) 상태 */
export interface ExpansionState {
  /** 동쪽 구역 확장 (+8m, 가로 24m → 32m) */
  east: boolean;
  /** 북쪽 구역 확장 (+6m, 세로 16m → 22m) */
  north: boolean;
}

/** Phase 4: 3D 공장 바닥에 설치한 시설·기계 */
export interface PlacedObject {
  id: string;
  kind: PlaceableKind;
  /** 바닥 중심 좌표 (미터) */
  x: number;
  z: number;
  /** 90도 회전 횟수 (0..3) */
  rot: 0 | 1 | 2 | 3;
  /** 기계 가동 여부 (시설은 항상 true) */
  enabled: boolean;
  installedDay: number;
  /** 구매 가격 (철거 환급 50% 기준) */
  purchasePrice: number;
  /** 이 객체와 연결된 MachineState.id (기계인 경우) */
  machineId?: string;
}

export interface ClockState {
  /** 1일차 = 1 */
  day: number;
  /** 자정 기준 틱 (0 .. 5759). 1틱 = 0.25분 */
  tickOfDay: number;
  /** 시작 이후 경과 틱 (정수, 결정적) */
  elapsedTicks: number;
  /** 1틱 미만의 이월 게임 분 (0 .. 0.25) */
  carry: number;
  speed: GameSpeed;
}

export interface InventoryState {
  rawMaterial: number;
  cutParts: number;
  finishedGoods: number;
  /** Phase 5: 원자재 자동 발주 토글 (끄면 수동 발주만) */
  autoOrder: boolean;
}

export interface ProductionState {
  productId: string;
  unitsProduced: number;
  unitsShipped: number;
  batchesShipped: number;
  deliveriesReceived: number;
  lastBatchRevenue: number;
  /** Phase 5: 품질 검사 무작위 판정 누적 불량품 수 */
  defects: number;
  /** Phase 5: 품질 검사 누적 수량 (불량 + 양품) */
  inspected: number;
  /** Phase 5: 수동 원자재 발주 횟수 */
  manualOrders: number;
  /** Phase 5: 누적 전력 소비량 (kWh) */
  powerKwh: number;
  /** Phase 5: 이번 정산 시간(1시간) 동안 누적한 kW·틱 (kWh 환산 전) */
  powerKwTicks: number;
}

export interface FacilitiesState {
  shutterOpen: boolean;
}

export interface SettingsState {
  cameraMode: CameraMode;
  /** Phase 4: 모바일 GPU·배터리 그래픽 프리셋 */
  graphics: GraphicsPreset;
  autosave: boolean;
  shadows: ShadowQuality;
  sound: boolean;
  /** 카메라 드래그/터치 감도 배율 (0.5 .. 2.0) */
  lookSensitivity: number;
  /** 1인칭/3인칭 시야각 (45 .. 75) */
  fov: number;
}

export interface FactoryEmpireState {
  schema: "factory-empire-state";
  version: 1;
  company: CompanyState;
  clock: ClockState;
  machines: MachineState[];
  inventory: InventoryState;
  production: ProductionState;
  facilities: FacilitiesState;
  eventLog: EventLogEntry[];
  nextEventId: number;
  settings: SettingsState;
  /** Phase 4: 설치한 시설·기계 */
  built: PlacedObject[];
  /** Phase 4: 부지 확장(증축) 상태 */
  expansion: ExpansionState;
  /** Phase 6: 재직 직원 목록 */
  employees: EmployeeState[];
  /** Phase 6: 채용 지원자 풀 */
  applicants: ApplicantState[];
  /** Phase 6: 지원자 결정적 생성 시퀀스 (다음 지원자 id 번호) */
  applicantSeq: number;
  /** Phase 7: 시장·경기·품질 등급 상태 */
  economy: EconomyState;
  /** Phase 7: 대출·신용도 상태 */
  finance: FinanceState;
  /** Phase 7: 비활성 제품의 완제품 재고 (활성 제품 재고는 inventory.finishedGoods) */
  productStock: Record<string, number>;
  /** Phase 8: B2B 거래처 5곳 */
  clients: ClientState[];
  /** Phase 8: 수주 제안 풀 · 진행 계약 */
  contracts: ContractsState;
  /** Phase 9: AI 제안 처리 이력 (최신이 앞 · 최대 60건) */
  aiLogs: AiLogEntry[];
  /** Phase 9: 보류(무시)한 제안 id 목록 (최신이 앞 · 최대 200건) */
  dismissedProposals: string[];
  /** Phase 10: 연구개발 · 기술 트리 상태 */
  research: ResearchState;
  /** Phase 11: 물류 · 창고 · 운송 상태 */
  logistics: LogisticsState;
  /** Phase 12: 재무 · 회계 · 투자 상태 (일별 스냅샷 · 투자 상품) */
  accounting: AccountingState;
  /** Phase 13: 시장 · 경쟁기업 · 돌발 이벤트 상태 */
  market: MarketState;
  /** Phase 14: 기업 그룹 (기업 등급 · 다중 공장 · 엔딩) */
  group: GroupState;
}

/** Phase 5: 기계 상세 조작 정보 (수리·업그레이드) */
export interface MachineOpsDetail {
  machineId: string;
  level: number;
  maxLevel: number;
  durability: number;
  broken: boolean;
  /** 현재 유효 전력 소비 (kW) */
  powerKw: number;
  /** Lv1 기준 정격 전력 (kW) */
  basePowerKw: number;
  /** 현재 불량률 (0~1) — 배정 직원 효과 반영 */
  defectRate: number;
  /** Lv1 · 내구도 100% 기준 불량률 (0~1) */
  baseDefectRate: number;
  /** Phase 6: 배정 직원 인력 효과 */
  workforce: {
    count: number;
    names: string[];
    speedFactor: number;
    defectMultiplier: number;
    wearMultiplier: number;
  };
  repairCost: number;
  repairDisabled: boolean;
  repairReason?: string;
  /** 최대 레벨이면 null */
  upgradeCost: number | null;
  upgradeDisabled: boolean;
  upgradeReason?: string;
  nextLevel: number | null;
  /** 다음 레벨의 사이클 틱 (표시용) */
  nextCycleTicks: number | null;
  maintenancePerDay: number;
}

/** Phase 5: 원자재 입고 존 상세의 수동 발주·자동 발주 정보 */
export interface ProcurementDetail {
  autoOrder: boolean;
  unitPrice: number;
  rawQty: number;
  rawCapacity: number;
  buy50: { qty: number; cost: number; disabled: boolean; reason?: string };
  buy100: { qty: number; cost: number; disabled: boolean; reason?: string };
}

/** 선택된 시설의 상세 패널 데이터 (selectors에서 생성) */
export interface FacilityDetail {
  def: FacilityDef;
  statusLabel: string;
  statusTone: Tone;
  runtime: RuntimeItem[];
  progress?: { value: number; label: string };
  action?: {
    id: "toggle-shutter" | "toggle-machine";
    label: string;
    targetId?: string;
    disabled?: boolean;
    reason?: string;
  };
  /** Phase 4: 설치한 시설·기계 철거 (50% 환급) */
  demolish?: {
    id: "demolish";
    label: string;
    targetId: string;
    refund: number;
  };
  /** Phase 5: 기계 수리·업그레이드 정보 */
  machineOps?: MachineOpsDetail;
  /** Phase 5: 원자재 입고 존 수동/자동 발주 정보 */
  procurement?: ProcurementDetail;
  /** Phase 5: 고장 경고 문구 */
  warning?: string;
  /** Phase 4: 새로 설치한 시설 여부 */
  placed?: boolean;
}

/** Phase 5: 상세 패널에서 실행하는 조작 */
export type DetailOpType = "repair" | "upgrade" | "buy-raw" | "toggle-auto-order";

/** Phase 7: 재무(대출·상환) 조작 */
export type FinanceOp =
  | { type: "take-loan"; amount: number }
  | { type: "repay-loan"; amount: number | "full" };

/** Phase 8: 거래처 계약 조작 (수락 · 납품 · 취소) */
export type ContractsOp =
  | { type: "accept"; offerId: string }
  | { type: "deliver"; contractId: string }
  | { type: "cancel"; contractId: string };
