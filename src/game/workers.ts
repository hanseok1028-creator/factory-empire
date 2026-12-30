/**
 * Phase 6 — 3D 공장 내 작업자 NPC (직원 수만큼 생성)
 *  - 부서(직무)별 안전모 색상: 생산 노랑 / 품질 파랑 / 정비 주황 / 관리 흰색
 *  - 근무 중: 배정된 기계 앞(작업 애니메이션) · 미배정(대기): 입고/출하 존·작업대 근처
 *  - 휴식(피로 휴식·휴식 교대·비근무 시간): 휴게실로 이동해 쉬는 자세
 *  - 레이캐스트 선택 대상: userData.selectableId = 직원 id ('emp-1' …) → 우측 상세 시트
 */
import * as THREE from "three";
import { EMPLOYEE_ROLES, PLACEABLES, PLACEMENT } from "@/lib/sim/constants";
import { lerpAngle } from "@/lib/sim/collision";
import type { EmployeeState, EmployeeStatus, FactoryEmpireState } from "@/lib/sim/types";
import type { Mats } from "./materials";

export interface WorkerDebug {
  id: string;
  name: string;
  role: string;
  status: EmployeeStatus;
  hat: string;
  hatLabel: string;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  moving: boolean;
  working: boolean;
  resting: boolean;
  assignedMachineId: string | null;
}

export interface WorkerBuild {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  update(s: FactoryEmpireState, dt: number, timeSec: number): void;
  getDebug(): WorkerDebug[];
}

/** 휴게실 좌석 (테이블 4석 주변) */
const BREAK_SEATS: [number, number][] = [
  [-5.15, 4.95],
  [-4.05, 4.95],
  [-5.15, 6.85],
  [-4.05, 6.85],
];
const BREAK_DOOR: [number, number] = [-4.75, 4.5];
const BREAK_BOUNDS = { minX: -6.8, maxX: -2.2, minZ: 3.9, maxZ: 7.5 };
const BREAK_TABLE: [number, number] = [-4.6, 5.9];

/** 미배정(대기) 직원이 서 있는 구역 — 입고 존 / 출하 존 / 작업대 / 입고 존 앞 */
const IDLE_SPOTS: { x: number; z: number; face: [number, number] }[] = [
  { x: -8.7, z: -5.4, face: [-10.1, -4.5] },
  { x: 7.35, z: 4.8, face: [7.35, 3.7] },
  { x: -9.0, z: 1.15, face: [-9.0, 0.2] },
  { x: -7.1, z: -5.3, face: [-8.0, -4.5] },
];

function inBreakRoom(x: number, z: number): boolean {
  return x > BREAK_BOUNDS.minX && x < BREAK_BOUNDS.maxX && z > BREAK_BOUNDS.minZ && z < BREAK_BOUNDS.maxZ;
}

function numericId(id: string): number {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
}

interface Target {
  x: number;
  z: number;
  faceX: number;
  faceZ: number;
}

/** 기계 앞 작업 위치 (배정 없음 → null) */
function machineStandPoint(
  s: FactoryEmpireState,
  machineId: string,
  slot: number,
  total: number,
): { x: number; z: number; faceX: number; faceZ: number } | null {
  const machine = s.machines.find((m) => m.id === machineId);
  if (!machine) return null;
  let cx = 0;
  let cz = 0;
  let d = 2.0;
  let rot = 0;
  const built = s.built.find((b) => b.machineId === machineId);
  if (built) {
    cx = built.x;
    cz = built.z;
    rot = built.rot;
    d = PLACEABLES[built.kind].d;
  } else {
    const pd = machine.kind === "cutter" ? PLACEMENT.cutter : machine.kind === "assembler" ? PLACEMENT.assembler : null;
    if (!pd) return null;
    cx = pd.x;
    cz = pd.z;
    d = pd.d;
  }
  const lx = (slot - (total - 1) / 2) * 0.72;
  const lz = d / 2 + 0.62;
  const theta = (rot * Math.PI) / 2;
  const x = cx + lx * Math.cos(theta) + lz * Math.sin(theta);
  const z = cz - lx * Math.sin(theta) + lz * Math.cos(theta);
  return { x, z, faceX: cx, faceZ: cz };
}

/** 직원별 위치 타깃 (휴게실 이동 시 문 경유) */
function resolveTarget(
  e: EmployeeState,
  s: FactoryEmpireState,
  slot: number,
  total: number,
  curX: number,
  curZ: number,
): Target & { resting: boolean; working: boolean } {
  const resting = e.status === "resting" || e.onBreak || e.shift === "rest";
  const idx = Math.max(0, numericId(e.id) - 1);
  if (resting) {
    // 휴게실 밖이면 먼저 문으로 → 안이면 좌석으로
    if (!inBreakRoom(curX, curZ) && Math.hypot(curX - BREAK_DOOR[0], curZ - BREAK_DOOR[1]) > 0.35) {
      return { x: BREAK_DOOR[0], z: BREAK_DOOR[1], faceX: BREAK_TABLE[0], faceZ: BREAK_TABLE[1], resting, working: false };
    }
    const seat = BREAK_SEATS[idx % BREAK_SEATS.length];
    return { x: seat[0], z: seat[1], faceX: BREAK_TABLE[0], faceZ: BREAK_TABLE[1], resting, working: false };
  }
  // 휴게실 안에서 현장으로 나갈 때는 문을 경유
  if (inBreakRoom(curX, curZ)) {
    return { x: BREAK_DOOR[0], z: BREAK_DOOR[1], faceX: BREAK_DOOR[0], faceZ: 0, resting: false, working: false };
  }
  if (e.assignedMachineId && e.status === "working") {
    const pt = machineStandPoint(s, e.assignedMachineId, slot, total);
    if (pt) return { ...pt, resting: false, working: true };
  }
  const spot = IDLE_SPOTS[idx % IDLE_SPOTS.length];
  return { x: spot.x, z: spot.z, faceX: spot.face[0], faceZ: spot.face[1], resting: false, working: false };
}

interface Rig {
  id: string;
  name: string;
  role: string;
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: { shoulder: THREE.Group; elbow: THREE.Group };
  armR: { shoulder: THREE.Group; elbow: THREE.Group };
  legL: { hip: THREE.Group; knee: THREE.Group };
  legR: { hip: THREE.Group; knee: THREE.Group };
  x: number;
  z: number;
  yaw: number;
  yawTarget: number;
  tx: number;
  tz: number;
  moving: boolean;
  working: boolean;
  resting: boolean;
  status: EmployeeStatus;
  assignedMachineId: string | null;
  phase: number;
  walkAmp: number;
  workBlend: number;
  restBlend: number;
  seed: number;
}

export function buildWorkers(mats: Mats): WorkerBuild {
  const group = new THREE.Group();
  group.name = "workers";
  const pickables: THREE.Object3D[] = [];
  const rigs = new Map<string, Rig>();
  const hatMats = new Map<number, THREE.MeshStandardMaterial>();
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x243a55, roughness: 0.85 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.4 });

  const roleInfo = (role: string) => EMPLOYEE_ROLES.find((r) => r.id === role) ?? EMPLOYEE_ROLES[0];

  const hatMatFor = (role: string): THREE.MeshStandardMaterial => {
    const hex = roleInfo(role).hatHex;
    let m = hatMats.get(hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.35,
        metalness: 0.1,
        emissive: hex,
        emissiveIntensity: 0.18,
      });
      hatMats.set(hex, m);
    }
    return m;
  };

  const disposeRig = (rig: Rig) => {
    rig.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
    });
    group.remove(rig.group);
  };

  const buildRig = (e: EmployeeState, initX: number, initZ: number): Rig => {
    const hatMat = hatMatFor(e.role);
    const root = new THREE.Group();
    root.name = `worker-${e.id}`;
    root.userData.selectableId = e.id;
    const body = new THREE.Group();
    root.add(body);

    const box = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      parent: THREE.Object3D = body,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    /* 몸통 */
    box(0.36, 0.2, 0.22, pantsMat, 0, 0.95, 0); // 골반
    box(0.42, 0.5, 0.25, mats.workwear, 0, 1.28, 0); // 상의
    box(0.44, 0.055, 0.265, mats.hiVis, 0, 1.4, 0); // 안전조끼 반사띠
    box(0.44, 0.055, 0.265, mats.hiVis, 0, 1.16, 0);

    /* 머리 · 안전모 (부서 색) */
    const head = new THREE.Group();
    head.position.set(0, 1.62, 0);
    body.add(head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.09, 10), mats.skin);
    neck.position.set(0, -0.03, 0);
    neck.castShadow = true;
    head.add(neck);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mats.skin);
    skull.position.set(0, 0.08, 0.005);
    skull.scale.set(0.95, 1.05, 0.98);
    skull.castShadow = true;
    head.add(skull);
    box(0.026, 0.028, 0.02, eyeMat, -0.04, 0.09, 0.112, head);
    box(0.026, 0.028, 0.02, eyeMat, 0.04, 0.09, 0.112, head);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.022, 16), hatMat);
    brim.position.set(0, 0.17, 0.02);
    brim.castShadow = true;
    head.add(brim);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hatMat);
    dome.position.set(0, 0.18, 0);
    dome.scale.set(1, 0.82, 1.06);
    dome.castShadow = true;
    head.add(dome);

    /* 팔 (어깨 → 팔꿈치) */
    const makeArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.265, 1.48, 0);
      box(0.11, 0.28, 0.12, mats.workwear, 0, -0.14, 0, shoulder);
      box(0.115, 0.045, 0.125, mats.hiVis, 0, -0.24, 0, shoulder);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.28, 0);
      elbow.rotation.x = -0.3;
      box(0.095, 0.26, 0.105, mats.workwear, 0, -0.13, 0, elbow);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), gloveMat);
      hand.position.set(0, -0.29, 0);
      hand.castShadow = true;
      elbow.add(hand);
      shoulder.add(elbow);
      body.add(shoulder);
      shoulder.rotation.z = side * 0.07;
      return { shoulder, elbow };
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    /* 다리 (고관절 → 무릎) */
    const makeLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0.92, 0);
      box(0.15, 0.4, 0.17, pantsMat, 0, -0.2, 0, hip);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      box(0.13, 0.38, 0.15, pantsMat, 0, -0.19, 0, knee);
      box(0.15, 0.11, 0.27, mats.boot, 0, -0.41, 0.05, knee);
      hip.add(knee);
      body.add(hip);
      return { hip, knee };
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    root.position.set(initX, 0, initZ);
    group.add(root);
    const rig: Rig = {
      id: e.id,
      name: e.name,
      role: e.role,
      group: root,
      body,
      head,
      armL,
      armR,
      legL,
      legR,
      x: initX,
      z: initZ,
      yaw: 0,
      yawTarget: 0,
      tx: initX,
      tz: initZ,
      moving: false,
      working: false,
      resting: false,
      status: e.status,
      assignedMachineId: e.assignedMachineId,
      phase: 0,
      walkAmp: 0,
      workBlend: 0,
      restBlend: 0,
      seed: (numericId(e.id) * 1.7) % 6.28,
    };
    pickables.push(root);
    return rig;
  };

  const update = (s: FactoryEmpireState, dt: number, timeSec: number) => {
    // 1) 직원 목록과 3D 리그 동기화 (채용 → 생성 / 해고·퇴사 → 제거)
    const wanted = new Set(s.employees.map((e) => e.id));
    for (const [id, rig] of [...rigs.entries()]) {
      if (wanted.has(id)) continue;
      disposeRig(rig);
      rigs.delete(id);
      const pi = pickables.indexOf(rig.group);
      if (pi >= 0) pickables.splice(pi, 1);
    }
    // 2) 기계별 배정 인원 (작업 위치 슬롯 계산)
    const byMachine = new Map<string, EmployeeState[]>();
    for (const e of s.employees) {
      if (!e.assignedMachineId) continue;
      const list = byMachine.get(e.assignedMachineId) ?? [];
      list.push(e);
      byMachine.set(e.assignedMachineId, list);
    }
    for (const e of s.employees) {
      let rig = rigs.get(e.id);
      if (!rig) {
        const t0 = resolveTarget(e, s, 0, 1, 0, 0);
        rig = buildRig(e, t0.x, t0.z);
        rig.yaw = Math.atan2(t0.faceX - t0.x, t0.faceZ - t0.z);
        rig.yawTarget = rig.yaw;
        rigs.set(e.id, rig);
      }
      rig.name = e.name;
      rig.role = e.role;
      rig.status = e.status;
      rig.assignedMachineId = e.assignedMachineId;

      const list = e.assignedMachineId ? byMachine.get(e.assignedMachineId) ?? [e] : [e];
      const slot = Math.max(0, list.findIndex((x) => x.id === e.id));
      const t = resolveTarget(e, s, slot, list.length, rig.x, rig.z);
      rig.tx = t.x;
      rig.tz = t.z;

      // 3) 이동
      const dx = t.x - rig.x;
      const dz = t.z - rig.z;
      const dist = Math.hypot(dx, dz);
      rig.moving = dist > 0.08;
      if (rig.moving) {
        const step = Math.min(2.15 * dt, dist);
        rig.x += (dx / dist) * step;
        rig.z += (dz / dist) * step;
        rig.yawTarget = Math.atan2(dx, dz);
      } else {
        rig.yawTarget = Math.atan2(t.faceX - rig.x, t.faceZ - rig.z);
      }
      rig.yaw = lerpAngle(rig.yaw, rig.yawTarget, Math.min(1, dt * 8));
      rig.group.position.set(rig.x, 0, rig.z);
      rig.group.rotation.y = rig.yaw;

      // 4) 애니메이션 (걷기 / 작업 / 휴식)
      const arrived = !rig.moving;
      rig.working = arrived && t.working;
      rig.resting = t.resting;
      const k = Math.min(1, dt * 8);
      rig.walkAmp += ((rig.moving ? 1 : 0) - rig.walkAmp) * k;
      rig.workBlend += ((rig.working ? 1 : 0) - rig.workBlend) * k;
      rig.restBlend += ((rig.resting ? 1 : 0) - rig.restBlend) * k;
      if (rig.moving) rig.phase += dt * 7.4;
      const amp = rig.walkAmp;
      const wb = rig.workBlend;
      const rb = rig.restBlend;
      const swing = Math.sin(rig.phase) * 0.5 * amp;

      rig.legL.hip.rotation.x = -swing + rb * 0.04;
      rig.legR.hip.rotation.x = swing - rb * 0.04;
      rig.legL.knee.rotation.x = Math.max(0, Math.sin(rig.phase + 1.0)) * 0.55 * amp;
      rig.legR.knee.rotation.x = Math.max(0, Math.sin(rig.phase + Math.PI + 1.0)) * 0.55 * amp;

      const tt = timeSec + rig.seed;
      const workL = -(0.95 + 0.34 * Math.sin(tt * 5.4));
      const workR = -(0.95 + 0.34 * Math.sin(tt * 5.4 + 0.9));
      const walkArmL = swing * 0.8;
      const walkArmR = -swing * 0.8;
      rig.armL.shoulder.rotation.x = walkArmL * (1 - wb) + workL * wb;
      rig.armR.shoulder.rotation.x = walkArmR * (1 - wb) + workR * wb;
      rig.armL.elbow.rotation.x = -0.3 - (0.35 + 0.25 * Math.sin(tt * 5.4 + 0.4)) * wb;
      rig.armR.elbow.rotation.x = -0.3 - (0.35 + 0.25 * Math.sin(tt * 5.4 + 1.2)) * wb;

      // 몸통: 걷기 바운스 / 작업 시 앞으로 숙임 / 휴식 시 느린 흔들림
      rig.body.position.y = Math.abs(Math.sin(rig.phase)) * 0.03 * amp + 0.006 * Math.sin(tt * 1.5) * (1 - amp);
      rig.body.rotation.x = 0.12 * wb;
      rig.body.rotation.z = 0.02 * Math.sin(tt * 0.9) * rb;
      rig.head.rotation.x = 0.24 * wb;
    }
  };

  const getDebug = (): WorkerDebug[] =>
    [...rigs.values()].map((r) => {
      const info = roleInfo(r.role);
      return {
        id: r.id,
        name: r.name,
        role: r.role,
        status: r.status,
        hat: `#${info.hatHex.toString(16).padStart(6, "0")}`,
        hatLabel: info.hatLabel,
        x: Math.round(r.x * 100) / 100,
        z: Math.round(r.z * 100) / 100,
        targetX: Math.round(r.tx * 100) / 100,
        targetZ: Math.round(r.tz * 100) / 100,
        moving: r.moving,
        working: r.working,
        resting: r.resting,
        assignedMachineId: r.assignedMachineId,
      };
    });

  return { group, pickables, update, getDebug };
}
