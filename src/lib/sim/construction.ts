/**
 * Phase 4 — 건설·배치·부지 확장 (순수 함수, React/Three 비의존)
 * - 배치 유효성 검사(경계·충돌·안전 통로)
 * - 설치(자금 차감·충돌체·기계 상태 연결) / 철거(50% 환급)
 * - 부지 확장(동쪽·북쪽)
 * - 설치물의 동적 FacilityDef 생성
 */
import {
  DEMOLISH_REFUND_RATE,
  EXPANSIONS,
  FACILITIES,
  FACILITY_BY_ID,
  FACTORY_LAYOUT,
  PLACEABLES,
  PLACEMENT,
} from "./constants";
import { aabb2, aabb2FromCenter, type AABB2 } from "./collision";
import { appendLog, cloneState } from "./engine";
import { recomputeStatus } from "./employees";
import { formatWon } from "./format";
import { getBuildingBounds, getInteriorPlacementBounds } from "./layout";
import type {
  ExpansionSide,
  FacilityDef,
  FactoryEmpireState,
  MachineKind,
  MachineState,
  PlaceableKind,
  PlacedObject,
} from "./types";
import { getPlacedFootprint, getPlacedObjectSize } from "./world";

export interface PlacementCheck {
  ok: boolean;
  reason?: string;
  /** 회전을 반영한 바닥 점유 AABB */
  box: AABB2;
  w: number;
  d: number;
}

/** 설치를 막는 고정 장애물(기존 설비·방·안전 통로·기둥·셔터 앞) */
export function getPlacementObstacles(extraBuilt?: readonly PlacedObject[]): { box: AABB2; label: string }[] {
  const list: { box: AABB2; label: string }[] = [];
  const add = (b: AABB2, label: string) => list.push({ box: b, label });

  // 기존 기계 · 컨베이어
  const c = PLACEMENT.cutter;
  add(aabb2(c.x - c.w / 2, c.z - c.d / 2, c.x + c.w / 2, c.z + c.d / 2), "기존 절단기");
  const a = PLACEMENT.assembler;
  add(aabb2(a.x - a.w / 2, a.z - a.d / 2, a.x + a.w / 2, a.z + a.d / 2), "기존 조립기");
  const cv = PLACEMENT.conveyor;
  add(aabb2(cv.x - cv.w / 2, cv.z - cv.d / 2, cv.x + cv.w / 2, cv.z + cv.d / 2), "컨베이어");
  // 원자재 랙 · 파렛트
  add(aabb2(-11.3, -7.85, -6.9, -6.85), "원자재 랙");
  add(aabb2(-10.1 - 0.66, -4.5 - 0.66, -10.1 + 0.66, -4.5 + 0.66), "원자재 파렛트");
  add(aabb2(-8.0 - 0.66, -4.5 - 0.66, -8.0 + 0.66, -4.5 + 0.66), "원자재 파렛트");
  // 작업대
  const wb = PLACEMENT.workbench;
  add(aabb2(wb.x - wb.w / 2, wb.z - wb.d / 2, wb.x + wb.w / 2, wb.z + wb.d / 2), "기존 작업대");
  // 사무실 · 휴게실 (방 전체)
  const o = PLACEMENT.office;
  add(aabb2(o.minX, o.minZ, o.maxX, o.maxZ), "사무실");
  const b = PLACEMENT.breakRoom;
  add(aabb2(b.minX, b.minZ, b.maxX, b.maxZ), "휴게실");
  // 출하존 파렛트
  for (const [px, pz] of [
    [6.3, 3.7],
    [8.4, 3.7],
    [6.3, 5.95],
    [8.4, 5.95],
  ] as const) {
    add(aabb2(px - 0.7, pz - 0.7, px + 0.7, pz + 0.7), "출하 파렛트");
  }
  // 셔터 출입구 앞 (통행 유지)
  add(aabb2(FACTORY_LAYOUT.shutter.x1 - 0.2, 6.95, FACTORY_LAYOUT.shutter.x2 + 0.2, 7.85), "셔터 출입구");
  // 안전 보행 통로
  const W = FACTORY_LAYOUT.walkway;
  add(aabb2(W.horizontal.x1, W.horizontal.z1, W.horizontal.x2, W.horizontal.z2), "안전 보행 통로");
  add(aabb2(W.vertical.x1, W.vertical.z1, W.vertical.x2, W.vertical.z2), "안전 보행 통로");
  // 철골 기둥 (기본 위치)
  for (const cx of PLACEMENT.columns) {
    add(aabb2(cx - 0.24, -8.0, cx + 0.24, -7.42), "철골 기둥");
    add(aabb2(cx - 0.24, 7.42, cx + 0.24, 8.0), "철골 기둥");
  }
  // 이미 설치한 시설·기계
  for (const ob of extraBuilt ?? []) {
    const size = getPlacedObjectSize(ob.kind);
    add(getPlacedFootprint(ob, size.w, size.d), "이미 설치된 시설");
  }
  return list;
}

export function rotateFootprint(kind: PlaceableKind, rot: number): { w: number; d: number } {
  const def = PLACEABLES[kind];
  const q = ((Math.floor(rot) % 4) + 4) % 4;
  const swap = q === 1 || q === 3;
  return { w: swap ? def.d : def.w, d: swap ? def.w : def.d };
}

/** 배치 가능 여부 검사 — 경계(초록/빨강)·기존 장애물·안전 통로·신규 설치물 충돌 */
export function validatePlacement(
  state: Pick<FactoryEmpireState, "expansion" | "built">,
  kind: PlaceableKind,
  x: number,
  z: number,
  rot: number,
): PlacementCheck {
  const def = PLACEABLES[kind];
  if (!def) return { ok: false, reason: "알 수 없는 설치 항목입니다", box: aabb2(x, z, x, z), w: 0, d: 0 };
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return { ok: false, reason: "배치 위치가 올바르지 않습니다", box: aabb2(0, 0, 0, 0), w: def.w, d: def.d };
  }
  const { w, d } = rotateFootprint(kind, rot);
  const box = aabb2FromCenter(x, z, w, d);
  const inner = getInteriorPlacementBounds(state.expansion, 0.35);
  if (box.minX < inner.minX || box.maxX > inner.maxX || box.minZ < inner.minZ || box.maxZ > inner.maxZ) {
    return { ok: false, reason: "공장 바닥 범위를 벗어났습니다", box, w, d };
  }
  const margin = 0.12;
  for (const ob of getPlacementObstacles(state.built)) {
    const b = ob.box;
    const overlap =
      box.minX < b.maxX + margin && box.maxX > b.minX - margin && box.minZ < b.maxZ + margin && box.maxZ > b.minZ - margin;
    if (overlap) {
      return { ok: false, reason: `${ob.label}과(와) 겹칩니다`, box, w, d };
    }
  }
  // 3인칭/관리 카메라 이동을 위해 셔터 바로 앞·기존 벽체 외곽 확인은 위 경계 검사로 충분
  return { ok: true, box, w, d };
}

/** 설치에 성공했을 때의 결과 */
export interface PlaceResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  builtId?: string;
  machineId?: string;
  name?: string;
  cost?: number;
}

function nextBuiltId(state: FactoryEmpireState): string {
  let n = 1;
  const used = new Set(state.built.map((b) => b.id));
  while (used.has(`built-${n}`)) n += 1;
  return `built-${n}`;
}

/** 시설·기계 설치 — 자금 차감(투자비) + 충돌체 등록(상태 built에 기록) + 기계 상태 연결 */
export function placeStructure(
  state: FactoryEmpireState,
  kind: PlaceableKind,
  x: number,
  z: number,
  rot: number,
): PlaceResult {
  const def = PLACEABLES[kind];
  if (!def) return { ok: false, reason: "알 수 없는 설치 항목입니다", state };
  const check = validatePlacement(state, kind, x, z, rot);
  if (!check.ok) return { ok: false, reason: check.reason, state };
  if (state.company.cash < def.price) {
    return { ok: false, reason: `자금이 부족합니다 (필요 ${formatWon(def.price)})`, state };
  }
  const draft = cloneState(state);
  const quarter = (((Math.floor(rot) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  const id = nextBuiltId(draft);

  draft.company.expenseBreakdown.capital += def.price;
  draft.company.totalExpenses += def.price;
  draft.company.cash -= def.price;

  let machineId: string | undefined;
  let name = def.name;
  if (def.category === "machine" && def.stage) {
    const sameKind = draft.machines.filter((m) => m.kind === kind);
    const baseName = kind === "cutter" ? "CNC 절단기" : kind === "assembler" ? "자동 조립기" : def.baseName;
    const nums = sameKind
      .map((m) => /#(\d+)/.exec(m.name))
      .filter((x): x is RegExpExecArray => !!x)
      .map((x) => Number(x[1]));
    const nextNum = (nums.length ? Math.max(...nums) : sameKind.length) + 1;
    name = `${baseName} #${nextNum}`;
    machineId = `m-${id}`;
    const machine: MachineState = {
      id: machineId,
      facilityId: id,
      kind: kind as MachineKind,
      name,
      enabled: true,
      progressTicks: 0,
      cycleTicks: def.cycleTicks ?? 8,
      baseCycleTicks: def.cycleTicks ?? 8,
      unitsDone: 0,
      runtimeTicks: 0,
      durability: 100,
      broken: false,
      level: 1,
      powerKw: def.powerKw ?? 10,
    };
    draft.machines.push(machine);
  } else {
    const count = draft.built.filter((b) => b.kind === kind).length + 1;
    name = `${def.baseName} #${count}`;
  }

  const obj: PlacedObject = {
    id,
    kind,
    x,
    z,
    rot: quarter,
    enabled: true,
    installedDay: draft.clock.day,
    purchasePrice: def.price,
    ...(machineId ? { machineId } : {}),
  };
  draft.built.push(obj);
  appendLog(
    draft,
    "facility",
    `${name} 설치 완료 — ${formatWon(def.price)} · 위치 (${x.toFixed(1)}m, ${z.toFixed(1)}m) · ${quarter * 90}° 회전`,
    -def.price,
  );
  return { ok: true, state: draft, builtId: id, machineId, name, cost: def.price };
}

/** 설치물 철거 — 구매가의 50% 환급, 충돌체·기계 상태 제거 */
export function demolishStructure(state: FactoryEmpireState, builtId: string): PlaceResult {
  const obj = state.built.find((b) => b.id === builtId);
  if (!obj) return { ok: false, reason: "철거할 대상을 찾을 수 없습니다", state };
  const def = PLACEABLES[obj.kind];
  const refund = Math.floor(obj.purchasePrice * DEMOLISH_REFUND_RATE);
  const draft = cloneState(state);
  const machine = draft.machines.find((m) => m.id === obj.machineId || m.facilityId === builtId);
  const name = obj.machineId
    ? draft.machines.find((m) => m.id === obj.machineId)?.name ?? def.name
    : `${def.baseName} #${draft.built.filter((b) => b.kind === obj.kind).length}`;
  draft.built = draft.built.filter((b) => b.id !== builtId);
  if (machine) draft.machines = draft.machines.filter((m) => m.id !== machine.id);
  // Phase 6: 철거된 기계에 배정된 직원은 배정 해제 (저장 검증상 존재하지 않는 기계 배정 불가)
  if (machine) {
    for (const e of draft.employees) {
      if (e.assignedMachineId === machine.id) {
        e.assignedMachineId = null;
        e.status = recomputeStatus(e, draft);
      }
    }
  }
  draft.company.cash += refund;
  draft.company.expenseBreakdown.capital = Math.max(0, draft.company.expenseBreakdown.capital - refund);
  draft.company.totalExpenses = Math.max(0, draft.company.totalExpenses - refund);
  appendLog(draft, "facility", `${name} 철거 완료 — 50% 환급 ${formatWon(refund)}`, refund);
  return { ok: true, state: draft, builtId, name, cost: -refund };
}

/** 설치 가능한 첫 위치 자동 탐색 (고스트 초기 위치) */
export function findInitialPlacement(
  state: Pick<FactoryEmpireState, "expansion" | "built">,
  kind: PlaceableKind,
  rot = 0,
  prefer?: { x: number; z: number },
): { x: number; z: number } | null {
  const b = getBuildingBounds(state.expansion);
  const pref = prefer ?? { x: b.minX + b.width * 0.68, z: b.minZ + b.depth * 0.42 };
  let best: { x: number; z: number; score: number } | null = null;
  for (let gz = b.minZ + 1; gz <= b.maxZ - 1; gz += 0.5) {
    for (let gx = b.minX + 1; gx <= b.maxX - 1; gx += 0.5) {
      const x = Math.round(gx * 2) / 2;
      const z = Math.round(gz * 2) / 2;
      const chk = validatePlacement(state, kind, x, z, rot);
      if (!chk.ok) continue;
      const score = (x - pref.x) ** 2 + (z - pref.z) ** 2;
      if (!best || score < best.score) best = { x, z, score };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** 부지 확장 결과 */
export interface ExpansionResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  side?: ExpansionSide;
  cost?: number;
}

/** 공장 증축 (동쪽 ₩12,000,000 / 북쪽 ₩15,000,000) */
export function purchaseExpansion(state: FactoryEmpireState, side: ExpansionSide): ExpansionResult {
  const def = EXPANSIONS[side];
  if (!def) return { ok: false, reason: "알 수 없는 확장 구역입니다", state };
  if (state.expansion[side]) {
    return { ok: false, reason: `${def.name}이(가) 이미 완료되었습니다`, state };
  }
  if (state.company.cash < def.cost) {
    return { ok: false, reason: `자금이 부족합니다 (필요 ${formatWon(def.cost)})`, state };
  }
  const draft = cloneState(state);
  draft.company.expenseBreakdown.capital += def.cost;
  draft.company.totalExpenses += def.cost;
  draft.company.cash -= def.cost;
  draft.expansion[side] = true;
  appendLog(
    draft,
    "facility",
    `${def.name} 완료 — ${def.direction} 증축 (${def.axis === "width" ? "가로" : "세로"} ${def.before}m → ${def.after}m) · ${formatWon(def.cost)}`,
    -def.cost,
  );
  return { ok: true, state: draft, side, cost: def.cost };
}

/** 시설·기계 id로 FacilityDef 조회 (기본 10곳 + Phase 4 설치물) */
export function getFacilityDef(state: Pick<FactoryEmpireState, "built" | "machines">, id: string): FacilityDef | null {
  const staticDef = FACILITY_BY_ID[id];
  if (staticDef) return staticDef;
  const obj = state.built.find((b) => b.id === id);
  if (!obj) return null;
  const def = PLACEABLES[obj.kind];
  const size = getPlacedObjectSize(obj.kind);
  const machine = obj.machineId ? state.machines.find((m) => m.id === obj.machineId) : undefined;
  const name = machine ? machine.name : `${def.baseName} #${state.built.filter((b) => b.kind === obj.kind).indexOf(obj) + 1}`;
  const sizeText =
    obj.rot % 2 === 0
      ? `${def.w.toFixed(2)} × ${def.d.toFixed(2)} m · 높이 ${def.h.toFixed(2)} m`
      : `${def.d.toFixed(2)} × ${def.w.toFixed(2)} m · 높이 ${def.h.toFixed(2)} m (90° 회전)`;
  return {
    id: obj.id,
    name,
    shortName: def.name,
    category: def.category,
    categoryLabel: def.categoryLabel,
    description: def.description,
    specs: [
      ...def.specs,
      { label: "설치 규격", value: sizeText },
      { label: "설치 위치", value: `X ${obj.x.toFixed(1)}m · Z ${obj.z.toFixed(1)}m · ${obj.rot * 90}°` },
      { label: "설치일", value: `${obj.installedDay}일차` },
      { label: "구매가", value: formatWon(obj.purchasePrice) },
    ],
    anchor: { x: obj.x, y: Math.min(1.6, size.h * 0.65), z: obj.z },
    position: { x: obj.x, z: obj.z },
    phase: 4,
  };
}

/** 현재 선택 가능한 모든 시설 목록 (기본 + 설치물) */
export function getAllFacilityDefs(state: Pick<FactoryEmpireState, "built" | "machines">): FacilityDef[] {
  const extra = state.built
    .map((b) => getFacilityDef(state, b.id))
    .filter((d): d is FacilityDef => !!d);
  return [...FACILITIES, ...extra];
}
