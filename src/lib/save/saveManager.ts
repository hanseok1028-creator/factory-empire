import type {
  CameraMode,
  EventLogEntry,
  FactoryEmpireState,
  GameSpeed,
  MachineState,
  SettingsState,
  ShadowQuality,
} from "../sim/types";
import { TICKS_PER_DAY } from "../sim/constants";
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
const VALID_KINDS = ["cutter", "assembler"] as const;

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
  if (!isObj(raw.production)) return fail("production 누락");
  for (const k of ["unitsProduced", "unitsShipped", "batchesShipped", "deliveriesReceived", "lastBatchRevenue"]) {
    const v = raw.production[k];
    if (!isFiniteNum(v) || v < 0) return fail(`production.${k} 오류`);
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

  const settings: SettingsState = {
    cameraMode: st.cameraMode as CameraMode,
    autosave: st.autosave,
    shadows: st.shadows as ShadowQuality,
    sound: st.sound,
    lookSensitivity: Math.min(2, Math.max(0.5, st.lookSensitivity)),
    fov: Math.min(75, Math.max(45, st.fov)),
  };

  const machines: MachineState[] = (raw.machines as MachineState[]).map((m) => ({ ...m }));
  const eventLog: EventLogEntry[] = (raw.eventLog as EventLogEntry[]).slice(0, 40).map((e) => ({ ...e }));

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
    },
    production: {
      productId: raw.production.productId,
      unitsProduced: raw.production.unitsProduced as number,
      unitsShipped: raw.production.unitsShipped as number,
      batchesShipped: raw.production.batchesShipped as number,
      deliveriesReceived: raw.production.deliveriesReceived as number,
      lastBatchRevenue: raw.production.lastBatchRevenue as number,
    },
    facilities: { shutterOpen: raw.facilities.shutterOpen },
    eventLog,
    nextEventId: raw.nextEventId,
    settings,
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
export class SaveManager {
  constructor(
    private readonly storage: StorageAdapter,
    private readonly now: () => number = () => Date.now(),
  ) {}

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

  saveAutosave(state: FactoryEmpireState): SaveFile {
    const file = makeSaveFile(state, this.now());
    this.storage.setItem(AUTOSAVE_KEY, JSON.stringify(file));
    return file;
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
