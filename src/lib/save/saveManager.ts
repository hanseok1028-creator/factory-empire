import type {
  ApplicantState,
  CameraMode,
  DepartmentId,
  EmployeePayType,
  EmployeePersonality,
  EmployeeRank,
  EmployeeRole,
  EmployeeShift,
  EmployeeState,
  EmployeeStatus,
  EventLogEntry,
  FactoryEmpireState,
  GameSpeed,
  GraphicsPreset,
  MachineState,
  PlaceableKind,
  PlacedObject,
  SettingsState,
  ShadowQuality,
} from "../sim/types";
import { TICKS_PER_DAY } from "../sim/constants";
import {
  createInitialApplicants,
  createInitialEmployees,
  INITIAL_APPLICANT_SEQ,
} from "../sim/employees";
import { getMachineBaseCycleTicks, getMachineBasePowerKw } from "../sim/machines";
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

  return {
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
      productId: raw.production.productId,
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
  };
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
