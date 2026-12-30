/**
 * Phase 4 — 공장 부지·건물 경계 계산 (순수 함수)
 * 기본 건물: X −12..12 (24m) × Z −8..8 (16m)
 * 동쪽 확장: maxX +8 → 가로 32m / 북쪽 확장: minZ −6 → 세로 22m
 */
import { BASE_BUILDING, BASE_LOT, EXPANSION_FIELDS, PLACEMENT } from "./constants";
import type { AABB2 } from "./collision";
import type { ExpansionState } from "./types";

export interface BuildingBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  wallHeight: number;
  roofY: number;
  area: number;
}

export function getBuildingBounds(expansion?: Partial<ExpansionState> | null): BuildingBounds {
  const east = !!expansion?.east;
  const north = !!expansion?.north;
  const minX = BASE_BUILDING.minX;
  const maxX = BASE_BUILDING.maxX + (east ? EXPANSION_FIELDS.east.dx : 0);
  const minZ = BASE_BUILDING.minZ + (north ? EXPANSION_FIELDS.north.dz : 0);
  const maxZ = BASE_BUILDING.maxZ;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width,
    depth,
    wallHeight: BASE_BUILDING.wallHeight,
    roofY: BASE_BUILDING.roofY,
    area: width * depth,
  };
}

export function getLotBounds(expansion?: Partial<ExpansionState> | null): AABB2 {
  const east = !!expansion?.east;
  const north = !!expansion?.north;
  return {
    minX: BASE_LOT.minX,
    maxX: BASE_LOT.maxX + (east ? EXPANSION_FIELDS.east.dx : 0),
    minZ: BASE_LOT.minZ + (north ? EXPANSION_FIELDS.north.dz : 0),
    maxZ: BASE_LOT.maxZ,
  };
}

/** 철골 기둥 X 위치 — 동쪽 확장 시 증축 구역에도 기둥 추가 */
export function getColumnXs(expansion?: Partial<ExpansionState> | null): number[] {
  const xs: number[] = [...PLACEMENT.columns];
  if (expansion?.east) xs.push(14.5, 18.0);
  return xs;
}

/** 건물 내부 바닥에 시설을 놓을 수 있는 영역 (외벽 안쪽 여유 포함) */
export function getInteriorPlacementBounds(expansion?: Partial<ExpansionState> | null, inset = 0.35): AABB2 {
  const b = getBuildingBounds(expansion);
  return {
    minX: b.minX + inset,
    maxX: b.maxX - inset,
    minZ: b.minZ + inset,
    maxZ: b.maxZ - inset,
  };
}
