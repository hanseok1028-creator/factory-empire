/**
 * 절차적 PBR 텍스처 생성 (CanvasTexture)
 * - 콘크리트/에폭시 바닥, 안전 보행 통로(녹색+노랑), 위험 해칭 구역, 철골 벽면, 아스팔트,
 *   골판지/완제품 박스/금속 패널/셔터/위험 줄무늬, 고해상도 한국어 간판까지 모두 코드로 그린다.
 * - 모든 텍스처는 한 번 생성해 재사용한다.
 */
import * as THREE from "three";

export const KFONT =
  '"Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", "NanumGothic", sans-serif';

const cache = new Map<string, THREE.Texture>();

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas context를 만들 수 없습니다");
  return [c, ctx];
}

/** 결정적 난수 (LCG) */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface TexOpts {
  repeat?: [number, number];
  rotation?: number;
  clamp?: boolean;
  aniso?: number;
}

function finish(canvas: HTMLCanvasElement, key: string, opts: TexOpts = {}): THREE.CanvasTexture {
  const existing = cache.get(key) as THREE.CanvasTexture | undefined;
  if (existing) return existing;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  if (opts.rotation) {
    t.center.set(0.5, 0.5);
    t.rotation = opts.rotation;
  }
  t.anisotropy = opts.aniso ?? 4;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}

function speckle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: string[],
  count: number,
  minR: number,
  maxR: number,
  seed: number,
  alpha = 0.25,
): void {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.35 + r() * 0.65);
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const x = r() * w;
    const y = r() * h;
    const rad = minR + r() * (maxR - minR);
    // 타일 경계에서도 이어지도록 ±1 반복
    for (const ox of [0, -w, w]) {
      for (const oy of [0, -h, h]) {
        if (x + ox + rad < 0 || x + ox - rad > w || y + oy + rad < 0 || y + oy - rad > h) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/* ────────────────────────── 바닥 ────────────────────────── */

/** 실내 에폭시 콘크리트 바닥 */
export function concreteFloorTexture(repeat: [number, number] = [6, 4]): THREE.CanvasTexture {
  const key = `concreteFloor:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(512, 512);
  const r = rng(11);
  ctx.fillStyle = "#8d9499";
  ctx.fillRect(0, 0, 512, 512);
  // 큰 얼룩
  for (let i = 0; i < 14; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 60 + r() * 120;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() > 0.5;
    g.addColorStop(0, dark ? "rgba(60,68,74,0.16)" : "rgba(215,222,226,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  speckle(ctx, 512, 512, ["#6f767c", "#a9b0b5", "#7d858b", "#c4cace"], 900, 1, 4, 21, 0.22);
  // 콘크리트 신축 줄눈 (타일 경계)
  ctx.strokeStyle = "rgba(70,76,82,0.85)";
  ctx.lineWidth = 4;
  ctx.strokeRect(1, 1, 510, 510);
  ctx.strokeStyle = "rgba(200,206,210,0.25)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, 504, 504);
  return finish(c, key, { repeat });
}

/** 야드 콘크리트 (확장 줄눈 격자 + 타이어 자국) */
export function apronConcreteTexture(repeat: [number, number] = [5, 2.2]): THREE.CanvasTexture {
  const key = `apron:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(512, 512);
  const r = rng(31);
  ctx.fillStyle = "#9aa1a4";
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, ["#7d858a", "#b4bbbf", "#8b9297", "#c6cccf"], 1100, 1, 4, 33, 0.22);
  for (let i = 0; i < 8; i++) {
    const x = r() * 512;
    const g = ctx.createRadialGradient(x, r() * 512, 0, x, 256, 200);
    g.addColorStop(0, "rgba(60,64,68,0.10)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  ctx.strokeStyle = "rgba(88,94,99,0.8)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(512, 2);
  ctx.moveTo(2, 0);
  ctx.lineTo(2, 512);
  ctx.stroke();
  ctx.strokeStyle = "rgba(220,224,226,0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(512, 6);
  ctx.moveTo(6, 0);
  ctx.lineTo(6, 512);
  ctx.stroke();
  return finish(c, key, { repeat });
}

/** 아스팔트 */
export function asphaltTexture(repeat: [number, number] = [18, 2]): THREE.CanvasTexture {
  const key = `asphalt:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(512, 512);
  const r = rng(41);
  ctx.fillStyle = "#2e3338";
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, ["#22262a", "#42484e", "#585f66", "#1b1f22", "#6a7178"], 2600, 0.8, 2.6, 43, 0.5);
  // 균열
  ctx.strokeStyle = "rgba(18,20,22,0.55)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    let x = r() * 512;
    let y = r() * 512;
    ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (r() - 0.5) * 90;
      y += (r() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return finish(c, key, { repeat });
}

/** 잔디 */
export function grassTexture(repeat: [number, number] = [70, 70]): THREE.CanvasTexture {
  const key = `grass:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#557f3e";
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, ["#466f33", "#65924b", "#3d612c", "#76a15a", "#5a8644"], 1600, 1, 3.5, 51, 0.55);
  return finish(c, key, { repeat });
}

/** 안전 보행 통로 (녹색 에폭시 + 노란 경계선) */
export function walkwayTexture(repeat: [number, number] = [11, 1], rotated = false): THREE.CanvasTexture {
  const key = `walkway:${repeat.join(",")}:${rotated}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#2c8a58";
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, ["#247750", "#35a068", "#1f6843", "#3fae76"], 420, 1, 3, 61, 0.35);
  // 양쪽 가장자리 노란 선
  ctx.fillStyle = "#f2bf2c";
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 234, 256, 22);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, 22, 256, 2);
  ctx.fillRect(0, 232, 256, 2);
  return finish(c, key, { repeat, rotation: rotated ? Math.PI / 2 : 0 });
}

/** 위험 구역 (노랑·검정 대각선 해칭 테두리 + 반투명 노랑 내부) */
export function hazardZoneTexture(): THREE.CanvasTexture {
  const key = "hazardZone";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  // 내부 은은한 노랑
  ctx.fillStyle = "rgba(245,190,40,0.10)";
  ctx.fillRect(26, 26, 460, 460);
  // 테두리 해칭
  const bw = 26;
  const stripe = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = "#f2bf2c";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#1d2126";
    for (let i = -h; i < w + h; i += 48) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + 24, y + h);
      ctx.lineTo(x + i + 24 + h, y);
      ctx.lineTo(x + i + h, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
  stripe(0, 0, 512, bw);
  stripe(0, 512 - bw, 512, bw);
  stripe(0, 0, bw, 512);
  stripe(512 - bw, 0, bw, 512);
  return finish(c, key, { clamp: true });
}

/** 위험 줄무늬 (불투명, 기계 받침·문틀용) */
export function hazardStripeTexture(repeat: [number, number] = [3, 1]): THREE.CanvasTexture {
  const key = `hazardStripe:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 128);
  ctx.fillStyle = "#f2bf2c";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#1d2126";
  for (let i = -128; i < 256 + 128; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 32, 128);
    ctx.lineTo(i + 32 + 128, 0);
    ctx.lineTo(i + 128, 0);
    ctx.closePath();
    ctx.fill();
  }
  return finish(c, key, { repeat });
}

/* ────────────────────────── 벽 · 금속 ────────────────────────── */

/** 실내외 철골 골판지 벽면 (수직 골) */
export function corrugatedWallTexture(repeat: [number, number] = [8, 2], tint: "inner" | "outer" = "outer"): THREE.CanvasTexture {
  const key = `corrugated:${tint}:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  const base = tint === "inner" ? ["#d7dde1", "#eef2f4", "#b3bcc3", "#c9d1d7"] : ["#c2cad0", "#e3e9ed", "#99a4ad", "#b2bcc4"];
  for (let x = 0; x < 256; x += 32) {
    const g = ctx.createLinearGradient(x, 0, x + 32, 0);
    g.addColorStop(0, base[2]);
    g.addColorStop(0.28, base[1]);
    g.addColorStop(0.6, base[0]);
    g.addColorStop(1, base[2]);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 32, 256);
  }
  // 세로 이음매
  ctx.fillStyle = "rgba(70,80,90,0.35)";
  ctx.fillRect(0, 0, 3, 256);
  // 얼룩
  speckle(ctx, 256, 256, ["#8f9aa3", "#f4f7f9"], 120, 2, 10, 71, 0.09);
  return finish(c, key, { repeat });
}

/** 도장 강판 (기계 외함) */
export function metalPanelTexture(repeat: [number, number] = [2, 1], base = "#dfe5ea"): THREE.CanvasTexture {
  const key = `panel:${base}:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, ["#ffffff", "#b9c2c9", "#cfd7dd"], 200, 2, 14, 81, 0.12);
  // 패널 이음매 + 리벳
  ctx.strokeStyle = "rgba(90,104,116,0.5)";
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, 250, 250);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();
  ctx.fillStyle = "rgba(70,82,94,0.55)";
  for (const [x, y] of [
    [14, 14],
    [242, 14],
    [14, 242],
    [242, 242],
    [128, 14],
    [128, 242],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, key, { repeat });
}

/** 셔터 슬랫 (가로 줄) */
export function shutterTexture(repeat: [number, number] = [1, 5]): THREE.CanvasTexture {
  const key = `shutter:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(128, 256);
  for (let y = 0; y < 256; y += 32) {
    const g = ctx.createLinearGradient(0, y, 0, y + 32);
    g.addColorStop(0, "#aeb6bd");
    g.addColorStop(0.25, "#e4e9ed");
    g.addColorStop(0.7, "#c7cfd5");
    g.addColorStop(1, "#6f777e");
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 128, 32);
  }
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(0, 0, 10, 256);
  return finish(c, key, { repeat });
}

/* ────────────────────────── 상자 · 소품 ────────────────────────── */

/** 골판지 상자 (테이프 + 인쇄 라벨) */
export function cardboardTexture(repeat: [number, number] = [1, 1]): THREE.CanvasTexture {
  const key = `cardboard:${repeat.join(",")}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#b98a56";
  ctx.fillRect(0, 0, 256, 256);
  // 골판지 결
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? "rgba(90,60,30,0.10)" : "rgba(255,230,190,0.08)";
    ctx.fillRect(0, y, 256, 3);
  }
  speckle(ctx, 256, 256, ["#a1733f", "#c99a66"], 160, 1, 5, 91, 0.15);
  // 포장 테이프
  ctx.fillStyle = "rgba(214,190,150,0.85)";
  ctx.fillRect(104, 0, 48, 256);
  ctx.fillStyle = "rgba(120,90,50,0.35)";
  ctx.fillRect(104, 0, 2, 256);
  ctx.fillRect(150, 0, 2, 256);
  // 인쇄 라벨
  ctx.fillStyle = "rgba(40,32,24,0.82)";
  ctx.font = `bold 30px ${KFONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("한빛정밀", 16, 214);
  ctx.font = `20px ${KFONT}`;
  ctx.fillText("탄소강 블랭크 3.2T", 16, 240);
  // 취급 표시
  ctx.strokeStyle = "rgba(40,32,24,0.8)";
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 26, 62, 54);
  ctx.beginPath();
  ctx.moveTo(30, 68);
  ctx.lineTo(49, 40);
  ctx.lineTo(68, 68);
  ctx.stroke();
  return finish(c, key, { repeat });
}

/** 완제품 박스 HB-100 (흰+파랑) */
export function productBoxTexture(): THREE.CanvasTexture {
  const key = "productBox";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#f1f4f7";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#1f4f8f";
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillRect(0, 216, 256, 40);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 44px ${KFONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HB-100", 128, 34);
  ctx.fillStyle = "#1a2f47";
  ctx.font = `bold 34px ${KFONT}`;
  ctx.fillText("한빛정밀", 128, 118);
  ctx.font = `20px ${KFONT}`;
  ctx.fillText("정밀 브래킷 · 5개입", 128, 158);
  ctx.strokeStyle = "#1f4f8f";
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 74, 232, 130);
  ctx.fillStyle = "#ffffff";
  ctx.font = `22px ${KFONT}`;
  ctx.fillText("MADE IN KOREA", 128, 238);
  // 바코드
  ctx.fillStyle = "#16202c";
  for (let i = 0; i < 22; i++) {
    const w = 2 + ((i * 7) % 4);
    ctx.fillRect(172 + i * 3, 168, w, 26);
  }
  return finish(c, key, { clamp: true });
}

/** 자판기 전면 */
export function vendingTexture(): THREE.CanvasTexture {
  const key = "vending";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 512);
  ctx.fillStyle = "#c8202a";
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#c8202a";
  ctx.font = `bold 38px ${KFONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("음료 자판기", 128, 34);
  // 진열창
  ctx.fillStyle = "#132030";
  ctx.fillRect(20, 84, 170, 280);
  const colors = ["#37b6ff", "#ff9d2e", "#35c46a", "#f04e6a", "#f6d23c", "#8c6cf0"];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = colors[(row * 4 + col) % colors.length];
      ctx.fillRect(30 + col * 40, 100 + row * 64, 26, 46);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(35 + col * 40, 106 + row * 64, 5, 30);
    }
  }
  // 버튼부
  ctx.fillStyle = "#2a2f35";
  ctx.fillRect(198, 84, 46, 280);
  ctx.fillStyle = "#f6d23c";
  for (let i = 0; i < 6; i++) ctx.fillRect(206, 100 + i * 40, 30, 16);
  // 출고구
  ctx.fillStyle = "#1a1f25";
  ctx.fillRect(20, 392, 170, 70);
  ctx.fillStyle = "#9aa4ad";
  ctx.fillRect(26, 398, 158, 10);
  // 하단
  ctx.fillStyle = "#8f151d";
  ctx.fillRect(0, 476, 256, 36);
  return finish(c, key, { clamp: true });
}

/** 사무실 모니터 화면 (생산 대시보드) */
export function monitorTexture(): THREE.CanvasTexture {
  const key = "monitor";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 160);
  ctx.fillStyle = "#0b1b2e";
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = "#4cc9f0";
  ctx.font = `bold 18px ${KFONT}`;
  ctx.textAlign = "left";
  ctx.fillText("생산 현황", 14, 26);
  ctx.fillStyle = "#35d08a";
  ctx.font = `bold 26px ${KFONT}`;
  ctx.fillText("가동 100%", 14, 62);
  const bars = [42, 78, 58, 96, 70, 88];
  for (let i = 0; i < bars.length; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#4cc9f0" : "#f5b93b";
    ctx.fillRect(14 + i * 38, 140 - bars[i] * 0.6, 24, bars[i] * 0.6);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.strokeRect(4, 4, 248, 152);
  return finish(c, key, { clamp: true });
}

/** 화이트보드 */
export function whiteboardTexture(): THREE.CanvasTexture {
  const key = "whiteboard";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(512, 256);
  ctx.fillStyle = "#f7f9fa";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#1d4f91";
  ctx.font = `bold 40px ${KFONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("3월 생산 목표", 24, 22);
  ctx.fillStyle = "#2a3340";
  ctx.font = `26px ${KFONT}`;
  ctx.fillText("· HB-100 : 1,200개", 28, 84);
  ctx.fillText("· 불량률 : 0.5% 이하", 28, 124);
  ctx.fillText("· 납기 : 매주 금요일", 28, 164);
  ctx.strokeStyle = "#d33b3b";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(360, 120);
  ctx.lineTo(480, 200);
  ctx.moveTo(480, 120);
  ctx.lineTo(360, 200);
  ctx.stroke();
  ctx.strokeStyle = "#8a96a3";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 246);
  return finish(c, key, { clamp: true });
}

/* ────────────────────────── 간판 ────────────────────────── */

export interface SignOptions {
  w?: number;
  h?: number;
  bg?: string;
  bg2?: string;
  fg?: string;
  accent?: string;
  sub?: string;
  subColor?: string;
  fontSize?: number;
  border?: boolean;
  leftBar?: boolean;
}

/** 고해상도 한국어 간판 텍스처 */
export function createSignTexture(text: string, opts: SignOptions = {}): THREE.CanvasTexture {
  const key = `sign:${text}:${JSON.stringify(opts)}`;
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const w = opts.w ?? 1024;
  const h = opts.h ?? 256;
  const [c, ctx] = createCanvas(w, h);
  const bg = opts.bg ?? "#12335c";
  const bg2 = opts.bg2 ?? bg;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, bg2);
  g.addColorStop(1, bg);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 미세한 금속 질감
  const r = rng(text.length * 7919 + w);
  ctx.globalAlpha = 0.06;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = r() > 0.5 ? "#ffffff" : "#000000";
    ctx.fillRect(0, r() * h, w, 1 + r() * 2);
  }
  ctx.globalAlpha = 1;
  if (opts.leftBar) {
    ctx.fillStyle = opts.accent ?? "#f5b93b";
    ctx.fillRect(0, 0, Math.round(w * 0.035), h);
  }
  if (opts.border !== false) {
    ctx.strokeStyle = opts.accent ?? "rgba(255,255,255,0.35)";
    ctx.lineWidth = Math.max(4, Math.round(h * 0.025));
    ctx.strokeRect(ctx.lineWidth / 2 + 2, ctx.lineWidth / 2 + 2, w - ctx.lineWidth - 4, h - ctx.lineWidth - 4);
  }
  const fg = opts.fg ?? "#ffffff";
  const hasSub = !!opts.sub;
  const mainSize = opts.fontSize ?? Math.round(h * (hasSub ? 0.46 : 0.56));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${mainSize}px ${KFONT}`;
  // 합성 볼드 (Noto Sans CJK KR Regular만 있어도 굵게 보이도록 stroke 후 fill)
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, mainSize * 0.055);
  ctx.strokeStyle = fg;
  const mainY = hasSub ? h * 0.42 : h * 0.52;
  // 자동 축소: 텍스트 폭이 캔버스의 88%를 넘으면 줄임
  let size = mainSize;
  while (ctx.measureText(text).width > w * 0.88 && size > 20) {
    size -= 2;
    ctx.font = `bold ${size}px ${KFONT}`;
    ctx.lineWidth = Math.max(2, size * 0.055);
  }
  ctx.strokeText(text, w / 2, mainY);
  ctx.fillText(text, w / 2, mainY);
  if (hasSub && opts.sub) {
    const subSize = Math.round(h * 0.17);
    ctx.font = `bold ${subSize}px ${KFONT}`;
    ctx.fillStyle = opts.subColor ?? opts.accent ?? "rgba(255,255,255,0.85)";
    ctx.fillText(opts.sub, w / 2, h * 0.78);
  }
  return finish(c, key, { clamp: true });
}

/** 매다는 간판(양면)용 밝은 배경 간판 */
export function createHangingSignTexture(text: string, accent = "#2f9e68", sub?: string): THREE.CanvasTexture {
  return createSignTexture(text, {
    w: 768,
    h: 192,
    bg: "#101820",
    bg2: "#1a2836",
    fg: "#ffffff",
    accent,
    leftBar: true,
    sub,
    subColor: accent,
    fontSize: 84,
  });
}

/* ────────────────────────── 도로 표지 · 빛 ────────────────────────── */

/** 도로 중앙 점선 (투명 배경) */
export function dashedLineTexture(): THREE.CanvasTexture {
  const key = "dashed";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 32);
  ctx.clearRect(0, 0, 256, 32);
  ctx.fillStyle = "#e9e6d8";
  ctx.fillRect(0, 4, 150, 24);
  return finish(c, key, { repeat: [1, 1] });
}

/** 원형 빛 풀 (가로등 바닥 조명) */
export function lightPoolTexture(): THREE.CanvasTexture {
  const key = "lightPool";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
  g.addColorStop(0, "rgba(255,236,190,0.85)");
  g.addColorStop(0.4, "rgba(255,225,160,0.35)");
  g.addColorStop(1, "rgba(255,220,150,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finish(c, key, { clamp: true });
}

/** 절단 스파크 글로우 (가산 혼합) */
export function sparkTexture(): THREE.CanvasTexture {
  const key = "spark";
  if (cache.has(key)) return cache.get(key) as THREE.CanvasTexture;
  const [c, ctx] = createCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,230,1)");
  g.addColorStop(0.25, "rgba(255,190,80,0.9)");
  g.addColorStop(0.6, "rgba(255,110,20,0.35)");
  g.addColorStop(1, "rgba(255,80,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finish(c, key, { clamp: true });
}

export function disposeTextureCache(): void {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
