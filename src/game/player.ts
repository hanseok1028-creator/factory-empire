/**
 * 플레이어 캐릭터 — 작업복·안전조끼·안전모를 착용한 관절형 3D 휴머노이드.
 * 모델은 +Z 방향을 정면으로 하며, 이동 방향에 맞춰 rotation.y 를 회전시킨다.
 */
import * as THREE from "three";
import type { Mats } from "./materials";

export interface PlayerAnim {
  moving: boolean;
  running: boolean;
}

export interface PlayerRig {
  group: THREE.Group;
  update(dt: number, anim: PlayerAnim, timeSec: number): void;
  setVisible(v: boolean): void;
}

export function createPlayer(mats: Mats): PlayerRig {
  const group = new THREE.Group();
  group.name = "player";

  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1a314f, roughness: 0.85 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.4 });

  const body = new THREE.Group();
  group.add(body);

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /* ── 몸통 ── */
  box(0.37, 0.2, 0.23, pantsMat, 0, 0.96, 0); // 골반
  box(0.43, 0.06, 0.26, mats.boot, 0, 1.06, 0); // 벨트
  const torso = box(0.43, 0.52, 0.26, mats.workwear, 0, 1.3, 0);
  torso.geometry.translate(0, 0, 0);
  // 형광 안전조끼 반사띠 (가로 2줄 + 세로 2줄)
  box(0.45, 0.06, 0.275, mats.hiVis, 0, 1.42, 0);
  box(0.45, 0.06, 0.275, mats.hiVis, 0, 1.16, 0);
  box(0.055, 0.52, 0.275, mats.hiVis, -0.12, 1.3, 0);
  box(0.055, 0.52, 0.275, mats.hiVis, 0.12, 1.3, 0);
  // 가슴 주머니
  box(0.12, 0.1, 0.02, pantsMat, -0.1, 1.34, 0.135);

  /* ── 목 · 머리 · 안전모 ── */
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.09, 10), mats.skin);
  neck.position.set(0, 1.585, 0);
  neck.castShadow = true;
  body.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), mats.skin);
  head.position.set(0, 1.7, 0.005);
  head.scale.set(0.95, 1.06, 0.98);
  head.castShadow = true;
  body.add(head);
  // 눈 (정면 +Z)
  box(0.028, 0.03, 0.02, eyeMat, -0.042, 1.71, 0.113);
  box(0.028, 0.03, 0.02, eyeMat, 0.042, 1.71, 0.113);
  // 안전모: 챙(브림) + 돔 + 환기 홈
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.022, 18), mats.hardHat);
  brim.position.set(0, 1.79, 0.02);
  brim.castShadow = true;
  body.add(brim);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.hardHat);
  dome.position.set(0, 1.8, 0);
  dome.scale.set(1, 0.82, 1.08);
  dome.castShadow = true;
  body.add(dome);
  box(0.035, 0.02, 0.26, mats.workwear, 0, 1.915, 0); // 중앙 리지

  /* ── 팔 (관절: 어깨 → 팔꿈치) ── */
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.275, 1.5, 0);
    box(0.115, 0.3, 0.13, mats.workwear, 0, -0.15, 0, shoulder);
    box(0.12, 0.05, 0.135, mats.hiVis, 0, -0.25, 0, shoulder);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    elbow.rotation.x = -0.35;
    box(0.1, 0.27, 0.11, mats.workwear, 0, -0.135, 0, elbow);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), gloveMat);
    hand.position.set(0, -0.3, 0);
    hand.castShadow = true;
    elbow.add(hand);
    shoulder.add(elbow);
    body.add(shoulder);
    return { shoulder, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  armL.shoulder.rotation.z = -0.07;
  armR.shoulder.rotation.z = 0.07;

  /* ── 다리 (관절: 고관절 → 무릎) ── */
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.93, 0);
    box(0.155, 0.42, 0.175, pantsMat, 0, -0.21, 0, hip);
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    box(0.135, 0.4, 0.155, pantsMat, 0, -0.2, 0, knee);
    // 반사띠 (종아리)
    box(0.14, 0.045, 0.16, mats.hiVis, 0, -0.3, 0, knee);
    // 안전화
    const boot = box(0.155, 0.12, 0.28, mats.boot, 0, -0.425, 0.05, knee);
    boot.castShadow = true;
    hip.add(knee);
    body.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  let phase = 0;
  let amp = 0;
  let runBlend = 0;

  const update = (dt: number, anim: PlayerAnim, timeSec: number) => {
    const k = Math.min(1, dt * 10);
    amp += ((anim.moving ? 1 : 0) - amp) * k;
    runBlend += ((anim.running ? 1 : 0) - runBlend) * k;
    const freq = 7.2 + 3.6 * runBlend;
    if (anim.moving) phase += dt * freq;
    const swing = Math.sin(phase) * (0.48 + 0.34 * runBlend) * amp;
    const swingB = Math.max(0, Math.sin(phase + 0.5)) * (0.42 + 0.38 * runBlend) * amp;

    legL.hip.rotation.x = -swing;
    legR.hip.rotation.x = swing;
    legL.knee.rotation.x = Math.max(0, Math.sin(phase + 1.0)) * (0.55 + 0.4 * runBlend) * amp;
    legR.knee.rotation.x = Math.max(0, Math.sin(phase + Math.PI + 1.0)) * (0.55 + 0.4 * runBlend) * amp;

    armL.shoulder.rotation.x = swing * 0.8;
    armR.shoulder.rotation.x = -swing * 0.8;
    armL.elbow.rotation.x = -0.35 - (0.35 + 0.45 * runBlend) * amp;
    armR.elbow.rotation.x = -0.35 - (0.35 + 0.45 * runBlend) * amp;

    // 몸통 상하 바운스 + 호흡 + 좌우 흔들림
    body.position.y = Math.abs(Math.sin(phase)) * (0.035 + 0.035 * runBlend) * amp + 0.008 * Math.sin(timeSec * 1.7) * (1 - amp);
    body.rotation.z = Math.sin(phase) * 0.025 * amp;
    body.rotation.x = 0.05 * runBlend * amp;
    void swingB;
  };

  return {
    group,
    update,
    setVisible: (v: boolean) => {
      group.visible = v;
    },
  };
}
