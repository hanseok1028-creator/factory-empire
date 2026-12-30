import { FACTORY_LAYOUT, PLACEMENT } from "./constants";
import { aabb2, box3, pointInAABB2, type AABB2, type Box3Like } from "./collision";
import { getBuildingBounds, getColumnXs, getLotBounds } from "./layout";
import type { ExpansionState, FactoryEmpireState, PlacedObject } from "./types";

export const PLAYER_RADIUS = 0.32;
export const PLAYER_START = { x: -1.0, z: 0.9, yaw: 0 }; // 공장 중앙, 북쪽(기계 방향) 바라봄
export const PLAYER_EYE_HEIGHT = 1.66;

type WorldState = Pick<FactoryEmpireState, "facilities" | "expansion" | "built">;
type ExpansionOnly = Partial<Pick<FactoryEmpireState, "expansion" | "built">>;

/** 회전(90°×rot)을 반영한 바닥 점유 AABB */
export function getPlacedFootprint(obj: Pick<PlacedObject, "x" | "z" | "rot">, w: number, d: number): AABB2 {
  const quarter = ((obj.rot % 4) + 4) % 4;
  const swap = quarter === 1 || quarter === 3;
  const fw = swap ? d : w;
  const fd = swap ? w : d;
  return aabb2(obj.x - fw / 2, obj.z - fd / 2, obj.x + fw / 2, obj.z + fd / 2);
}

// 시설 카탈로그가 필요하지만 순환 참조를 피하기 위해 지연 import 없이 footprint 크기만 여기서 계산한다.
// (constructioin.ts의 PLACEABLES 크기와 동일한 값을 유지)
const PLACED_SIZE: Record<string, { w: number; d: number; h: number }> = {
  cutter: { w: 3.0, d: 2.0, h: 2.75 },
  press: { w: 2.2, d: 2.0, h: 2.9 },
  cnc: { w: 2.6, d: 2.2, h: 2.8 },
  assembler: { w: 3.0, d: 2.0, h: 2.85 },
  packager: { w: 2.4, d: 1.8, h: 2.1 },
  rack: { w: 2.4, d: 0.9, h: 2.1 },
  workbench: { w: 2.4, d: 0.85, h: 0.95 },
  vending: { w: 0.95, d: 0.7, h: 1.9 },
};

export function getPlacedObjectSize(kind: string): { w: number; d: number; h: number } {
  return PLACED_SIZE[kind] ?? { w: 1.0, d: 1.0, h: 1.0 };
}

/** 플레이어 이동을 막는 정적 AABB (평면) — 확장 상태 반영 */
export function computeStaticPlayerColliders(expansion?: ExpansionOnly["expansion"]): AABB2[] {
  const B = getBuildingBounds(expansion);
  const list: AABB2[] = [];
  const T = 0.15; // 벽 두께 절반

  // 건물 외벽 4면 (확장 시 외벽 위치가 이동)
  list.push(aabb2(B.minX - T, B.minZ - T, B.maxX + T, B.minZ + T)); // 북벽
  list.push(aabb2(B.minX - T, B.minZ - T, B.minX + T, B.maxZ + T)); // 서벽
  list.push(aabb2(B.maxX - T, B.minZ - T, B.maxX + T, B.maxZ + T)); // 동벽
  list.push(aabb2(B.minX - T, B.maxZ - T, FACTORY_LAYOUT.shutter.x1, B.maxZ + T)); // 남벽 (셔터 서쪽)
  list.push(aabb2(FACTORY_LAYOUT.shutter.x2, B.maxZ - T, B.maxX + T, B.maxZ + T)); // 남벽 (셔터 동쪽)

  // 철골 기둥 (북·남 벽면)
  for (const cx of getColumnXs(expansion)) {
    list.push(aabb2(cx - 0.18, B.minZ, cx + 0.18, B.minZ + 0.51));
    list.push(aabb2(cx - 0.18, B.maxZ - 0.51, cx + 0.18, B.maxZ));
  }

  // 기계 · 컨베이어
  const c = PLACEMENT.cutter;
  list.push(aabb2(c.x - c.w / 2, c.z - c.d / 2, c.x + c.w / 2, c.z + c.d / 2));
  const a = PLACEMENT.assembler;
  list.push(aabb2(a.x - a.w / 2, a.z - a.d / 2, a.x + a.w / 2, a.z + a.d / 2));
  const cv = PLACEMENT.conveyor;
  list.push(aabb2(cv.x - cv.w / 2, cv.z - cv.d / 2, cv.x + cv.w / 2, cv.z + cv.d / 2));

  // 원자재 랙 · 파렛트
  list.push(aabb2(-11.2, -7.8, -7.0, -6.9));
  list.push(aabb2(-10.1 - 0.62, -4.5 - 0.62, -10.1 + 0.62, -4.5 + 0.62));
  list.push(aabb2(-8.0 - 0.62, -4.5 - 0.62, -8.0 + 0.62, -4.5 + 0.62));

  // 작업대
  const wb = PLACEMENT.workbench;
  list.push(aabb2(wb.x - wb.w / 2, wb.z - wb.d / 2, wb.x + wb.w / 2, wb.z + wb.d / 2));

  // 사무실 파티션 (북벽: 문 개구부 제외, 동벽)
  const o = PLACEMENT.office;
  list.push(aabb2(o.minX, 3.44, PLACEMENT.officeDoor.x1, 3.56));
  list.push(aabb2(PLACEMENT.officeDoor.x2, 3.44, o.maxX, 3.56));
  list.push(aabb2(o.maxX - 0.12, o.minZ, o.maxX, o.maxZ));
  // 사무실 집기
  list.push(aabb2(-11.1, 4.5, -9.1, 5.2)); // 책상
  list.push(aabb2(-10.3, 5.4, -9.7, 6.0)); // 의자
  list.push(aabb2(-11.4, 6.7, -10.8, 7.35)); // 서류함

  // 휴게실 파티션 (북벽: 문 개구부 제외, 동·서벽)
  const b = PLACEMENT.breakRoom;
  list.push(aabb2(b.minX, 3.84, PLACEMENT.breakDoor.x1, 3.96));
  list.push(aabb2(PLACEMENT.breakDoor.x2, 3.84, b.maxX, 3.96));
  list.push(aabb2(b.maxX - 0.12, b.minZ, b.maxX, b.maxZ));
  list.push(aabb2(b.minX, b.minZ, b.minX + 0.12, b.maxZ));
  // 휴게실 집기
  list.push(aabb2(-5.4, 5.45, -3.8, 6.35)); // 테이블
  list.push(aabb2(-3.4, 7.05, -2.55, 7.5)); // 자판기
  list.push(aabb2(-6.62, 4.3, -6.15, 5.9)); // 사물함

  // 완제품 출하 존 파렛트 4면
  for (const [px, pz] of [
    [6.3, 3.7],
    [8.4, 3.7],
    [6.3, 5.95],
    [8.4, 5.95],
  ] as const) {
    list.push(aabb2(px - 0.65, pz - 0.65, px + 0.65, pz + 0.65));
  }

  // 야드: 트럭 · 승용차 2대
  const t = PLACEMENT.truck;
  list.push(aabb2(t.x - t.w / 2, t.z - t.d / 2, t.x + t.w / 2, t.z + t.d / 2));
  for (const car of PLACEMENT.cars) {
    list.push(aabb2(car.x - 0.93, car.z - 2.2, car.x + 0.93, car.z + 2.2));
  }

  // 담장 (정문 게이트 개구부 제외) + 건물-담장 연결 펜스
  const F = FACTORY_LAYOUT.fence;
  list.push(aabb2(-14.6, F.z - 0.1, F.gateX1, F.z + 0.1));
  list.push(aabb2(F.gateX2, F.z - 0.1, 14.6, F.z + 0.1));
  list.push(aabb2(F.xLeft - 0.1, 7.85, F.xLeft + 0.1, F.z + 0.1));
  list.push(aabb2(F.xRight - 0.1, 7.85, F.xRight + 0.1, F.z + 0.1));
  list.push(aabb2(12.15, 7.85, F.xRight, 8.05));
  list.push(aabb2(F.xLeft, 7.85, -12.15, 8.05));

  // 가로등 기둥
  for (const sl of PLACEMENT.streetlights) {
    list.push(aabb2(sl.x - 0.16, sl.z - 0.16, sl.x + 0.16, sl.z + 0.16));
  }

  return list;
}

/** 기본(확장 전) 건물 기준 충돌체 (하위 호환·테스트용) */
export const STATIC_PLAYER_COLLIDERS: AABB2[] = computeStaticPlayerColliders();

/** 셔터가 닫혀 있을 때만 추가되는 충돌체 */
export const SHUTTER_COLLIDER: AABB2 = aabb2(
  FACTORY_LAYOUT.shutter.x1,
  7.85,
  FACTORY_LAYOUT.shutter.x2,
  8.15,
);

/** Phase 4: 설치한 시설·기계의 충돌 AABB */
export function getBuiltColliders(built?: readonly PlacedObject[]): AABB2[] {
  if (!built || built.length === 0) return [];
  return built.map((o) => {
    const size = getPlacedObjectSize(o.kind);
    return getPlacedFootprint(o, size.w, size.d);
  });
}

export function getPlayerColliders(state: WorldState): AABB2[] {
  const staticList = state.expansion?.east || state.expansion?.north ? computeStaticPlayerColliders(state.expansion) : STATIC_PLAYER_COLLIDERS;
  const builtList = getBuiltColliders(state.built);
  const base = builtList.length ? [...staticList, ...builtList] : staticList;
  return state.facilities.shutterOpen ? base : [...base, SHUTTER_COLLIDER];
}

/** 플레이어가 설 수 있는 지점인지 (충돌체 확장 반경 밖) */
export function isWalkablePoint(
  state: Pick<FactoryEmpireState, "facilities"> & ExpansionOnly,
  x: number,
  z: number,
  radius = PLAYER_RADIUS,
): boolean {
  const L = getLotBounds(state.expansion);
  if (x < L.minX + radius || x > L.maxX - radius || z < L.minZ + radius || z > L.maxZ - radius) {
    return false;
  }
  for (const b of getPlayerColliders({ facilities: state.facilities, expansion: state.expansion ?? { east: false, north: false }, built: state.built ?? [] })) {
    if (pointInAABB2(x, z, b, radius)) return false;
  }
  return true;
}

/** 3인칭 카메라 붐 충돌용 3D 박스 (확장 외벽·신규 설치물 반영) */
export function getCameraBoxes(state: WorldState): Box3Like[] {
  const B = getBuildingBounds(state.expansion);
  const S = FACTORY_LAYOUT.shutter;
  const boxes: Box3Like[] = [
    box3(B.minX - 0.15, 0, B.minZ - 0.15, B.maxX + 0.15, 7.2, B.minZ + 0.15), // 북벽
    box3(B.minX - 0.15, 0, B.minZ - 0.15, B.minX + 0.15, 7.2, B.maxZ + 0.15), // 서벽
    box3(B.maxX - 0.15, 0, B.minZ - 0.15, B.maxX + 0.15, 7.2, B.maxZ + 0.15), // 동벽
    box3(B.minX - 0.15, 0, B.maxZ - 0.15, S.x1, 7.2, B.maxZ + 0.15), // 남벽 서측
    box3(S.x2, 0, B.maxZ - 0.15, B.maxX + 0.15, 7.2, B.maxZ + 0.15), // 남벽 동측
    box3(S.x1, S.height, B.maxZ - 0.15, S.x2, 7.2, B.maxZ + 0.15), // 셔터 상인방
    // 기계
    box3(-5.2, 0, -5.3, -2.2, 2.8, -3.3),
    box3(-0.6, 0, -5.3, 2.4, 2.9, -3.3),
    // 원자재 랙
    box3(-11.2, 0, -7.8, -7.0, 2.2, -6.9),
    // 출하 존 파렛트
    box3(5.65, 0, 3.05, 6.95, 1.5, 4.35),
    box3(7.75, 0, 3.05, 9.05, 1.5, 4.35),
    box3(5.65, 0, 5.3, 6.95, 1.5, 6.6),
    box3(7.75, 0, 5.3, 9.05, 1.5, 6.6),
    // 트럭 · 승용차
    box3(PLACEMENT.truck.x - 1.25, 0, PLACEMENT.truck.z - 3.95, PLACEMENT.truck.x + 1.25, 3.4, PLACEMENT.truck.z + 3.95),
    box3(-11.83, 0, 12.8, -9.97, 1.5, 17.2),
    box3(-8.23, 0, 12.8, -6.37, 1.5, 17.2),
    // 사무실 · 휴게실 파티션
    box3(PLACEMENT.office.minX, 0, 3.4, PLACEMENT.office.maxX, 2.9, 3.6),
    box3(PLACEMENT.breakRoom.minX, 0, 3.8, PLACEMENT.breakRoom.maxX, 2.7, 4.0),
  ];
  // Phase 4: 새로 설치한 시설·기계
  for (const o of state.built ?? []) {
    const size = getPlacedObjectSize(o.kind);
    const f = getPlacedFootprint(o, size.w, size.d);
    boxes.push(box3(f.minX, 0, f.minZ, f.maxX, size.h, f.maxZ));
  }
  if (!state.facilities.shutterOpen) {
    boxes.push(box3(S.x1, 0, B.maxZ - 0.15, S.x2, S.height, B.maxZ + 0.15));
  }
  return boxes;
}

export const WORLD_BOUNDS: AABB2 = {
  minX: FACTORY_LAYOUT.lot.minX,
  maxX: FACTORY_LAYOUT.lot.maxX,
  minZ: FACTORY_LAYOUT.lot.minZ,
  maxZ: FACTORY_LAYOUT.lot.maxZ,
};

export function getWorldBounds(expansion?: ExpansionState): AABB2 {
  const l = getLotBounds(expansion);
  return { minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ };
}

/** 플레이어가 건물 내부(지붕 아래)에 있는지 */
export function isInsideBuilding(x: number, z: number, expansion?: ExpansionState): boolean {
  const b = getBuildingBounds(expansion);
  return x > b.minX + 0.2 && x < b.maxX - 0.2 && z > b.minZ + 0.2 && z < b.maxZ - 0.2;
}
