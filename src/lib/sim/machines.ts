/**
 * Phase 5 — 설비 내구도·고장·업그레이드·불량률·전력 계산 (순수 함수, 상태 변경 없음)
 * engine.ts(틱 루프)와 selectors.ts(UI)·actions.ts(조작)가 공통으로 사용한다.
 */
import { MACHINE_ECONOMY, PLACEABLES } from "./constants";
import type { MachineState } from "./types";

/** 기계 종류의 구매가 (PLACEABLES 기준) — 수리·업그레이드 비용 산정 기준 */
export function getMachineBasePrice(kind: MachineState["kind"]): number {
  return PLACEABLES[kind]?.price ?? 4_500_000;
}

/** Lv1 기준 정격 전력 (저장 파일에 powerKw가 없을 때 기본값) */
export function getMachineBasePowerKw(kind: MachineState["kind"]): number {
  return PLACEABLES[kind]?.powerKw ?? 10;
}

/** Lv1 기준 사이클 틱 (저장 파일에 baseCycleTicks가 없을 때 기본값) */
export function getMachineBaseCycleTicks(kind: MachineState["kind"], fallback: number): number {
  return PLACEABLES[kind]?.cycleTicks ?? fallback;
}

function clampLevel(level: number): 1 | 2 | 3 {
  if (level >= 3) return 3;
  if (level <= 1) return 1;
  return 2;
}

/** 현재 레벨의 유효 전력 소비량 (kW) — 업그레이드로 전력 효율 향상 */
export function getEffectivePowerKw(m: Pick<MachineState, "powerKw" | "level">): number {
  const lv = clampLevel(m.level);
  return Math.round(m.powerKw * MACHINE_ECONOMY.levelPowerFactor[lv - 1] * 100) / 100;
}

/** 현재 불량률 (0~1) — 기본 불량률 × 레벨 배율 × 마모 배율 */
export function getDefectRate(
  m: Pick<MachineState, "kind" | "level" | "durability">,
): number {
  const base = MACHINE_ECONOMY.defectBase[m.kind] ?? 0.03;
  const lv = clampLevel(m.level);
  const wear = 1 + Math.max(0, MACHINE_ECONOMY.durabilityMax - m.durability) / MACHINE_ECONOMY.defectWearDivisor;
  const rate = base * MACHINE_ECONOMY.levelDefectFactor[lv - 1] * wear;
  return Math.min(MACHINE_ECONOMY.defectRateCap, Math.max(0, rate));
}

/** 내구도 100% · Lv1 기준 불량률 */
export function getBaseDefectRate(kind: MachineState["kind"]): number {
  return MACHINE_ECONOMY.defectBase[kind] ?? 0.03;
}

/** 가동 1틱당 고장 확률 (결정적 난수와 비교). 내구도 60% 이상은 0 */
export function getFailureChance(m: Pick<MachineState, "broken" | "durability" | "level">): number {
  if (m.broken) return 0;
  const threshold = MACHINE_ECONOMY.failThreshold;
  if (m.durability >= threshold) return 0;
  const t = (threshold - m.durability) / threshold;
  const lv = clampLevel(m.level);
  return MACHINE_ECONOMY.failBasePerTick * t * t * MACHINE_ECONOMY.levelFailFactor[lv - 1];
}

/** 일일 유지보수비 (원/일) */
export function getMaintenancePerDay(m: Pick<MachineState, "kind" | "level">): number {
  const base = MACHINE_ECONOMY.maintenancePerDay[m.kind] ?? 25_000;
  const lv = clampLevel(m.level);
  return Math.round((base * MACHINE_ECONOMY.levelMaintenanceFactor[lv - 1]) / 100) * 100;
}

/** 수리·정비 비용 (원) — 내구도 결손에 비례, 고장 시 가산, 최소 수리비 보장 */
export function getRepairCost(m: Pick<MachineState, "kind" | "level" | "durability" | "broken">): number {
  const price = getMachineBasePrice(m.kind);
  const lv = clampLevel(m.level);
  const missing = Math.max(0, (MACHINE_ECONOMY.durabilityMax - m.durability) / 100);
  const brokenFactor = m.broken ? MACHINE_ECONOMY.repairBrokenFactor : 1;
  const raw =
    price * MACHINE_ECONOMY.repairBaseRate * MACHINE_ECONOMY.repairLevelFactor[lv - 1] * Math.max(0.08, missing) * brokenFactor;
  return Math.max(MACHINE_ECONOMY.repairMinCost, Math.round(raw / 10_000) * 10_000);
}

/** 다음 레벨 업그레이드 비용 (최대 레벨이면 null) */
export function getUpgradeCost(m: Pick<MachineState, "kind" | "level">): number | null {
  const lv = clampLevel(m.level);
  if (lv >= 3) return null;
  const price = getMachineBasePrice(m.kind);
  const rate = MACHINE_ECONOMY.upgradeCostRate[lv === 1 ? 1 : 2];
  return Math.round((price * rate) / 10_000) * 10_000;
}

/** 레벨에 따른 사이클 틱 (최소 1틱) */
export function getCycleTicksForLevel(baseCycleTicks: number, level: number): number {
  const lv = clampLevel(level);
  return Math.max(1, Math.round(baseCycleTicks * MACHINE_ECONOMY.levelCycleFactor[lv - 1]));
}

/** 결정적 난수 [0, 1) — 틱·기계 인덱스·용도 코드로만 결정되어 재현 가능 */
export function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
