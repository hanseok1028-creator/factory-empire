/**
 * 충돌·카메라 수학 (순수 함수, Three.js 비의존 — 단위 테스트 대상)
 * - 2D AABB(평면 충돌): 플레이어 원형 반경 + 축 분리 슬라이드
 * - 3D Ray-AABB 슬랩 교차: 3인칭 카메라 붐 충돌 보정
 * - 오빗 카메라(야우/피치/거리) 위치 계산과 클램프
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface AABB2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Box3Like {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface MoveResult {
  x: number;
  z: number;
  hitX: boolean;
  hitZ: boolean;
}

export function aabb2(minX: number, minZ: number, maxX: number, maxZ: number): AABB2 {
  return { minX: Math.min(minX, maxX), maxX: Math.max(minX, maxX), minZ: Math.min(minZ, maxZ), maxZ: Math.max(minZ, maxZ) };
}

/** 중심과 크기로 AABB2 생성 */
export function aabb2FromCenter(cx: number, cz: number, w: number, d: number): AABB2 {
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 };
}

export function box3(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Box3Like {
  return {
    minX: Math.min(minX, maxX),
    maxX: Math.max(minX, maxX),
    minY: Math.min(minY, maxY),
    maxY: Math.max(minY, maxY),
    minZ: Math.min(minZ, maxZ),
    maxZ: Math.max(minZ, maxZ),
  };
}

export function pointInAABB2(px: number, pz: number, b: AABB2, expand = 0): boolean {
  return px >= b.minX - expand && px <= b.maxX + expand && pz >= b.minZ - expand && pz <= b.maxZ + expand;
}

/**
 * 반지름 radius인 원을 dx, dz 만큼 이동시키며 AABB 목록과 충돌 처리.
 * X축 → Z축 순서로 분리 적용해 벽을 따라 미끄러진다.
 * 각 축은 스윕(이동 구간 전체) 검사이므로 한 번에 큰 이동이 들어와도 관통하지 않는다.
 */
export function resolveCircleMovement(
  pos: Vec2,
  radius: number,
  dx: number,
  dz: number,
  colliders: readonly AABB2[],
  bounds?: AABB2,
): MoveResult {
  let x = pos.x;
  let z = pos.z;
  let hitX = false;
  let hitZ = false;
  const EPS = 1e-9;

  // ── X축 ──
  if (dx !== 0) {
    let nx = x + dx;
    for (const b of colliders) {
      if (z <= b.minZ - radius + EPS || z >= b.maxZ + radius - EPS) continue; // Z 슬래브 밖
      const lo = b.minX - radius;
      const hi = b.maxX + radius;
      let clamped: number | null = null;
      if (x >= lo - EPS && x <= hi + EPS) {
        // 이미 겹쳐 있거나 경계에 닿은 상태: 가까운 바깥쪽으로
        clamped = x - lo <= hi - x ? Math.min(nx, lo) : Math.max(nx, hi);
      } else if (dx > 0 && x < lo && nx > lo) {
        clamped = lo;
      } else if (dx < 0 && x > hi && nx < hi) {
        clamped = hi;
      }
      if (clamped !== null) {
        if (clamped !== nx) hitX = true;
        nx = clamped;
      }
    }
    if (bounds) {
      if (nx < bounds.minX + radius) {
        nx = bounds.minX + radius;
        hitX = true;
      } else if (nx > bounds.maxX - radius) {
        nx = bounds.maxX - radius;
        hitX = true;
      }
    }
    x = nx;
  }

  // ── Z축 ──
  if (dz !== 0) {
    let nz = z + dz;
    for (const b of colliders) {
      if (x <= b.minX - radius + EPS || x >= b.maxX + radius - EPS) continue; // X 슬래브 밖
      const lo = b.minZ - radius;
      const hi = b.maxZ + radius;
      let clamped: number | null = null;
      if (z >= lo - EPS && z <= hi + EPS) {
        clamped = z - lo <= hi - z ? Math.min(nz, lo) : Math.max(nz, hi);
      } else if (dz > 0 && z < lo && nz > lo) {
        clamped = lo;
      } else if (dz < 0 && z > hi && nz < hi) {
        clamped = hi;
      }
      if (clamped !== null) {
        if (clamped !== nz) hitZ = true;
        nz = clamped;
      }
    }
    if (bounds) {
      if (nz < bounds.minZ + radius) {
        nz = bounds.minZ + radius;
        hitZ = true;
      } else if (nz > bounds.maxZ - radius) {
        nz = bounds.maxZ - radius;
        hitZ = true;
      }
    }
    z = nz;
  }

  return { x, z, hitX, hitZ };
}

/**
 * 레이(origin + t*dir)와 AABB의 교차 거리 t (>=0). padding은 박스를 바깥으로 확장.
 * 시작점이 박스 내부면 0을 반환, 교차 없으면 null.
 */
export function rayAABBIntersect(origin: Vec3, dir: Vec3, box: Box3Like, padding = 0): number | null {
  const minX = box.minX - padding;
  const maxX = box.maxX + padding;
  const minY = box.minY - padding;
  const maxY = box.maxY + padding;
  const minZ = box.minZ - padding;
  const maxZ = box.maxZ + padding;

  let tMin = -Infinity;
  let tMax = Infinity;

  const axes: [number, number, number, number][] = [
    [origin.x, dir.x, minX, maxX],
    [origin.y, dir.y, minY, maxY],
    [origin.z, dir.z, minZ, maxZ],
  ];

  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMax < 0) return null;
  return tMin >= 0 ? tMin : 0;
}

/**
 * 3인칭 카메라 붐 길이 보정.
 * pivot(캐릭터 머리) → 카메라 방향(dirToCamera, 단위벡터)으로 뻗을 때
 * 장애물에 가장 먼저 닿는 거리에서 여유(padding)를 뺀 값을 반환.
 * 최소 minDist 보장, 최대 desiredDist.
 */
export function computeThirdPersonBoom(
  pivot: Vec3,
  dirToCamera: Vec3,
  desiredDist: number,
  boxes: readonly Box3Like[],
  padding = 0.25,
  minDist = 1.0,
  clearance = 0.12,
): number {
  const len = Math.hypot(dirToCamera.x, dirToCamera.y, dirToCamera.z) || 1;
  const dir = { x: dirToCamera.x / len, y: dirToCamera.y / len, z: dirToCamera.z / len };
  let nearest = Infinity;
  for (const b of boxes) {
    const hit = rayAABBIntersect(pivot, dir, b, padding);
    if (hit !== null && hit < nearest) nearest = hit;
  }
  if (nearest === Infinity) return desiredDist;
  const allowed = nearest - clearance;
  return Math.min(desiredDist, Math.max(minDist, allowed));
}

/* ────────────────────────── 오빗 카메라 수학 ────────────────────────── */

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 각도를 (-π, π] 로 정규화 */
export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

/** 최단 경로 각도 보간 */
export function lerpAngle(from: number, to: number, t: number): number {
  const diff = wrapAngle(to - from);
  return from + diff * clamp(t, 0, 1);
}

/**
 * 야우(yaw) 기준 수평 전방 벡터. yaw=0 → 북(-Z), yaw=+90° → 동(+X).
 */
export function yawForward(yaw: number): Vec3 {
  return { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
}

/** 1인칭 시선 방향 (lookPitch > 0 = 위쪽) */
export function firstPersonLookDir(yaw: number, lookPitch: number): Vec3 {
  const cp = Math.cos(lookPitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(lookPitch), z: -Math.cos(yaw) * cp };
}

/** 오빗 카메라: target 기준 yaw(방위)·pitch(카메라 고도, >0 위)·dist 위치 */
export function orbitCameraPosition(target: Vec3, yaw: number, pitch: number, dist: number): Vec3 {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    x: target.x - Math.sin(yaw) * cp * dist,
    y: target.y + sp * dist,
    z: target.z + Math.cos(yaw) * cp * dist,
  };
}

/** 오빗 카메라 → target 방향 단위벡터 */
export function orbitCameraDirection(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: -Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export interface OrbitLimits {
  minPitch: number;
  maxPitch: number;
  minDist: number;
  maxDist: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface OrbitValues {
  yaw: number;
  pitch: number;
  dist: number;
  target: Vec2;
}

/** 오빗 파라미터를 허용 범위로 클램프 */
export function clampOrbit(values: OrbitValues, limits: OrbitLimits): OrbitValues {
  return {
    yaw: wrapAngle(values.yaw),
    pitch: clamp(values.pitch, limits.minPitch, limits.maxPitch),
    dist: clamp(values.dist, limits.minDist, limits.maxDist),
    target: {
      x: clamp(values.target.x, limits.bounds.minX, limits.bounds.maxX),
      z: clamp(values.target.z, limits.bounds.minZ, limits.bounds.maxZ),
    },
  };
}
