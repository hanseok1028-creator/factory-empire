/**
 * 게임 시각(분) → 낮/노을/밤 조명 상태 (순수 함수).
 * 3D 씬의 태양·하늘·안개·실내등·가로등·별을 이 값 하나로 구동한다.
 */

export type DaylightPhase = "night" | "dawn" | "day" | "sunset" | "dusk";

export interface DaylightState {
  phase: DaylightPhase;
  minuteOfDay: number;
  /** 태양 고도 (도, -90 ~ 90) */
  sunElevationDeg: number;
  /** 태양 방향 단위벡터 (월드 좌표: +X 동, +Y 위, +Z 남) */
  sunDir: { x: number; y: number; z: number };
  /** 0(밤) ~ 1(한낮) */
  dayFactor: number;
  /** 0 ~ 1 (일출·일몰 무렵 최대) */
  goldenFactor: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  /** 실내 조명 세기 배율 (낮 0.4 ~ 밤 1.0) */
  interiorLightFactor: number;
  /** 가로등·외부 조명 점등 여부 */
  streetLightOn: boolean;
  /** 별 가시도 0 ~ 1 */
  starOpacity: number;
  /** 창문/스카이라이트 발광 세기 0.3 ~ 1 */
  windowGlow: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 0xRRGGBB 두 색을 t로 선형 보간 */
export function lerpHexColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return (r << 16) | (g << 8) | bl;
}

const PALETTE = {
  day: {
    skyTop: 0x2a6fd6,
    skyHorizon: 0xa9d3f5,
    skyBottom: 0x86a86e,
    sun: 0xfff3dc,
    hemiSky: 0xc4ddff,
    hemiGround: 0x6f7260,
    fog: 0xbcd9ef,
  },
  golden: {
    skyTop: 0x2b4c86,
    skyHorizon: 0xff9a52,
    skyBottom: 0x6c6a58,
    sun: 0xffb168,
    hemiSky: 0xffd0a6,
    hemiGround: 0x5b5147,
    fog: 0xe6a67a,
  },
  night: {
    skyTop: 0x050a18,
    skyHorizon: 0x14233f,
    skyBottom: 0x0a1220,
    sun: 0xa8bcff,
    hemiSky: 0x2c4068,
    hemiGround: 0x131922,
    fog: 0x0e1829,
  },
} as const;

export function getDaylight(minuteOfDay: number): DaylightState {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  // theta: 06:00 = 0 (일출, 동쪽), 12:00 = π/2 (남중), 18:00 = π (일몰, 서쪽), 00:00 = -π/2 (자정)
  const theta = ((m - 360) / 1440) * Math.PI * 2;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // 태양 방향: 동(+X) → 남(+Z) → 서(-X)
  const dx = cosT;
  const dy = sinT * 0.95;
  const dz = Math.abs(sinT) * 0.55 * (sinT > 0 ? 1 : 0.3) + 0.08;
  const len = Math.hypot(dx, dy, dz) || 1;
  const sunDir = { x: dx / len, y: dy / len, z: dz / len };
  const sunElevationDeg = (Math.asin(clamp(sunDir.y, -1, 1)) * 180) / Math.PI;

  const dayFactor = smoothstep(-0.07, 0.3, sinT);
  // 해가 지평선 근처일 때만 노을/여명 색
  const goldenFactor = clamp(1 - Math.abs(sinT) / 0.34, 0, 1) * (sinT > -0.16 ? 1 : 0);

  // 주간 ↔ 노을 블렌드
  const g = goldenFactor;
  const d = dayFactor;
  const n = 1 - d;

  const mix3 = (key: "skyTop" | "skyHorizon" | "skyBottom" | "sun" | "hemiSky" | "hemiGround" | "fog") => {
    const warm = lerpHexColor(PALETTE.day[key], PALETTE.golden[key], g);
    return lerpHexColor(warm, PALETTE.night[key], n);
  };

  const skyTop = mix3("skyTop");
  const skyHorizon = mix3("skyHorizon");
  const skyBottom = mix3("skyBottom");
  const sunColor = mix3("sun");
  const hemiSky = mix3("hemiSky");
  const hemiGround = mix3("hemiGround");
  const fogColor = mix3("fog");

  const sunIntensity = lerp(0.32, lerp(2.35, 2.0, g), d);
  const hemiIntensity = lerp(0.42, lerp(0.95, 0.72, g), d);
  const interiorLightFactor = 0.42 + 0.58 * (1 - d);
  const streetLightOn = d < 0.42;
  const starOpacity = clamp(1 - d * 2.4, 0, 1);
  const windowGlow = clamp(1 - d * 1.2, 0.25, 1);
  const fogNear = lerp(38, 62, d);
  const fogFar = lerp(130, 210, d);

  let phase: DaylightPhase;
  if (goldenFactor > 0.55) phase = m < 720 ? "dawn" : "sunset";
  else if (d < 0.02) phase = "night";
  else if (goldenFactor > 0.18 && m >= 720) phase = "sunset";
  else phase = "day";

  return {
    phase,
    minuteOfDay: m,
    sunElevationDeg,
    sunDir,
    dayFactor: d,
    goldenFactor: g,
    sunColor,
    sunIntensity,
    hemiSky,
    hemiGround,
    hemiIntensity,
    skyTop,
    skyHorizon,
    skyBottom,
    fogColor,
    fogNear,
    fogFar,
    interiorLightFactor,
    streetLightOn,
    starOpacity,
    windowGlow,
  };
}

export function getDaylightPhaseLabel(phase: DaylightPhase): string {
  switch (phase) {
    case "night":
      return "야간";
    case "dawn":
      return "일출";
    case "day":
      return "주간";
    case "sunset":
      return "노을";
    case "dusk":
      return "황혼";
  }
}
