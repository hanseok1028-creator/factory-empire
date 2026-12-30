/**
 * Three.js 씬 매니저 — 렌더러, 조명(낮/노을/밤), 3종 카메라, 플레이어 이동·충돌,
 * 클릭 선택(레이캐스트), 셔터 클릭 이동, 컷어웨이(관리 카메라), 입력 처리(키보드·마우스·터치·휠).
 */
import * as THREE from "three";
import { FACILITY_BY_ID, FACTORY_LAYOUT, SHADOW_QUALITIES } from "@/lib/sim/constants";
import { getDaylight } from "@/lib/sim/daylight";
import {
  clamp,
  computeThirdPersonBoom,
  firstPersonLookDir,
  lerpAngle,
  orbitCameraPosition,
  resolveCircleMovement,
} from "@/lib/sim/collision";
import {
  getCameraBoxes,
  getPlayerColliders,
  isInsideBuilding,
  isWalkablePoint,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_START,
  WORLD_BOUNDS,
} from "@/lib/sim/world";
import type { CameraMode, FactoryEmpireState, SettingsState, ShadowQuality } from "@/lib/sim/types";
import { buildExterior, type ExteriorBuild } from "./exterior";
import { buildFactory, type FactoryBuild } from "./factory";
import { createMats, type Mats } from "./materials";
import { createPlayer, type PlayerRig } from "./player";

export interface SceneCallbacks {
  getState: () => FactoryEmpireState;
  onSelect: (id: string | null) => void;
  onUserGesture?: () => void;
  onToast?: (message: string, tone?: "info" | "good" | "warn" | "bad") => void;
}

export interface SceneDebug {
  ready: boolean;
  frames: number;
  cameraMode: CameraMode;
  player: { x: number; z: number; yaw: number; speed: number };
  camYaw: number;
  camPitch: number;
  thirdDist: number;
  thirdBoom: number;
  firstPitch: number;
  manage: { yaw: number; pitch: number; dist: number; targetX: number; targetZ: number };
  selectedId: string | null;
  cutaway: boolean;
  shadowMapSize: number;
  moving: boolean;
  running: boolean;
  runToggle: boolean;
  joystick: { x: number; y: number };
  moveTarget: { x: number; z: number } | null;
  glRenderer: string;
  pixelRatio: number;
  drawCalls: number;
  renderInfo: {
    programs: number;
    geometries: number;
    textures: number;
    triangles: number;
    lines: number;
    points: number;
  };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
  inViewport: boolean;
}

interface PointerInfo {
  x: number;
  y: number;
  sx: number;
  sy: number;
  t0: number;
  button: number;
  moved: number;
}

const WALK_SPEED = 3.1;
const RUN_SPEED = 5.5;
const AUTO_SPEED = 3.4;

export class SceneManager {
  private readonly container: HTMLElement;
  private readonly cb: SceneCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private mats!: Mats;
  private factory!: FactoryBuild;
  private exterior!: ExteriorBuild;
  private playerRig!: PlayerRig;

  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private interiorLights: THREE.PointLight[] = [];
  private streetLight!: THREE.PointLight;

  private cameraMode: CameraMode = "third";
  private shadowMapSize = 1024;
  private sensitivity = 1.0;
  private fov = 58;

  // 플레이어
  private px = PLAYER_START.x;
  private pz = PLAYER_START.z;
  private yaw = PLAYER_START.yaw;
  private velX = 0;
  private velZ = 0;
  private curSpeed = 0;
  private isMoving = false;
  private isRunning = false;

  // 카메라 상태
  private fpYaw = PLAYER_START.yaw;
  private fpPitch = 0;
  private camYaw = 0;
  private thirdPitch = 0.33;
  private thirdDist = 5.4;
  private thirdBoomCur = 5.4;
  private mgYaw = 0.52;
  private mgPitch = 0.84;
  private mgDist = 40;
  private mgTx = 0.6;
  private mgTz = 4.6;

  // 입력
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private runToggle = false;
  private moveTarget: { x: number; z: number } | null = null;
  private blockedTime = 0;
  private pointers = new Map<number, PointerInfo>();
  private pinchPrevDist = 0;
  private pinchPrevMid = { x: 0, y: 0 };

  // 선택 · 표시
  private pickables: THREE.Object3D[] = [];
  private selectedId: string | null = null;
  private selShell: THREE.Mesh | null = null;
  private selShellMat!: THREE.MeshStandardMaterial;
  private selRoot: THREE.Object3D | null = null;
  private marker!: THREE.Group;
  private markerAnchor = new THREE.Vector3();
  private moveMarkerMesh!: THREE.Mesh;
  private moveMarkerPulse = 0;

  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
  private raycaster = new THREE.Raycaster();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();

  private resizeObs: ResizeObserver | null = null;
  private raf = 0;
  private lastTime = 0;
  private timeSec = 0;
  private frames = 0;
  private readyFlag = false;
  private disposed = false;
  private glRendererName = "";
  private onFirstFrames?: () => void;
  private debugRenderPaused = false;

  constructor(container: HTMLElement, cb: SceneCallbacks) {
    this.container = container;
    this.cb = cb;
  }

  /** 씬 구축 완료 후 2프레임 렌더된 시점에 resolve */
  init(): Promise<void> {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.setAttribute("data-testid", "game-canvas");
    this.container.appendChild(this.renderer.domElement);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      this.glRendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    } catch {
      this.glRendererName = "unknown";
    }

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog(0xbcd9ef, 60, 210);

    const camera = new THREE.PerspectiveCamera(this.fov, w / Math.max(1, h), 0.08, 480);
    this.camera = camera;
    camera.position.set(0, 20, 30);
    camera.lookAt(0, 0, 0);

    // ── 조명 ──
    this.hemi = new THREE.HemisphereLight(0xc4ddff, 0x6f7260, 0.9);
    scene.add(this.hemi);

    const sun = new THREE.DirectionalLight(0xfff3dc, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 170;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.target.position.set(0, 0, 3);
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    const L1 = new THREE.PointLight(0xfff1dc, 48, 26, 1.45);
    L1.position.set(0, 5.2, -1.6);
    const L2 = new THREE.PointLight(0xfff1dc, 34, 18, 1.45);
    L2.position.set(-6.8, 4.4, 4.6);
    const L3 = new THREE.PointLight(0xffe6b8, 0, 22, 1.4);
    L3.position.set(1.2, 5.4, 19.0);
    this.interiorLights = [L1, L2];
    this.streetLight = L3;
    scene.add(L1, L2, L3);

    // ── 월드 ──
    this.mats = createMats();
    this.factory = buildFactory(this.mats);
    scene.add(this.factory.group);
    this.exterior = buildExterior(this.mats);
    scene.add(this.exterior.group);
    this.pickables = [...this.factory.pickables, ...this.exterior.pickables];

    this.playerRig = createPlayer(this.mats);
    this.playerRig.group.position.set(this.px, 0, this.pz);
    this.playerRig.group.rotation.y = this.yaw;
    scene.add(this.playerRig.group);

    // ── 선택 마커 (기존 컴파일된 재질 계열 clone — 새 셰이더 프로그램을 만들지 않아 SwiftShader에서도 안전) ──
    this.marker = new THREE.Group();
    const octMat = this.mats.hardHat.clone();
    octMat.color.setHex(0xffd23d);
    octMat.emissive.setHex(0xffb020);
    octMat.emissiveIntensity = 1.5;
    const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), octMat);
    oct.name = "markerOct";
    oct.castShadow = false;
    this.marker.add(oct);
    const ringMat = this.mats.glass.clone();
    ringMat.color.setHex(0xffd83d);
    ringMat.emissive.setHex(0xffb020);
    ringMat.emissiveIntensity = 0.9;
    ringMat.opacity = 0.95;
    ringMat.transparent = true;
    ringMat.depthWrite = false;
    ringMat.side = THREE.DoubleSide;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.36, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.name = "markerRing";
    this.marker.add(ring);
    this.marker.visible = false;
    scene.add(this.marker);

    this.selShellMat = this.mats.glass.clone();
    this.selShellMat.color.setHex(0xffd83d);
    this.selShellMat.emissive.setHex(0xffb020);
    this.selShellMat.emissiveIntensity = 0.85;
    this.selShellMat.opacity = 0.16;
    this.selShellMat.transparent = true;
    this.selShellMat.depthWrite = false;
    this.selShellMat.side = THREE.DoubleSide;

    const moveRingMat = this.mats.glass.clone();
    moveRingMat.color.setHex(0x4cc9f0);
    moveRingMat.emissive.setHex(0x2a9fd0);
    moveRingMat.emissiveIntensity = 0.9;
    moveRingMat.opacity = 0.9;
    moveRingMat.transparent = true;
    moveRingMat.depthWrite = false;
    moveRingMat.side = THREE.DoubleSide;
    const moveRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 24), moveRingMat);
    moveRing.rotation.x = -Math.PI / 2;
    moveRing.position.y = 0.04;
    moveRing.visible = false;
    scene.add(moveRing);
    this.moveMarkerMesh = moveRing;

    // ── 이벤트 ──
    this.bindEvents();

    // ── 설정 반영 ──
    const st = this.cb.getState();
    this.applySettings(st.settings);
    this.applyCameraMode(st.settings.cameraMode, true);

    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.tick);

    return new Promise((resolve) => {
      this.onFirstFrames = resolve;
    });
  }

  /* ────────────────────────── 공개 API ────────────────────────── */

  applySettings(settings: SettingsState): void {
    this.sensitivity = clamp(settings.lookSensitivity, 0.5, 2);
    if (this.fov !== settings.fov && this.camera) {
      this.fov = settings.fov;
      this.camera.fov = settings.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.shadowMapSize !== shadowQualityToSize(settings.shadows)) {
      this.applyShadowQuality(settings.shadows);
    }
  }

  private applyShadowQuality(q: ShadowQuality): void {
    const size = shadowQualityToSize(q);
    this.shadowMapSize = size;
    if (!this.sun) return;
    this.sun.shadow.mapSize.set(size, size);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      // three 내부에서 다음 렌더 시 새 해상도로 재생성
      (this.sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
  }

  setCameraMode(mode: CameraMode): void {
    if (mode === this.cameraMode) return;
    this.applyCameraMode(mode, false);
  }

  private applyCameraMode(mode: CameraMode, instant: boolean): void {
    const prev = this.cameraMode;
    this.cameraMode = mode;
    this.factory.setCutaway(mode === "manage");
    if (mode === "first" && prev !== "first") {
      this.fpYaw = this.yaw;
      if (!instant) this.fpPitch = 0;
    }
    if (mode === "third" && prev === "first") {
      this.camYaw = this.fpYaw;
      this.thirdPitch = 0.33;
      this.thirdDist = 5.4;
    }
    this.playerRig.setVisible(mode !== "first");
    // 모드 전환 시 카메라 FOV 유지
    if (this.camera) {
      this.camera.fov = mode === "first" ? Math.min(75, this.fov + 6) : this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    if (this.selShell) {
      this.scene.remove(this.selShell);
      this.selShell.geometry.dispose();
      this.selShell = null;
    }
    this.selRoot = null;
    if (!id) {
      this.marker.visible = false;
      return;
    }
    const def = FACILITY_BY_ID[id];
    const root = this.pickables.find((o) => o.userData.selectableId === id) ?? null;
    this.selRoot = root;
    if (root && this.isVisibleChain(root)) {
      // 컷어웨이로 숨겨진 부위(지붕·남벽)를 제외하고 바운딩 박스 계산
      const box = new THREE.Box3();
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && this.isVisibleChain(mesh)) {
          mesh.geometry.computeBoundingBox();
          const b = mesh.geometry.boundingBox!.clone();
          b.applyMatrix4(mesh.matrixWorld);
          box.union(b);
        }
      });
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const shell = new THREE.Mesh(
          new THREE.BoxGeometry(size.x + 0.14, size.y + 0.14, size.z + 0.14),
          this.selShellMat,
        );
        shell.position.copy(center);
        shell.renderOrder = 5;
        this.scene.add(shell);
        this.selShell = shell;
      }
    }
    if (def) {
      this.markerAnchor.set(def.anchor.x, def.anchor.y + 0.75, def.anchor.z);
      this.marker.position.copy(this.markerAnchor);
      this.marker.visible = true;
    }
  }

  setJoystick(x: number, y: number): void {
    this.joyX = clamp(x, -1, 1);
    this.joyY = clamp(y, -1, 1);
  }

  setRunToggle(run: boolean): void {
    this.runToggle = run;
  }

  /** 저장 슬롯 불러오기 등으로 상태가 교체됐을 때 내부 목표 정리 */
  onStateReplaced(): void {
    const st = this.cb.getState();
    this.applySettings(st.settings);
    this.applyCameraMode(st.settings.cameraMode, true);
    this.moveTarget = null;
    this.moveMarkerMesh.visible = false;
  }

  /** 시설 기준점을 화면 좌표(클라이언트 px)로 투영 (검증·자동화용) */
  projectFacility(id: string): ProjectedPoint | null {
    const def = FACILITY_BY_ID[id];
    if (!def) return null;
    return this.projectWorld(new THREE.Vector3(def.anchor.x, def.anchor.y, def.anchor.z));
  }

  projectWorld(v: THREE.Vector3): ProjectedPoint {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.tmpV1.copy(v).project(this.camera);
    const x = rect.left + (this.tmpV1.x * 0.5 + 0.5) * rect.width;
    const y = rect.top + (-this.tmpV1.y * 0.5 + 0.5) * rect.height;
    return {
      x,
      y,
      visible: this.tmpV1.z > -1 && this.tmpV1.z < 1,
      inViewport: x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
    };
  }

  getDebug(): SceneDebug {
    const info = this.renderer?.info;
    return {
      ready: this.readyFlag,
      frames: this.frames,
      cameraMode: this.cameraMode,
      player: { x: this.px, z: this.pz, yaw: this.yaw, speed: this.curSpeed },
      camYaw: this.camYaw,
      camPitch: this.thirdPitch,
      thirdDist: this.thirdDist,
      thirdBoom: this.thirdBoomCur,
      firstPitch: this.fpPitch,
      manage: { yaw: this.mgYaw, pitch: this.mgPitch, dist: this.mgDist, targetX: this.mgTx, targetZ: this.mgTz },
      selectedId: this.selectedId,
      cutaway: this.factory.isCutaway(),
      shadowMapSize: this.shadowMapSize,
      moving: this.isMoving,
      running: this.isRunning,
      runToggle: this.runToggle,
      joystick: { x: this.joyX, y: this.joyY },
      moveTarget: this.moveTarget ? { ...this.moveTarget } : null,
      glRenderer: this.glRendererName,
      pixelRatio: this.renderer ? this.renderer.getPixelRatio() : 1,
      drawCalls: info ? info.render.calls : 0,
      renderInfo: info
        ? {
            programs: info.programs ? info.programs.length : 0,
            geometries: info.memory.geometries,
            textures: info.memory.textures,
            triangles: info.render.triangles,
            lines: info.render.lines,
            points: info.render.points,
          }
        : { programs: 0, geometries: 0, textures: 0, triangles: 0, lines: 0, points: 0 },
    };
  }

  /** 디버그: 렌더 일시 중지 (성능 진단용) */
  debugPauseRender(paused: boolean): void {
    this.debugRenderPaused = paused;
  }

  /** 디버그용 카메라 오빗 직접 설정 (테스트/스크린샷 구도용) */
  debugSetManage(yaw: number, pitch: number, dist: number, tx: number, tz: number): void {
    this.mgYaw = yaw;
    this.mgPitch = clamp(pitch, 0.34, 1.47);
    this.mgDist = clamp(dist, 12, 95);
    this.mgTx = clamp(tx, -16, 16);
    this.mgTz = clamp(tz, -8, 20);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unbindEvents();
    this.resizeObs?.disconnect();
    try {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    } catch {
      // ignore
    }
  }

  /* ────────────────────────── 루프 ────────────────────────── */

  private tick = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.25, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.timeSec += dt;

    const state = this.cb.getState();
    if (this.debugRenderPaused) {
      if (!this.readyFlag) {
        this.readyFlag = true;
        this.onFirstFrames?.();
      }
      return;
    }
    this.updatePlayer(state, dt);
    this.updateCamera(state, dt);
    const daylight = getDaylight(state.clock.tickOfDay / 4);
    this.updateLights(daylight);
    this.factory.update(state, dt, this.timeSec);
    this.exterior.update(daylight, this.timeSec);
    this.playerRig.update(dt, { moving: this.isMoving, running: this.isRunning }, this.timeSec);
    this.updateMarker(dt);

    this.renderer.render(this.scene, this.camera);
    this.frames++;
    if (!this.readyFlag && this.frames >= 2) {
      this.readyFlag = true;
      this.onFirstFrames?.();
    }
  };

  /* ────────────────────────── 플레이어 ────────────────────────── */

  private updatePlayer(state: FactoryEmpireState, dt: number): void {
    // 입력 벡터 (ix: 오른쪽 +, iz: 앞쪽 +)
    let ix = 0;
    let iz = 0;
    const k = this.keys;
    if (k.has("KeyW") || k.has("ArrowUp")) iz += 1;
    if (k.has("KeyS") || k.has("ArrowDown")) iz -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) ix += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) ix -= 1;
    ix += this.joyX;
    iz += this.joyY;
    const inLen = Math.hypot(ix, iz);
    if (inLen > 1) {
      ix /= inLen;
      iz /= inLen;
    }
    const manual = inLen > 0.08;
    if (manual) {
      this.moveTarget = null;
      this.moveMarkerMesh.visible = false;
      this.blockedTime = 0;
    }

    const yawRef = this.cameraMode === "first" ? this.fpYaw : this.cameraMode === "third" ? this.camYaw : this.mgYaw;
    const fx = Math.sin(yawRef);
    const fz = -Math.cos(yawRef);
    const rx = Math.cos(yawRef);
    const rz = Math.sin(yawRef);

    // 달리기: PC Shift 또는 모바일 달리기 토글
    const shift = k.has("ShiftLeft") || k.has("ShiftRight");
    const wantRun = shift || this.runToggle;

    let desiredVx = 0;
    let desiredVz = 0;
    let targetYaw: number | null = null;
    let autoMove = false;

    if (manual) {
      const len = Math.hypot(ix, iz);
      if (len > 0.001) {
        const nx = ix / len;
        const nz = iz / len;
        const wx = fx * nz + rx * nx;
        const wz = fz * nz + rz * nx;
        const speed = wantRun ? RUN_SPEED : WALK_SPEED;
        const mag = Math.min(1, len) * speed;
        desiredVx = wx * mag;
        desiredVz = wz * mag;
        targetYaw = Math.atan2(wx, wz);
      }
    } else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.px;
      const dz = this.moveTarget.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.16) {
        this.moveTarget = null;
        this.moveMarkerMesh.visible = false;
      } else {
        const sp = Math.min(AUTO_SPEED * dt, dist);
        desiredVx = (dx / dist) * (sp / dt);
        desiredVz = (dz / dist) * (sp / dt);
        targetYaw = Math.atan2(dx, dz);
        autoMove = true;
      }
    }

    // 속도 평활화
    const accel = Math.min(1, dt * 11);
    this.velX += (desiredVx - this.velX) * accel;
    this.velZ += (desiredVz - this.velZ) * accel;
    const speedNow = Math.hypot(this.velX, this.velZ);
    if (speedNow < 0.03 && !manual && !this.moveTarget) {
      this.velX = 0;
      this.velZ = 0;
    }

    // 이동 + AABB 충돌 (스윕 처리)
    const res = resolveCircleMovement(
      { x: this.px, z: this.pz },
      PLAYER_RADIUS,
      this.velX * dt,
      this.velZ * dt,
      getPlayerColliders(state),
      WORLD_BOUNDS,
    );
    this.px = res.x;
    this.pz = res.z;
    if ((res.hitX || res.hitZ) && Math.abs(desiredVx) + Math.abs(desiredVz) < 0.01) {
      // 아무 입력 없이 밀려나기만 하는 경우 방지
      this.velX *= 0.6;
      this.velZ *= 0.6;
    }
    if (autoMove) {
      if (res.hitX || res.hitZ) {
        this.blockedTime += dt;
        if (this.blockedTime > 0.55) {
          this.moveTarget = null;
          this.moveMarkerMesh.visible = false;
        }
      } else {
        this.blockedTime = 0;
      }
    }

    this.curSpeed = Math.hypot(this.velX, this.velZ);
    this.isMoving = this.curSpeed > 0.25;
    this.isRunning = this.isMoving && wantRun && manual;

    // 바라보는 방향
    if (this.cameraMode === "first") {
      this.yaw = this.fpYaw;
    } else if (targetYaw !== null && this.curSpeed > 0.2) {
      this.yaw = lerpAngle(this.yaw, targetYaw, Math.min(1, dt * 12));
    }
    this.playerRig.group.position.set(this.px, 0, this.pz);
    this.playerRig.group.rotation.y = this.yaw;
  }

  /* ────────────────────────── 카메라 ────────────────────────── */

  private updateCamera(state: FactoryEmpireState, dt: number): void {
    const cam = this.camera;
    const mode = this.cameraMode;

    if (mode === "first") {
      const bob = this.isMoving ? Math.sin(this.timeSec * (this.isRunning ? 12 : 8.5)) * (this.isRunning ? 0.045 : 0.026) : 0;
      const eyeY = PLAYER_EYE_HEIGHT + bob;
      this.tmpV1.set(this.px, eyeY, this.pz);
      const dir = firstPersonLookDir(this.fpYaw, this.fpPitch);
      this.tmpV2.set(this.tmpV1.x + dir.x, this.tmpV1.y + dir.y, this.tmpV1.z + dir.z);
      cam.position.copy(this.tmpV1);
      cam.lookAt(this.tmpV2);
      return;
    }

    if (mode === "third") {
      const pivot = this.tmpV1.set(this.px, 1.52, this.pz);
      const cp = Math.cos(this.thirdPitch);
      const sp = Math.sin(this.thirdPitch);
      // pivot → 카메라 방향 (단위벡터)
      const dx = -Math.sin(this.camYaw) * cp;
      const dy = sp;
      const dz = Math.cos(this.camYaw) * cp;
      const boxes = getCameraBoxes(state);
      const boom = computeThirdPersonBoom(
        { x: pivot.x, y: pivot.y, z: pivot.z },
        { x: dx, y: dy, z: dz },
        this.thirdDist,
        boxes,
        0.22,
        0.85,
        0.1,
      );
      // 장애물에 닿으면 즉시 당기고, 벗어나면 부드럽게 복귀
      if (boom < this.thirdBoomCur) this.thirdBoomCur = boom;
      else this.thirdBoomCur += (boom - this.thirdBoomCur) * Math.min(1, dt * 4);
      const pos = this.tmpV2.set(pivot.x + dx * this.thirdBoomCur, pivot.y + dy * this.thirdBoomCur, pivot.z + dz * this.thirdBoomCur);
      if (isInsideBuilding(this.px, this.pz)) pos.y = Math.min(pos.y, 5.7);
      pos.y = Math.max(pos.y, 0.4);
      cam.position.copy(pos);
      cam.lookAt(pivot);
      return;
    }

    // manage (오빗 조감)
    this.mgPitch = clamp(this.mgPitch, 0.34, 1.47);
    this.mgDist = clamp(this.mgDist, 12, 95);
    this.mgTx = clamp(this.mgTx, -16, 16);
    this.mgTz = clamp(this.mgTz, -8, 20);
    const target = this.tmpV1.set(this.mgTx, 0.4, this.mgTz);
    const pos = orbitCameraPosition(target, this.mgYaw, this.mgPitch, this.mgDist);
    cam.position.set(pos.x, pos.y, pos.z);
    cam.lookAt(target);
  }

  private updateLights(daylight: ReturnType<typeof getDaylight>): void {
    this.hemi.color.setHex(daylight.hemiSky);
    this.hemi.groundColor.setHex(daylight.hemiGround);
    this.hemi.intensity = daylight.hemiIntensity;

    this.sun.color.setHex(daylight.sunColor);
    this.sun.intensity = daylight.sunIntensity;
    const dir = daylight.sunDir;
    const sx = dir.x;
    const sy = Math.max(dir.y, 0.22);
    const sz = dir.z;
    const len = Math.hypot(sx, sy, sz) || 1;
    this.sun.position.set((sx / len) * 80, (sy / len) * 80, (sz / len) * 80 + 3);
    this.sun.target.position.set(0, 0, 3);

    this.interiorLights[0].intensity = 52 * daylight.interiorLightFactor;
    this.interiorLights[1].intensity = 38 * daylight.interiorLightFactor;

    this.streetLight.intensity = daylight.streetLightOn ? 70 * (1 - daylight.dayFactor) + 18 : 0;
    this.streetLight.visible = daylight.streetLightOn;

    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(daylight.fogColor);
    fog.near = daylight.fogNear;
    fog.far = daylight.fogFar;
  }

  private updateMarker(dt: number): void {
    if (this.marker.visible) {
      this.marker.position.y = this.markerAnchor.y + Math.sin(this.timeSec * 3.2) * 0.08;
      this.marker.rotation.y += dt * 1.8;
      const oct = this.marker.getObjectByName("markerOct");
      if (oct) oct.scale.setScalar(1 + 0.08 * Math.sin(this.timeSec * 5));
    }
    if (this.moveMarkerMesh.visible) {
      this.moveMarkerPulse += dt;
      const s = 1 + 0.12 * Math.sin(this.moveMarkerPulse * 6);
      this.moveMarkerMesh.scale.set(s, s, 1);
    }
  }

  /* ────────────────────────── 입력 ────────────────────────── */

  private onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const codes = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"];
    if (codes.includes(e.code)) {
      this.keys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
      this.cb.onUserGesture?.();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.keys.clear();
  };

  private onContextMenu = (e: Event) => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent) => {
    this.cb.onUserGesture?.();
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    this.pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      t0: performance.now(),
      button: e.button,
      moved: 0,
    });
    if (this.pointers.size === 2) this.initPinch();
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved += Math.abs(dx) + Math.abs(dy);

    if (this.pointers.size === 1) {
      if (p.button === 2 || p.button === 1) {
        if (this.cameraMode === "manage") this.panManage(dx, dy);
      } else {
        this.rotateCamera(dx, dy);
      }
    } else if (this.pointers.size === 2) {
      const pts = [...this.pointers.values()];
      const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (this.pinchPrevDist > 0) {
        const factor = this.pinchPrevDist / Math.max(1, curDist);
        if (Math.abs(factor - 1) > 0.003) this.zoomBy(clamp(factor, 0.85, 1.18));
        if (this.cameraMode === "manage") {
          this.panManage((mid.x - this.pinchPrevMid.x) * 0.9, (mid.y - this.pinchPrevMid.y) * 0.9);
        }
      }
      this.pinchPrevDist = curDist;
      this.pinchPrevMid = mid;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchPrevDist = 0;
    const dtMs = performance.now() - p.t0;
    if (p.moved < 8 && dtMs < 650 && p.button === 0) {
      this.handleClick(p.sx, p.sy);
    }
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchPrevDist = 0;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoomBy(Math.exp(e.deltaY * 0.0011));
  };

  private initPinch(): void {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    this.pinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    this.pinchPrevMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
  }

  private bindEvents(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerCancel);
    el.addEventListener("wheel", this.onWheel, { passive: false });
    el.addEventListener("contextmenu", this.onContextMenu);
    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.container);
  }

  private unbindEvents(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    const el = this.renderer?.domElement;
    if (el) {
      el.removeEventListener("pointerdown", this.onPointerDown);
      el.removeEventListener("pointermove", this.onPointerMove);
      el.removeEventListener("pointerup", this.onPointerUp);
      el.removeEventListener("pointercancel", this.onPointerCancel);
      el.removeEventListener("wheel", this.onWheel);
      el.removeEventListener("contextmenu", this.onContextMenu);
    }
  }

  private onResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private rotateCamera(dx: number, dy: number): void {
    const sens = 0.0032 * this.sensitivity;
    if (this.cameraMode === "first") {
      this.fpYaw += dx * sens;
      this.fpPitch = clamp(this.fpPitch - dy * sens, -1.2, 1.32);
      this.yaw = this.fpYaw;
    } else if (this.cameraMode === "third") {
      this.camYaw += dx * sens;
      this.thirdPitch = clamp(this.thirdPitch + dy * sens, 0.05, 0.98);
    } else {
      this.mgYaw += dx * sens;
      this.mgPitch = clamp(this.mgPitch + dy * sens, 0.34, 1.47);
    }
  }

  private panManage(dx: number, dy: number): void {
    const s = this.mgDist * 0.0015;
    const fx = Math.sin(this.mgYaw);
    const fz = -Math.cos(this.mgYaw);
    const rx = Math.cos(this.mgYaw);
    const rz = Math.sin(this.mgYaw);
    this.mgTx += -rx * dx * s + fx * dy * s;
    this.mgTz += -rz * dx * s + fz * dy * s;
    this.mgTx = clamp(this.mgTx, -16, 16);
    this.mgTz = clamp(this.mgTz, -8, 20);
  }

  private zoomBy(factor: number): void {
    if (this.cameraMode === "third") {
      this.thirdDist = clamp(this.thirdDist * factor, 2.1, 12);
    } else if (this.cameraMode === "manage") {
      this.mgDist = clamp(this.mgDist * factor, 12, 95);
    }
  }

  private handleClick(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const h of hits) {
      // pickable 루트 찾기
      let o: THREE.Object3D | null = h.object;
      let root: THREE.Object3D | null = null;
      while (o) {
        if (typeof o.userData.selectableId === "string") {
          root = o;
          break;
        }
        o = o.parent;
      }
      if (root && this.isVisibleChain(root)) {
        // 컷어웨이로 일부만 숨겨진 경우에도 루트의 보이는 자식에 닿았는지 확인
        if (this.isVisibleChain(h.object)) {
          this.cb.onSelect(root.userData.selectableId as string);
          return;
        }
      }
    }
    // 시설 미선택 → 바닥 클릭 이동
    const ray = this.raycaster.ray;
    const pt = ray.intersectPlane(this.groundPlane, this.tmpV1);
    const state = this.cb.getState();
    if (pt && isWalkablePoint(state, pt.x, pt.z, 0.05)) {
      // 장애물 바로 옆(반경 안)이면 그대로 두고 이동 시도
      this.moveTarget = { x: pt.x, z: pt.z };
      this.blockedTime = 0;
      this.moveMarkerMesh.position.set(pt.x, 0.04, pt.z);
      this.moveMarkerMesh.visible = true;
      if (this.selectedId !== null) this.cb.onSelect(null);
    } else if (this.selectedId !== null) {
      this.cb.onSelect(null);
    }
  }

  private isVisibleChain(o: THREE.Object3D | null): boolean {
    let cur: THREE.Object3D | null = o;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }
}

function shadowQualityToSize(q: ShadowQuality): number {
  return SHADOW_QUALITIES.find((s) => s.value === q)?.mapSize ?? 1024;
}

export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
}

/** 현재 선택 시설 기준 거리(디버그) — 미사용 경고 방지용 타입 재수출 */
export type { Mats, FactoryBuild, ExteriorBuild, PlayerRig };
