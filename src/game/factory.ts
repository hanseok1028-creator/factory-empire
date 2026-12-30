/**
 * 현실형 3D 공장 「한빛정밀 제1공장」 건물 내부 구성
 * - 에폭시 바닥, 안전 보행 통로, 철골 기둥·트러스, 지붕, 작업대,
 *   원자재 입고 존, 생산 라인(CNC 절단기 + 자동 조립기 + 컨베이어), 완제품 출하 존,
 *   사무실(유리 파티션), 직원 휴게실, 대형 셔터 출입문
 * - 각 시설 그룹은 userData.selectableId 를 가지며 레이캐스트 선택 대상이 된다.
 */
import * as THREE from "three";
import { FACTORY_LAYOUT, PLACEABLES, PLACEMENT } from "@/lib/sim/constants";
import { getBuildingBounds, getColumnXs } from "@/lib/sim/layout";
import { getMachineStatus } from "@/lib/sim/selectors";
import type { FactoryEmpireState, MachineState, MachineStatus, PlaceableKind, PlacedObject } from "@/lib/sim/types";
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
  /** Phase 4: 부지 확장(동쪽/북쪽)을 3D 건물 셸에 실시간 반영 */
  setExpansion(east: boolean, north: boolean): boolean;
  getShellSize(): { width: number; depth: number; minX: number; maxX: number; minZ: number; maxZ: number };
  getBuiltCount(): number;
  /** Phase 5: 기계별 상태 비컨 색 (디버그·검증용) */
  getBeacons(): Record<string, string>;
}

/** Phase 5: 상태 비컨 색 — 초록 가동 / 노랑 일시정지·대기 / 빨강 고장 */
function beaconHexFor(status: MachineStatus): number {
  if (status === "broken") return 0xff3b30;
  if (status === "running") return 0x29d67a;
  return 0xffb020;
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
  /** Phase 5: 기계 id → 상태 비컨 재질 (디버그·검증용) */
  const beaconMap = new Map<string, THREE.MeshStandardMaterial>();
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

  /* ─────────────── 건물 셸 (바닥·벽·지붕·철골·조명) — 부지 확장 시 실시간 재구축 ─────────────── */
  const shellRoot = new THREE.Group();
  shellRoot.name = "factory-shell";
  group.add(shellRoot);
  let shellCutaway: THREE.Object3D[] = [];
  let shellEast = false;
  let shellNorth = false;
  let cutawayOn = false;

  const disposeGeometries = (root: THREE.Object3D) => {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
    });
  };

  const rebuildShell = (east: boolean, north: boolean) => {
    for (const child of [...shellRoot.children]) {
      disposeGeometries(child);
      shellRoot.remove(child);
    }
    shellCutaway = [];
    const B = getBuildingBounds({ east, north });
    const W = B.width;
    const D = B.depth;
    const cx = (B.minX + B.maxX) / 2;
    const cz = (B.minZ + B.maxZ) / 2;
    const minX = B.minX;
    const maxX = B.maxX;
    const minZ = B.minZ;
    const maxZ = B.maxZ;

    /* 바닥 */
    addPlane(shellRoot, W + 0.2, D + 0.2, mats.floor, cx, 0.01, cz, { rx: -Math.PI / 2, receive: true });

    // 안전 보행 통로 (녹색 + 노랑 경계) — 기본 위치 고정
    const WK = FACTORY_LAYOUT.walkway;
    addPlane(
      shellRoot,
      WK.horizontal.x2 - WK.horizontal.x1,
      WK.horizontal.z2 - WK.horizontal.z1,
      mats.walkwayH,
      (WK.horizontal.x1 + WK.horizontal.x2) / 2,
      0.02,
      (WK.horizontal.z1 + WK.horizontal.z2) / 2,
      { rx: -Math.PI / 2, receive: true },
    );
    addPlane(
      shellRoot,
      WK.vertical.x2 - WK.vertical.x1,
      WK.vertical.z2 - WK.vertical.z1,
      mats.walkwayV,
      (WK.vertical.x1 + WK.vertical.x2) / 2,
      0.021,
      (WK.vertical.z1 + WK.vertical.z2) / 2,
      { rx: -Math.PI / 2, receive: true },
    );

    // 생산 라인 위험 해칭 구역
    const HZ = FACTORY_LAYOUT.hazardZones.production;
    addPlane(shellRoot, HZ.x2 - HZ.x1, HZ.z2 - HZ.z1, mats.hazardZone, (HZ.x1 + HZ.x2) / 2, 0.018, (HZ.z1 + HZ.z2) / 2, {
      rx: -Math.PI / 2,
      receive: true,
    });

    // 증축 구역 바닥 경계선 (기존 외벽이 있던 자리 — 노란 확장 구분선)
    if (east) {
      addPlane(shellRoot, 0.12, D - 0.7, mats.yellowPaint, 12.0, 0.022, cz, { rx: -Math.PI / 2, receive: true });
    }
    if (north) {
      addPlane(shellRoot, W - 0.7, 0.12, mats.hazardStripe, cx, 0.022, -8.0, { rx: -Math.PI / 2, receive: true });
    }

    /* 벽 */
    wallBox(shellRoot, W + 0.6, 7, 0.3, "+z", mats, cx, 3.5, minZ);
    wallBox(shellRoot, 0.3, 7, D + 0.6, "+x", mats, minX, 3.5, cz);
    wallBox(shellRoot, 0.3, 7, D + 0.6, "-x", mats, maxX, 3.5, cz);

    // 남벽 (셔터 개구부 + 상인방) — 관리 카메라 컷어웨이에서 숨김
    const southWall = new THREE.Group();
    {
      const leftW = 3.5 - (minX - 0.15);
      const rightW = maxX + 0.15 - 8.5;
      const outer = mats.wallOuter;
      const mk = (w: number, h: number, x: number, y: number, innerIdx: number) => {
        const faces: THREE.Material[] = [outer, outer, outer, outer, outer, outer];
        faces[innerIdx] = mats.wallInner;
        addBox(southWall, w, h, 0.3, faces, x, y, maxZ);
      };
      mk(leftW, 7, minX - 0.15 + leftW / 2, 3.5, 5);
      mk(rightW, 7, 8.5 + rightW / 2, 3.5, 5);
      mk(5.0, 2.4, 6.0, 5.8, 5); // 셔터 상인방
      // 외벽 간판 띠 (파사드)
      addBox(southWall, 11.4, 1.5, 0.14, mats.machineBlue, 6.05, 5.62, maxZ + 0.2);
      addSign(southWall, "한빛정밀 제1공장", 10.6, 1.2, 6.05, 5.62, maxZ + 0.285, {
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
    shellRoot.add(southWall);
    shellCutaway.push(southWall);

    // 지붕 그룹 (컷어웨이에서 숨김)
    const roofGroup = new THREE.Group();
    {
      addBox(roofGroup, W + 0.9, 0.22, D + 0.9, mats.roof, cx, 7.42, cz);
      addBox(roofGroup, W + 0.9, 0.35, 0.18, mats.roof, cx, 7.68, minZ - 0.36);
      addBox(roofGroup, W + 0.9, 0.35, 0.18, mats.roof, cx, 7.68, maxZ + 0.36);
      addBox(roofGroup, 0.18, 0.35, D + 0.9, mats.roof, minX - 0.36, 7.68, cz);
      addBox(roofGroup, 0.18, 0.35, D + 0.9, mats.roof, maxX + 0.36, 7.68, cz);
      // 옥상 실외기 (증축 시 추가)
      const acUnits: [number, number][] = [
        [-6.0, -3.2],
        [5.2, 2.4],
      ];
      if (east) acUnits.push([16.0, -3.0], [16.0, 4.2]);
      if (north) acUnits.push([-6.0, -11.5], [4.0, -11.5]);
      for (const [ax, az] of acUnits) {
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
      const skyXs = [-4.2, 4.4];
      if (east) skyXs.push(15.5);
      const skyLen = Math.max(6, D - 4.5);
      for (const sx of skyXs) {
        addPlane(roofGroup, 2.2, skyLen, skyMat, sx, 7.27, cz, { rx: Math.PI / 2, receive: false });
      }
    }
    shellRoot.add(roofGroup);
    shellCutaway.push(roofGroup);

    // 철골 트러스 · 퍼린 (컷어웨이에서 숨김)
    const trussGroup = new THREE.Group();
    {
      const trussXs = [-9, -3, 3, 9];
      if (east) trussXs.push(15);
      const span = D - 0.3;
      for (const tx of trussXs) {
        addBox(trussGroup, 0.16, 0.16, span, mats.truss, tx, 6.15, cz);
        addBox(trussGroup, 0.16, 0.16, span, mats.truss, tx, 6.92, cz);
        const nDiag = Math.max(4, Math.round(span / 2.6));
        for (let i = 0; i < nDiag; i++) {
          const tz = minZ + 1.5 + (i * (span - 1.2)) / Math.max(1, nDiag - 1);
          addBox(trussGroup, 0.08, 0.08, 1.7, mats.truss, tx, 6.53, tz, { rx: i % 2 === 0 ? 0.47 : -0.47 });
        }
        addBox(trussGroup, 0.1, 0.82, 0.1, mats.truss, tx, 6.53, minZ + 0.2);
        addBox(trussGroup, 0.1, 0.82, 0.1, mats.truss, tx, 6.53, maxZ - 0.2);
      }
      const purlinZs: number[] = [];
      for (let pz = minZ + 2; pz <= maxZ - 2 + 1e-6; pz += 3) purlinZs.push(pz);
      for (const pz of purlinZs) {
        addBox(trussGroup, W + 0.2, 0.1, 0.1, mats.truss, cx, 7.07, pz);
      }
    }
    shellRoot.add(trussGroup);
    shellCutaway.push(trussGroup);

    // 천장 조명 (컷어웨이에서 숨김)
    const ceilingGroup = new THREE.Group();
    {
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 1.9,
        roughness: 0.4,
      });
      const lightXs = [-7, 0, 6.5];
      const lightZs = [-3.5, 2.5];
      if (east) lightXs.push(13.0, 17.5);
      if (north) lightZs.push(-11.0);
      for (const lx of lightXs) {
        for (const lz of lightZs) {
          addBox(ceilingGroup, 2.4, 0.07, 0.26, mats.darkMetal, lx, 5.74, lz, { cast: false });
          addBox(ceilingGroup, 2.2, 0.04, 0.16, tubeMat, lx, 5.68, lz, { cast: false, receive: false });
          addBox(ceilingGroup, 0.04, 0.5, 0.04, mats.darkMetal, lx - 0.9, 6.0, lz, { cast: false });
          addBox(ceilingGroup, 0.04, 0.5, 0.04, mats.darkMetal, lx + 0.9, 6.0, lz, { cast: false });
        }
      }
    }
    shellRoot.add(ceilingGroup);
    shellCutaway.push(ceilingGroup);

    // 철골 기둥 (항상 표시) — 확장 시 외벽 라인·증축 구역에 추가
    for (const tx of getColumnXs({ east, north })) {
      for (const cz2 of [minZ + 0.28, maxZ - 0.28]) {
        addBox(shellRoot, 0.36, 7.0, 0.36, mats.column, tx, 3.5, cz2);
        addBox(shellRoot, 0.54, 0.16, 0.54, mats.darkMetal, tx, 0.08, cz2);
      }
    }

    // 북벽 안전 배너 (확장 시 북벽을 따라 이동)
    addSign(shellRoot, "안전제일 · 품질 우선 · 납기 준수", 4.6, 0.92, -5.3, 4.55, minZ + 0.18, {
      w: 1280,
      h: 240,
      bg: "#e9b422",
      bg2: "#f6c939",
      fg: "#15202b",
      accent: "#15202b",
      fontSize: 88,
    });

    // 컷어웨이 상태 즉시 반영
    for (const o of [...cutawayHide, ...shellCutaway]) o.visible = !cutawayOn;
  };

  rebuildShell(false, false);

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
    beaconMap.set("cutter-1", beaconMat);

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
    beaconMap.set("assembler-1", beaconMat);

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

  /* ─────────────── Phase 4: 설치물(시설·기계) 3D 모델 동기화 ─────────────── */
  const builtRoot = new THREE.Group();
  builtRoot.name = "built-structures";
  group.add(builtRoot);
  interface BuiltModelRefs {
    group: THREE.Group;
    beacon?: THREE.MeshStandardMaterial;
    kind: PlaceableKind;
    machineId?: string;
    /** Phase 5: 가동 애니메이션 파트 */
    animPart?: THREE.Object3D;
    animType?: "headX" | "ramY" | "armY" | "packX";
    animBase?: { x: number; y: number; z: number };
    animAmp?: number;
    run: number;
  }
  const builtModels = new Map<string, BuiltModelRefs>();
  const builtSigRef = { sig: "" };

  function makeBeacon(parent: THREE.Object3D, x: number, y: number, z: number): THREE.MeshStandardMaterial {
    addCyl(parent, 0.025, 0.025, 0.24, 8, mats.darkMetal, x, y - 0.2, z);
    const bm = new THREE.MeshStandardMaterial({ color: 0x29d67a, emissive: 0x29d67a, emissiveIntensity: 1.5, roughness: 0.3 });
    addCyl(parent, 0.08, 0.09, 0.18, 12, bm, x, y, z, { cast: false });
    return bm;
  }

  function makeMachineModel(kind: PlaceableKind, w: number, d: number, h: number): THREE.Group {
    const g = new THREE.Group();
    addBox(g, w, 0.2, d, mats.hazardStripe, 0, 0.1, 0);
    addBox(g, w - 0.1, 0.1, d - 0.1, mats.darkMetal, 0, 0.25, 0);
    if (kind === "cutter" || kind === "cnc") {
      addBox(g, w - 0.1, 1.5, 0.55, kind === "cnc" ? mats.machineWhite : mats.machineBlue, 0, 1.05, -d / 2 + 0.3);
      addBox(g, 0.55, 2.1, d - 0.5, mats.machinePanel, -w / 2 + 0.3, 1.4, -0.15);
      addBox(g, 0.55, 2.1, d - 0.5, mats.machinePanel, w / 2 - 0.3, 1.4, -0.15);
      addBox(g, w, 0.38, d - 0.55, mats.machineWhite, 0, 2.45, -0.1);
      addBox(g, w + 0.04, 0.1, d - 0.5, kind === "cnc" ? mats.machineBlue : mats.machineOrange, 0, 2.26, -0.1);
      addBox(g, 1.2, 0.7, d - 0.75, mats.darkMetal, 0, 0.62, 0.15);
      addBox(g, 1.0, 0.03, d - 0.95, mats.steel, 0, 0.99, 0.15, { cast: false });
      // Phase 5: 가동 애니메이션 — CNC 헤드 좌우 왕복
      const head = new THREE.Group();
      head.name = "anim-head";
      head.position.set(0, 1.75, 0.15);
      addBox(head, 0.32, 0.34, 0.32, mats.machineOrange, 0, 0, 0);
      addCyl(head, 0.03, 0.05, 0.3, 8, mats.darkMetal, 0, -0.3, 0);
      g.add(head);
      if (kind === "cnc") {
        addPlane(g, 0.7, 0.4, mats.screen, 0, 1.55, -d / 2 + 0.58, { receive: false });
      }
    } else if (kind === "press") {
      addBox(g, 0.5, h - 0.3, d - 0.4, mats.machineBlue, -w / 2 + 0.3, (h - 0.3) / 2 + 0.2, -0.05);
      addBox(g, 0.5, h - 0.3, d - 0.4, mats.machineBlue, w / 2 - 0.3, (h - 0.3) / 2 + 0.2, -0.05);
      addBox(g, w - 0.15, 0.55, d - 0.3, mats.machineWhite, 0, h - 0.35, -0.05);
      addBox(g, w - 0.3, 0.16, d - 0.5, mats.machineOrange, 0, 1.35, 0);
      addBox(g, 0.8, 0.5, 0.8, mats.darkMetal, 0, 0.6, 0.1);
      // Phase 5: 가동 애니메이션 — 프레스 램 상하
      const ram = new THREE.Group();
      ram.name = "anim-ram";
      ram.position.set(0, 1.15, 0.1);
      addBox(ram, 0.5, 0.5, 0.6, mats.steel, 0, 0, 0);
      g.add(ram);
    } else {
      // assembler
      addBox(g, w - 0.1, 1.12, 1.1, mats.machineWhite, 0, 0.88, -0.32);
      addBox(g, w - 0.06, 0.18, 1.14, mats.machineOrange, 0, 1.38, -0.32);
      addBox(g, w - 0.1, 1.35, 0.24, mats.machineBlue, 0, 2.02, -0.82);
      addBox(g, 0.75, 0.42, 0.9, mats.darkMetal, -1.05, 0.48, 0.38);
      addBox(g, 0.75, 0.42, 0.9, mats.darkMetal, 1.05, 0.48, 0.38);
      addCyl(g, 0.24, 0.28, 0.36, 16, mats.darkMetal, 0, 0.45, 0.36);
      // Phase 5: 가동 애니메이션 — 로봇 암 회전
      const arm = new THREE.Group();
      arm.name = "anim-arm";
      arm.position.set(0, 1.6, -0.28);
      addBox(arm, 0.16, 0.14, 0.86, mats.machineWhite, 0, 0.18, 0.42);
      addBox(arm, 0.13, 0.12, 0.62, mats.machineWhite, 0, 0.12, 0.95);
      addBox(arm, 0.2, 0.08, 0.16, mats.machineOrange, 0, -0.05, 1.28);
      addCyl(arm, 0.16, 0.2, 0.34, 16, mats.machineOrange, 0, -0.2, 0);
      g.add(arm);
    }
    makeBeacon(g, -w / 2 + 0.5, h - 0.05, -d / 2 + 0.35);
    return g;
  }

  function makePackagerModel(): THREE.Group {
    const g = new THREE.Group();
    addBox(g, 2.4, 0.2, 1.8, mats.hazardStripe, 0, 0.1, 0);
    addBox(g, 2.2, 1.2, 1.4, mats.machineWhite, 0, 0.85, -0.1);
    addBox(g, 2.26, 0.16, 1.46, mats.machineBlue, 0, 1.52, -0.1);
    // Phase 5: 가동 애니메이션 — 포장 헤드 왕복
    const packHead = new THREE.Group();
    packHead.name = "anim-pack";
    packHead.position.set(0, 1.72, 0.05);
    addBox(packHead, 1.1, 0.16, 1.0, mats.darkMetal, 0, 0, 0);
    addBox(packHead, 0.42, 0.22, 0.36, mats.productBox, 0, -0.19, 0);
    g.add(packHead);
    addBox(g, 0.8, 0.3, 0.6, mats.productBox, 0.65, 0.86, 0.62);
    addBox(g, 0.7, 0.3, 0.5, mats.cardboard, -0.65, 0.86, 0.62);
    addPlane(g, 0.55, 0.34, mats.screen, 0, 1.12, 0.612, { receive: false });
    makeBeacon(g, 0.9, 1.82, -0.7);
    return g;
  }

  function makeRackModel(): THREE.Group {
    const g = new THREE.Group();
    for (const [px, pz] of [
      [-1.15, -0.4],
      [1.15, -0.4],
      [-1.15, 0.4],
      [1.15, 0.4],
    ] as const) {
      addBox(g, 0.08, 2.05, 0.08, mats.machineOrange, px, 1.02, pz);
    }
    for (const sy of [0.36, 1.06, 1.76]) {
      addBox(g, 2.4, 0.06, 0.9, mats.steel, 0, sy, 0);
    }
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.9, 0.05, 0.66, mats.steel, -0.65, 0.43, 0, { cast: false });
      addBox(g, 0.72, 0.46, 0.6, mats.cardboard, -0.65, 0.78, 0);
      addBox(g, 0.72, 0.46, 0.6, mats.cardboard, 0.55, 1.36, 0);
    }
    addBox(g, 0.66, 0.46, 0.58, mats.cardboard, 0.35, 1.0, 0.02, { cast: false });
    return g;
  }

  function makeBenchModel(): THREE.Group {
    const g = new THREE.Group();
    addBox(g, 2.4, 0.08, 0.85, mats.wood, 0, 0.9, 0);
    for (const [lx, lz] of [
      [-1.14, -0.35],
      [1.14, -0.35],
      [-1.14, 0.35],
      [1.14, 0.35],
    ] as const) {
      addBox(g, 0.07, 0.86, 0.07, mats.steel, lx, 0.43, lz);
    }
    addBox(g, 2.3, 0.04, 0.7, mats.steel, 0, 0.3, 0);
    addBox(g, 0.22, 0.12, 0.26, mats.darkMetal, -0.9, 1.0, 0.1);
    addBox(g, 0.5, 0.28, 0.26, mats.redPaint, 0.75, 1.08, 0.05);
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.3, 0.2, 0.34, mats.machineBlue, -0.35 + i * 0.36, 1.04, -0.16);
    }
    return g;
  }

  function makeVendingModel(): THREE.Group {
    const g = new THREE.Group();
    addBox(g, 0.95, 1.9, 0.7, mats.darkMetal, 0, 0.95, 0);
    addPlane(g, 0.82, 1.5, mats.vending, 0, 1.05, 0.352, { receive: false });
    addBox(g, 0.7, 0.18, 0.05, mats.darkMetal, 0, 0.24, 0.36);
    return g;
  }

  const builtModelBuilders: Record<PlaceableKind, () => THREE.Group> = {
    cutter: () => makeMachineModel("cutter", 3.0, 2.0, 2.75),
    press: () => makeMachineModel("press", 2.2, 2.0, 2.9),
    cnc: () => makeMachineModel("cnc", 2.6, 2.2, 2.8),
    assembler: () => makeMachineModel("assembler", 3.0, 2.0, 2.85),
    packager: () => makePackagerModel(),
    rack: () => makeRackModel(),
    workbench: () => makeBenchModel(),
    vending: () => makeVendingModel(),
  };

  const findBeaconMat = (root: THREE.Object3D): THREE.MeshStandardMaterial | undefined => {
    let found: THREE.MeshStandardMaterial | undefined;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (found || !mesh.isMesh) return;
      const mm = mesh.material as THREE.MeshStandardMaterial;
      if (!mm || !mm.emissive) return;
      const hex = mm.emissive.getHex();
      if (hex === 0x29d67a) found = mm;
    });
    return found;
  };

  const syncBuilt = (s: FactoryEmpireState) => {
    const sig = s.built.map((b) => `${b.id}:${b.kind}@${b.x},${b.z}:${b.rot}`).join("|");
    if (sig === builtSigRef.sig) return;
    builtSigRef.sig = sig;
    const wanted = new Map(s.built.map((b) => [b.id, b]));
    for (const [id, m] of [...builtModels.entries()]) {
      if (wanted.has(id)) continue;
      builtRoot.remove(m.group);
      disposeGeometries(m.group);
      const idx = pickables.indexOf(m.group);
      if (idx >= 0) pickables.splice(idx, 1);
      if (m.machineId) beaconMap.delete(m.machineId);
      builtModels.delete(id);
    }
    for (const b of s.built) {
      if (builtModels.has(b.id)) continue;
      const builder = builtModelBuilders[b.kind];
      if (!builder) continue;
      const g = builder();
      g.position.set(b.x, 0, b.z);
      g.rotation.y = (b.rot * Math.PI) / 2;
      g.userData.selectableId = b.id;
      builtRoot.add(g);
      pickables.push(g);
      const beacon = findBeaconMat(g);
      if (beacon && b.machineId) beaconMap.set(b.machineId, beacon);
      // Phase 5: 가동 애니메이션 파트 연결
      let animPart: THREE.Object3D | undefined;
      let animType: BuiltModelRefs["animType"];
      let animAmp = 0.3;
      if (b.kind === "cutter" || b.kind === "cnc") {
        animPart = g.getObjectByName("anim-head");
        animType = "headX";
        animAmp = b.kind === "cutter" ? 0.45 : 0.35;
      } else if (b.kind === "press") {
        animPart = g.getObjectByName("anim-ram");
        animType = "ramY";
        animAmp = 0.24;
      } else if (b.kind === "assembler") {
        animPart = g.getObjectByName("anim-arm");
        animType = "armY";
        animAmp = 0.62;
      } else if (b.kind === "packager") {
        animPart = g.getObjectByName("anim-pack");
        animType = "packX";
        animAmp = 0.26;
      }
      builtModels.set(b.id, {
        group: g,
        beacon,
        kind: b.kind,
        machineId: b.machineId,
        animPart,
        animType,
        animBase: animPart ? { x: animPart.position.x, y: animPart.position.y, z: animPart.position.z } : undefined,
        animAmp,
        run: 0,
      });
    }
  };


  /* ─────────────── 동적 업데이트 ─────────────── */
  let openness = 0;

  const update = (s: FactoryEmpireState, dt: number, timeSec: number) => {
    syncBuilt(s);
    // Phase 5: 설치한 기계 비컨 상태 표시 (초록 가동 / 노랑 일시정지·대기 / 빨강 고장) + 가동 애니메이션
    for (const b of s.built) {
      const mm = builtModels.get(b.id);
      if (!mm) continue;
      let status: MachineStatus = b.enabled ? "running" : "off";
      if (b.machineId) {
        const ms = s.machines.find((x) => x.id === b.machineId);
        if (ms) status = getMachineStatus(s, ms).status;
      }
      if (mm.beacon) {
        const hex = beaconHexFor(status);
        mm.beacon.emissive.setHex(hex);
        mm.beacon.color.copy(mm.beacon.emissive);
        mm.beacon.emissiveIntensity =
          status === "broken"
            ? 1.3 + 0.9 * Math.abs(Math.sin(timeSec * 6.5))
            : status === "running"
              ? 1.5 + 0.5 * Math.sin(timeSec * 6)
              : 1.5;
      }
      if (mm.animPart && mm.animType && mm.animBase) {
        const target = status === "running" ? 1 : 0;
        mm.run += (target - mm.run) * Math.min(1, dt * 5);
        const r = mm.run;
        const base = mm.animBase;
        const amp = mm.animAmp ?? 0.3;
        if (r > 0.01) {
          if (mm.animType === "headX") mm.animPart.position.x = base.x + Math.sin(timeSec * 3.2) * amp * r;
          else if (mm.animType === "ramY") mm.animPart.position.y = base.y - (0.55 + 0.45 * Math.sin(timeSec * 4.4)) * amp * r;
          else if (mm.animType === "armY") mm.animPart.rotation.y = Math.sin(timeSec * 2.4) * amp * r;
          else if (mm.animType === "packX") mm.animPart.position.x = base.x + Math.sin(timeSec * 2.6) * amp * r;
        } else {
          mm.animPart.position.set(base.x, base.y, base.z);
          mm.animPart.rotation.y = 0;
        }
      }
    }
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
    cutterRefs.beaconMat.emissive.setHex(beaconHexFor(cBeacon));
    cutterRefs.beaconMat.color.copy(cutterRefs.beaconMat.emissive);
    cutterRefs.beaconMat.emissiveIntensity =
      cBeacon === "broken" ? 1.3 + 0.9 * Math.abs(Math.sin(timeSec * 6.5)) : cBeacon === "running" ? 1.5 + 0.5 * Math.sin(timeSec * 6) : 1.5;

    asmRefs.run = ease(asmRefs.run, asmRunning ? 1 : 0);
    const ar = asmRefs.run;
    const rest = { sh: 0.25, el: -0.55, wr: 0.85 };
    const animT = timeSec * 2.3;
    asmRefs.shoulder.rotation.y = rest.sh + (Math.sin(animT) * 0.72 - rest.sh) * ar;
    asmRefs.elbow.rotation.y = rest.el + (Math.sin(animT + 0.9) * 0.6 - 0.75 - rest.el) * ar;
    asmRefs.wrist.rotation.x = rest.wr + (0.45 + Math.sin(animT + 1.7) * 0.32 - rest.wr) * ar;
    const aBeacon = assembler ? getMachineStatus(s, assembler).status : "off";
    asmRefs.beaconMat.emissive.setHex(beaconHexFor(aBeacon));
    asmRefs.beaconMat.color.copy(asmRefs.beaconMat.emissive);
    asmRefs.beaconMat.emissiveIntensity =
      aBeacon === "broken" ? 1.3 + 0.9 * Math.abs(Math.sin(timeSec * 6.5 + 1)) : aBeacon === "running" ? 1.5 + 0.5 * Math.sin(timeSec * 6 + 1) : 1.5;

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
    for (const obj of shellCutaway) obj.visible = !on;
  };

  const setExpansion = (east: boolean, north: boolean): boolean => {
    if (east === shellEast && north === shellNorth) return false;
    shellEast = east;
    shellNorth = north;
    rebuildShell(east, north);
    return true;
  };

  return {
    group,
    pickables,
    update,
    setCutaway,
    isCutaway: () => cutawayOn,
    shutterOpenness: () => openness,
    setExpansion,
    getShellSize: () => {
      const b = getBuildingBounds({ east: shellEast, north: shellNorth });
      return { width: b.width, depth: b.depth, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
    },
    getBuiltCount: () => builtModels.size,
    getBeacons: () => {
      const out: Record<string, string> = {};
      for (const [id, mat] of beaconMap.entries()) {
        out[id] = `#${mat.emissive.getHex().toString(16).padStart(6, "0")}`;
      }
      return out;
    },
  };
}
