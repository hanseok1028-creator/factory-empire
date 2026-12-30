/**
 * 현실형 3D 공장 「한빛정밀 제1공장」 건물 내부 구성
 * - 에폭시 바닥, 안전 보행 통로, 철골 기둥·트러스, 지붕, 작업대,
 *   원자재 입고 존, 생산 라인(CNC 절단기 + 자동 조립기 + 컨베이어), 완제품 출하 존,
 *   사무실(유리 파티션), 직원 휴게실, 대형 셔터 출입문
 * - 각 시설 그룹은 userData.selectableId 를 가지며 레이캐스트 선택 대상이 된다.
 */
import * as THREE from "three";
import { FACTORY_LAYOUT, PLACEMENT } from "@/lib/sim/constants";
import { getMachineStatus } from "@/lib/sim/selectors";
import type { FactoryEmpireState, MachineState } from "@/lib/sim/types";
import type { Mats } from "./materials";
import {
  createHangingSignTexture,
  createSignTexture,
  sparkTexture,
  type SignOptions,
} from "./textures";

interface AddOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  cast?: boolean;
  receive?: boolean;
}

export interface FactoryBuild {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  update(s: FactoryEmpireState, dt: number, timeSec: number): void;
  setCutaway(on: boolean): void;
  isCutaway(): boolean;
  shutterOpenness(): number;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  o: AddOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addPlane(
  parent: THREE.Object3D,
  w: number,
  h: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  o: AddOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast ?? false;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  o: AddOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function instancedBoxes(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  items: { x: number; y: number; z: number; ry?: number }[],
): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  items.forEach((it, i) => {
    e.set(0, it.ry ?? 0, 0);
    q.setFromEuler(e);
    pos.set(it.x, it.y, it.z);
    m4.compose(pos, q, one);
    im.setMatrixAt(i, m4);
  });
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
  parent.add(im);
  return im;
}

function signMaterial(tex: THREE.Texture, emissive = 0.42): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: emissive,
    roughness: 0.55,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
}

function addSign(
  parent: THREE.Object3D,
  text: string,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  opts: SignOptions & { ry?: number; rx?: number } & AddOpts,
): THREE.Mesh {
  const { ry, rx, ...signOpts } = opts;
  const tex = createSignTexture(text, signOpts);
  const mat = signMaterial(tex);
  return addPlane(parent, w, h, mat, x, y, z, { ry, rx, cast: false, receive: false });
}

/** 외벽 박스: 안쪽 면 하나만 실내용 골판지 텍스처 */
function wallBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  inner: "+x" | "-x" | "+z" | "-z",
  mats: Mats,
  x: number,
  y: number,
  z: number,
): THREE.Group {
  const outer = mats.wallOuter;
  const inn = mats.wallInner;
  const faces: THREE.Material[] = [outer, outer, outer, outer, outer, outer]; // +x,-x,+y,-y,+z,-z
  const idx = inner === "+x" ? 0 : inner === "-x" ? 1 : inner === "+z" ? 4 : 5;
  faces[idx] = inn;
  const m = addBox(parent, w, h, d, faces, x, y, z);
  const g = new THREE.Group();
  parent.remove(m);
  g.add(m);
  parent.add(g);
  return g;
}

export function buildFactory(mats: Mats): FactoryBuild {
  const group = new THREE.Group();
  group.name = "factory";
  const pickables: THREE.Object3D[] = [];
  const cutawayHide: THREE.Object3D[] = [];
  const markCutaway = (obj: THREE.Object3D) => {
    cutawayHide.push(obj);
    return obj;
  };
  const markPickable = (obj: THREE.Object3D, id: string) => {
    obj.userData.selectableId = id;
    pickables.push(obj);
    return obj;
  };

  const B = FACTORY_LAYOUT.building;

  /* ─────────────── 바닥 ─────────────── */
  addPlane(group, 24.2, 16.2, mats.floor, 0, 0.01, 0, { rx: -Math.PI / 2, receive: true });

  // 안전 보행 통로 (녹색 + 노랑 경계)
  const W = FACTORY_LAYOUT.walkway;
  addPlane(
    group,
    W.horizontal.x2 - W.horizontal.x1,
    W.horizontal.z2 - W.horizontal.z1,
    mats.walkwayH,
    (W.horizontal.x1 + W.horizontal.x2) / 2,
    0.02,
    (W.horizontal.z1 + W.horizontal.z2) / 2,
    { rx: -Math.PI / 2, receive: true },
  );
  addPlane(
    group,
    W.vertical.x2 - W.vertical.x1,
    W.vertical.z2 - W.vertical.z1,
    mats.walkwayV,
    (W.vertical.x1 + W.vertical.x2) / 2,
    0.021,
    (W.vertical.z1 + W.vertical.z2) / 2,
    { rx: -Math.PI / 2, receive: true },
  );

  // 생산 라인 위험 해칭 구역
  const HZ = FACTORY_LAYOUT.hazardZones.production;
  addPlane(group, HZ.x2 - HZ.x1, HZ.z2 - HZ.z1, mats.hazardZone, (HZ.x1 + HZ.x2) / 2, 0.018, (HZ.z1 + HZ.z2) / 2, {
    rx: -Math.PI / 2,
    receive: true,
  });

  /* ─────────────── 벽 · 지붕 · 철골 ─────────────── */
  wallBox(group, 24.6, 7, 0.3, "+z", mats, 0, 3.5, -8);
  wallBox(group, 0.3, 7, 16.6, "+x", mats, -12, 3.5, 0);
  wallBox(group, 0.3, 7, 16.6, "-x", mats, 12, 3.5, 0);

  // 남벽 (셔터 개구부 + 상인방) — 관리 카메라 컷어웨이에서 숨김
  const southWall = new THREE.Group();
  {
    const leftW = 3.5 - -12.15; // 15.65
    const rightW = 12.15 - 8.5; // 3.65
    const outer = mats.wallOuter;
    const mk = (w: number, h: number, x: number, y: number, innerIdx: number) => {
      const faces: THREE.Material[] = [outer, outer, outer, outer, outer, outer];
      faces[innerIdx] = mats.wallInner; // -z 면이 실내
      addBox(southWall, w, h, 0.3, faces, x, y, 8);
    };
    mk(leftW, 7, -12.15 + leftW / 2, 3.5, 5);
    mk(rightW, 7, 8.5 + rightW / 2, 3.5, 5);
    mk(5.0, 2.4, 6.0, 5.8, 5); // 셔터 상인방
    // 외벽 간판 띠 (파사드)
    addBox(southWall, 11.4, 1.5, 0.14, mats.machineBlue, 6.05, 5.62, 8.2);
    addSign(southWall, "한빛정밀 제1공장", 10.6, 1.2, 6.05, 5.62, 8.285, {
      w: 1536,
      h: 192,
      bg: "#0d2c58",
      bg2: "#16407c",
      fg: "#ffffff",
      accent: "#f2bf2c",
      sub: "HANBIT PRECISION · FACTORY 1",
      subColor: "#f2bf2c",
      fontSize: 90,
    });
  }
  group.add(southWall);
  markCutaway(southWall);

  // 지붕 그룹 (컷어웨이에서 숨김)
  const roofGroup = new THREE.Group();
  {
    addBox(roofGroup, 24.9, 0.22, 16.9, mats.roof, 0, 7.42, 0);
    // 파라펫
    addBox(roofGroup, 24.9, 0.35, 0.18, mats.roof, 0, 7.68, -8.36);
    addBox(roofGroup, 24.9, 0.35, 0.18, mats.roof, 0, 7.68, 8.36);
    addBox(roofGroup, 0.18, 0.35, 16.9, mats.roof, -12.36, 7.68, 0);
    addBox(roofGroup, 0.18, 0.35, 16.9, mats.roof, 12.36, 7.68, 0);
    // 옥상 실외기 2대
    for (const [ax, az] of [
      [-6.0, -3.2],
      [5.2, 2.4],
    ] as const) {
      addBox(roofGroup, 2.2, 0.85, 1.5, mats.steel, ax, 7.96, az);
      addCyl(roofGroup, 0.45, 0.45, 0.1, 16, mats.darkMetal, ax, 8.42, az);
    }
    // 채광창 (실내에서 보면 밝게 빛남)
    const skyMat = new THREE.MeshStandardMaterial({
      color: 0xd9ecff,
      emissive: 0xcfe6ff,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.0,
    });
    addPlane(roofGroup, 2.2, 11.5, skyMat, -4.2, 7.27, 0, { rx: Math.PI / 2, receive: false });
    addPlane(roofGroup, 2.2, 11.5, skyMat, 4.4, 7.27, 0, { rx: Math.PI / 2, receive: false });
  }
  group.add(roofGroup);
  markCutaway(roofGroup);

  // 철골 트러스 · 퍼린 (컷어웨이에서 숨김)
  const trussGroup = new THREE.Group();
  {
    for (const tx of [-9, -3, 3, 9]) {
      addBox(trussGroup, 0.16, 0.16, 15.7, mats.truss, tx, 6.15, 0);
      addBox(trussGroup, 0.16, 0.16, 15.7, mats.truss, tx, 6.92, 0);
      for (let i = 0; i < 6; i++) {
        const tz = -6.5 + i * 2.6;
        addBox(trussGroup, 0.08, 0.08, 1.7, mats.truss, tx, 6.53, tz, { rx: i % 2 === 0 ? 0.47 : -0.47 });
      }
      addBox(trussGroup, 0.1, 0.82, 0.1, mats.truss, tx, 6.53, -7.8);
      addBox(trussGroup, 0.1, 0.82, 0.1, mats.truss, tx, 6.53, 7.8);
    }
    for (const pz of [-6, -3, 0, 3, 6]) {
      addBox(trussGroup, 24.2, 0.1, 0.1, mats.truss, 0, 7.07, pz);
    }
  }
  group.add(trussGroup);
  markCutaway(trussGroup);

  // 천장 조명 (컷어웨이에서 숨김)
  const ceilingGroup = new THREE.Group();
  {
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.9,
      roughness: 0.4,
    });
    for (const lx of [-7, 0, 6.5]) {
      for (const lz of [-3.5, 2.5]) {
        addBox(ceilingGroup, 2.4, 0.07, 0.26, mats.darkMetal, lx, 5.74, lz, { cast: false });
        addBox(ceilingGroup, 2.2, 0.04, 0.16, tubeMat, lx, 5.68, lz, { cast: false, receive: false });
        addBox(ceilingGroup, 0.04, 0.5, 0.04, mats.darkMetal, lx - 0.9, 6.0, lz, { cast: false });
        addBox(ceilingGroup, 0.04, 0.5, 0.04, mats.darkMetal, lx + 0.9, 6.0, lz, { cast: false });
      }
    }
  }
  group.add(ceilingGroup);
  markCutaway(ceilingGroup);

  // 철골 기둥 (항상 표시)
  for (const cx of PLACEMENT.columns) {
    for (const [cz, cy] of [
      [-7.72, 3.5],
      [7.72, 3.5],
    ] as const) {
      addBox(group, 0.36, 7.0, 0.36, mats.column, cx, cy, cz);
      addBox(group, 0.54, 0.16, 0.54, mats.darkMetal, cx, 0.08, cz);
    }
  }

  // 북벽 안전 배너 (기둥 사이 중앙 배치)
  addSign(group, "안전제일 · 품질 우선 · 납기 준수", 4.6, 0.92, -5.3, 4.55, -7.82, {
    w: 1280,
    h: 240,
    bg: "#e9b422",
    bg2: "#f6c939",
    fg: "#15202b",
    accent: "#15202b",
    fontSize: 88,
  });

  /* ─────────────── 대형 셔터 출입문 ─────────────── */
  const shutterRoot = new THREE.Group();
  let shutterPanel: THREE.Mesh;
  {
    // 문틀 기둥 (위험 줄무늬) + 헤더
    addBox(shutterRoot, 0.2, 4.72, 0.36, mats.hazardStripe, 3.44, 2.36, 7.98);
    addBox(shutterRoot, 0.2, 4.72, 0.36, mats.hazardStripe, 8.56, 2.36, 7.98);
    addBox(shutterRoot, 5.34, 0.32, 0.42, mats.darkMetal, 6.0, 4.76, 7.98);
    // 벽면 스위치 박스
    addBox(shutterRoot, 0.18, 0.26, 0.08, mats.yellowPaint, 3.0, 1.45, 7.8, { cast: false });
    addBox(shutterRoot, 0.06, 0.06, 0.03, mats.redPaint, 3.0, 1.48, 7.75, { cast: false });

    const panelGeo = new THREE.BoxGeometry(5.0, 4.6, 0.09);
    panelGeo.translate(0, -2.3, 0);
    shutterPanel = new THREE.Mesh(panelGeo, mats.shutter);
    shutterPanel.position.set(6.0, 4.6, 7.96);
    shutterPanel.castShadow = true;
    shutterPanel.receiveShadow = true;
    shutterRoot.add(shutterPanel);
    // 하단 고무 레일 (패널 스케일과 별개로 위치 갱신)
    const rail = addBox(shutterRoot, 5.0, 0.12, 0.14, mats.rubber, 6.0, 0.06, 7.96);
    rail.name = "shutterRail";
    shutterRoot.userData.rail = rail;
  }
  group.add(shutterRoot);
  markCutaway(shutterRoot);
  markPickable(shutterRoot, "door-shutter");

  /* ─────────────── CNC 절단기 #1 ─────────────── */
  const cutterRoot = new THREE.Group();
  cutterRoot.position.set(PLACEMENT.cutter.x, 0, PLACEMENT.cutter.z);
  const cutterRefs: {
    head: THREE.Group;
    glow: THREE.Mesh;
    glowMat: THREE.MeshBasicMaterial;
    beaconMat: THREE.MeshStandardMaterial;
    run: number;
  } = {
    head: new THREE.Group(),
    glow: new THREE.Mesh(),
    glowMat: new THREE.MeshBasicMaterial(),
    beaconMat: new THREE.MeshStandardMaterial(),
    run: 0,
  };
  {
    // 받침 (위험 줄무늬 스커트)
    addBox(cutterRoot, 3.0, 0.22, 2.0, mats.hazardStripe, 0, 0.11, 0);
    addBox(cutterRoot, 2.9, 0.1, 1.9, mats.darkMetal, 0, 0.27, 0);
    // 후면 외함
    addBox(cutterRoot, 2.9, 1.5, 0.55, mats.machineBlue, 0, 1.05, -0.68);
    // 좌우 타워
    addBox(cutterRoot, 0.55, 2.35, 1.35, mats.machinePanel, -1.17, 1.45, -0.25);
    addBox(cutterRoot, 0.55, 2.35, 1.35, mats.machinePanel, 1.17, 1.45, -0.25);
    // 상단 빔(크로스헤드)
    addBox(cutterRoot, 3.0, 0.42, 1.3, mats.machineWhite, 0, 2.6, -0.28);
    addBox(cutterRoot, 3.04, 0.1, 1.34, mats.machineOrange, 0, 2.4, -0.28);
    // 가공 베드
    addBox(cutterRoot, 1.75, 0.72, 1.2, mats.darkMetal, 0, 0.62, 0.28);
    for (let i = 0; i < 5; i++) {
      addBox(cutterRoot, 1.66, 0.03, 0.07, mats.steel, 0, 0.995, -0.14 + i * 0.2, { cast: false });
    }
    // 가공 중인 강판
    addBox(cutterRoot, 1.55, 0.025, 1.0, mats.steel, 0.02, 1.02, 0.27, { cast: false });
    // 갠트리 레일
    addBox(cutterRoot, 1.9, 0.1, 0.14, mats.steel, 0, 1.58, 0.08);
    // 이동 헤드 (레일 위 X축 이동)
    const head = cutterRefs.head;
    head.position.set(0, 1.64, 0.08);
    addBox(head, 0.3, 0.36, 0.3, mats.machineOrange, 0, 0, 0);
    addCyl(head, 0.05, 0.07, 0.42, 12, mats.darkMetal, 0, -0.35, 0.06);
    addCyl(head, 0.015, 0.015, 0.14, 8, mats.steel, 0, -0.6, 0.06);
    cutterRoot.add(head);

    // 스파크 글로우 (가산 혼합 빌보드 느낌의 평면 2장)
    const glowMat = new THREE.MeshBasicMaterial({
      map: sparkTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      opacity: 0,
      toneMapped: false,
    });
    cutterRefs.glowMat = glowMat;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), glowMat);
    glow.position.set(0, 1.22, 0.42);
    cutterRoot.add(glow);
    cutterRefs.glow = glow;

    // 상태 비컨
    addCyl(cutterRoot, 0.025, 0.025, 0.28, 8, mats.darkMetal, -0.95, 2.95, -0.7);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x29d67a,
      emissive: 0x29d67a,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    cutterRefs.beaconMat = beaconMat;
    addCyl(cutterRoot, 0.085, 0.095, 0.2, 12, beaconMat, -0.95, 3.14, -0.7, { cast: false });

    // 배출 덕트
    addCyl(cutterRoot, 0.15, 0.15, 2.9, 12, mats.steel, 0.85, 4.4, -0.55);
    addCyl(cutterRoot, 0.2, 0.2, 0.18, 12, mats.darkMetal, 0.85, 3.0, -0.55);

    // 명판
    addSign(cutterRoot, "CNC 절단기 HC-3015", 1.75, 0.3, 0, 2.62, 0.39, {
      w: 1024,
      h: 160,
      bg: "#14345f",
      bg2: "#1d4a82",
      fg: "#ffffff",
      accent: "#f2bf2c",
      fontSize: 78,
    });
  }
  group.add(cutterRoot);
  markPickable(cutterRoot, "machine-cutter-1");

  /* ─────────────── 자동 조립기 #1 ─────────────── */
  const assemblerRoot = new THREE.Group();
  assemblerRoot.position.set(PLACEMENT.assembler.x, 0, PLACEMENT.assembler.z);
  const asmRefs: {
    shoulder: THREE.Group;
    elbow: THREE.Group;
    wrist: THREE.Group;
    beaconMat: THREE.MeshStandardMaterial;
    run: number;
  } = {
    shoulder: new THREE.Group(),
    elbow: new THREE.Group(),
    wrist: new THREE.Group(),
    beaconMat: new THREE.MeshStandardMaterial(),
    run: 0,
  };
  {
    addBox(assemblerRoot, 3.0, 0.22, 2.0, mats.hazardStripe, 0, 0.11, 0);
    addBox(assemblerRoot, 2.9, 0.1, 1.9, mats.darkMetal, 0, 0.27, 0);
    // 본체 캐비닛
    addBox(assemblerRoot, 2.9, 1.12, 1.1, mats.machineWhite, 0, 0.88, -0.32);
    addBox(assemblerRoot, 2.94, 0.18, 1.14, mats.machineOrange, 0, 1.38, -0.32);
    // 후면 패널
    addBox(assemblerRoot, 2.9, 1.35, 0.24, mats.machineBlue, 0, 2.02, -0.82);
    // 투입 트레이(좌) · 배출 트레이(우)
    addBox(assemblerRoot, 0.75, 0.42, 0.9, mats.darkMetal, -1.05, 0.48, 0.38);
    addBox(assemblerRoot, 0.62, 0.05, 0.7, mats.steel, -1.05, 0.72, 0.38, { cast: false });
    addBox(assemblerRoot, 0.4, 0.05, 0.3, mats.steel, -1.05, 0.78, 0.38);
    addBox(assemblerRoot, 0.75, 0.42, 0.9, mats.darkMetal, 1.05, 0.48, 0.38);
    addBox(assemblerRoot, 0.62, 0.05, 0.7, mats.steel, 1.05, 0.72, 0.38, { cast: false });
    addBox(assemblerRoot, 0.46, 0.16, 0.36, mats.productBox, 1.05, 0.83, 0.38);
    // 중앙 지그
    addCyl(assemblerRoot, 0.24, 0.28, 0.36, 16, mats.darkMetal, 0, 0.45, 0.36);
    addBox(assemblerRoot, 0.42, 0.06, 0.3, mats.steel, 0, 0.66, 0.36, { cast: false });
    // 로봇 암 (관절형: 숄더 → 엘보 → 리스트)
    const armRoot = new THREE.Group();
    armRoot.position.set(0, 1.52, -0.28);
    addCyl(armRoot, 0.16, 0.2, 0.34, 16, mats.machineOrange, 0, -0.12, 0);
    const shoulder = asmRefs.shoulder;
    shoulder.position.set(0, 0.12, 0);
    addBox(shoulder, 0.16, 0.14, 0.86, mats.machineWhite, 0, 0, 0.42);
    addBox(shoulder, 0.2, 0.12, 0.12, mats.machineOrange, 0, 0, 0.02);
    const elbow = asmRefs.elbow;
    elbow.position.set(0, 0, 0.85);
    addBox(elbow, 0.13, 0.12, 0.62, mats.machineWhite, 0, 0, 0.3);
    addCyl(elbow, 0.09, 0.09, 0.18, 12, mats.darkMetal, 0, 0, 0, { rz: Math.PI / 2 });
    const wrist = asmRefs.wrist;
    wrist.position.set(0, 0, 0.61);
    addCyl(wrist, 0.06, 0.06, 0.26, 10, mats.darkMetal, 0, -0.12, 0);
    addBox(wrist, 0.2, 0.08, 0.16, mats.machineOrange, 0, -0.27, 0);
    addBox(wrist, 0.04, 0.16, 0.1, mats.steel, -0.08, -0.38, 0);
    addBox(wrist, 0.04, 0.16, 0.1, mats.steel, 0.08, -0.38, 0);
    elbow.add(wrist);
    shoulder.add(elbow);
    armRoot.add(shoulder);
    assemblerRoot.add(armRoot);

    // 상태 비컨
    addCyl(assemblerRoot, 0.025, 0.025, 0.26, 8, mats.darkMetal, 1.1, 2.82, -0.82);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x29d67a,
      emissive: 0x29d67a,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    asmRefs.beaconMat = beaconMat;
    addCyl(assemblerRoot, 0.085, 0.095, 0.2, 12, beaconMat, 1.1, 3.0, -0.82, { cast: false });

    // 명판
    addSign(assemblerRoot, "자동 조립기 HA-200", 1.75, 0.3, 0, 2.2, -0.69, {
      w: 1024,
      h: 160,
      bg: "#14345f",
      bg2: "#1d4a82",
      fg: "#ffffff",
      accent: "#e07a1f",
      fontSize: 78,
    });
  }
  group.add(assemblerRoot);
  markPickable(assemblerRoot, "machine-assembler-1");

  /* ─────────────── 컨베이어 (절단기 → 조립기) ─────────────── */
  const conveyorParts: THREE.Mesh[] = [];
  {
    const cv = PLACEMENT.conveyor;
    const cvRoot = new THREE.Group();
    cvRoot.position.set(cv.x, 0, cv.z);
    addBox(cvRoot, cv.w, 0.5, 0.62, mats.darkMetal, 0, 0.42, 0);
    addBox(cvRoot, cv.w + 0.1, 0.05, 0.5, mats.rubber, 0, 0.72, 0);
    addBox(cvRoot, 0.08, 0.42, 0.5, mats.steel, -cv.w / 2 + 0.05, 0.2, 0);
    addBox(cvRoot, 0.08, 0.42, 0.5, mats.steel, cv.w / 2 - 0.05, 0.2, 0);
    const partMat = new THREE.MeshStandardMaterial({ color: 0x8a96a2, roughness: 0.4, metalness: 0.7 });
    for (let i = 0; i < 4; i++) {
      const part = addBox(cvRoot, 0.3, 0.08, 0.26, partMat, 0, 0.79, 0, { cast: true });
      part.userData.offset = i / 4;
      conveyorParts.push(part);
    }
    group.add(cvRoot);
  }

  /* ─────────────── 원자재 입고 존 ─────────────── */
  const receivingRoot = new THREE.Group();
  {
    const Z = FACTORY_LAYOUT.hazardZones.receiving;
    const zx = (Z.x1 + Z.x2) / 2;
    const zz = (Z.z1 + Z.z2) / 2;
    addPlane(receivingRoot, Z.x2 - Z.x1, Z.z2 - Z.z1, mats.hazardZone, zx, 0.019, zz, { rx: -Math.PI / 2, receive: true });

    // 벽면 랙 (4.2 × 0.85 × 2.0)
    const rackX = -9.1;
    const rackZ = -7.35;
    for (const [px, pz] of [
      [-11.15, -7.75],
      [-7.05, -7.75],
      [-11.15, -6.95],
      [-7.05, -6.95],
    ] as const) {
      addBox(receivingRoot, 0.08, 2.05, 0.08, mats.machineOrange, px, 1.02, pz);
    }
    for (const sy of [0.36, 1.06, 1.76]) {
      addBox(receivingRoot, 4.2, 0.06, 0.86, mats.steel, rackX, sy, rackZ);
    }
    // 랙 위 자재 (강판 + 상자)
    for (let i = 0; i < 4; i++) {
      addBox(receivingRoot, 1.15, 0.05, 0.68, mats.steel, -10.35, 0.43 + i * 0.055, rackZ, { cast: false });
    }
    const rackBoxes = [
      { x: -9.2, y: 0.64, z: rackZ },
      { x: -8.35, y: 0.64, z: rackZ },
      { x: -7.55, y: 0.64, z: rackZ },
      { x: -10.5, y: 1.34, z: rackZ },
      { x: -9.65, y: 1.34, z: rackZ },
      { x: -8.8, y: 1.34, z: rackZ },
      { x: -7.9, y: 1.34, z: rackZ },
      { x: -10.2, y: 2.04, z: rackZ },
      { x: -9.25, y: 2.04, z: rackZ },
      { x: -8.3, y: 2.04, z: rackZ },
    ];
    instancedBoxes(receivingRoot, 0.72, 0.5, 0.62, mats.cardboard, rackBoxes);

    // 파렛트 2조
    const palletItems = [-10.1, -8.0];
    for (const px of palletItems) {
      addBox(receivingRoot, 1.2, 0.14, 1.2, mats.woodDark, px, 0.07, -4.5);
      instancedBoxes(receivingRoot, 0.52, 0.42, 0.52, mats.cardboard, [
        { x: px - 0.27, y: 0.36, z: -4.77, ry: 0.03 },
        { x: px + 0.27, y: 0.36, z: -4.77, ry: -0.04 },
        { x: px - 0.27, y: 0.36, z: -4.23, ry: -0.02 },
        { x: px + 0.27, y: 0.36, z: -4.23, ry: 0.05 },
        { x: px - 0.14, y: 0.79, z: -4.5, ry: 0.12 },
        { x: px + 0.24, y: 0.79, z: -4.52, ry: -0.08 },
      ]);
    }

    // 매다는 간판
    const signTex = createHangingSignTexture("원자재 입고", "#35d08a", "RAW MATERIALS");
    addPlane(receivingRoot, 2.7, 0.68, signMaterial(signTex, 0.5), -8.9, 4.55, -5.6, { receive: false });
    // 배선 (컷어웨이에서 숨김)
    const wires = new THREE.Group();
    addBox(wires, 0.025, 1.5, 0.025, mats.darkMetal, -9.9, 5.64, -5.6, { cast: false });
    addBox(wires, 0.025, 1.5, 0.025, mats.darkMetal, -7.9, 5.64, -5.6, { cast: false });
    receivingRoot.add(wires);
    markCutaway(wires);
  }
  group.add(receivingRoot);
  markPickable(receivingRoot, "zone-receiving");

  /* ─────────────── 완제품 출하 존 ─────────────── */
  const shippingRoot = new THREE.Group();
  {
    const Z = FACTORY_LAYOUT.hazardZones.shipping;
    const zx = (Z.x1 + Z.x2) / 2;
    const zz = (Z.z1 + Z.z2) / 2;
    addPlane(shippingRoot, Z.x2 - Z.x1, Z.z2 - Z.z1, mats.hazardZone, zx, 0.019, zz, { rx: -Math.PI / 2, receive: true });

    const pallets: [number, number, number][] = [
      [6.3, 3.7, 2],
      [8.4, 3.7, 2],
      [6.3, 5.95, 1],
      [8.4, 5.95, 2],
    ];
    const boxItems: { x: number; y: number; z: number; ry?: number }[] = [];
    for (const [px, pz, layers] of pallets) {
      addBox(shippingRoot, 1.3, 0.14, 1.3, mats.woodDark, px, 0.07, pz);
      // 1층 3상자
      boxItems.push({ x: px - 0.36, y: 0.36, z: pz - 0.2, ry: 0.02 }, { x: px + 0.28, y: 0.36, z: pz - 0.2, ry: -0.03 }, { x: px - 0.04, y: 0.36, z: pz + 0.34, ry: 0.04 });
      if (layers >= 2) {
        boxItems.push({ x: px - 0.2, y: 0.8, z: pz - 0.1, ry: 0.1 }, { x: px + 0.3, y: 0.8, z: pz + 0.14, ry: -0.06 });
      }
    }
    instancedBoxes(shippingRoot, 0.58, 0.44, 0.44, mats.productBox, boxItems);

    const signTex = createHangingSignTexture("완제품 출하", "#4cc9f0", "FINISHED GOODS");
    addPlane(shippingRoot, 2.7, 0.68, signMaterial(signTex, 0.5), 7.3, 4.55, 4.65, { receive: false });
    const wires = new THREE.Group();
    addBox(wires, 0.025, 1.5, 0.025, mats.darkMetal, 6.3, 5.64, 4.65, { cast: false });
    addBox(wires, 0.025, 1.5, 0.025, mats.darkMetal, 8.3, 5.64, 4.65, { cast: false });
    shippingRoot.add(wires);
    markCutaway(wires);
  }
  group.add(shippingRoot);
  markPickable(shippingRoot, "zone-shipping");

  /* ─────────────── 유리 파티션 헬퍼 ─────────────── */
  const buildGlassWall = (
    parent: THREE.Object3D,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    height: number,
    mullions = 1,
    doorGap = false,
  ) => {
    const horizontal = Math.abs(bx - ax) > Math.abs(bz - az);
    const len = horizontal ? Math.abs(bx - ax) : Math.abs(bz - az);
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    const glassH = height - 0.1;
    if (horizontal) {
      addBox(parent, len, glassH, 0.045, mats.glass, cx, 0.08 + glassH / 2, cz, { cast: false, receive: false });
      addBox(parent, len, 0.08, 0.09, mats.alu, cx, 0.05, cz);
      addBox(parent, len, 0.08, 0.09, mats.alu, cx, height, cz);
      for (let i = 0; i <= mullions; i++) {
        const mx = ax + ((bx - ax) * i) / Math.max(1, mullions);
        addBox(parent, 0.055, height, 0.07, mats.alu, mx, height / 2, cz);
      }
    } else {
      addBox(parent, 0.045, glassH, len, mats.glass, cx, 0.08 + glassH / 2, cz, { cast: false, receive: false });
      addBox(parent, 0.09, 0.08, len, mats.alu, cx, 0.05, cz);
      addBox(parent, 0.09, 0.08, len, mats.alu, cx, height, cz);
      for (let i = 0; i <= mullions; i++) {
        const mz = az + ((bz - az) * i) / Math.max(1, mullions);
        addBox(parent, 0.07, height, 0.055, mats.alu, cx, height / 2, mz);
      }
    }
    if (doorGap) {
      // 문 개구부 상인방
    }
  };

  /* ─────────────── 사무실 ─────────────── */
  const officeRoot = new THREE.Group();
  {
    // 바닥 카펫
    const carpetMat = new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.95 });
    addPlane(officeRoot, 3.7, 3.7, carpetMat, -9.5, 0.016, 5.5, { rx: -Math.PI / 2, receive: true });

    // 유리 파티션 (북벽: 문 개구부 -8.9 ~ -7.9 / 동벽)
    buildGlassWall(officeRoot, -11.45, 3.5, -8.95, 3.5, 2.8, 2);
    buildGlassWall(officeRoot, -7.85, 3.5, -7.55, 3.5, 2.8, 0);
    buildGlassWall(officeRoot, -7.56, 3.56, -7.56, 7.45, 2.8, 3);
    // 문 상인방 + 문틀
    addBox(officeRoot, 1.05, 0.08, 0.09, mats.alu, -8.42, 2.8, 3.5);
    addBox(officeRoot, 0.06, 2.84, 0.08, mats.alu, -8.93, 1.42, 3.5);
    addBox(officeRoot, 0.06, 2.84, 0.08, mats.alu, -7.88, 1.42, 3.5);

    // 책상
    addBox(officeRoot, 2.0, 0.06, 0.7, mats.wood, -10.1, 0.76, 4.85);
    addBox(officeRoot, 0.05, 0.74, 0.66, mats.steel, -11.08, 0.37, 4.85);
    addBox(officeRoot, 0.05, 0.74, 0.66, mats.steel, -9.12, 0.37, 4.85);
    addBox(officeRoot, 1.9, 0.42, 0.03, mats.darkMetal, -10.1, 0.5, 4.55);
    // 모니터
    addBox(officeRoot, 0.24, 0.02, 0.16, mats.darkMetal, -10.1, 0.8, 4.92);
    addBox(officeRoot, 0.05, 0.22, 0.05, mats.darkMetal, -10.1, 0.91, 4.92);
    addBox(officeRoot, 0.64, 0.39, 0.035, mats.darkMetal, -10.1, 1.14, 4.9);
    addPlane(officeRoot, 0.58, 0.33, mats.screen, -10.1, 1.14, 4.921, { receive: false });
    // 키보드 · 마우스 · 머그컵
    addBox(officeRoot, 0.42, 0.02, 0.14, mats.darkMetal, -10.1, 0.8, 5.14, { cast: false });
    addBox(officeRoot, 0.07, 0.025, 0.11, mats.darkMetal, -9.72, 0.805, 5.14, { cast: false });
    addCyl(officeRoot, 0.035, 0.03, 0.09, 10, mats.whitePaint, -10.8, 0.84, 5.05);

    // 사무용 의자
    addBox(officeRoot, 0.48, 0.08, 0.46, mats.rubber, -10.0, 0.48, 5.7);
    addBox(officeRoot, 0.46, 0.56, 0.07, mats.rubber, -10.0, 0.86, 5.91, { rx: -0.12 });
    addCyl(officeRoot, 0.035, 0.035, 0.38, 8, mats.steel, -10.0, 0.25, 5.7);
    addCyl(officeRoot, 0.26, 0.28, 0.06, 5, mats.darkMetal, -10.0, 0.03, 5.7);

    // 서류함
    addBox(officeRoot, 0.6, 1.05, 0.62, mats.steel, -11.1, 0.525, 7.02);
    for (let i = 0; i < 3; i++) {
      addBox(officeRoot, 0.04, 0.02, 0.2, mats.darkMetal, -10.79, 0.32 + i * 0.32, 7.0, { cast: false });
    }

    // 화이트보드 (서벽)
    addBox(officeRoot, 0.05, 1.08, 1.85, mats.alu, -11.47, 1.65, 5.35);
    addPlane(officeRoot, 1.72, 0.95, mats.whiteboard, -11.43, 1.65, 5.35, { ry: Math.PI / 2, receive: false });

    // 화분
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7a45, roughness: 0.85 });
    addCyl(officeRoot, 0.15, 0.11, 0.32, 12, mats.woodDark, -8.1, 0.16, 7.18);
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), leafMat);
    leaves.position.set(-8.1, 0.62, 7.18);
    leaves.castShadow = true;
    officeRoot.add(leaves);

    // 간판
    addSign(officeRoot, "사무실", 1.25, 0.34, -9.6, 3.0, 3.44, {
      w: 512,
      h: 144,
      bg: "#16222f",
      bg2: "#20344a",
      fg: "#ffffff",
      accent: "#4cc9f0",
      leftBar: true,
      fontSize: 78,
      ry: Math.PI,
    });
  }
  group.add(officeRoot);
  markPickable(officeRoot, "room-office");

  /* ─────────────── 직원 휴게실 ─────────────── */
  const breakRoot = new THREE.Group();
  {
    // 유리 파티션: 북벽(문 개구부 -5.25 ~ -4.25), 동·서벽
    buildGlassWall(breakRoot, -6.78, 3.9, -5.29, 3.9, 2.6, 1);
    buildGlassWall(breakRoot, -4.21, 3.9, -2.22, 3.9, 2.6, 2);
    buildGlassWall(breakRoot, -2.26, 3.96, -2.26, 7.42, 2.6, 2);
    buildGlassWall(breakRoot, -6.74, 3.96, -6.74, 7.42, 2.6, 2);
    addBox(breakRoot, 1.05, 0.08, 0.09, mats.alu, -4.75, 2.6, 3.9);
    addBox(breakRoot, 0.06, 2.64, 0.08, mats.alu, -5.27, 1.32, 3.9);
    addBox(breakRoot, 0.06, 2.64, 0.08, mats.alu, -4.23, 1.32, 3.9);

    // 원형 테이블
    addCyl(breakRoot, 0.8, 0.8, 0.05, 28, mats.wood, -4.6, 0.74, 5.9);
    addCyl(breakRoot, 0.06, 0.06, 0.68, 12, mats.darkMetal, -4.6, 0.37, 5.9);
    addCyl(breakRoot, 0.4, 0.42, 0.04, 20, mats.darkMetal, -4.6, 0.02, 5.9);
    // 컵 2개
    addCyl(breakRoot, 0.035, 0.03, 0.09, 8, mats.whitePaint, -4.85, 0.81, 5.75, { cast: false });
    addCyl(breakRoot, 0.035, 0.03, 0.09, 8, mats.redPaint, -4.42, 0.81, 6.02, { cast: false });

    // 의자 4개
    const chairSpots: [number, number, number][] = [
      [-5.75, 5.9, -Math.PI / 2],
      [-3.45, 5.9, Math.PI / 2],
      [-4.6, 4.75, 0],
      [-4.6, 7.05, Math.PI],
    ];
    for (const [cx, cz, ry] of chairSpots) {
      const ch = new THREE.Group();
      ch.position.set(cx, 0, cz);
      ch.rotation.y = ry;
      addBox(ch, 0.42, 0.05, 0.42, mats.woodDark, 0, 0.46, 0);
      addBox(ch, 0.42, 0.44, 0.05, mats.woodDark, 0, 0.7, -0.2);
      addCyl(ch, 0.035, 0.035, 0.44, 8, mats.darkMetal, 0, 0.23, 0);
      addBox(ch, 0.36, 0.03, 0.36, mats.darkMetal, 0, 0.015, 0);
      breakRoot.add(ch);
    }

    // 음료 자판기 (남벽)
    addBox(breakRoot, 0.85, 1.9, 0.6, mats.darkMetal, -2.98, 0.95, 7.17);
    addPlane(breakRoot, 0.8, 1.84, mats.vending, -2.98, 0.95, 6.86, { ry: Math.PI, receive: false });

    // 정수기
    addBox(breakRoot, 0.34, 1.02, 0.34, mats.whitePaint, -2.6, 0.51, 4.2);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x6bb8e8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
    addCyl(breakRoot, 0.125, 0.125, 0.4, 14, waterMat, -2.6, 1.24, 4.2);
    addBox(breakRoot, 0.05, 0.08, 0.05, mats.redPaint, -2.6, 0.86, 4.03, { cast: false });
    addBox(breakRoot, 0.05, 0.08, 0.05, mats.machineBlue, -2.7, 0.86, 4.03, { cast: false });

    // 사물함 4칸 (서벽)
    for (let i = 0; i < 4; i++) {
      addBox(breakRoot, 0.42, 1.8, 0.38, mats.steel, -6.4, 0.9, 4.55 + i * 0.4);
      addBox(breakRoot, 0.02, 0.12, 0.05, mats.darkMetal, -6.18, 1.05, 4.55 + i * 0.4, { cast: false });
    }

    // 벽시계 (남벽)
    addCyl(breakRoot, 0.22, 0.22, 0.05, 20, mats.whitePaint, -4.5, 2.6, 7.8, { rx: Math.PI / 2, cast: false });
    addBox(breakRoot, 0.02, 0.14, 0.02, mats.darkMetal, -4.5, 2.65, 7.76, { cast: false });
    addBox(breakRoot, 0.1, 0.02, 0.02, mats.darkMetal, -4.45, 2.6, 7.76, { cast: false });

    // 간판
    addSign(breakRoot, "휴게실", 1.25, 0.34, -4.5, 2.95, 3.84, {
      w: 512,
      h: 144,
      bg: "#16222f",
      bg2: "#20344a",
      fg: "#ffffff",
      accent: "#f5b93b",
      leftBar: true,
      fontSize: 78,
      ry: Math.PI,
    });
  }
  group.add(breakRoot);
  markPickable(breakRoot, "room-break");

  /* ─────────────── 작업대 ─────────────── */
  const benchRoot = new THREE.Group();
  {
    const wb = PLACEMENT.workbench;
    addBox(benchRoot, wb.w, 0.08, wb.d, mats.wood, wb.x, 0.9, wb.z);
    for (const [lx, lz] of [
      [-1.42, -0.34],
      [1.42, -0.34],
      [-1.42, 0.34],
      [1.42, 0.34],
    ] as const) {
      addBox(benchRoot, 0.07, 0.86, 0.07, mats.steel, wb.x + lx, 0.43, wb.z + lz);
    }
    addBox(benchRoot, 2.9, 0.04, 0.7, mats.steel, wb.x, 0.3, wb.z);
    // 바이스
    addBox(benchRoot, 0.22, 0.12, 0.26, mats.darkMetal, wb.x - 1.15, 1.0, wb.z + 0.1);
    addBox(benchRoot, 0.07, 0.2, 0.26, mats.steel, wb.x - 1.3, 1.08, wb.z + 0.1);
    addBox(benchRoot, 0.07, 0.2, 0.26, mats.steel, wb.x - 1.02, 1.08, wb.z + 0.1);
    // 공구함
    addBox(benchRoot, 0.55, 0.28, 0.26, mats.redPaint, wb.x + 1.05, 1.08, wb.z + 0.05);
    addBox(benchRoot, 0.5, 0.03, 0.2, mats.darkMetal, wb.x + 1.05, 1.24, wb.z + 0.05, { cast: false });
    // 부품함 4개
    for (let i = 0; i < 4; i++) {
      addBox(benchRoot, 0.32, 0.2, 0.36, mats.machineBlue, wb.x - 0.55 + i * 0.36, 1.04, wb.z - 0.16);
    }
    // 서벽 간판
    addSign(benchRoot, "작업대", 1.25, 0.34, -11.72, 2.0, 0.22, {
      w: 512,
      h: 144,
      bg: "#16222f",
      bg2: "#20344a",
      fg: "#ffffff",
      accent: "#e07a1f",
      leftBar: true,
      fontSize: 78,
      ry: Math.PI / 2,
    });
  }
  group.add(benchRoot);
  markPickable(benchRoot, "workbench-1");

  /* ─────────────── 동적 업데이트 ─────────────── */
  let cutawayOn = false;
  let openness = 0;

  const update = (s: FactoryEmpireState, dt: number, timeSec: number) => {
    // 셔터 개폐 애니메이션
    const target = s.facilities.shutterOpen ? 1 : 0;
    const k = Math.min(1, dt * 6.5);
    openness += (target - openness) * k;
    if (Math.abs(target - openness) < 0.002) openness = target;
    const sy = Math.max(0.07, 1 - openness * 0.93);
    shutterPanel.scale.y = sy;
    const rail = shutterRoot.userData.rail as THREE.Mesh | undefined;
    if (rail) rail.position.y = 0.06 + (1 - sy) * 4.6;

    // 기계 애니메이션
    const cutter = s.machines.find((m) => m.kind === "cutter");
    const assembler = s.machines.find((m) => m.kind === "assembler");
    const cutterRunning = cutter ? getMachineStatus(s, cutter).status === "running" : false;
    const asmRunning = assembler ? getMachineStatus(s, assembler).status === "running" : false;

    const ease = (cur: number, to: number) => cur + (to - cur) * Math.min(1, dt * 5);

    cutterRefs.run = ease(cutterRefs.run, cutterRunning ? 1 : 0);
    const cr = cutterRefs.run;
    cutterRefs.head.position.x = Math.sin(timeSec * 2.6) * 0.58 * cr;
    cutterRefs.head.position.y = 1.64 - 0.06 * Math.abs(Math.sin(timeSec * 5.2)) * cr;
    cutterRefs.glow.position.x = cutterRefs.head.position.x;
    cutterRefs.glowMat.opacity = cr * (0.62 + 0.3 * Math.sin(timeSec * 17));
    const gs = 0.75 + 0.22 * Math.sin(timeSec * 13);
    cutterRefs.glow.scale.set(gs, gs, gs);
    const cBeacon = cutter ? getMachineStatus(s, cutter).status : "off";
    cutterRefs.beaconMat.emissive.setHex(cBeacon === "running" ? 0x29d67a : cBeacon === "off" ? 0xff3b30 : 0xffb020);
    cutterRefs.beaconMat.color.copy(cutterRefs.beaconMat.emissive);
    cutterRefs.beaconMat.emissiveIntensity = cBeacon === "running" ? 1.5 + 0.5 * Math.sin(timeSec * 6) : 1.5;

    asmRefs.run = ease(asmRefs.run, asmRunning ? 1 : 0);
    const ar = asmRefs.run;
    const rest = { sh: 0.25, el: -0.55, wr: 0.85 };
    const animT = timeSec * 2.3;
    asmRefs.shoulder.rotation.y = rest.sh + (Math.sin(animT) * 0.72 - rest.sh) * ar;
    asmRefs.elbow.rotation.y = rest.el + (Math.sin(animT + 0.9) * 0.6 - 0.75 - rest.el) * ar;
    asmRefs.wrist.rotation.x = rest.wr + (0.45 + Math.sin(animT + 1.7) * 0.32 - rest.wr) * ar;
    const aBeacon = assembler ? getMachineStatus(s, assembler).status : "off";
    asmRefs.beaconMat.emissive.setHex(aBeacon === "running" ? 0x29d67a : aBeacon === "off" ? 0xff3b30 : 0xffb020);
    asmRefs.beaconMat.color.copy(asmRefs.beaconMat.emissive);
    asmRefs.beaconMat.emissiveIntensity = aBeacon === "running" ? 1.5 + 0.5 * Math.sin(timeSec * 6 + 1) : 1.5;

    // 컨베이어 부품 이동
    const cvRun = (cutterRunning || asmRunning) ? 1 : 0;
    for (const part of conveyorParts) {
      const t = ((part.userData.offset as number) + timeSec * 0.32) % 1;
      part.position.x = -0.75 + t * 1.5;
      part.visible = cvRun === 1;
    }

    // 모니터·자판기 은은한 발광
    mats.screen.emissiveIntensity = 0.78 + 0.12 * Math.sin(timeSec * 2.1);
    mats.vending.emissiveIntensity = 0.42 + 0.06 * Math.sin(timeSec * 1.3);
  };

  const setCutaway = (on: boolean) => {
    cutawayOn = on;
    for (const obj of cutawayHide) obj.visible = !on;
  };

  return {
    group,
    pickables,
    update,
    setCutaway,
    isCutaway: () => cutawayOn,
    shutterOpenness: () => openness,
  };
}
