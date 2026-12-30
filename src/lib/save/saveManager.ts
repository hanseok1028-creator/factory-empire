import type {
  AccountingState,
  ActiveContract,
  ActiveMarketEvent,
  AiLogEntry,
  AiLogStatus,
  AiProposalKind,
  ApplicantState,
  CameraMode,
  ClientState,
  CompetitorState,
  ContractsState,
  ContractOffer,
  DailySnapshot,
  DepartmentId,
  Deposit,
  EconomyState,
  EmployeePayType,
  EmployeePersonality,
  EmployeeRank,
  EmployeeRole,
  EmployeeShift,
  EmployeeState,
  EmployeeStatus,
  EventLogEntry,
  FactoryEmpireState,
  FinanceState,
  GameSpeed,
  GraphicsPreset,
  GroupState,
  GroupTier,
  InvestmentProductId,
  LogisticsState,
  MachineState,
  MarketCycle,
  MarketEventId,
  MarketEventLogEntry,
  MarketEventResponse,
  MarketState,
  PlaceableKind,
  PlacedObject,
  PlantId,
  PlantLevel,
  PlantState,
  ProductId,
  QualityGrade,
  SettingsState,
  ShadowQuality,
  ShipmentLogEntry,
  TransportKind,
  WarehouseLevel,
} from "../sim/types";
import { ECONOMY, PLANT_BY_ID, PLANT_DEFS, PRODUCTS, TICKS_PER_DAY } from "../sim/constants";
import {
  createInitialEconomy,
  createInitialFinance,
  createInitialProductStock,
  FINANCE,
  getProduct,
  MARKET,
  QUALITY_WINDOW,
} from "../sim/economy";
import {
  createInitialApplicants,
  createInitialEmployees,
  INITIAL_APPLICANT_SEQ,
} from "../sim/employees";
import {
  calcPenalty,
  CLIENT_BY_ID,
  CLIENT_DEFS,
  CONTRACTS,
  createInitialClients,
  createInitialContracts,
} from "../sim/clients";
import { getMachineBaseCycleTicks, getMachineBasePowerKw } from "../sim/machines";
import { AI_BRIEFING, isValidProposalId, proposalKindOf } from "../sim/aiBriefing";
import { createInitialResearch, RESEARCH, TECH_BY_ID, TECH_COUNT } from "../sim/research";
import {
  createInitialLogistics,
  LOGISTICS,
  TRANSPORT_KINDS,
  TRANSPORT_RATES,
  WAREHOUSE_LEVELS,
} from "../sim/logistics";
import {
  ACCOUNTING,
  createInitialAccounting,
  getBondMaturityDay,
  getValuation,
  INVESTMENT_PRODUCT_IDS,
} from "../sim/accounting";
import {
  COMPETITOR_DEFS,
  createInitialMarket,
  isMarketEventId,
  isMarketResponse,
  MARKET_ENGINE,
  MARKET_EVENT_BY_ID,
  recalcMarketShares,
} from "../sim/market";
import { createInitialGroup } from "../sim/group";
import type { StorageAdapter } from "./storage";

export const SAVE_FORMAT = "factory-empire-save" as const;
export const SAVE_VERSION = 1 as const;
export const SAVE_KEY_PREFIX = "factory-empire:v1:";
export const AUTOSAVE_KEY = `${SAVE_KEY_PREFIX}autosave`;
export const SLOT_KEYS = [1, 2, 3].map((n) => `${SAVE_KEY_PREFIX}slot${n}`);

export interface SaveSummary {
  companyName: string;
  factoryName: string;
  day: number;
  cash: number;
  revenue: number;
  elapsedTicks: number;
  unitsShipped: number;
}

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: typeof SAVE_VERSION;
  savedAt: number;
  state: FactoryEmpireState;
}

export interface SlotMeta {
  slot: number;
  exists: boolean;
  savedAt: number | null;
  summary: SaveSummary | null;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

const VALID_SPEEDS: GameSpeed[] = [0, 1, 4, 10];
const VALID_CAMERAS: CameraMode[] = ["first", "third", "manage"];
const VALID_SHADOWS: ShadowQuality[] = ["low", "medium", "high"];
const VALID_KINDS = ["cutter", "assembler", "press", "cnc", "packager"] as const;
const VALID_PLACEABLES: PlaceableKind[] = ["cutter", "press", "cnc", "assembler", "packager", "rack", "workbench", "vending"];
const VALID_GRAPHICS: GraphicsPreset[] = ["saver", "balanced", "quality"];
const VALID_ROLES: EmployeeRole[] = ["production", "quality", "maintenance", "office"];
const VALID_DEPTS: DepartmentId[] = ["production", "quality", "maintenance", "office"];
const VALID_RANKS: EmployeeRank[] = ["사원", "대리", "과장", "팀장"];
const VALID_PERSONALITIES: EmployeePersonality[] = ["성실", "활발", "신중", "까다로움", "낙천적"];
const VALID_SHIFTS: EmployeeShift[] = ["day", "night", "rest"];
const VALID_STATUSES: EmployeeStatus[] = ["working", "resting", "idle", "resign_risk"];
const VALID_PAY_TYPES: EmployeePayType[] = ["daily", "monthly"];

/**
 * 저장 데이터 1차 검증·정규화. 형식이 어긋나면 사람이 읽을 수 있는 한국어 오류를 던진다.
 */
export function validateStateObject(raw: unknown): FactoryEmpireState {
  const fail = (msg: string): never => {
    throw new Error(`저장 데이터가 올바르지 않습니다: ${msg}`);
  };
  if (!isObj(raw)) return fail("루트가 객체가 아닙니다");
  if (raw.schema !== "factory-empire-state") return fail("schema 값이 다릅니다");
  if (raw.version !== SAVE_VERSION) {
    if (isFiniteNum(raw.version) && raw.version > SAVE_VERSION) {
      return fail(`더 새로운 저장 버전(v${raw.version})입니다 — 이 버전의 게임에서는 열 수 없습니다`);
    }
    return fail("version 값이 다릅니다");
  }

  // company
  if (!isObj(raw.company)) return fail("company 누락");
  const c = raw.company;
  if (typeof c.name !== "string" || typeof c.factoryName !== "string") return fail("company 이름 누락");
  if (![c.cash, c.totalRevenue, c.totalExpenses, c.tier].every(isFiniteNum)) return fail("company 수치 오류");
  if (!isObj(c.expenseBreakdown)) return fail("expenseBreakdown 누락");
  const eb = c.expenseBreakdown;
  for (const k of ["material", "processing", "assembly", "utilities", "rent"]) {
    if (!isFiniteNum(eb[k])) return fail(`expenseBreakdown.${k} 오류`);
  }
  // v0.3.0 세이브에는 capital 이 없다 → 0으로 마이그레이션
  if (eb.capital !== undefined && !isFiniteNum(eb.capital)) return fail("expenseBreakdown.capital 오류");
  const capital = (eb.capital as number | undefined) ?? 0;
  // Phase 5: v0.4.0 세이브에는 power · maintenance 가 없다 → 0으로 마이그레이션
  if (eb.power !== undefined && (!isFiniteNum(eb.power) || (eb.power as number) < 0)) return fail("expenseBreakdown.power 오류");
  if (eb.maintenance !== undefined && (!isFiniteNum(eb.maintenance) || (eb.maintenance as number) < 0)) {
    return fail("expenseBreakdown.maintenance 오류");
  }
  const power = (eb.power as number | undefined) ?? 0;
  const maintenance = (eb.maintenance as number | undefined) ?? 0;
  // Phase 6: v0.5.0 세이브에는 payroll 이 없다 → 0으로 마이그레이션
  if (eb.payroll !== undefined && (!isFiniteNum(eb.payroll) || (eb.payroll as number) < 0)) {
    return fail("expenseBreakdown.payroll 오류");
  }
  const payroll = (eb.payroll as number | undefined) ?? 0;
  // Phase 7: v0.6.0 세이브에는 대출 이자·법인세가 없다 → 0으로 마이그레이션
  if (eb.interest !== undefined && (!isFiniteNum(eb.interest) || (eb.interest as number) < 0)) {
    return fail("expenseBreakdown.interest 오류");
  }
  if (eb.tax !== undefined && (!isFiniteNum(eb.tax) || (eb.tax as number) < 0)) {
    return fail("expenseBreakdown.tax 오류");
  }
  const interest = (eb.interest as number | undefined) ?? 0;
  const tax = (eb.tax as number | undefined) ?? 0;
  // Phase 8: v0.7.0 세이브에는 계약 위약금이 없다 → 0으로 마이그레이션
  if (eb.penalty !== undefined && (!isFiniteNum(eb.penalty) || (eb.penalty as number) < 0)) {
    return fail("expenseBreakdown.penalty 오류");
  }
  const penalty = (eb.penalty as number | undefined) ?? 0;
  // Phase 10: v0.9.0 세이브에는 연구개발비가 없다 → 0으로 마이그레이션
  if (eb.research !== undefined && (!isFiniteNum(eb.research) || (eb.research as number) < 0)) {
    return fail("expenseBreakdown.research 오류");
  }
  const researchExpense = (eb.research as number | undefined) ?? 0;
  // Phase 11: v0.10.0 세이브에는 물류·운송비가 없다 → 0으로 마이그레이션
  if (eb.logistics !== undefined && (!isFiniteNum(eb.logistics) || (eb.logistics as number) < 0)) {
    return fail("expenseBreakdown.logistics 오류");
  }
  const logisticsExpense = (eb.logistics as number | undefined) ?? 0;
  if (typeof c.foundedDate !== "string") return fail("foundedDate 누락");

  // clock
  if (!isObj(raw.clock)) return fail("clock 누락");
  const cl = raw.clock;
  if (!isFiniteNum(cl.day) || cl.day < 1 || !Number.isInteger(cl.day)) return fail("clock.day 오류");
  if (!isFiniteNum(cl.tickOfDay) || cl.tickOfDay < 0 || cl.tickOfDay >= TICKS_PER_DAY || !Number.isInteger(cl.tickOfDay)) {
    return fail("clock.tickOfDay 오류");
  }
  if (!isFiniteNum(cl.elapsedTicks) || cl.elapsedTicks < 0 || !Number.isInteger(cl.elapsedTicks)) return fail("clock.elapsedTicks 오류");
  if (!isFiniteNum(cl.carry) || cl.carry < 0 || cl.carry > 0.25 + 1e-6) return fail("clock.carry 오류");
  if (!VALID_SPEEDS.includes(cl.speed as GameSpeed)) return fail("clock.speed 오류");

  // machines
  if (!Array.isArray(raw.machines) || raw.machines.length === 0) return fail("machines 누락");
  raw.machines.forEach((m, i) => {
    if (!isObj(m)) return fail(`machines[${i}] 오류`);
    if (typeof m.id !== "string" || typeof m.facilityId !== "string" || typeof m.name !== "string") return fail(`machines[${i}] 이름 오류`);
    if (!VALID_KINDS.includes(m.kind as (typeof VALID_KINDS)[number])) return fail(`machines[${i}].kind 오류`);
    if (typeof m.enabled !== "boolean") return fail(`machines[${i}].enabled 오류`);
    if (!isFiniteNum(m.cycleTicks) || m.cycleTicks <= 0 || !Number.isInteger(m.cycleTicks)) return fail(`machines[${i}].cycleTicks 오류`);
    if (!isFiniteNum(m.progressTicks) || m.progressTicks < 0 || m.progressTicks >= m.cycleTicks || !Number.isInteger(m.progressTicks)) {
      return fail(`machines[${i}].progressTicks 오류`);
    }
    if (!isFiniteNum(m.unitsDone) || m.unitsDone < 0 || !isFiniteNum(m.runtimeTicks) || m.runtimeTicks < 0) return fail(`machines[${i}] 누적 오류`);
  });

  // inventory / production / facilities
  if (!isObj(raw.inventory)) return fail("inventory 누락");
  for (const k of ["rawMaterial", "cutParts", "finishedGoods"]) {
    const v = raw.inventory[k];
    if (!isFiniteNum(v) || v < 0 || !Number.isInteger(v)) return fail(`inventory.${k} 오류`);
  }
  // Phase 5: v0.4.0 세이브에는 autoOrder 가 없다 → 자동 발주 켜짐(true)으로 마이그레이션
  let autoOrder = true;
  if (raw.inventory.autoOrder !== undefined) {
    if (typeof raw.inventory.autoOrder !== "boolean") return fail("inventory.autoOrder 오류");
    autoOrder = raw.inventory.autoOrder;
  }
  if (!isObj(raw.production)) return fail("production 누락");
  for (const k of ["unitsProduced", "unitsShipped", "batchesShipped", "deliveriesReceived", "lastBatchRevenue"]) {
    const v = raw.production[k];
    if (!isFiniteNum(v) || v < 0) return fail(`production.${k} 오류`);
  }
  // Phase 5: v0.4.0 세이브에는 품질·전력 누적이 없다 → 0으로 마이그레이션
  for (const k of ["defects", "inspected", "manualOrders", "powerKwh", "powerKwTicks"]) {
    const v = raw.production[k];
    if (v !== undefined && (!isFiniteNum(v) || v < 0)) return fail(`production.${k} 오류`);
  }
  if (typeof raw.production.productId !== "string") return fail("production.productId 오류");
  // Phase 7: 활성 생산품은 카탈로그(HB-100 / HP-200 / HE-300) 중 하나여야 한다
  if (!getProduct(raw.production.productId)) return fail(`production.productId 알 수 없는 제품: ${String(raw.production.productId).slice(0, 24)}`);
  const productId = raw.production.productId as ProductId;
  if (!isObj(raw.facilities) || typeof raw.facilities.shutterOpen !== "boolean") return fail("facilities.shutterOpen 오류");

  // eventLog
  if (!Array.isArray(raw.eventLog)) return fail("eventLog 누락");
  raw.eventLog.forEach((e, i) => {
    if (!isObj(e)) return fail(`eventLog[${i}] 오류`);
    if (!isFiniteNum(e.id) || typeof e.message !== "string" || typeof e.type !== "string" || !isFiniteNum(e.tick)) {
      return fail(`eventLog[${i}] 항목 오류`);
    }
  });
  if (!isFiniteNum(raw.nextEventId) || raw.nextEventId < 1) return fail("nextEventId 오류");

  // settings
  if (!isObj(raw.settings)) return fail("settings 누락");
  const st = raw.settings;
  if (!VALID_CAMERAS.includes(st.cameraMode as CameraMode)) return fail("settings.cameraMode 오류");
  if (typeof st.autosave !== "boolean" || typeof st.sound !== "boolean") return fail("settings 토글 오류");
  if (!VALID_SHADOWS.includes(st.shadows as ShadowQuality)) return fail("settings.shadows 오류");
  if (!isFiniteNum(st.lookSensitivity) || !isFiniteNum(st.fov)) return fail("settings 수치 오류");
  // v0.3.0 세이브에는 graphics 프리셋이 없다 → 균형(balanced) 기본값으로 마이그레이션
  let graphics: GraphicsPreset = "balanced";
  if (st.graphics !== undefined) {
    if (!VALID_GRAPHICS.includes(st.graphics as GraphicsPreset)) return fail("settings.graphics 오류");
    graphics = st.graphics as GraphicsPreset;
  }

  const settings: SettingsState = {
    cameraMode: st.cameraMode as CameraMode,
    graphics,
    autosave: st.autosave,
    shadows: st.shadows as ShadowQuality,
    sound: st.sound,
    lookSensitivity: Math.min(2, Math.max(0.5, st.lookSensitivity)),
    fov: Math.min(75, Math.max(45, st.fov)),
  };

  // Phase 4: 설치물(built) — v0.3.0 세이브에는 없다 → 빈 배열로 마이그레이션
  let built: PlacedObject[] = [];
  if (raw.built !== undefined) {
    if (!Array.isArray(raw.built)) return fail("built 형식 오류");
    const seen = new Set<string>();
    built = raw.built.map((b, i) => {
      if (!isObj(b)) return fail(`built[${i}] 오류`);
      if (typeof b.id !== "string" || b.id.length === 0 || seen.has(b.id)) return fail(`built[${i}].id 오류`);
      seen.add(b.id);
      if (!VALID_PLACEABLES.includes(b.kind as PlaceableKind)) return fail(`built[${i}].kind 오류`);
      if (!isFiniteNum(b.x) || !isFiniteNum(b.z)) return fail(`built[${i}] 좌표 오류`);
      if (!isFiniteNum(b.rot) || !Number.isInteger(b.rot) || b.rot < 0 || b.rot > 3) return fail(`built[${i}].rot 오류`);
      if (typeof b.enabled !== "boolean") return fail(`built[${i}].enabled 오류`);
      if (!isFiniteNum(b.installedDay) || b.installedDay < 1) return fail(`built[${i}].installedDay 오류`);
      if (!isFiniteNum(b.purchasePrice) || b.purchasePrice < 0) return fail(`built[${i}].purchasePrice 오류`);
      if (b.machineId !== undefined && typeof b.machineId !== "string") return fail(`built[${i}].machineId 오류`);
      return {
        id: b.id,
        kind: b.kind as PlaceableKind,
        x: b.x,
        z: b.z,
        rot: b.rot as 0 | 1 | 2 | 3,
        enabled: b.enabled,
        installedDay: b.installedDay,
        purchasePrice: b.purchasePrice,
        ...(b.machineId !== undefined ? { machineId: b.machineId as string } : {}),
      };
    });
  }

  // Phase 4: 부지 확장(expansion) — v0.3.0 세이브에는 없다 → 미확장 기본값으로 마이그레이션
  let expansion = { east: false, north: false };
  if (raw.expansion !== undefined) {
    if (!isObj(raw.expansion)) return fail("expansion 형식 오류");
    if (typeof raw.expansion.east !== "boolean" || typeof raw.expansion.north !== "boolean") return fail("expansion 값 오류");
    expansion = { east: raw.expansion.east, north: raw.expansion.north };
  }

  const machines: MachineState[] = (raw.machines as MachineState[]).map((m) => {
    const kind = m.kind;
    // Phase 5: v0.4.0 세이브에는 durability/broken/level/powerKw/baseCycleTicks 가 없다 → 기본값 보강
    const durabilityRaw = (m as unknown as Record<string, unknown>).durability;
    const brokenRaw = (m as unknown as Record<string, unknown>).broken;
    const levelRaw = (m as unknown as Record<string, unknown>).level;
    const powerRaw = (m as unknown as Record<string, unknown>).powerKw;
    const baseCycleRaw = (m as unknown as Record<string, unknown>).baseCycleTicks;
    if (durabilityRaw !== undefined && (!isFiniteNum(durabilityRaw) || durabilityRaw < 0 || durabilityRaw > 100)) {
      throw new Error(`저장 데이터가 올바르지 않습니다: machines(${m.id}).durability 오류`);
    }
    if (brokenRaw !== undefined && typeof brokenRaw !== "boolean") {
      throw new Error(`저장 데이터가 올바르지 않습니다: machines(${m.id}).broken 오류`);
    }
    if (levelRaw !== undefined && (!isFiniteNum(levelRaw) || !Number.isInteger(levelRaw) || levelRaw < 1 || levelRaw > 3)) {
      throw new Error(`저장 데이터가 올바르지 않습니다: machines(${m.id}).level 오류`);
    }
    if (powerRaw !== undefined && (!isFiniteNum(powerRaw) || powerRaw < 0)) {
      throw new Error(`저장 데이터가 올바르지 않습니다: machines(${m.id}).powerKw 오류`);
    }
    if (baseCycleRaw !== undefined && (!isFiniteNum(baseCycleRaw) || !Number.isInteger(baseCycleRaw) || baseCycleRaw < 1)) {
      throw new Error(`저장 데이터가 올바르지 않습니다: machines(${m.id}).baseCycleTicks 오류`);
    }
    const baseCycleTicks = (baseCycleRaw as number | undefined) ?? getMachineBaseCycleTicks(kind, m.cycleTicks);
    return {
      ...m,
      baseCycleTicks,
      durability: (durabilityRaw as number | undefined) ?? 100,
      broken: (brokenRaw as boolean | undefined) ?? false,
      level: ((levelRaw as number | undefined) ?? 1) as 1 | 2 | 3,
      powerKw: (powerRaw as number | undefined) ?? getMachineBasePowerKw(kind),
    };
  });
  const eventLog: EventLogEntry[] = (raw.eventLog as EventLogEntry[]).slice(0, 40).map((e) => ({ ...e }));

  /* ── Phase 6: 직원(employees) · 지원자 풀(applicants) · applicantSeq ──
   * v0.5.0 세이브에는 없다 → 초기 직원 2명 · 지원자 풀 4명(결정적 시드) 기본값 보강.
   * 존재하면 항목별로 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  const machineIds = new Set(machines.map((mm) => mm.id));
  let employees: EmployeeState[];
  if (raw.employees === undefined) {
    employees = createInitialEmployees();
  } else {
    if (!Array.isArray(raw.employees)) return fail("employees 형식 오류");
    if (raw.employees.length > 64) return fail("employees 개수 상한 초과");
    const seenEmp = new Set<string>();
    employees = raw.employees.map((e, i) => {
      if (!isObj(e)) return fail(`employees[${i}] 오류`);
      if (typeof e.id !== "string" || e.id.length === 0 || e.id.length > 24 || seenEmp.has(e.id)) return fail(`employees[${i}].id 오류`);
      seenEmp.add(e.id);
      if (typeof e.name !== "string" || e.name.length === 0 || e.name.length > 24) return fail(`employees[${i}].name 오류`);
      if (!isFiniteNum(e.age) || !Number.isInteger(e.age) || e.age < 18 || e.age > 70) return fail(`employees[${i}].age 오류`);
      if (!VALID_ROLES.includes(e.role as EmployeeRole)) return fail(`employees[${i}].role 오류`);
      if (!VALID_RANKS.includes(e.rank as EmployeeRank)) return fail(`employees[${i}].rank 오류`);
      if (!VALID_DEPTS.includes(e.department as DepartmentId)) return fail(`employees[${i}].department 오류`);
      if (!VALID_PAY_TYPES.includes(e.payType as EmployeePayType)) return fail(`employees[${i}].payType 오류`);
      if (!isFiniteNum(e.salary) || e.salary < 10_000 || e.salary > 100_000_000) return fail(`employees[${i}].salary 오류`);
      if (!isFiniteNum(e.experience) || e.experience < 0 || e.experience > 600) return fail(`employees[${i}].experience 오류`);
      if (!isFiniteNum(e.skill) || e.skill < 0 || e.skill > 100) return fail(`employees[${i}].skill 오류`);
      if (!isFiniteNum(e.efficiency) || e.efficiency < 0.7 || e.efficiency > 1.4) return fail(`employees[${i}].efficiency 오류`);
      if (!VALID_PERSONALITIES.includes(e.personality as EmployeePersonality)) return fail(`employees[${i}].personality 오류`);
      if (!isFiniteNum(e.satisfaction) || e.satisfaction < 0 || e.satisfaction > 100) return fail(`employees[${i}].satisfaction 오류`);
      if (!isFiniteNum(e.fatigue) || e.fatigue < 0 || e.fatigue > 100) return fail(`employees[${i}].fatigue 오류`);
      if (!VALID_SHIFTS.includes(e.shift as EmployeeShift)) return fail(`employees[${i}].shift 오류`);
      if (e.assignedMachineId !== null && (typeof e.assignedMachineId !== "string" || !machineIds.has(e.assignedMachineId))) {
        return fail(`employees[${i}].assignedMachineId 오류`);
      }
      if (!VALID_STATUSES.includes(e.status as EmployeeStatus)) return fail(`employees[${i}].status 오류`);
      if (typeof e.onBreak !== "boolean") return fail(`employees[${i}].onBreak 오류`);
      if (!isFiniteNum(e.dangerHours) || !Number.isInteger(e.dangerHours) || e.dangerHours < 0 || e.dangerHours > 10_000) {
        return fail(`employees[${i}].dangerHours 오류`);
      }
      if (!isFiniteNum(e.hiredDay) || !Number.isInteger(e.hiredDay) || e.hiredDay < 1) return fail(`employees[${i}].hiredDay 오류`);
      return {
        id: e.id,
        name: e.name,
        age: e.age,
        role: e.role as EmployeeRole,
        rank: e.rank as EmployeeRank,
        department: e.department as DepartmentId,
        salary: e.salary,
        payType: e.payType as EmployeePayType,
        experience: e.experience,
        skill: e.skill,
        efficiency: e.efficiency,
        personality: e.personality as EmployeePersonality,
        satisfaction: e.satisfaction,
        fatigue: e.fatigue,
        shift: e.shift as EmployeeShift,
        assignedMachineId: e.assignedMachineId as string | null,
        status: e.status as EmployeeStatus,
        onBreak: e.onBreak,
        dangerHours: e.dangerHours,
        hiredDay: e.hiredDay,
      } satisfies EmployeeState;
    });
  }

  let applicants: ApplicantState[];
  if (raw.applicants === undefined) {
    applicants = createInitialApplicants();
  } else {
    if (!Array.isArray(raw.applicants)) return fail("applicants 형식 오류");
    if (raw.applicants.length > 16) return fail("applicants 개수 상한 초과");
    const seenApp = new Set<string>();
    applicants = raw.applicants.map((a, i) => {
      if (!isObj(a)) return fail(`applicants[${i}] 오류`);
      if (typeof a.id !== "string" || a.id.length === 0 || a.id.length > 24 || seenApp.has(a.id)) return fail(`applicants[${i}].id 오류`);
      seenApp.add(a.id);
      if (typeof a.name !== "string" || a.name.length === 0 || a.name.length > 24) return fail(`applicants[${i}].name 오류`);
      if (!isFiniteNum(a.age) || !Number.isInteger(a.age) || a.age < 18 || a.age > 70) return fail(`applicants[${i}].age 오류`);
      if (!VALID_ROLES.includes(a.role as EmployeeRole)) return fail(`applicants[${i}].role 오류`);
      if (!VALID_RANKS.includes(a.rank as EmployeeRank)) return fail(`applicants[${i}].rank 오류`);
      if (!VALID_DEPTS.includes(a.department as DepartmentId)) return fail(`applicants[${i}].department 오류`);
      if (!VALID_PAY_TYPES.includes(a.payType as EmployeePayType)) return fail(`applicants[${i}].payType 오류`);
      if (!isFiniteNum(a.expectedSalary) || a.expectedSalary < 10_000 || a.expectedSalary > 100_000_000) return fail(`applicants[${i}].expectedSalary 오류`);
      if (!isFiniteNum(a.signingBonus) || a.signingBonus < 0 || a.signingBonus > 10_000_000) return fail(`applicants[${i}].signingBonus 오류`);
      if (!isFiniteNum(a.skill) || a.skill < 0 || a.skill > 100) return fail(`applicants[${i}].skill 오류`);
      if (!isFiniteNum(a.experience) || a.experience < 0 || a.experience > 600) return fail(`applicants[${i}].experience 오류`);
      if (!VALID_PERSONALITIES.includes(a.personality as EmployeePersonality)) return fail(`applicants[${i}].personality 오류`);
      return {
        id: a.id,
        name: a.name,
        age: a.age,
        role: a.role as EmployeeRole,
        rank: a.rank as EmployeeRank,
        department: a.department as DepartmentId,
        payType: a.payType as EmployeePayType,
        expectedSalary: a.expectedSalary,
        signingBonus: a.signingBonus,
        skill: a.skill,
        experience: a.experience,
        personality: a.personality as EmployeePersonality,
      } satisfies ApplicantState;
    });
  }
  let applicantSeq: number = INITIAL_APPLICANT_SEQ;
  if (raw.applicantSeq !== undefined) {
    if (!isFiniteNum(raw.applicantSeq) || !Number.isInteger(raw.applicantSeq) || raw.applicantSeq < 0 || raw.applicantSeq > 1_000_000) {
      return fail("applicantSeq 오류");
    }
    applicantSeq = raw.applicantSeq;
  }

  /* ── Phase 7: 시장·경기(economy) · 대출·신용도(finance) · 제품별 재고(productStock) ──
   * v0.6.0 세이브에는 없다 → 현재 일차의 결정적 시장값 · 신용도 70 · 대출 0 · 재고 0 으로 기본값 보강.
   * 세금 기준점은 이전 누적 매출·비용으로 잡아(마이그레이션 이전 손익은 과세하지 않음).
   * 존재하면 항목별 범위·형식을 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  const clockDay = cl.day as number;
  const totalRevenueNum = c.totalRevenue as number;
  const totalExpensesNum = c.totalExpenses as number;

  let economy: EconomyState;
  if (raw.economy === undefined) {
    economy = createInitialEconomy(clockDay);
    economy.taxLastRevenue = totalRevenueNum;
    economy.taxLastExpense = Math.max(0, totalExpensesNum - tax);
  } else {
    if (!isObj(raw.economy)) return fail("economy 형식 오류");
    const eco = raw.economy;
    const VALID_CYCLES: MarketCycle[] = ["stable", "boom", "recession"];
    if (!VALID_CYCLES.includes(eco.cycle as MarketCycle)) return fail("economy.cycle 오류");
    if (!isFiniteNum(eco.cycleStartDay) || !Number.isInteger(eco.cycleStartDay) || eco.cycleStartDay < 1 || eco.cycleStartDay > 1_000_000) {
      return fail("economy.cycleStartDay 오류");
    }
    if (
      !isFiniteNum(eco.cycleEndDay) ||
      !Number.isInteger(eco.cycleEndDay) ||
      eco.cycleEndDay < eco.cycleStartDay + 2 ||
      eco.cycleEndDay > eco.cycleStartDay + 4
    ) {
      return fail("economy.cycleEndDay 오류 (사이클 길이 3~5일)");
    }
    if (!isFiniteNum(eco.materialPrice) || eco.materialPrice < MARKET.materialMin || eco.materialPrice > MARKET.materialMax) {
      return fail(`economy.materialPrice 오류 (범위 ₩${MARKET.materialMin}~₩${MARKET.materialMax})`);
    }
    if (!isFiniteNum(eco.demandMultiplier) || eco.demandMultiplier < MARKET.demandMin || eco.demandMultiplier > MARKET.demandMax) {
      return fail("economy.demandMultiplier 오류 (범위 0.90~1.15)");
    }
    const VALID_GRADES: QualityGrade[] = ["S", "A", "B"];
    if (!VALID_GRADES.includes(eco.qualityGrade as QualityGrade)) return fail("economy.qualityGrade 오류");
    if (!isFiniteNum(eco.qWindowInspected) || !Number.isInteger(eco.qWindowInspected) || eco.qWindowInspected < 0 || eco.qWindowInspected >= QUALITY_WINDOW) {
      return fail("economy.qWindowInspected 오류");
    }
    if (!isFiniteNum(eco.qWindowDefects) || !Number.isInteger(eco.qWindowDefects) || eco.qWindowDefects < 0 || eco.qWindowDefects > eco.qWindowInspected) {
      return fail("economy.qWindowDefects 오류");
    }
    if (!isFiniteNum(eco.nextTaxDay) || !Number.isInteger(eco.nextTaxDay) || eco.nextTaxDay < 1 || eco.nextTaxDay > 1_000_000) {
      return fail("economy.nextTaxDay 오류");
    }
    for (const k of ["taxLastRevenue", "taxLastExpense", "lastTaxAmount"] as const) {
      if (!isFiniteNum(eco[k]) || (eco[k] as number) < 0) return fail(`economy.${k} 오류`);
    }
    if (!isFiniteNum(eco.taxSettlements) || !Number.isInteger(eco.taxSettlements) || eco.taxSettlements < 0 || eco.taxSettlements > 1_000_000) {
      return fail("economy.taxSettlements 오류");
    }
    if (typeof eco.bankruptcyWarned !== "boolean") return fail("economy.bankruptcyWarned 오류");
    economy = {
      cycle: eco.cycle as MarketCycle,
      cycleStartDay: eco.cycleStartDay,
      cycleEndDay: eco.cycleEndDay,
      materialPrice: eco.materialPrice,
      demandMultiplier: eco.demandMultiplier,
      qualityGrade: eco.qualityGrade as QualityGrade,
      qWindowInspected: eco.qWindowInspected,
      qWindowDefects: eco.qWindowDefects,
      nextTaxDay: eco.nextTaxDay,
      taxLastRevenue: eco.taxLastRevenue as number,
      taxLastExpense: eco.taxLastExpense as number,
      lastTaxAmount: eco.lastTaxAmount as number,
      taxSettlements: eco.taxSettlements,
      bankruptcyWarned: eco.bankruptcyWarned as boolean,
    };
  }

  let finance: FinanceState;
  if (raw.finance === undefined) {
    finance = createInitialFinance();
  } else {
    if (!isObj(raw.finance)) return fail("finance 형식 오류");
    const fin = raw.finance;
    if (!isFiniteNum(fin.creditScore) || fin.creditScore < FINANCE.creditMin || fin.creditScore > FINANCE.creditMax) {
      return fail("finance.creditScore 오류 (0~100)");
    }
    if (!isFiniteNum(fin.loanBalance) || !Number.isInteger(fin.loanBalance) || fin.loanBalance < 0 || fin.loanBalance > FINANCE.maxLoanBalance) {
      return fail("finance.loanBalance 오류");
    }
    if (!isFiniteNum(fin.totalBorrowed) || !Number.isInteger(fin.totalBorrowed) || fin.totalBorrowed < 0 || fin.totalBorrowed > 10_000_000_000) {
      return fail("finance.totalBorrowed 오류");
    }
    if (!isFiniteNum(fin.totalRepaid) || !Number.isInteger(fin.totalRepaid) || fin.totalRepaid < 0 || fin.totalRepaid > fin.totalBorrowed) {
      return fail("finance.totalRepaid 오류");
    }
    if (fin.loanBalance !== fin.totalBorrowed - fin.totalRepaid) {
      return fail("finance 대출 잔액 불일치 (누적 대출 − 누적 상환 ≠ 잔액)");
    }
    if (!isFiniteNum(fin.loanCount) || !Number.isInteger(fin.loanCount) || fin.loanCount < 0 || fin.loanCount > 10_000) {
      return fail("finance.loanCount 오류");
    }
    finance = {
      creditScore: fin.creditScore,
      loanBalance: fin.loanBalance,
      totalBorrowed: fin.totalBorrowed,
      totalRepaid: fin.totalRepaid,
      loanCount: fin.loanCount,
    };
  }

  let productStock: Record<string, number>;
  if (raw.productStock === undefined) {
    productStock = createInitialProductStock();
  } else {
    if (!isObj(raw.productStock)) return fail("productStock 형식 오류");
    for (const k of Object.keys(raw.productStock)) {
      if (!getProduct(k)) return fail(`productStock 알 수 없는 제품: ${k.slice(0, 24)}`);
    }
    const out: Record<string, number> = {};
    for (const p of PRODUCTS) {
      const v = raw.productStock[p.id];
      if (v === undefined) {
        out[p.id] = 0;
        continue;
      }
      if (!isFiniteNum(v) || !Number.isInteger(v) || v < 0 || v > ECONOMY.finishedCapacity) {
        return fail(`productStock.${p.id} 오류`);
      }
      out[p.id] = v;
    }
    // 활성 제품의 재고는 inventory.finishedGoods 에만 둔다 (productStock[활성] 은 항상 0)
    if (out[productId] !== 0) return fail("productStock 활성 제품 재고 불일치");
    productStock = out;
  }

  /* ── Phase 8: 거래처(clients) · 수주 계약(contracts) ──
   * v0.7.0 세이브에는 없다 → 거래처 5곳(신뢰도 50) · 결정적 수주 제안 풀 · 진행 계약 0 기본값 보강.
   * 존재하면 항목별 범위·형식을 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let clients: ClientState[];
  if (raw.clients === undefined) {
    clients = createInitialClients();
  } else {
    if (!Array.isArray(raw.clients)) return fail("clients 형식 오류");
    if (raw.clients.length !== CLIENT_DEFS.length) return fail(`clients 개수 오류 (${CLIENT_DEFS.length}곳)`);
    const seenClient = new Set<string>();
    clients = raw.clients.map((cl, i) => {
      if (!isObj(cl)) return fail(`clients[${i}] 오류`);
      if (typeof cl.id !== "string" || seenClient.has(cl.id)) return fail(`clients[${i}].id 오류`);
      const def = CLIENT_BY_ID[cl.id];
      if (!def) return fail(`clients[${i}].id 알 수 없는 거래처`);
      seenClient.add(cl.id);
      if (cl.name !== def.name) return fail(`clients[${i}].name 오류`);
      if (cl.industry !== def.industry) return fail(`clients[${i}].industry 오류`);
      if (cl.scale !== def.scale) return fail(`clients[${i}].scale 오류`);
      if (!Array.isArray(cl.preferredProducts)) return fail(`clients[${i}].preferredProducts 오류`);
      if (
        cl.preferredProducts.length !== def.preferredProducts.length ||
        cl.preferredProducts.some((p, k) => p !== def.preferredProducts[k])
      ) {
        return fail(`clients[${i}].preferredProducts 오류`);
      }
      if (cl.requiredQuality !== def.requiredQuality) return fail(`clients[${i}].requiredQuality 오류`);
      if (!isFiniteNum(cl.trust) || cl.trust < CONTRACTS.trustMin || cl.trust > CONTRACTS.trustMax) {
        return fail(`clients[${i}].trust 오류 (0~100)`);
      }
      if (typeof cl.isLongTerm !== "boolean") return fail(`clients[${i}].isLongTerm 오류`);
      if (cl.isLongTerm !== cl.trust >= CONTRACTS.longTermTrust) return fail(`clients[${i}].isLongTerm 불일치 (신뢰도 80+)`);
      if (!isFiniteNum(cl.completedContracts) || !Number.isInteger(cl.completedContracts) || cl.completedContracts < 0 || cl.completedContracts > 1_000_000) {
        return fail(`clients[${i}].completedContracts 오류`);
      }
      if (!isFiniteNum(cl.failedContracts) || !Number.isInteger(cl.failedContracts) || cl.failedContracts < 0 || cl.failedContracts > 1_000_000) {
        return fail(`clients[${i}].failedContracts 오류`);
      }
      return {
        id: def.id,
        name: def.name,
        industry: def.industry,
        scale: def.scale,
        preferredProducts: [...def.preferredProducts],
        requiredQuality: def.requiredQuality,
        trust: cl.trust,
        isLongTerm: cl.isLongTerm,
        completedContracts: cl.completedContracts,
        failedContracts: cl.failedContracts,
      } satisfies ClientState;
    });
    if (seenClient.size !== CLIENT_DEFS.length) return fail("clients 거래처 누락");
  }

  let contracts: ContractsState;
  if (raw.contracts === undefined) {
    contracts = createInitialContracts();
  } else {
    if (!isObj(raw.contracts)) return fail("contracts 형식 오류");
    const ct = raw.contracts;
    if (!Array.isArray(ct.offers)) return fail("contracts.offers 형식 오류");
    if (ct.offers.length < CONTRACTS.poolMin || ct.offers.length > CONTRACTS.poolMax) {
      return fail(`contracts.offers 개수 오류 (${CONTRACTS.poolMin}~${CONTRACTS.poolMax}건)`);
    }
    if (!Array.isArray(ct.active)) return fail("contracts.active 형식 오류");
    if (ct.active.length > CONTRACTS.maxActive) return fail(`contracts.active 개수 상한 초과 (최대 ${CONTRACTS.maxActive}건)`);
    if (!isFiniteNum(ct.offerSeq) || !Number.isInteger(ct.offerSeq) || ct.offerSeq < 1 || ct.offerSeq > 1_000_000) {
      return fail("contracts.offerSeq 오류");
    }
    if (!isFiniteNum(ct.contractSeq) || !Number.isInteger(ct.contractSeq) || ct.contractSeq < 1 || ct.contractSeq > 1_000_000) {
      return fail("contracts.contractSeq 오류");
    }
    const offerSeq = ct.offerSeq;
    const contractSeq = ct.contractSeq;
    const seenOffer = new Set<string>();
    const offers: ContractOffer[] = ct.offers.map((o, i) => {
      if (!isObj(o)) return fail(`contracts.offers[${i}] 오류`);
      if (typeof o.id !== "string") return fail(`contracts.offers[${i}].id 오류`);
      const m = /^offer-(\d+)$/.exec(o.id);
      if (!m || seenOffer.has(o.id)) return fail(`contracts.offers[${i}].id 오류`);
      seenOffer.add(o.id);
      const num = Number(m[1]);
      if (!Number.isInteger(num) || num < 1 || num >= offerSeq) return fail(`contracts.offers[${i}].id 시퀀스 오류`);
      if (typeof o.clientId !== "string" || !CLIENT_BY_ID[o.clientId]) return fail(`contracts.offers[${i}].clientId 오류`);
      const def = CLIENT_BY_ID[o.clientId];
      if (typeof o.productId !== "string" || !getProduct(o.productId)) return fail(`contracts.offers[${i}].productId 오류`);
      if (!def.preferredProducts.includes(o.productId as ProductId)) return fail(`contracts.offers[${i}].productId 거래처 선호 제품 아님`);
      const [qMin, qMax] = CONTRACTS.quantityRange[def.scale];
      if (!isFiniteNum(o.quantity) || !Number.isInteger(o.quantity) || o.quantity < qMin || o.quantity > qMax) {
        return fail(`contracts.offers[${i}].quantity 오류`);
      }
      if (o.requiredQuality !== def.requiredQuality) return fail(`contracts.offers[${i}].requiredQuality 오류`);
      if (
        !isFiniteNum(o.deadlineDays) ||
        !Number.isInteger(o.deadlineDays) ||
        o.deadlineDays < CONTRACTS.minDeadlineDays ||
        o.deadlineDays > CONTRACTS.maxDeadlineDays
      ) {
        return fail(`contracts.offers[${i}].deadlineDays 오류`);
      }
      if (!isFiniteNum(o.baseAmount) || !Number.isInteger(o.baseAmount) || o.baseAmount <= 0 || o.baseAmount > 100_000_000 || o.baseAmount % 1000 !== 0) {
        return fail(`contracts.offers[${i}].baseAmount 오류`);
      }
      if (!isFiniteNum(o.penalty) || o.penalty !== calcPenalty(o.baseAmount)) {
        return fail(`contracts.offers[${i}].penalty 오류 (기준 금액 × 20%)`);
      }
      return {
        id: o.id,
        clientId: o.clientId,
        productId: o.productId as ProductId,
        quantity: o.quantity,
        requiredQuality: o.requiredQuality as QualityGrade,
        deadlineDays: o.deadlineDays,
        baseAmount: o.baseAmount,
        penalty: o.penalty,
      } satisfies ContractOffer;
    });
    const seenContract = new Set<string>();
    const active: ActiveContract[] = ct.active.map((a, i) => {
      if (!isObj(a)) return fail(`contracts.active[${i}] 오류`);
      if (typeof a.id !== "string") return fail(`contracts.active[${i}].id 오류`);
      const m = /^contract-(\d+)$/.exec(a.id);
      if (!m || seenContract.has(a.id)) return fail(`contracts.active[${i}].id 오류`);
      seenContract.add(a.id);
      const num = Number(m[1]);
      if (!Number.isInteger(num) || num < 1 || num >= contractSeq) return fail(`contracts.active[${i}].id 시퀀스 오류`);
      if (typeof a.offerId !== "string" || !/^offer-\d+$/.test(a.offerId) || a.offerId.length > 24) {
        return fail(`contracts.active[${i}].offerId 오류`);
      }
      if (typeof a.clientId !== "string" || !CLIENT_BY_ID[a.clientId]) return fail(`contracts.active[${i}].clientId 오류`);
      const def = CLIENT_BY_ID[a.clientId];
      if (typeof a.productId !== "string" || !getProduct(a.productId)) return fail(`contracts.active[${i}].productId 오류`);
      if (!def.preferredProducts.includes(a.productId as ProductId)) return fail(`contracts.active[${i}].productId 거래처 선호 제품 아님`);
      const [qMin, qMax] = CONTRACTS.quantityRange[def.scale];
      if (!isFiniteNum(a.quantity) || !Number.isInteger(a.quantity) || a.quantity < qMin || a.quantity > qMax) {
        return fail(`contracts.active[${i}].quantity 오류`);
      }
      if (a.requiredQuality !== def.requiredQuality) return fail(`contracts.active[${i}].requiredQuality 오류`);
      if (!isFiniteNum(a.amount) || !Number.isInteger(a.amount) || a.amount <= 0 || a.amount > 110_000_000) {
        return fail(`contracts.active[${i}].amount 오류`);
      }
      if (!isFiniteNum(a.penalty) || !Number.isInteger(a.penalty) || a.penalty <= 0 || a.penalty > 100_000_000) {
        return fail(`contracts.active[${i}].penalty 오류`);
      }
      if (!isFiniteNum(a.acceptedDay) || !Number.isInteger(a.acceptedDay) || a.acceptedDay < 1 || a.acceptedDay > clockDay) {
        return fail(`contracts.active[${i}].acceptedDay 오류`);
      }
      if (!isFiniteNum(a.dueDay) || !Number.isInteger(a.dueDay) || a.dueDay < clockDay) {
        return fail(`contracts.active[${i}].dueDay 오류 (이미 기한 초과 — 자정 정산 필요)`);
      }
      const span = a.dueDay - a.acceptedDay;
      if (span < CONTRACTS.minDeadlineDays || span > CONTRACTS.maxDeadlineDays) {
        return fail(`contracts.active[${i}].dueDay 기한 오류 (${CONTRACTS.minDeadlineDays}~${CONTRACTS.maxDeadlineDays}일)`);
      }
      return {
        id: a.id,
        offerId: a.offerId,
        clientId: a.clientId,
        productId: a.productId as ProductId,
        quantity: a.quantity,
        requiredQuality: a.requiredQuality as QualityGrade,
        amount: a.amount,
        penalty: a.penalty,
        acceptedDay: a.acceptedDay,
        dueDay: a.dueDay,
      } satisfies ActiveContract;
    });
    contracts = { offers, active, offerSeq, contractSeq };
  }

  /* ── Phase 9: AI 제안 처리 이력(aiLogs) · 보류한 제안 목록(dismissedProposals) ──
   * v0.8.0 세이브에는 없다 → 빈 배열로 기본값 보강.
   * 존재하면 항목별로 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let aiLogs: AiLogEntry[];
  if (raw.aiLogs === undefined) {
    aiLogs = [];
  } else {
    if (!Array.isArray(raw.aiLogs)) return fail("aiLogs 형식 오류");
    if (raw.aiLogs.length > AI_BRIEFING.logCap) return fail(`aiLogs 개수 상한 초과 (최대 ${AI_BRIEFING.logCap}건)`);
    const seenLog = new Set<string>();
    aiLogs = raw.aiLogs.map((l, i) => {
      if (!isObj(l)) return fail(`aiLogs[${i}] 오류`);
      if (!isValidProposalId(l.proposalId)) return fail(`aiLogs[${i}].proposalId 오류`);
      const kindFromId = proposalKindOf(l.proposalId);
      if (!kindFromId) return fail(`aiLogs[${i}].proposalId 종류 오류`);
      if (l.kind !== kindFromId) return fail(`aiLogs[${i}].kind 불일치 (proposalId 종류와 다름)`);
      if (seenLog.has(l.proposalId)) return fail(`aiLogs[${i}].proposalId 중복`);
      seenLog.add(l.proposalId);
      if (l.employeeId !== null && (typeof l.employeeId !== "string" || l.employeeId.length === 0 || l.employeeId.length > 24)) {
        return fail(`aiLogs[${i}].employeeId 오류`);
      }
      if (typeof l.employeeName !== "string" || l.employeeName.length === 0 || l.employeeName.length > 24) return fail(`aiLogs[${i}].employeeName 오류`);
      if (typeof l.title !== "string" || l.title.length === 0 || l.title.length > 160) return fail(`aiLogs[${i}].title 오류`);
      if (l.status !== "approved" && l.status !== "dismissed") return fail(`aiLogs[${i}].status 오류`);
      if (!isFiniteNum(l.tick) || !Number.isInteger(l.tick) || l.tick < 0) return fail(`aiLogs[${i}].tick 오류`);
      if (!isFiniteNum(l.day) || !Number.isInteger(l.day) || l.day < 1 || l.day > 1_000_000) return fail(`aiLogs[${i}].day 오류`);
      if (typeof l.message !== "string" || l.message.length === 0 || l.message.length > 400) return fail(`aiLogs[${i}].message 오류`);
      if (l.cost !== undefined && (!isFiniteNum(l.cost) || l.cost < 0 || l.cost > 1_000_000_000)) return fail(`aiLogs[${i}].cost 오류`);
      if (l.amount !== undefined && (!isFiniteNum(l.amount) || l.amount < 0 || l.amount > 1_000_000_000)) return fail(`aiLogs[${i}].amount 오류`);
      return {
        proposalId: l.proposalId,
        kind: kindFromId as AiProposalKind,
        employeeId: l.employeeId as string | null,
        employeeName: l.employeeName,
        title: l.title,
        status: l.status as AiLogStatus,
        tick: l.tick,
        day: l.day,
        message: l.message,
        ...(l.cost !== undefined ? { cost: l.cost as number } : {}),
        ...(l.amount !== undefined ? { amount: l.amount as number } : {}),
      } satisfies AiLogEntry;
    });
  }
  let dismissedProposals: string[];
  if (raw.dismissedProposals === undefined) {
    dismissedProposals = [];
  } else {
    if (!Array.isArray(raw.dismissedProposals)) return fail("dismissedProposals 형식 오류");
    if (raw.dismissedProposals.length > AI_BRIEFING.dismissedCap) {
      return fail(`dismissedProposals 개수 상한 초과 (최대 ${AI_BRIEFING.dismissedCap}건)`);
    }
    const seenDismissed = new Set<string>();
    dismissedProposals = raw.dismissedProposals.map((d, i) => {
      if (!isValidProposalId(d)) return fail(`dismissedProposals[${i}] 오류`);
      if (seenDismissed.has(d)) return fail(`dismissedProposals[${i}] 중복`);
      seenDismissed.add(d);
      return d;
    });
  }

  /* ── Phase 10: 연구개발(research) ──
   * v0.9.0 세이브에는 없다 → rp 20 · unlockedTechs [] · activeResearch null 기본값 보강.
   * 존재하면 RP 범위 · 완료 기술 id/중복/선행 폐쇄 · 진행 연구(기술·선행·남은/전체 시간)를 엄격히 검증해 변조를 거부한다. */
  let research: FactoryEmpireState["research"];
  if (raw.research === undefined) {
    research = createInitialResearch();
  } else {
    if (!isObj(raw.research)) return fail("research 형식 오류");
    const rs = raw.research;
    if (!isFiniteNum(rs.rp) || !Number.isInteger(rs.rp) || rs.rp < 0 || rs.rp > RESEARCH.maxRp) {
      return fail("research.rp 오류 (0 이상 정수)");
    }
    if (!Array.isArray(rs.unlockedTechs)) return fail("research.unlockedTechs 형식 오류");
    if (rs.unlockedTechs.length > TECH_COUNT) return fail(`research.unlockedTechs 개수 상한 초과 (최대 ${TECH_COUNT})`);
    const unlocked: string[] = [];
    const seenTech = new Set<string>();
    for (let i = 0; i < rs.unlockedTechs.length; i++) {
      const id = rs.unlockedTechs[i];
      if (typeof id !== "string" || !TECH_BY_ID[id]) return fail(`research.unlockedTechs[${i}] 알 수 없는 기술`);
      if (seenTech.has(id)) return fail(`research.unlockedTechs[${i}] 중복`);
      seenTech.add(id);
      unlocked.push(id);
    }
    for (const id of unlocked) {
      for (const req of TECH_BY_ID[id].requires) {
        if (!seenTech.has(req)) return fail(`research.unlockedTechs 선행 기술 누락 (${id} ← ${req})`);
      }
    }
    let activeResearch: FactoryEmpireState["research"]["activeResearch"] = null;
    if (rs.activeResearch !== null) {
      if (!isObj(rs.activeResearch)) return fail("research.activeResearch 형식 오류");
      const ar = rs.activeResearch;
      if (typeof ar.techId !== "string" || !TECH_BY_ID[ar.techId]) return fail("research.activeResearch.techId 오류");
      const def = TECH_BY_ID[ar.techId];
      if (seenTech.has(ar.techId)) return fail("research.activeResearch 이미 완료된 기술");
      for (const req of def.requires) {
        if (!seenTech.has(req)) return fail(`research.activeResearch 선행 기술 미완료 (${req})`);
      }
      if (!isFiniteNum(ar.totalHours) || ar.totalHours !== def.durationHours) return fail("research.activeResearch.totalHours 오류");
      if (!isFiniteNum(ar.remainingHours) || ar.remainingHours <= 0 || ar.remainingHours > ar.totalHours) {
        return fail("research.activeResearch.remainingHours 오류");
      }
      activeResearch = { techId: def.id, remainingHours: ar.remainingHours, totalHours: ar.totalHours };
    }
    research = { rp: rs.rp, unlockedTechs: unlocked, activeResearch };
  }

  /* ── Phase 11: 물류 · 창고 · 운송(logistics) ──
   * v0.10.0 세이브에는 없다 → warehouseLevel 1 · safetyStock 40 · truckCount 1 · expressMode false · shipmentLogs [] 기본값 보강.
   * 존재하면 창고 레벨·안전재고·트럭 수·급행 옵션·운송 이력(최대 12건)을 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let logistics: LogisticsState;
  if (raw.logistics === undefined) {
    logistics = createInitialLogistics();
  } else {
    if (!isObj(raw.logistics)) return fail("logistics 형식 오류");
    const lg = raw.logistics;
    if (
      !isFiniteNum(lg.warehouseLevel) ||
      !Number.isInteger(lg.warehouseLevel) ||
      lg.warehouseLevel < 1 ||
      lg.warehouseLevel > LOGISTICS.maxWarehouseLevel ||
      !WAREHOUSE_LEVELS.some((w) => w.level === lg.warehouseLevel)
    ) {
      return fail("logistics.warehouseLevel 오류 (1~4)");
    }
    if (
      !isFiniteNum(lg.safetyStock) ||
      !Number.isInteger(lg.safetyStock) ||
      lg.safetyStock < LOGISTICS.safetyStock.min ||
      lg.safetyStock > LOGISTICS.safetyStock.max
    ) {
      return fail(`logistics.safetyStock 오류 (${LOGISTICS.safetyStock.min}~${LOGISTICS.safetyStock.max}개)`);
    }
    if (
      !isFiniteNum(lg.truckCount) ||
      !Number.isInteger(lg.truckCount) ||
      lg.truckCount < LOGISTICS.truck.baseCount ||
      lg.truckCount > LOGISTICS.truck.maxCount
    ) {
      return fail(`logistics.truckCount 오류 (${LOGISTICS.truck.baseCount}~${LOGISTICS.truck.maxCount}대)`);
    }
    if (typeof lg.expressMode !== "boolean") return fail("logistics.expressMode 오류");
    if (!Array.isArray(lg.shipmentLogs)) return fail("logistics.shipmentLogs 형식 오류");
    if (lg.shipmentLogs.length > LOGISTICS.transport.logCap) {
      return fail(`logistics.shipmentLogs 개수 상한 초과 (최대 ${LOGISTICS.transport.logCap}건)`);
    }
    const maxTransitTicks = LOGISTICS.transport.standardMinutes * 4;
    const logs: ShipmentLogEntry[] = lg.shipmentLogs.map((e, i) => {
      if (!isObj(e)) return fail(`logistics.shipmentLogs[${i}] 오류`);
      if (!TRANSPORT_KINDS.includes(e.kind as TransportKind)) return fail(`logistics.shipmentLogs[${i}].kind 오류`);
      const kind = e.kind as TransportKind;
      if (e.typeLabel !== TRANSPORT_RATES[kind].label) return fail(`logistics.shipmentLogs[${i}].typeLabel 오류`);
      if (typeof e.label !== "string" || e.label.length === 0 || e.label.length > 60) {
        return fail(`logistics.shipmentLogs[${i}].label 오류`);
      }
      if (!isFiniteNum(e.qty) || !Number.isInteger(e.qty) || e.qty < 1 || e.qty > 100_000) {
        return fail(`logistics.shipmentLogs[${i}].qty 오류`);
      }
      if (!isFiniteNum(e.departTick) || !Number.isInteger(e.departTick) || e.departTick < 0 || e.departTick > 10_000_000_000) {
        return fail(`logistics.shipmentLogs[${i}].departTick 오류`);
      }
      if (
        !isFiniteNum(e.arriveTick) ||
        !Number.isInteger(e.arriveTick) ||
        e.arriveTick < e.departTick ||
        e.arriveTick - e.departTick > maxTransitTicks
      ) {
        return fail(`logistics.shipmentLogs[${i}].arriveTick 오류 (운송 소요 ${maxTransitTicks}틱 이하)`);
      }
      if (!isFiniteNum(e.cost) || !Number.isInteger(e.cost) || e.cost < 0 || e.cost > 1_000_000_000) {
        return fail(`logistics.shipmentLogs[${i}].cost 오류`);
      }
      if (typeof e.express !== "boolean") return fail(`logistics.shipmentLogs[${i}].express 오류`);
      if (typeof e.completed !== "boolean") return fail(`logistics.shipmentLogs[${i}].completed 오류`);
      return {
        kind,
        typeLabel: TRANSPORT_RATES[kind].label,
        label: e.label,
        qty: e.qty,
        departTick: e.departTick,
        arriveTick: e.arriveTick,
        cost: e.cost,
        express: e.express,
        completed: e.completed,
      } satisfies ShipmentLogEntry;
    });
    logistics = {
      warehouseLevel: lg.warehouseLevel as WarehouseLevel,
      safetyStock: lg.safetyStock,
      truckCount: lg.truckCount,
      expressMode: lg.expressMode,
      shipmentLogs: logs,
    };
  }

  /* ── Phase 12: 재무 · 회계 · 투자(accounting) ──
   * v0.11.0 세이브에는 없다 → dailySnapshots [] · deposits [] · 누적 투자 0 으로 기본값 보강.
   * (일 증분 기준점 lastCloseRevenue/Expenses 는 기존 누적값으로 잡아 마이그레이션 이전 손익을 중복 계상하지 않는다.)
   * 존재하면 스냅샷(30일 상한 · 일차 연속 · 순이익 일치), 보유 상품(상품·원금 단위·만기일·이자 범위),
   * 누적 투자·해지·실현손익 불변식을 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let accounting: AccountingState;
  if (raw.accounting === undefined) {
    accounting = createInitialAccounting();
    accounting.lastCloseRevenue = totalRevenueNum;
    accounting.lastCloseExpenses = totalExpensesNum;
  } else {
    if (!isObj(raw.accounting)) return fail("accounting 형식 오류");
    const ac = raw.accounting;
    if (!Array.isArray(ac.dailySnapshots)) return fail("accounting.dailySnapshots 형식 오류");
    if (ac.dailySnapshots.length > ACCOUNTING.snapshotCap) {
      return fail(`accounting.dailySnapshots 개수 상한 초과 (최대 ${ACCOUNTING.snapshotCap}일)`);
    }
    const rawSnapshots: unknown[] = ac.dailySnapshots;
    const snapshots: DailySnapshot[] = rawSnapshots.map((sn, i) => {
      if (!isObj(sn)) return fail(`accounting.dailySnapshots[${i}] 오류`);
      if (!isFiniteNum(sn.day) || !Number.isInteger(sn.day) || sn.day < 1 || sn.day > 1_000_000) {
        return fail(`accounting.dailySnapshots[${i}].day 오류`);
      }
      if (sn.day >= clockDay) return fail(`accounting.dailySnapshots[${i}].day 오류 (현재 일차 ${clockDay} 이상)`);
      if (i > 0) {
        const prev = rawSnapshots[i - 1] as Record<string, unknown>;
        if (sn.day !== (prev.day as number) + 1) return fail(`accounting.dailySnapshots[${i}].day 오류 (일차 연속성)`);
      }
      if (!isFiniteNum(sn.revenue) || !Number.isInteger(sn.revenue) || sn.revenue < 0 || sn.revenue > 1_000_000_000_000) {
        return fail(`accounting.dailySnapshots[${i}].revenue 오류`);
      }
      if (!isFiniteNum(sn.expenses) || !Number.isInteger(sn.expenses) || sn.expenses < 0 || sn.expenses > 1_000_000_000_000) {
        return fail(`accounting.dailySnapshots[${i}].expenses 오류`);
      }
      if (!isFiniteNum(sn.netProfit) || !Number.isInteger(sn.netProfit)) return fail(`accounting.dailySnapshots[${i}].netProfit 오류`);
      if (sn.netProfit !== sn.revenue - sn.expenses) return fail(`accounting.dailySnapshots[${i}].netProfit 불일치 (매출 − 비용)`);
      if (!isFiniteNum(sn.cash) || !Number.isInteger(sn.cash) || Math.abs(sn.cash) > 1_000_000_000_000_000) {
        return fail(`accounting.dailySnapshots[${i}].cash 오류`);
      }
      if (!isFiniteNum(sn.loanBalance) || !Number.isInteger(sn.loanBalance) || sn.loanBalance < 0 || sn.loanBalance > FINANCE.maxLoanBalance) {
        return fail(`accounting.dailySnapshots[${i}].loanBalance 오류`);
      }
      if (!isFiniteNum(sn.enterpriseValue) || !Number.isInteger(sn.enterpriseValue) || Math.abs(sn.enterpriseValue) > 1_000_000_000_000_000) {
        return fail(`accounting.dailySnapshots[${i}].enterpriseValue 오류`);
      }
      return {
        day: sn.day,
        revenue: sn.revenue,
        expenses: sn.expenses,
        netProfit: sn.netProfit,
        cash: sn.cash,
        loanBalance: sn.loanBalance,
        enterpriseValue: sn.enterpriseValue,
      } satisfies DailySnapshot;
    });
    if (snapshots.length > 0 && snapshots[snapshots.length - 1].day !== clockDay - 1) {
      return fail("accounting.dailySnapshots 마지막 마감 일차 오류 (직전 일차 스냅샷 필요)");
    }

    if (!Array.isArray(ac.deposits)) return fail("accounting.deposits 형식 오류");
    if (ac.deposits.length > ACCOUNTING.maxDeposits) {
      return fail(`accounting.deposits 개수 상한 초과 (최대 ${ACCOUNTING.maxDeposits}건)`);
    }
    const seenDeposit = new Set<string>();
    let activePrincipal = 0;
    const deposits: Deposit[] = ac.deposits.map((dp, i) => {
      if (!isObj(dp)) return fail(`accounting.deposits[${i}] 오류`);
      if (typeof dp.id !== "string" || !/^dep-\d+$/.test(dp.id) || dp.id.length > 24 || seenDeposit.has(dp.id)) {
        return fail(`accounting.deposits[${i}].id 오류`);
      }
      seenDeposit.add(dp.id);
      if (!INVESTMENT_PRODUCT_IDS.includes(dp.product as InvestmentProductId)) {
        return fail(`accounting.deposits[${i}].product 알 수 없는 투자 상품`);
      }
      const product = dp.product as InvestmentProductId;
      if (!isFiniteNum(dp.principal) || !ACCOUNTING.investTiers.includes(dp.principal)) {
        return fail(`accounting.deposits[${i}].principal 오류 (₩1,000,000 또는 ₩5,000,000)`);
      }
      if (!isFiniteNum(dp.openedDay) || !Number.isInteger(dp.openedDay) || dp.openedDay < 1 || dp.openedDay > clockDay) {
        return fail(`accounting.deposits[${i}].openedDay 오류`);
      }
      if (!isFiniteNum(dp.openedTick) || !Number.isInteger(dp.openedTick) || dp.openedTick < 0 || dp.openedTick > 1_000_000_000_000) {
        return fail(`accounting.deposits[${i}].openedTick 오류`);
      }
      let maturityDay: number | null = null;
      if (product === "bond") {
        const expected = getBondMaturityDay(dp.openedDay);
        if (!isFiniteNum(dp.maturityDay) || dp.maturityDay !== expected) {
          return fail(`accounting.deposits[${i}].maturityDay 오류 (가입일 + ${ACCOUNTING.bondTermDays}일)`);
        }
        if (expected < clockDay) return fail(`accounting.deposits[${i}].maturityDay 오류 (만기 지난 채권형 보유)`);
        maturityDay = expected;
      } else if (dp.maturityDay !== null) {
        return fail(`accounting.deposits[${i}].maturityDay 오류 (null 이어야 합니다)`);
      }
      if (!isFiniteNum(dp.accrued) || !Number.isInteger(dp.accrued)) return fail(`accounting.deposits[${i}].accrued 오류`);
      if (dp.accrued > dp.principal * ACCOUNTING.accruedMaxRatio || dp.accrued < dp.principal * ACCOUNTING.accruedMinRatio) {
        return fail(`accounting.deposits[${i}].accrued 범위 오류`);
      }
      if (product !== "stock-index" && dp.accrued < 0) return fail(`accounting.deposits[${i}].accrued 음수 오류 (MMF·채권형)`);
      activePrincipal += dp.principal;
      return {
        id: dp.id,
        product,
        principal: dp.principal,
        openedDay: dp.openedDay,
        openedTick: dp.openedTick,
        maturityDay,
        accrued: dp.accrued,
      } satisfies Deposit;
    });

    for (const k of ["totalInvested", "totalWithdrawn", "lastCloseRevenue", "lastCloseExpenses"] as const) {
      if (!isFiniteNum(ac[k]) || !Number.isInteger(ac[k]) || (ac[k] as number) < 0 || (ac[k] as number) > 1_000_000_000_000_000) {
        return fail(`accounting.${k} 오류`);
      }
    }
    if (
      !isFiniteNum(ac.totalInvestmentIncome) ||
      !Number.isInteger(ac.totalInvestmentIncome) ||
      Math.abs(ac.totalInvestmentIncome) > 1_000_000_000_000_000
    ) {
      return fail("accounting.totalInvestmentIncome 오류");
    }
    const totalInvested = ac.totalInvested as number;
    const totalWithdrawn = ac.totalWithdrawn as number;
    const totalInvestmentIncome = ac.totalInvestmentIncome as number;
    if (totalInvested < activePrincipal) return fail("accounting.totalInvested 오류 (보유 원금 합계보다 작음)");
    if (totalInvestmentIncome !== totalWithdrawn - (totalInvested - activePrincipal)) {
      return fail("accounting 누적 실현손익 불일치 (해지 − (가입 − 보유 원금) ≠ 총 투자손익)");
    }
    if ((ac.lastCloseRevenue as number) > totalRevenueNum) return fail("accounting.lastCloseRevenue 오류 (누적 매출 초과)");
    if ((ac.lastCloseExpenses as number) > totalExpensesNum) return fail("accounting.lastCloseExpenses 오류 (누적 비용 초과)");

    accounting = {
      dailySnapshots: snapshots,
      deposits,
      totalInvested,
      totalWithdrawn,
      totalInvestmentIncome,
      lastCloseRevenue: ac.lastCloseRevenue as number,
      lastCloseExpenses: ac.lastCloseExpenses as number,
    };
  }

  /* ── Phase 13: 시장 · 경쟁 · 돌발 이벤트(market) ──
   * v0.12.0 세이브에는 없다 → 경쟁기업 3곳 · 점유율 재계산 · activeEvent null · eventHistory [] · totalSubsidy 0 으로 기본값 보강.
   * 존재하면 경쟁사 3곳(정의 순서·이름·스타일), 점유율 합계 100.0(0.1% 단위), 활성 이벤트(종류·기간·대응),
   * 이력(최대 10건 · evt-N 시퀀스 연속), 누적 보조금을 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let market: MarketState;
  let marketMigrated = false;
  if (raw.market === undefined) {
    market = createInitialMarket();
    marketMigrated = true;
  } else {
    if (!isObj(raw.market)) return fail("market 형식 오류");
    const mk = raw.market;
    if (!Array.isArray(mk.competitors)) return fail("market.competitors 형식 오류");
    if (mk.competitors.length !== COMPETITOR_DEFS.length) {
      return fail(`market.competitors 개수 오류 (${COMPETITOR_DEFS.length}곳)`);
    }
    const competitors: CompetitorState[] = (mk.competitors as unknown[]).map((c, i) => {
      if (!isObj(c)) return fail(`market.competitors[${i}] 오류`);
      const def = COMPETITOR_DEFS[i];
      if (c.id !== def.id) return fail(`market.competitors[${i}].id 오류 (${def.id} 이어야 합니다)`);
      if (c.name !== def.name) return fail(`market.competitors[${i}].name 오류`);
      if (c.style !== def.style) return fail(`market.competitors[${i}].style 오류`);
      if (!isFiniteNum(c.share) || c.share < 0 || c.share > 100) return fail(`market.competitors[${i}].share 오류`);
      if (Math.abs(c.share * 10 - Math.round(c.share * 10)) > 1e-6) return fail(`market.competitors[${i}].share 오류 (0.1% 단위)`);
      if (!isFiniteNum(c.priceIndex) || c.priceIndex < MARKET_ENGINE.priceIndexMin || c.priceIndex > MARKET_ENGINE.priceIndexMax) {
        return fail(`market.competitors[${i}].priceIndex 오류 (${MARKET_ENGINE.priceIndexMin}~${MARKET_ENGINE.priceIndexMax})`);
      }
      if (!isFiniteNum(c.qualityScore) || c.qualityScore < 0 || c.qualityScore > 100) return fail(`market.competitors[${i}].qualityScore 오류`);
      if (!isFiniteNum(c.growthDelta) || c.growthDelta < -100 || c.growthDelta > 100) return fail(`market.competitors[${i}].growthDelta 오류`);
      if (Math.abs(c.growthDelta * 10 - Math.round(c.growthDelta * 10)) > 1e-6) return fail(`market.competitors[${i}].growthDelta 오류 (0.1% 단위)`);
      return {
        id: def.id,
        name: def.name,
        style: def.style,
        share: c.share,
        priceIndex: c.priceIndex,
        qualityScore: c.qualityScore,
        growthDelta: c.growthDelta,
      } satisfies CompetitorState;
    });
    if (!isFiniteNum(mk.playerShare) || mk.playerShare < 0 || mk.playerShare > 100) return fail("market.playerShare 오류 (0~100)");
    if (Math.abs(mk.playerShare * 10 - Math.round(mk.playerShare * 10)) > 1e-6) return fail("market.playerShare 오류 (0.1% 단위)");
    const shareUnitsSum = Math.round(mk.playerShare * 10) + competitors.reduce((n, c) => n + Math.round(c.share * 10), 0);
    if (shareUnitsSum !== MARKET_ENGINE.shareUnits) return fail("market 점유율 합계 오류 (한빛정밀 + 경쟁사 3곳 = 100.0%)");

    if (!isFiniteNum(mk.nextEventSeq) || !Number.isInteger(mk.nextEventSeq) || mk.nextEventSeq < 1 || mk.nextEventSeq > 1_000_000) {
      return fail("market.nextEventSeq 오류");
    }
    const nextEventSeq = mk.nextEventSeq as number;
    if (
      !isFiniteNum(mk.lastEventDay) ||
      !Number.isInteger(mk.lastEventDay) ||
      mk.lastEventDay < 0 ||
      mk.lastEventDay > clockDay + MARKET_ENGINE.maxDurationDays - 1
    ) {
      return fail("market.lastEventDay 오류");
    }
    const lastEventDay = mk.lastEventDay as number;

    let activeEvent: ActiveMarketEvent | null = null;
    if (mk.activeEvent !== null) {
      if (!isObj(mk.activeEvent)) return fail("market.activeEvent 형식 오류");
      const ae = mk.activeEvent;
      if (!isMarketEventId(ae.id)) return fail("market.activeEvent.id 알 수 없는 돌발 이벤트");
      if (!isFiniteNum(ae.startDay) || !Number.isInteger(ae.startDay) || ae.startDay < 1 || ae.startDay > clockDay) {
        return fail("market.activeEvent.startDay 오류");
      }
      if (
        !isFiniteNum(ae.endDay) ||
        !Number.isInteger(ae.endDay) ||
        ae.endDay < ae.startDay ||
        ae.endDay - ae.startDay > MARKET_ENGINE.maxDurationDays - 1
      ) {
        return fail("market.activeEvent.endDay 오류 (지속 1~2일)");
      }
      if (ae.endDay < clockDay) return fail("market.activeEvent.endDay 오류 (이미 만료된 이벤트)");
      if (!isFiniteNum(ae.seq) || !Number.isInteger(ae.seq) || ae.seq < 1 || ae.seq >= nextEventSeq) {
        return fail("market.activeEvent.seq 오류");
      }
      let response: MarketEventResponse | null = null;
      if (ae.response !== null) {
        if (!isMarketResponse(ae.response)) return fail("market.activeEvent.response 오류");
        const def = MARKET_EVENT_BY_ID[ae.id as MarketEventId];
        if (!def.responses.includes(ae.response)) return fail(`market.activeEvent.response 오류 (${def.name}에 없는 대응)`);
        response = ae.response;
      }
      if (lastEventDay !== ae.endDay) return fail("market.lastEventDay 불일치 (활성 이벤트 종료 일차와 다름)");
      activeEvent = {
        id: ae.id as MarketEventId,
        startDay: ae.startDay,
        endDay: ae.endDay,
        response,
        seq: ae.seq,
      };
    }

    if (!Array.isArray(mk.eventHistory)) return fail("market.eventHistory 형식 오류");
    if (mk.eventHistory.length > MARKET_ENGINE.maxHistory) {
      return fail(`market.eventHistory 개수 상한 초과 (최대 ${MARKET_ENGINE.maxHistory}건)`);
    }
    const seenEvt = new Set<string>();
    const rawHistory = mk.eventHistory as unknown[];
    const eventHistory: MarketEventLogEntry[] = rawHistory.map((e, i) => {
      if (!isObj(e)) return fail(`market.eventHistory[${i}] 오류`);
      if (typeof e.id !== "string") return fail(`market.eventHistory[${i}].id 오류`);
      const m = /^evt-(\d+)$/.exec(e.id);
      if (!m || seenEvt.has(e.id) || e.id.length > 24) return fail(`market.eventHistory[${i}].id 오류`);
      seenEvt.add(e.id);
      const seqNum = Number(m[1]);
      if (!Number.isInteger(seqNum) || seqNum < 1 || seqNum >= nextEventSeq) return fail(`market.eventHistory[${i}].id 시퀀스 오류`);
      if (!isMarketEventId(e.eventId)) return fail(`market.eventHistory[${i}].eventId 오류`);
      const def = MARKET_EVENT_BY_ID[e.eventId];
      if (e.name !== def.name) return fail(`market.eventHistory[${i}].name 오류`);
      if (e.kind !== def.kind) return fail(`market.eventHistory[${i}].kind 오류`);
      if (!isFiniteNum(e.startDay) || !Number.isInteger(e.startDay) || e.startDay < 1 || e.startDay > clockDay) {
        return fail(`market.eventHistory[${i}].startDay 오류`);
      }
      if (
        !isFiniteNum(e.endDay) ||
        !Number.isInteger(e.endDay) ||
        e.endDay < e.startDay ||
        e.endDay - e.startDay > MARKET_ENGINE.maxDurationDays - 1 ||
        e.endDay > clockDay + MARKET_ENGINE.maxDurationDays - 1
      ) {
        return fail(`market.eventHistory[${i}].endDay 오류 (지속 1~2일)`);
      }
      if (i > 0) {
        const prev = rawHistory[i - 1] as Record<string, unknown>;
        if (!((e.startDay as number) < (prev.startDay as number))) return fail(`market.eventHistory[${i}] 순서 오류 (최신이 앞 · 발생 일차 내림차순)`);
        if ((seqNum as number) !== (Number(/^evt-(\d+)$/.exec(prev.id as string)![1]) - 1)) {
          return fail(`market.eventHistory[${i}] 시퀀스 연속 오류`);
        }
      } else if (seqNum !== nextEventSeq - 1) {
        return fail("market.eventHistory 최신 시퀀스 오류 (nextEventSeq − 1 이어야 합니다)");
      }
      let response: MarketEventResponse | null = null;
      if (e.response !== null) {
        if (!isMarketResponse(e.response)) return fail(`market.eventHistory[${i}].response 오류`);
        if (!def.responses.includes(e.response)) return fail(`market.eventHistory[${i}].response 오류 (${def.name}에 없는 대응)`);
        response = e.response;
      }
      if (typeof e.effectSummary !== "string" || e.effectSummary.length === 0 || e.effectSummary.length > 120) {
        return fail(`market.eventHistory[${i}].effectSummary 오류`);
      }
      if (def.subsidy > 0) {
        if (!isFiniteNum(e.amount) || e.amount !== def.subsidy) return fail(`market.eventHistory[${i}].amount 오류 (${def.name} = ₩${def.subsidy})`);
      } else if (e.amount !== undefined) {
        return fail(`market.eventHistory[${i}].amount 오류 (보조금 없는 이벤트)`);
      }
      return {
        id: e.id,
        eventId: e.eventId,
        name: def.name,
        kind: def.kind,
        startDay: e.startDay,
        endDay: e.endDay,
        response,
        effectSummary: e.effectSummary,
        ...(e.amount !== undefined ? { amount: e.amount as number } : {}),
      } satisfies MarketEventLogEntry;
    });
    if (lastEventDay !== (eventHistory.length > 0 ? eventHistory[0].endDay : 0)) {
      return fail("market.lastEventDay 불일치 (최신 이벤트 종료 일차와 다름)");
    }
    if (activeEvent) {
      const head = eventHistory[0];
      if (
        !head ||
        activeEvent.seq !== nextEventSeq - 1 ||
        head.eventId !== activeEvent.id ||
        head.startDay !== activeEvent.startDay ||
        head.endDay !== activeEvent.endDay ||
        head.response !== activeEvent.response
      ) {
        return fail("market.activeEvent 가 최신 이력(evt-N)과 일치하지 않습니다");
      }
    }
    if (eventHistory.length === 0 && nextEventSeq !== 1) return fail("market.nextEventSeq 오류 (이력 없음 = 1)");
    if (!isFiniteNum(mk.totalSubsidy) || !Number.isInteger(mk.totalSubsidy) || mk.totalSubsidy < 0 || mk.totalSubsidy > 1_000_000_000_000) {
      return fail("market.totalSubsidy 오류");
    }
    if ((mk.totalSubsidy as number) % MARKET_ENGINE.subsidy !== 0) {
      return fail(`market.totalSubsidy 오류 (보조금 ₩${MARKET_ENGINE.subsidy}의 배수여야 합니다)`);
    }
    const subsidyInHistory = eventHistory.filter((e) => e.eventId === "gov_subsidy").length;
    if ((mk.totalSubsidy as number) < subsidyInHistory * MARKET_ENGINE.subsidy) {
      return fail("market.totalSubsidy 오류 (이력의 보조금 건수보다 작음)");
    }
    if ((mk.totalSubsidy as number) > (nextEventSeq - 1) * MARKET_ENGINE.subsidy) {
      return fail("market.totalSubsidy 오류 (발생 이벤트 수 × 보조금 상한 초과)");
    }

    market = {
      competitors,
      playerShare: mk.playerShare,
      activeEvent,
      eventHistory,
      totalSubsidy: mk.totalSubsidy as number,
      nextEventSeq,
      lastEventDay,
    };
  }

  /* ── Phase 14: 기업 그룹(group) — 기업 등급 · 지점 공장 · 누적 지점 수익 · 엔딩 ──
   * v0.13.0 세이브에는 없다 → { tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false } 기본값 보강.
   * 존재하면 항목별로 엄격히 검증(변조 거부)하고 고정 키 순서로 재구성한다. */
  let group: GroupState;
  if (raw.group === undefined) {
    group = createInitialGroup();
  } else {
    if (!isObj(raw.group)) return fail("group 형식 오류");
    const gp = raw.group;
    if (!isFiniteNum(gp.tier) || !Number.isInteger(gp.tier) || gp.tier < 1 || gp.tier > 5) {
      return fail("group.tier 오류 (1~5)");
    }
    if (!Array.isArray(gp.plants)) return fail("group.plants 형식 오류");
    if (gp.plants.length > PLANT_DEFS.length) return fail(`group.plants 개수 상한 초과 (최대 ${PLANT_DEFS.length}곳)`);
    const seenPlant = new Set<string>();
    const plants: PlantState[] = gp.plants.map((p, i) => {
      if (!isObj(p)) return fail(`group.plants[${i}] 오류`);
      if (p.id !== "plant-2" && p.id !== "plant-3") return fail(`group.plants[${i}].id 오류 (plant-2 | plant-3)`);
      const id = p.id as PlantId;
      if (seenPlant.has(id)) return fail(`group.plants[${i}].id 중복`);
      const def = PLANT_BY_ID[id];
      if (p.name !== def.name) return fail(`group.plants[${i}].name 오류 (${def.name} 이어야 합니다)`);
      if (typeof p.active !== "boolean") return fail(`group.plants[${i}].active 오류`);
      if (!isFiniteNum(p.level) || !Number.isInteger(p.level) || p.level < 1 || p.level > 3) {
        return fail(`group.plants[${i}].level 오류 (1~3)`);
      }
      if (!isFiniteNum(p.establishedDay) || !Number.isInteger(p.establishedDay) || p.establishedDay < 1 || p.establishedDay > clockDay) {
        return fail(`group.plants[${i}].establishedDay 오류`);
      }
      seenPlant.add(id);
      return {
        id,
        name: def.name,
        active: p.active,
        level: p.level as PlantLevel,
        establishedDay: p.establishedDay,
      } satisfies PlantState;
    });
    // 순서 고정: 제2공장 → 제3공장. 제3공장은 제2공장 설립 후에만 가능(선행 공장 오류 거부)
    if (plants.length === 2 && plants[0].id !== "plant-2") return fail("group.plants 순서 오류 (제2공장 → 제3공장)");
    if (seenPlant.has("plant-3") && !seenPlant.has("plant-2")) {
      return fail("group.plants 선행 공장 오류 (제3공장은 제2공장 설립 후 해금)");
    }
    if (!isFiniteNum(gp.totalPlantRevenue) || !Number.isInteger(gp.totalPlantRevenue) || gp.totalPlantRevenue < 0 || gp.totalPlantRevenue > 1_000_000_000_000) {
      return fail("group.totalPlantRevenue 오류");
    }
    if (typeof gp.endingAchieved !== "boolean") return fail("group.endingAchieved 오류");
    const tier = gp.tier as GroupTier;
    if (gp.endingAchieved !== (tier === 5)) return fail("group.endingAchieved 불일치 (엔딩 = 5단계 글로벌 제조 제국)");
    if (tier >= 4 && !seenPlant.has("plant-2")) return fail("group.tier 불일치 (4단계 이상은 제2공장 설립 필요)");
    if (tier >= 5 && !seenPlant.has("plant-3")) return fail("group.tier 불일치 (5단계는 제3공장 설립 필요)");
    group = {
      tier,
      plants,
      totalPlantRevenue: gp.totalPlantRevenue,
      endingAchieved: gp.endingAchieved,
    };
  }

  const state: FactoryEmpireState = {
    schema: "factory-empire-state",
    version: 1,
    company: {
      name: c.name,
      factoryName: c.factoryName,
      tier: c.tier as number,
      foundedDate: c.foundedDate,
      cash: c.cash as number,
      totalRevenue: c.totalRevenue as number,
      totalExpenses: c.totalExpenses as number,
      expenseBreakdown: {
        material: eb.material as number,
        processing: eb.processing as number,
        assembly: eb.assembly as number,
        utilities: eb.utilities as number,
        rent: eb.rent as number,
        capital,
        power,
        maintenance,
        payroll,
        interest,
        tax,
        penalty,
        research: researchExpense,
        logistics: logisticsExpense,
      },
    },
    clock: {
      day: cl.day,
      tickOfDay: cl.tickOfDay,
      elapsedTicks: cl.elapsedTicks,
      carry: cl.carry,
      speed: cl.speed as GameSpeed,
    },
    machines,
    inventory: {
      rawMaterial: raw.inventory.rawMaterial as number,
      cutParts: raw.inventory.cutParts as number,
      finishedGoods: raw.inventory.finishedGoods as number,
      autoOrder,
    },
    production: {
      productId,
      unitsProduced: raw.production.unitsProduced as number,
      unitsShipped: raw.production.unitsShipped as number,
      batchesShipped: raw.production.batchesShipped as number,
      deliveriesReceived: raw.production.deliveriesReceived as number,
      lastBatchRevenue: raw.production.lastBatchRevenue as number,
      defects: (raw.production.defects as number | undefined) ?? 0,
      inspected: (raw.production.inspected as number | undefined) ?? 0,
      manualOrders: (raw.production.manualOrders as number | undefined) ?? 0,
      powerKwh: (raw.production.powerKwh as number | undefined) ?? 0,
      powerKwTicks: (raw.production.powerKwTicks as number | undefined) ?? 0,
    },
    facilities: { shutterOpen: raw.facilities.shutterOpen },
    eventLog,
    nextEventId: raw.nextEventId,
    settings,
    built,
    expansion,
    employees,
    applicants,
    applicantSeq,
    economy,
    finance,
    productStock,
    clients,
    contracts,
    aiLogs,
    dismissedProposals,
    research,
    logistics,
    accounting,
    market,
    group,
  };
  // v0.12.0 세이브 마이그레이션 — 현재 일차 기준으로 경쟁사·한빛정밀 점유율을 결정적으로 재계산(합계 100.0)
  if (marketMigrated) {
    recalcMarketShares(state, getValuation(state).enterpriseValue, false);
  }
  return state;
}

function summarize(state: FactoryEmpireState): SaveSummary {
  return {
    companyName: state.company.name,
    factoryName: state.company.factoryName,
    day: state.clock.day,
    cash: state.company.cash,
    revenue: state.company.totalRevenue,
    elapsedTicks: state.clock.elapsedTicks,
    unitsShipped: state.production.unitsShipped,
  };
}

function makeSaveFile(state: FactoryEmpireState, now: number): SaveFile {
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt: now,
    state,
  };
}

function parseSaveFile(text: string): SaveFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("저장 데이터를 읽을 수 없습니다: JSON 형식이 깨져 있습니다");
  }
  if (!isObj(data)) throw new Error("저장 데이터가 올바르지 않습니다: 루트가 객체가 아닙니다");
  if (data.format !== SAVE_FORMAT) throw new Error("저장 데이터가 올바르지 않습니다: 이 게임의 저장 파일이 아닙니다");
  if (data.version !== SAVE_VERSION) {
    if (isFiniteNum(data.version) && data.version > SAVE_VERSION) {
      throw new Error(`더 새로운 저장 파일 버전(v${data.version})입니다 — 업데이트가 필요합니다`);
    }
    throw new Error("저장 데이터가 올바르지 않습니다: 파일 버전이 다릅니다");
  }
  if (!isFiniteNum(data.savedAt)) throw new Error("저장 데이터가 올바르지 않습니다: savedAt 누락");
  const state = validateStateObject(data.state);
  return { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: data.savedAt, state };
}

/**
 * 슬롯 3개 + 자동 저장 + JSON 내보내기/불러오기 관리자.
 * StorageAdapter만 바꾸면 IndexedDB·서버 DB로 확장할 수 있다.
 */
export interface SaveStatus {
  lastSavedAt: number | null;
  lastError: string | null;
  failCount: number;
}

export class SaveManager {
  private lastSavedAt: number | null = null;
  private lastError: string | null = null;
  private failCount = 0;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** 자동 저장 상태 (모바일 저장소 오류 추적용) */
  getStatus(): SaveStatus {
    return { lastSavedAt: this.lastSavedAt, lastError: this.lastError, failCount: this.failCount };
  }

  static slotKey(slot: number): string {
    if (![1, 2, 3].includes(slot)) throw new Error("저장 슬롯은 1~3만 사용할 수 있습니다");
    return `${SAVE_KEY_PREFIX}slot${slot}`;
  }

  saveToSlot(slot: number, state: FactoryEmpireState): SaveFile {
    const file = makeSaveFile(state, this.now());
    this.storage.setItem(SaveManager.slotKey(slot), JSON.stringify(file));
    return file;
  }

  loadFromSlot(slot: number): FactoryEmpireState | null {
    const text = this.storage.getItem(SaveManager.slotKey(slot));
    if (!text) return null;
    return parseSaveFile(text).state;
  }

  deleteSlot(slot: number): void {
    this.storage.removeItem(SaveManager.slotKey(slot));
  }

  listSlots(): SlotMeta[] {
    return [1, 2, 3].map((slot) => {
      const text = this.storage.getItem(SaveManager.slotKey(slot));
      if (!text) return { slot, exists: false, savedAt: null, summary: null };
      try {
        const file = parseSaveFile(text);
        return { slot, exists: true, savedAt: file.savedAt, summary: summarize(file.state) };
      } catch {
        return { slot, exists: true, savedAt: null, summary: null };
      }
    });
  }

  /**
   * 자동 저장 — localStorage 실패/용량 초과에도 앱이 죽지 않도록 안전 처리.
   * 실패 시 기존 자동 저장을 지우고 한 번 더 시도하며, 그래도 실패하면 null 을 반환한다.
   */
  saveAutosave(state: FactoryEmpireState): SaveFile | null {
    const file = makeSaveFile(state, this.now());
    const text = JSON.stringify(file);
    try {
      this.storage.setItem(AUTOSAVE_KEY, text);
      this.lastSavedAt = file.savedAt;
      this.lastError = null;
      return file;
    } catch (e1) {
      try {
        this.storage.removeItem(AUTOSAVE_KEY);
        this.storage.setItem(AUTOSAVE_KEY, text);
        this.lastSavedAt = file.savedAt;
        this.lastError = null;
        return file;
      } catch (e2) {
        this.failCount += 1;
        this.lastError = e2 instanceof Error ? e2.message : "저장에 실패했습니다";
        return null;
      }
    }
  }

  loadAutosave(): FactoryEmpireState | null {
    const text = this.storage.getItem(AUTOSAVE_KEY);
    if (!text) return null;
    try {
      return parseSaveFile(text).state;
    } catch {
      return null;
    }
  }

  clearAutosave(): void {
    this.storage.removeItem(AUTOSAVE_KEY);
  }

  hasAutosave(): boolean {
    return this.storage.getItem(AUTOSAVE_KEY) !== null;
  }

  exportJSON(state: FactoryEmpireState): string {
    return JSON.stringify(makeSaveFile(state, this.now()), null, 2);
  }

  importJSON(text: string): FactoryEmpireState {
    return parseSaveFile(text).state;
  }
}
