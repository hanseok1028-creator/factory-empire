/**
 * 공장 외부 환경: 아스팔트 도로·트럭 상하차 도크·주차장(차량 2대)·담장·정문·가로등·
 * 잔디·원경 구릉·수목·원경 건물·하늘 돔(낮/노을/밤)과 별.
 */
import * as THREE from "three";
import { FACTORY_LAYOUT, PLACEMENT } from "@/lib/sim/constants";
import { getBuildingBounds } from "@/lib/sim/layout";
import type { DaylightState } from "@/lib/sim/daylight";
import type { Mats } from "./materials";
import { createSignTexture, dashedLineTexture, lightPoolTexture } from "./textures";

export interface TreeDebugInfo {
  x: number;
  z: number;
  s: number;
  /** 수관(잎) 반경 + 여유 (미터) */
  r: number;
  /** 증축으로 위치가 이동되었는지 */
  moved: boolean;
}

export interface ExteriorBuild {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  update(daylight: DaylightState, timeSec: number): void;
  /** Phase 5: 건물 확장 경계를 기준으로 외부 나무를 재배치(건물 안으로 들어오는 나무를 바깥으로 이동) */
  setExpansion(east: boolean, north: boolean): void;
  getTrees(): TreeDebugInfo[];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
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
  ry = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function instanced(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: { x: number; y: number; z: number; ry?: number; s?: number }[],
  cast = true,
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(0, it.ry ?? 0, 0);
    q.setFromEuler(e);
    const s = it.s ?? 1;
    scl.set(s, s, s);
    pos.set(it.x, it.y, it.z);
    m4.compose(pos, q, scl);
    im.setMatrixAt(i, m4);
  });
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = cast;
  im.receiveShadow = true;
  parent.add(im);
  return im;
}

function signMat(tex: THREE.Texture, emissive = 0.35): THREE.MeshStandardMaterial {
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

/* ────────────────────────── 하늘 ────────────────────────── */

function buildSky(): { dome: THREE.Mesh; mat: THREE.ShaderMaterial; stars: THREE.Points } {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x2a6fd6) },
      uHorizonColor: { value: new THREE.Color(0xa9d3f5) },
      uBottomColor: { value: new THREE.Color(0x86a86e) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5) },
      uSunColor: { value: new THREE.Color(0xfff3dc) },
      uSunGlow: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.6, h));
        col = mix(uBottomColor, col, smoothstep(-0.2, 0.02, h));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(s, 700.0) * 3.2 + pow(s, 28.0) * 0.32) * uSunGlow;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(330, 32, 16), mat);
  dome.frustumCulled = false;

  // 별 (밤에만 보임)
  const count = 420;
  const r = rng(777);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = r() * Math.PI * 2;
    const phi = Math.acos(0.08 + r() * 0.92); // 위쪽 반구
    const rad = 310;
    pos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = rad * Math.cos(phi);
    pos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const starsMat = new THREE.PointsMaterial({
    color: 0xdde8ff,
    size: 1.7,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starsGeo, starsMat);
  stars.frustumCulled = false;
  stars.visible = false;

  return { dome, mat, stars };
}

/* ────────────────────────── 차량 ────────────────────────── */

function buildCar(color: number, mats: Mats): THREE.Group {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.65 });
  addBox(car, 1.8, 0.5, 4.4, paint, 0, 0.62, 0);
  addBox(car, 1.62, 0.5, 2.3, paint, 0, 1.1, -0.1);
  // 창문
  addBox(car, 1.46, 0.34, 0.04, mats.glassDark, 0, 1.12, 1.04);
  addBox(car, 1.46, 0.34, 0.04, mats.glassDark, 0, 1.12, -1.26);
  addBox(car, 0.03, 0.34, 1.9, mats.glassDark, 0.82, 1.12, -0.1);
  addBox(car, 0.03, 0.34, 1.9, mats.glassDark, -0.82, 1.12, -0.1);
  // 바퀴
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16);
  for (const [wx, wz] of [
    [0.82, 1.42],
    [-0.82, 1.42],
    [0.82, -1.42],
    [-0.82, -1.42],
  ] as const) {
    const w = new THREE.Mesh(wheelGeo, mats.rubber);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.33, wz);
    w.castShadow = true;
    car.add(w);
  }
  // 전조등 · 후미등
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 0.4, roughness: 0.3 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xc81f28, emissive: 0xa0141c, emissiveIntensity: 0.4, roughness: 0.3 });
  addBox(car, 0.34, 0.14, 0.05, head, 0.6, 0.72, 2.2);
  addBox(car, 0.34, 0.14, 0.05, head, -0.6, 0.72, 2.2);
  addBox(car, 0.34, 0.12, 0.05, tail, 0.6, 0.74, -2.2);
  addBox(car, 0.34, 0.12, 0.05, tail, -0.6, 0.74, -2.2);
  return car;
}

function buildTruck(mats: Mats): THREE.Group {
  const truck = new THREE.Group();
  const T = PLACEMENT.truck;
  truck.position.set(T.x, 0, T.z);

  const sideTex = createSignTexture("한빛정밀 물류", {
    w: 1024,
    h: 256,
    bg: "#eef2f5",
    bg2: "#ffffff",
    fg: "#16407c",
    accent: "#1f5fa8",
    sub: "HB-100 정밀 브래킷 전용 운송 차량",
    subColor: "#d96a10",
    fontSize: 104,
  });
  const rearTex = createSignTexture("적재구 · 출하 전용", {
    w: 512,
    h: 512,
    bg: "#aeb7bf",
    bg2: "#c9d1d7",
    fg: "#22303f",
    accent: "#1d2126",
    fontSize: 56,
  });
  const sideMat = signMat(sideTex, 0.12);
  const rearMat = signMat(rearTex, 0.1);
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeef2f5, roughness: 0.55, metalness: 0.25 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.4, metalness: 0.45 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.7, metalness: 0.4 });

  // 화물함: +x, -x, +y, -y, +z, -z
  const cargoMats: THREE.Material[] = [sideMat, sideMat, whiteMat, bottomMat, whiteMat, rearMat];
  addBox(truck, 2.5, 2.55, 5.6, cargoMats, 0, 2.125, -1.1);
  // 화물함 하부 프레임
  addBox(truck, 2.2, 0.35, 7.5, bottomMat, 0, 0.72, -0.1);
  // 운전석 (남쪽 = +z)
  addBox(truck, 2.35, 2.0, 2.15, blueMat, 0, 1.95, 2.85);
  addBox(truck, 2.05, 0.72, 0.05, mats.glassDark, 0, 2.38, 3.95);
  addBox(truck, 0.04, 0.68, 0.95, mats.glassDark, 1.18, 2.38, 3.1);
  addBox(truck, 0.04, 0.68, 0.95, mats.glassDark, -1.18, 2.38, 3.1);
  addBox(truck, 1.55, 0.34, 0.06, bottomMat, 0, 1.38, 3.95);
  addBox(truck, 2.42, 0.28, 0.22, bottomMat, 0, 0.72, 3.96);
  // 차체 하부 사이드 가드
  addBox(truck, 0.06, 0.4, 3.6, mats.steel, 1.22, 0.78, 0.3);
  addBox(truck, 0.06, 0.4, 3.6, mats.steel, -1.22, 0.78, 0.3);
  // 바퀴 6개
  const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.34, 18);
  for (const [wx, wz] of [
    [1.05, 3.0],
    [-1.05, 3.0],
    [1.05, -1.1],
    [-1.05, -1.1],
    [1.05, -2.35],
    [-1.05, -2.35],
  ] as const) {
    const w = new THREE.Mesh(wheelGeo, mats.rubber);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.5, wz);
    w.castShadow = true;
    truck.add(w);
  }
  // 후미 범퍼 (위험 줄무늬)
  addBox(truck, 2.5, 0.16, 0.12, mats.hazardStripe, 0, 0.62, -3.94);

  // 전조등 (작은 발광)
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 0.5, roughness: 0.3 });
  addBox(truck, 0.4, 0.18, 0.05, head, 0.82, 1.05, 3.96);
  addBox(truck, 0.4, 0.18, 0.05, head, -0.82, 1.05, 3.96);
  return truck;
}

/* ────────────────────────── 외부 구성 ────────────────────────── */

export function buildExterior(mats: Mats): ExteriorBuild {
  const group = new THREE.Group();
  group.name = "exterior";
  const pickables: THREE.Object3D[] = [];

  const L = FACTORY_LAYOUT;
  const A = L.apron;

  // 잔디 대지
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), mats.grass);
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  group.add(grass);

  // 야드 콘크리트 아스팔트 포장
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(A.maxX - A.minX, 19.0 - A.minZ), mats.apron);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set((A.minX + A.maxX) / 2, 0.004, (A.minZ + 19.0) / 2);
  apron.receiveShadow = true;
  group.add(apron);

  // 도로
  const roadCenterZ = (19.0 + 26.8) / 2;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(200, 7.8), mats.asphalt);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.008, roadCenterZ);
  road.receiveShadow = true;
  group.add(road);

  // 도로 표지: 중앙 점선 · 가장자리 실선 · 횡단보도
  const dashedMat = new THREE.MeshStandardMaterial({ map: dashedLineTexture(), roughness: 0.8, metalness: 0.0 });
  dashedMat.map = dashedLineTexture().clone();
  dashedMat.map.repeat.set(28, 1);
  dashedMat.map.needsUpdate = true;
  const dashed = new THREE.Mesh(new THREE.PlaneGeometry(160, 0.2), dashedMat);
  dashed.rotation.x = -Math.PI / 2;
  dashed.position.set(0, 0.02, roadCenterZ);
  group.add(dashed);

  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e6d8, roughness: 0.8 });
  for (const lz of [19.55, 26.3]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(160, 0.14), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.02, lz);
    group.add(line);
  }
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 5.4), lineMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(-1.3 + i * 0.84, 0.021, roadCenterZ);
    group.add(stripe);
  }

  /* ─────────────── 주차장 ─────────────── */
  const parkingRoot = new THREE.Group();
  {
    const P = L.parking;
    const pw = P.maxX - P.minX;
    const pd = P.maxZ - P.minZ;
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), mats.asphaltParking);
    lot.rotation.x = -Math.PI / 2;
    lot.position.set((P.minX + P.maxX) / 2, 0.014, (P.minZ + P.maxZ) / 2);
    lot.receiveShadow = true;
    parkingRoot.add(lot);

    // 백색 구획선 (5개 세로선 + 1개 가로선)
    for (let i = 0; i <= 4; i++) {
      const lx = P.minX + (pw * i) / 4;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 5.1), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(lx, 0.022, 14.85);
      parkingRoot.add(line);
    }
    const topLine = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.12), lineMat);
    topLine.rotation.x = -Math.PI / 2;
    topLine.position.set((P.minX + P.maxX) / 2, 0.022, 12.3);
    parkingRoot.add(topLine);

    // 승용차 2대 (bay 1 · bay 3)
    for (const c of PLACEMENT.cars) {
      const car = buildCar(c.color, mats);
      car.position.set(c.x, 0, c.z);
      car.rotation.y = Math.PI; // 앞쪽이 북(건물)을 향하도록
      parkingRoot.add(car);
    }

    // 주차장 표지판 (P 주차장)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 10), mats.steel);
    pole.position.set(-4.25, 1.25, 11.0);
    pole.castShadow = true;
    parkingRoot.add(pole);
    const pTex = createSignTexture("P 주차장", {
      w: 384,
      h: 384,
      bg: "#1f5fa8",
      bg2: "#2a72c4",
      fg: "#ffffff",
      accent: "#ffffff",
      fontSize: 104,
    });
    const pSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), signMat(pTex, 0.4));
    pSign.position.set(-4.25, 2.35, 11.06);
    parkingRoot.add(pSign);
  }
  group.add(parkingRoot);
  parkingRoot.userData.selectableId = "zone-parking";
  pickables.push(parkingRoot);

  /* ─────────────── 상하차 도크 + 5톤 트럭 ─────────────── */
  const dockRoot = new THREE.Group();
  {
    // 도크 구역 해칭
    const hatch = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 7.6), mats.hazardZone);
    hatch.rotation.x = -Math.PI / 2;
    hatch.position.set(6.4, 0.017, 12.0);
    hatch.receiveShadow = true;
    dockRoot.add(hatch);

    const truck = buildTruck(mats);
    dockRoot.add(truck);

    // 휠 스토퍼 (트럭 바퀴 앞)
    for (const sx of [5.6, 7.8]) {
      addBox(dockRoot, 1.0, 0.14, 0.22, mats.yellowPaint, sx, 0.07, 13.72);
    }
    // 방호 볼라드 2개
    for (const [bx, bz] of [
      [3.1, 9.2],
      [9.85, 9.2],
    ] as const) {
      const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 12), mats.yellowPaint);
      bol.position.set(bx, 0.475, bz);
      bol.castShadow = true;
      dockRoot.add(bol);
    }
    // 도크 표지판 (동쪽 기둥 + 간판)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 10), mats.steel);
    pole.position.set(10.2, 1.35, 11.6);
    pole.castShadow = true;
    dockRoot.add(pole);
    const dTex = createSignTexture("트럭 상하차 도크", {
      w: 768,
      h: 192,
      bg: "#16222f",
      bg2: "#20344a",
      fg: "#ffffff",
      accent: "#f2bf2c",
      leftBar: true,
      fontSize: 76,
    });
    const dSign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), signMat(dTex, 0.42));
    dSign.position.set(10.2, 2.45, 11.6);
    dSign.rotation.y = -Math.PI / 2;
    dockRoot.add(dSign);
  }
  group.add(dockRoot);
  dockRoot.userData.selectableId = "zone-dock";
  pickables.push(dockRoot);

  /* ─────────────── 담장 · 정문 ─────────────── */
  {
    const F = L.fence;
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x5d6b70, roughness: 0.55, metalness: 0.5 });
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x2f3a42, roughness: 0.5, metalness: 0.55 });
    const segments: { x1: number; z1: number; x2: number; z2: number }[] = [
      { x1: F.xLeft, z1: F.z, x2: F.gateX1, z2: F.z },
      { x1: F.gateX2, z1: F.z, x2: F.xRight, z2: F.z },
      { x1: F.xLeft, z1: 8.0, x2: F.xLeft, z2: F.z },
      { x1: F.xRight, z1: 8.0, x2: F.xRight, z2: F.z },
      { x1: F.xLeft, z1: 7.95, x2: -12.0, z2: 7.95 },
      { x1: 12.0, z1: 7.95, x2: F.xRight, z2: 7.95 },
    ];
    const postItems: { x: number; y: number; z: number; ry?: number }[] = [];
    for (const sg of segments) {
      const horizontal = Math.abs(sg.x2 - sg.x1) > Math.abs(sg.z2 - sg.z1);
      const len = horizontal ? Math.abs(sg.x2 - sg.x1) : Math.abs(sg.z2 - sg.z1);
      const n = Math.max(1, Math.round(len / 2.4));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        postItems.push({
          x: sg.x1 + (sg.x2 - sg.x1) * t,
          y: 0.85,
          z: sg.z1 + (sg.z2 - sg.z1) * t,
        });
      }
    }
    instanced(group, new THREE.BoxGeometry(0.1, 1.7, 0.1), fenceMat, postItems);
    for (const sg of segments) {
      const horizontal = Math.abs(sg.x2 - sg.x1) > Math.abs(sg.z2 - sg.z1);
      const len = horizontal ? Math.abs(sg.x2 - sg.x1) : Math.abs(sg.z2 - sg.z1);
      const cx = (sg.x1 + sg.x2) / 2;
      const cz = (sg.z1 + sg.z2) / 2;
      for (const ry of [0.42, 0.95, 1.48]) {
        addBox(group, horizontal ? len : 0.05, 0.07, horizontal ? 0.05 : len, fenceMat, cx, ry, cz);
      }
    }
    // 정문 게이트 기둥 2개 (위험 줄무늬)
    addBox(group, 0.24, 1.95, 0.24, mats.hazardStripe, F.gateX1, 0.975, F.z);
    addBox(group, 0.24, 1.95, 0.24, mats.hazardStripe, F.gateX2, 0.975, F.z);
    // 게이트 옆 작은 회사 간판
    const gTex = createSignTexture("한빛정밀 정문", {
      w: 768,
      h: 192,
      bg: "#14345f",
      bg2: "#1d4a82",
      fg: "#ffffff",
      accent: "#f2bf2c",
      fontSize: 84,
    });
    const gSign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), signMat(gTex, 0.42));
    gSign.position.set(F.gateX2 + 1.35, 1.4, F.z - 0.08);
    group.add(gSign);
    const gPole1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 8), gateMat);
    gPole1.position.set(F.gateX2 + 0.45, 0.85, F.z - 0.05);
    group.add(gPole1);
    const gPole2 = gPole1.clone();
    gPole2.position.x = F.gateX2 + 2.25;
    group.add(gPole2);
  }

  /* ─────────────── 가로등 ─────────────── */
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffe3a8,
    emissiveIntensity: 0.1,
    roughness: 0.35,
  });
  const poolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTexture(),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    toneMapped: false,
  });
  const pools: THREE.Mesh[] = [];
  {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x39444d, roughness: 0.5, metalness: 0.6 });
    for (const sl of PLACEMENT.streetlights) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 5.5, 10), poleMat);
      pole.position.set(sl.x, 2.75, sl.z);
      pole.castShadow = true;
      group.add(pole);
      addBox(group, 0.08, 0.08, 1.1, poleMat, sl.x, 5.42, sl.z + 0.5);
      addBox(group, 0.36, 0.1, 0.62, poleMat, sl.x, 5.36, sl.z + 1.02);
      addBox(group, 0.3, 0.04, 0.5, lampMat, sl.x, 5.3, sl.z + 1.02);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(sl.x, 0.03, sl.z + 1.02);
      pool.visible = false;
      group.add(pool);
      pools.push(pool);
    }
  }

  /* ─────────────── 수목 · 구릉 · 원경 건물 ─────────────── */
  let treeSpecs: TreeDebugInfo[] = [];
  let treeExpansion = { east: false, north: false };
  let syncTreeExpansion: (east: boolean, north: boolean) => void = () => {};
  {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4630, roughness: 0.9 });
    const leafMatA = new THREE.MeshStandardMaterial({ color: 0x3f7040, roughness: 0.9 });
    const leafMatB = new THREE.MeshStandardMaterial({ color: 0x4d7f45, roughness: 0.9 });
    const BASE_TREES: [number, number, number][] = [
      [-18.5, 4.5, 1.0],
      [-20.0, 13.5, 1.15],
      [17.8, 3.5, 0.95],
      [19.2, 14.5, 1.1],
      [-18.8, -4.5, 1.0],
      [18.6, -5.5, 1.05],
      [-23.0, 24.0, 1.2],
      [23.5, 24.5, 1.1],
      [-6.0, -16.5, 1.25],
      [9.0, -15.5, 1.15],
    ];
    const treeCount = BASE_TREES.length;
    const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 2.4, 8), trunkMat, treeCount);
    const leafAIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5, 1), leafMatA, treeCount);
    const leafBIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.15, 1), leafMatB, treeCount);
    for (const im of [trunkIM, leafAIM, leafBIM]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      group.add(im);
    }
    const tmpM4 = new THREE.Matrix4();
    const tmpQ = new THREE.Quaternion();
    const tmpPos = new THREE.Vector3();
    const tmpScl = new THREE.Vector3();
    const applyTreeSpecs = (specs: TreeDebugInfo[]) => {
      treeSpecs = specs;
      specs.forEach((t, i) => {
        const s = t.s;
        tmpQ.identity();
        tmpScl.set(s, s, s);
        tmpPos.set(t.x, 1.2 * s, t.z);
        tmpM4.compose(tmpPos, tmpQ, tmpScl);
        trunkIM.setMatrixAt(i, tmpM4);
        tmpPos.set(t.x, 3.4 * s, t.z);
        tmpM4.compose(tmpPos, tmpQ, tmpScl);
        leafAIM.setMatrixAt(i, tmpM4);
        tmpPos.set(t.x + 0.4 * s, 4.6 * s, t.z - 0.3 * s);
        tmpM4.compose(tmpPos, tmpQ, tmpScl);
        leafBIM.setMatrixAt(i, tmpM4);
      });
      trunkIM.instanceMatrix.needsUpdate = true;
      leafAIM.instanceMatrix.needsUpdate = true;
      leafBIM.instanceMatrix.needsUpdate = true;
      trunkIM.computeBoundingSphere();
      leafAIM.computeBoundingSphere();
      leafBIM.computeBoundingSphere();
    };
    /** 부지 확장 경계(건물 + 수관 반경) 안으로 들어오는 나무는 바깥(동·서·북)으로 이동한다 */
    const computeTreeSpecs = (east: boolean, north: boolean): TreeDebugInfo[] => {
      const b = getBuildingBounds({ east, north });
      const margin = 0.45;
      const result: TreeDebugInfo[] = [];
      for (const [bx, bz, s] of BASE_TREES) {
        const r = 1.55 * s + margin;
        let x = bx;
        let z = bz;
        let moved = false;
        const hitsBuilding = (px: number, pz: number) => px > b.minX - r && px < b.maxX + r && pz > b.minZ - r && pz < b.maxZ + r;
        if (hitsBuilding(x, z)) {
          const cands = [
            { x: b.maxX + r + 0.6, z, d: Math.abs(b.maxX + r + 0.6 - x) },
            { x: b.minX - r - 0.6, z, d: Math.abs(x - (b.minX - r - 0.6)) },
            { x, z: b.minZ - r - 0.6, d: Math.abs(z - (b.minZ - r - 0.6)) },
          ].sort((p, q) => p.d - q.d);
          x = cands[0].x;
          z = cands[0].z;
          moved = true;
        }
        let guard = 0;
        while (result.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.8) && guard < 30) {
          if (x > b.maxX) x += 1.3;
          else if (z < b.minZ) z -= 1.3;
          else x += 1.3;
          guard++;
        }
        result.push({ x, z, s, r, moved });
      }
      return result;
    };
    const syncTrees = (east: boolean, north: boolean) => {
      treeExpansion = { east, north };
      applyTreeSpecs(computeTreeSpecs(east, north));
    };
    syncTreeExpansion = syncTrees;
    syncTrees(false, false);

    // 원경 구릉
    const hillMatA = new THREE.MeshStandardMaterial({ color: 0x567450, roughness: 1 });
    const hillMatB = new THREE.MeshStandardMaterial({ color: 0x4a6848, roughness: 1 });
    const hills: [number, number, number, number, number, number][] = [
      // x, y, z, sx, sy, sz
      [-85, -4, -75, 60, 16, 42],
      [55, -4, -95, 78, 20, 46],
      [105, -4, 25, 55, 13, 40],
      [-105, -4, 45, 60, 14, 44],
      [15, -4, -130, 70, 22, 40],
      [70, -4, 95, 66, 12, 40],
    ];
    hills.forEach(([x, y, z, sx, sy, sz], i) => {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), i % 2 === 0 ? hillMatA : hillMatB);
      hill.position.set(x, y, z);
      hill.scale.set(sx, sy, sz);
      hill.receiveShadow = false;
      group.add(hill);
    });

    // 원경 공장 건물 실루엣
    const bldMats = [
      new THREE.MeshStandardMaterial({ color: 0x7d8a97, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x8b949c, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x6c7a88, roughness: 0.85 }),
    ];
    const buildings: [number, number, number, number, number][] = [
      [-34, -45, 16, 12, 10],
      [28, -58, 22, 15, 12],
      [62, -48, 18, 10, 14],
      [-70, -30, 20, 14, 18],
      [88, -18, 20, 9, 12],
    ];
    buildings.forEach(([x, z, w, h, d], i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bldMats[i % 3]);
      b.position.set(x, h / 2, z);
      group.add(b);
    });
  }

  /* ─────────────── 하늘 · 별 ─────────────── */
  const sky = buildSky();
  group.add(sky.dome);
  group.add(sky.stars);

  const update = (daylight: DaylightState, _timeSec: number) => {
    const u = sky.mat.uniforms;
    (u.uTopColor.value as THREE.Color).setHex(daylight.skyTop);
    (u.uHorizonColor.value as THREE.Color).setHex(daylight.skyHorizon);
    (u.uBottomColor.value as THREE.Color).setHex(daylight.skyBottom);
    (u.uSunColor.value as THREE.Color).setHex(daylight.sunColor);
    (u.uSunDir.value as THREE.Vector3).set(daylight.sunDir.x, daylight.sunDir.y, daylight.sunDir.z);
    u.uSunGlow.value = Math.min(1, Math.max(daylight.dayFactor * 1.5, 0.12));

    const so = daylight.starOpacity * 0.9;
    (sky.stars.material as THREE.PointsMaterial).opacity = so;
    sky.stars.visible = so > 0.02;

    lampMat.emissiveIntensity = daylight.streetLightOn ? 2.6 : 0.08;
    poolMat.opacity = daylight.streetLightOn ? 0.5 : 0;
    for (const p of pools) p.visible = daylight.streetLightOn;
  };

  return {
    group,
    pickables,
    update,
    setExpansion: (east: boolean, north: boolean) => {
      if (east === treeExpansion.east && north === treeExpansion.north) return;
      syncTreeExpansion(east, north);
    },
    getTrees: () => treeSpecs.map((t) => ({ ...t })),
  };
}
