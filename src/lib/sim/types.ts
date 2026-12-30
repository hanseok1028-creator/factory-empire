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
  | "production";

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
  /** 현재 불량률 (0~1) */
  defectRate: number;
  /** Lv1 · 내구도 100% 기준 불량률 (0~1) */
  baseDefectRate: number;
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
