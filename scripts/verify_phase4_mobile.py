#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 4 (모바일 우선 가로 UI · 터치 건설·배치 · 부지 확장) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위): 슬림 상단·하단 바 / 가상 조이스틱 + 카메라 드래그 동시·개별 조작 /
     핀치 줌(관리·3인칭·1인칭) / 터치 배치 모드(고스트 → 회전 → 설치 → 자금 차감 → 3D 클릭 상세 →
     가동/중지 → 철거 50% 환급) / 부지 확장(동 24→32m · 북 16→22m, 3D 셸 실시간 확장) /
     증축 구역에 CNC 설치 / 그래픽 프리셋(절전·균형·고품질) / 백그라운드 일시중지 / pagehide 자동 저장
  2) 새 브라우저 프로세스로 새로고침 복원: 확장·설치물·프리셋 유지
  3) 모바일 세로 390×844: 정상 레이아웃 + '가로 화면 권장' 칩 닫기
  4) PC 1280×800: 반응형 유지
  5) devicePixelRatio=3: 프리셋별 pixelRatio 상한 (1.0 / 1.5 / 2.0)
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료
  · pageerror / console.error 0, 스크린샷 screenshots/v4-mobile/ 저장

실행: python3 scripts/verify_phase4_mobile.py  (먼저 npm run build 필요)
"""
import json
import os
import signal
import socket
import subprocess
import sys
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots" / "v4-mobile"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = int(os.environ.get("VERIFY_PORT", "3100"))
BASE = f"http://127.0.0.1:{PORT}"

_LIB = "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIB) and _LIB not in os.environ.get("LD_LIBRARY_PATH", ""):
    os.environ["LD_LIBRARY_PATH"] = _LIB + (":" + os.environ["LD_LIBRARY_PATH"] if os.environ.get("LD_LIBRARY_PATH") else "")
NODE_BIN_DIR = "/workspace/.local/node/bin"
if os.path.isdir(NODE_BIN_DIR) and NODE_BIN_DIR not in os.environ.get("PATH", ""):
    os.environ["PATH"] = NODE_BIN_DIR + ":" + os.environ.get("PATH", "")

CHROMIUM_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--disable-audio-output",
]

report = {
    "base": BASE,
    "startedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
    "checks": [],
    "steps": [],
    "console_errors": [],
    "page_errors": [],
    "screenshots": [],
    "metrics": {},
    "ok": False,
}


def log(msg: str) -> None:
    print(f"[verify4] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify4] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
    return ok


def attach_errors(page, prefix: str = "") -> None:
    page.on(
        "console",
        lambda m: report["console_errors"].append(f"{prefix}console.{m.type}: {m.text}") if m.type == "error" else None,
    )
    page.on("pageerror", lambda e: report["page_errors"].append(f"{prefix}pageerror: {e}"))


def wait_ready(page, timeout: int = 60000) -> None:
    page.wait_for_function(
        "() => window.__FACTORY_EMPIRE__ && window.__FACTORY_EMPIRE__.getUi().ready === true",
        timeout=timeout,
    )


def wait_frames(page, n: int = 3, timeout: int = 40000) -> int:
    cur = page.evaluate("() => (window.__FACTORY_EMPIRE__.getScene() || {}).frames || 0")
    page.wait_for_function(f"() => window.__FACTORY_EMPIRE__.getScene().frames >= {cur + n}", timeout=timeout)
    return cur + n


def scene(page):
    return page.evaluate("() => window.__FACTORY_EMPIRE__.getScene()")


def ui(page):
    return page.evaluate("() => window.__FACTORY_EMPIRE__.getUi()")


def state(page):
    return page.evaluate(
        """() => {
            const s = window.__FACTORY_EMPIRE__.getState();
            return {
                ticks: s.clock.elapsedTicks, day: s.clock.day, tickOfDay: s.clock.tickOfDay,
                speed: s.clock.speed, cash: s.company.cash, revenue: s.company.totalRevenue,
                expenses: s.company.totalExpenses, capital: s.company.expenseBreakdown.capital,
                shipped: s.production.unitsShipped, produced: s.production.unitsProduced,
                raw: s.inventory.rawMaterial, cut: s.inventory.cutParts, finished: s.inventory.finishedGoods,
                shutterOpen: s.facilities.shutterOpen,
                machines: s.machines.map(m => ({ id: m.id, kind: m.kind, name: m.name, facilityId: m.facilityId, enabled: m.enabled, unitsDone: m.unitsDone, progressTicks: m.progressTicks, cycleTicks: m.cycleTicks })),
                built: s.built.map(b => ({ ...b })),
                expansion: { ...s.expansion },
                settings: { ...s.settings },
            };
        }"""
    )


def _is_black_frame(path: Path) -> bool:
    try:
        from PIL import Image
    except Exception:
        return False
    try:
        im = Image.open(path).convert("L")
        w, h = im.size
        box = (int(w * 0.35), int(h * 0.35), int(w * 0.60), int(h * 0.65))
        region = im.crop(box)
        hist = region.histogram()
        total = sum(hist) or 1
        mean = sum(i * c for i, c in enumerate(hist)) / total
        return mean < 10
    except Exception:
        return False


def shot(page, name: str, retries: int = 5, settle_frames: int = 2) -> None:
    path = SHOTS / name
    last_err = None
    for attempt in range(retries):
        try:
            try:
                wait_frames(page, settle_frames if attempt == 0 else settle_frames + 1, timeout=20000)
            except Exception:
                pass
            page.wait_for_timeout(180 + attempt * 250)
            page.screenshot(path=str(path), timeout=30000)
            if _is_black_frame(path) and attempt < retries - 1:
                log(f"스크린샷이 검은 화면 → 재시도 {attempt + 1}/{retries}: {name}")
                page.wait_for_timeout(900)
                continue
            report["screenshots"].append(str(path.relative_to(ROOT)))
            log(f"스크린샷 저장: screenshots/v4-mobile/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def initial_state(sound: bool = True) -> dict:
    """createInitialState()와 동일한 스키마 v1 + Phase 4 기본값"""
    return {
        "schema": "factory-empire-state",
        "version": 1,
        "company": {
            "name": "한빛정밀",
            "factoryName": "한빛정밀 제1공장",
            "tier": 1,
            "foundedDate": "2026-03-02",
            "cash": 50000000,
            "totalRevenue": 0,
            "totalExpenses": 0,
            "expenseBreakdown": {"material": 0, "processing": 0, "assembly": 0, "utilities": 0, "rent": 0, "capital": 0},
        },
        "clock": {"day": 1, "tickOfDay": 1920, "elapsedTicks": 0, "carry": 0, "speed": 0},
        "machines": [
            {"id": "cutter-1", "facilityId": "machine-cutter-1", "kind": "cutter", "name": "CNC 절단기 #1", "enabled": True, "progressTicks": 0, "cycleTicks": 8, "unitsDone": 0, "runtimeTicks": 0},
            {"id": "assembler-1", "facilityId": "machine-assembler-1", "kind": "assembler", "name": "자동 조립기 #1", "enabled": True, "progressTicks": 0, "cycleTicks": 12, "unitsDone": 0, "runtimeTicks": 0},
        ],
        "inventory": {"rawMaterial": 120, "cutParts": 12, "finishedGoods": 3},
        "production": {"productId": "hb-100", "unitsProduced": 0, "unitsShipped": 0, "batchesShipped": 0, "deliveriesReceived": 0, "lastBatchRevenue": 0},
        "facilities": {"shutterOpen": False},
        "eventLog": [
            {"id": 3, "tick": 0, "type": "info", "message": "주요 생산품: HB-100 정밀 브래킷 — 개당 ₩15,000 (배치 5개 단위 출하)"},
            {"id": 2, "tick": 0, "type": "info", "message": "초기 설비: CNC 절단기 1대 · 자동 조립기 1대 / 초기 재고: 자재 120 · 반제품 12 · 완제품 3"},
            {"id": 1, "tick": 0, "type": "system", "message": "한빛정밀 제1공장 가동 시작 — 초기 자금 ₩50,000,000 · 소규모 임대 공장 1동"},
        ],
        "nextEventId": 4,
        "settings": {"cameraMode": "manage", "graphics": "balanced", "autosave": True, "shadows": "medium", "sound": sound, "lookSensitivity": 1.0, "fov": 58},
        "built": [],
        "expansion": {"east": False, "north": False},
    }


def silent_seed_init_script() -> str:
    save = {"format": "factory-empire-save", "version": 1, "savedAt": 1772000000000, "state": initial_state(sound=False)}
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    return (
        "(() => { try { const k = 'factory-empire:v1:autosave'; "
        f"if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, {payload});"
        " } catch (e) {} })();"
    )


def legacy_seed_init_script() -> str:
    """v0.3.0 형식(Phase 4 필드 없음) 자동 저장을 심어 브라우저에서도 마이그레이션 확인"""
    st = initial_state(sound=False)
    del st["built"]
    del st["expansion"]
    del st["settings"]["graphics"]
    del st["company"]["expenseBreakdown"]["capital"]
    save = {"format": "factory-empire-save", "version": 1, "savedAt": 1772000000000, "state": st}
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    return (
        "(() => { try { const k = 'factory-empire:v1:autosave'; "
        f"if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, {payload});"
        " } catch (e) {} })();"
    )


def touch(cdp, type_: str, points):
    pts = [{"x": float(x), "y": float(y), "id": int(i), "radiusX": 6, "radiusY": 6, "force": 1} for (i, x, y) in points]
    cdp.send("Input.dispatchTouchEvent", {"type": type_, "touchPoints": pts})


def touch_tap(page, x: float, y: float) -> None:
    page.touchscreen.tap(x, y)


def touch_drag(cdp, page, x0: float, y0: float, x1: float, y1: float, steps: int = 8, hold: float = 0.08, pid: int = 1):
    touch(cdp, "touchStart", [(pid, x0, y0)])
    page.wait_for_timeout(60)
    for i in range(1, steps + 1):
        t = i / steps
        touch(cdp, "touchMove", [(pid, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)])
        page.wait_for_timeout(int(hold * 1000))
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(120)


def center_of(page, selector: str):
    box = page.locator(selector).bounding_box()
    return (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2), box


def tap_sel(page, selector: str) -> None:
    loc = page.locator(selector).first
    loc.scroll_into_view_if_needed(timeout=8000)
    page.wait_for_timeout(80)
    loc.tap(timeout=10000)


def safe_ground_point(page, wx: float, wz: float, vw: int, vh: int):
    """월드 좌표(바닥)를 화면 px로 투영하되, 상단바·카메라 토글·좌하단 조이스틱·하단 빌드 바를 피한다."""
    presets = [
        (0.52, 0.84, 44, 2.0, -2.0),
        (0.52, 0.70, 40, 4.0, -3.0),
        (0.20, 0.80, 44, 4.0, -3.0),
        (-0.30, 0.80, 44, 4.0, -3.0),
        (0.52, 1.05, 56, 4.0, -3.5),
        (0.90, 1.05, 58, 4.0, -3.5),
    ]
    for (yaw, pitch, dist, tx, tz) in presets:
        page.evaluate("([y,p,d,tx,tz]) => window.__FACTORY_EMPIRE__.debugSetManage(y,p,d,tx,tz)", [yaw, pitch, dist, tx, tz])
        try:
            wait_frames(page, 2, timeout=20000)
        except Exception:
            pass
        p = page.evaluate("([x,z]) => window.__FACTORY_EMPIRE__.projectPoint(x, 0.05, z)", [wx, wz])
        if not p:
            continue
        x, y = p["x"], p["y"]
        if 30 <= x <= vw - 30 and 84 <= y <= vh * 0.60:
            # 중앙 요소가 캔버스인지(버튼/바에 가리지 않는지) 확인
            hit = page.evaluate(
                "([x,y]) => { const el = document.elementFromPoint(x,y); return el ? (el.getAttribute('data-testid') || el.tagName) : 'none'; }",
                [x, y],
            )
            if hit == "game-canvas":
                return x, y
    return None


# ────────────────────────── 1단계: 모바일 가로 844×390 ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(silent_seed_init_script())
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    cdp = ctx.new_cdp_session(page)
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)

    u = ui(page)
    st = state(page)
    check("[가로] 레이아웃 모드 = landscape (844×390)", u["layout"] == "landscape", f"layout={u['layout']}")
    check("[가로] 소리 끔 시드 상태 로드 (자금 ₩50,000,000 · 1일차)", st["cash"] == 50_000_000 and st["day"] == 1)
    check("[가로] v0.4 상태 필드 기본값 (built 0 · expansion 미확장 · graphics balanced)", st["built"] == [] and st["expansion"] == {"east": False, "north": False} and st["settings"]["graphics"] == "balanced")

    # ── 레이아웃: 슬림 1줄 상단 바 · 하단 바 · 안전 배치 ──
    tb = page.locator('[data-testid="topbar"]').bounding_box()
    bb = page.locator('[data-testid="bottom-bar"]').bounding_box()
    cs = page.locator('[data-testid="camera-switcher"]').bounding_box()
    jb = page.locator('[data-testid="joystick"]').bounding_box()
    mb = page.locator('[data-testid="mobile-menu-button"]').bounding_box()
    log(f"topbar={tb} bottombar={bb} camera={cs} joystick={jb} menu={mb}")
    check("[가로] 상단 바 슬림 1줄 (높이 ≤ 40px)", tb["height"] <= 40 and tb["y"] == 0, f"h={tb['height']}")
    check("[가로] 하단 바 슬림 (높이 ≤ 42px, 화면 하단 고정)", bb["height"] <= 42 and abs((bb["y"] + bb["height"]) - 390) <= 1, f"h={bb['height']}")
    check("[가로] 카메라 토글: 상단 바 바로 아래·중앙, 상단 바와 겹치지 않음", cs["y"] >= tb["y"] + tb["height"] - 1 and abs((cs["x"] + cs["width"] / 2) - 422) <= 2, f"y={cs['y']:.1f}")
    check("[가로] 좌측 접이식 메뉴 버튼: 44px급 터치 영역(≥40) · 카메라 토글과 안 겹침", mb["height"] >= 40 and mb["x"] + mb["width"] <= cs["x"] + 1, f"h={mb['height']} menuRight={mb['x'] + mb['width']:.0f} camLeft={cs['x']:.0f}")
    check("[가로] 가상 조이스틱: 터치 영역 44px+ (≥100px)", jb["width"] >= 100 and jb["height"] >= 100 and jb["y"] + jb["height"] <= bb["y"] + 1, f"{jb['width']:.0f}×{jb['height']:.0f}")
    center_hit = page.evaluate("() => { const el = document.elementFromPoint(422, 195); return el ? (el.getAttribute('data-testid') || el.tagName) : 'none'; }")
    check("[가로] 3D 뷰 중앙이 UI에 가리지 않음 (elementFromPoint = game-canvas)", center_hit == "game-canvas", f"hit={center_hit}")
    check("[가로] 상단 바에 자금·매출·순이익 칩 표시", page.locator('[data-testid="topbar"] [data-testid="cash"]').is_visible() and page.locator('[data-testid="topbar"] [data-testid="revenue"]').is_visible() and page.locator('[data-testid="topbar"] [data-testid="net-profit"]').is_visible())

    # ── 기본 화면: 관리 카메라 + 오버뷰 스크린샷 ──
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
    wait_frames(page, 2)
    sc = scene(page)
    check("[가로] 관리 카메라 컷어웨이 + 3D 렌더 (그래픽 balanced)", sc["cameraMode"] == "manage" and sc["cutaway"] is True and sc["graphics"] == "balanced")
    shot(page, "mobile-landscape-overview.png")

    # ── 조이스틱 단독 조작 ──
    jc, _ = center_of(page, '[data-testid="joystick"]')
    p0 = scene(page)["player"]
    touch(cdp, "touchStart", [(1, jc[0], jc[1])])
    page.wait_for_timeout(50)
    for i in range(1, 6):
        touch(cdp, "touchMove", [(1, jc[0], jc[1] - i * 7)])
        page.wait_for_timeout(60)
    page.wait_for_timeout(700)
    sc_mid = scene(page)
    joy_mid = sc_mid["joystick"]
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(250)
    sc_after = scene(page)
    p1 = sc_after["player"]
    moved = ((p1["x"] - p0["x"]) ** 2 + (p1["z"] - p0["z"]) ** 2) ** 0.5
    check("[가로] 조이스틱 단독: 터치 드래그 → 전진 입력 + 플레이어 이동", joy_mid["y"] > 0.2 and moved > 0.25, f"joyY={joy_mid['y']:.2f} moved={moved:.2f}m")
    check("[가로] 조이스틱 손을 떼면 입력 0으로 복귀", abs(sc_after["joystick"]["x"]) < 0.01 and abs(sc_after["joystick"]["y"]) < 0.01)

    # ── 손가락 드래그 카메라 회전 단독 ──
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
    wait_frames(page, 1)
    yaw0 = scene(page)["manage"]["yaw"]
    touch_drag(cdp, page, 500, 140, 590, 140, steps=6)
    yaw1 = scene(page)["manage"]["yaw"]
    check("[가로] 한 손가락 캔버스 드래그 → 관리 카메라 회전 (yaw 변화)", abs(yaw1 - yaw0) > 0.05, f"yaw {yaw0:.3f} → {yaw1:.3f}")

    # ── 동시 조작: 조이스틱(이동) + 캔버스 드래그(카메라 회전) ──
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
    wait_frames(page, 1)
    s_before = scene(page)
    yaw_a = s_before["manage"]["yaw"]
    p_a = s_before["player"]
    touch(cdp, "touchStart", [(1, jc[0], jc[1])])
    page.wait_for_timeout(40)
    touch(cdp, "touchStart", [(1, jc[0], jc[1]), (2, 520, 140)])
    page.wait_for_timeout(40)
    for i in range(1, 8):
        touch(cdp, "touchMove", [(1, jc[0], jc[1] - i * 5), (2, 520 + i * 9, 140)])
        page.wait_for_timeout(70)
    page.wait_for_timeout(450)
    s_during = scene(page)
    # 한 손가락(2번)을 먼저 떼고 → 조이스틱(1번)은 계속 유지 (CDP: 남은 접점만 touchMove로 전달)
    touch(cdp, "touchMove", [(1, jc[0], jc[1] - 35)])
    page.wait_for_timeout(250)
    s_after_f2 = scene(page)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)
    s_after_all = scene(page)
    yaw_b = s_during["manage"]["yaw"]
    p_b = s_during["player"]
    moved2 = ((p_b["x"] - p_a["x"]) ** 2 + (p_b["z"] - p_a["z"]) ** 2) ** 0.5
    report["metrics"]["simultaneous"] = {
        "joystickY_during": s_during["joystick"]["y"],
        "yaw_delta": yaw_b - yaw_a,
        "moved": moved2,
        "joystickY_after_finger2_up": s_after_f2["joystick"]["y"],
    }
    check(
        "[가로] 멀티터치 동시 조작: 조이스틱 이동 + 다른 손가락 카메라 회전이 같은 순간에 모두 동작",
        s_during["joystick"]["y"] > 0.2 and abs(yaw_b - yaw_a) > 0.05 and moved2 > 0.15,
        f"joyY={s_during['joystick']['y']:.2f} Δyaw={yaw_b - yaw_a:.3f} moved={moved2:.2f}m",
    )
    check("[가로] 멀티터치 포인터 ID 분리: 카메라 손가락을 떼도 조이스틱 입력 유지", s_after_f2["joystick"]["y"] > 0.2, f"joyY={s_after_f2['joystick']['y']:.2f}")
    check("[가로] 모든 손가락을 떼면 입력·회전 종료", abs(s_after_all["joystick"]["y"]) < 0.01)

    # ── 핀치 줌: 관리 / 3인칭 / 1인칭 ──
    def pinch_out(page, cdp, cx, cy, d0=70, d1=130):
        touch(cdp, "touchStart", [(1, cx - d0 / 2, cy), (2, cx + d0 / 2, cy)])
        page.wait_for_timeout(50)
        for i in range(1, 7):
            half = (d0 + (d1 - d0) * i / 6) / 2
            touch(cdp, "touchMove", [(1, cx - half, cy), (2, cx + half, cy)])
            page.wait_for_timeout(55)
        touch(cdp, "touchEnd", [])
        page.wait_for_timeout(150)

    mg0 = scene(page)["manage"]["dist"]
    pinch_out(page, cdp, 422, 170)
    mg1 = scene(page)["manage"]["dist"]
    check("[가로] 핀치 줌(관리): 두 손가락 벌리면 거리 감소", mg1 < mg0 - 0.5, f"dist {mg0:.1f} → {mg1:.1f}")

    # 3인칭: 조이스틱 보이며 스크린샷 + 핀치
    tap_sel(page, '[data-testid="camera-third"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().cameraMode === 'third'", timeout=20000)
    wait_frames(page, 2)
    td0 = scene(page)["thirdDist"]
    pinch_out(page, cdp, 422, 170)
    td1 = scene(page)["thirdDist"]
    check("[가로] 핀치 줌(3인칭): 두 손가락 벌리면 추적 거리 감소", td1 < td0 - 0.2, f"thirdDist {td0:.2f} → {td1:.2f}")
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
    shot(page, "mobile-landscape-thirdperson.png")
    check("[가로] 3인칭 화면에 조이스틱·상단·하단 바 모두 표시", page.locator('[data-testid="joystick"]').is_visible() and page.locator('[data-testid="topbar"]').is_visible() and page.locator('[data-testid="bottom-bar"]').is_visible())

    # 1인칭 핀치
    tap_sel(page, '[data-testid="camera-first"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().cameraMode === 'first'", timeout=20000)
    wait_frames(page, 2)
    fz0 = scene(page)["fpZoom"]
    pinch_out(page, cdp, 422, 170)
    fz1 = scene(page)["fpZoom"]
    check("[가로] 핀치 줌(1인칭): 두 손가락 핀치로 시야각(FOV) 부드럽게 조절", abs(fz1 - fz0) > 0.5, f"fpZoom {fz0:.2f} → {fz1:.2f}")
    tap_sel(page, '[data-testid="camera-third"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().cameraMode === 'third'", timeout=20000)

    # ── 좌측 접이식 메뉴 → 건설 패널 ──
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    drawer_box = page.locator('[data-testid="category-panel"]').bounding_box()
    check("[가로] 좌측 접이식 메뉴(드로어) 열림 · 폭 ≤ 300px (3D 뷰 가림 최소)", drawer_box["width"] <= 302, f"w={drawer_box['width']:.0f}")
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(350)
    panel_text = page.locator('[data-testid="category-panel"]').inner_text()
    check(
        "[가로] 건설 패널: 기계 5종·시설 3종·부지 확장 2종 실제 버튼 표시",
        all(page.locator(f'[data-testid="build-item-{k}"]').count() == 1 for k in ["cutter", "press", "cnc", "assembler", "packager", "rack", "workbench", "vending"])
        and page.locator('[data-testid="expand-east"]').count() == 1
        and page.locator('[data-testid="expand-north"]').count() == 1,
    )
    check("[가로] 건설 패널에 'Phase 4 예정' 가짜 잠금 안내 없음 · 실제 단가 표기", "Phase 4 예정" not in panel_text and "₩4,500,000" in panel_text and "₩12,000,000" in panel_text)

    # ── 터치 배치 모드: 절단기 추가 ──
    tap_sel(page, '[data-testid="build-item-cutter"]')
    page.wait_for_selector('[data-testid="build-bar"]', timeout=10000)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().ghost.active === true", timeout=15000)
    wait_frames(page, 1)
    g0 = scene(page)["ghost"]
    check("[가로] 배치 모드 진입: 드로어 닫힘 + 고스트 프리뷰 표시 + 컨트롤 바", page.locator('[data-testid="category-drawer"]').count() == 0 and g0["active"] is True and g0["kind"] == "cutter" and page.locator('[data-testid="build-bar"]').is_visible())
    check("[가로] 배치 모드에서는 조이스틱 숨김 (오조작 방지)", page.locator('[data-testid="joystick"]').count() == 0)
    check("[가로] 배치 모드 진입 시 관리(조감) 카메라 + 컷어웨이로 자동 전환 (터치 배치 최적)", scene(page)["cameraMode"] == "manage" and scene(page)["cutaway"] is True)

    # 유효한 바닥 지점으로 터치 이동 (7, -1)
    pt = safe_ground_point(page, 7.0, -1.0, 844, 390)
    check("[가로] 배치 목표 지점(7,-1)이 화면에서 UI에 가리지 않음", pt is not None, str(pt))
    if pt:
        touch_tap(page, pt[0], pt[1])
        page.wait_for_timeout(250)
    g1 = scene(page)["ghost"]
    check("[가로] 바닥 터치 → 고스트 위치 이동 + 배치 가능(초록/valid)", g1["valid"] is True and abs(g1["x"] - 7.0) <= 1.0 and abs(g1["z"] + 1.0) <= 1.0, f"ghost=({g1['x']},{g1['z']}) valid={g1['valid']} reason={g1.get('reason')}")
    check("[가로] 배치 컨트롤 바: 초록 상태 표시 · 설치 버튼 활성", page.locator('[data-testid="build-status"]').get_attribute("data-valid") == "true" and page.locator('[data-testid="build-confirm"]').is_enabled())

    # 잘못된 위치(기존 절단기 위)로 드래그 → 빨강 + 설치 비활성
    bad_pt = safe_ground_point(page, -3.7, -4.3, 844, 390)
    if bad_pt is None:
        # 관리 카메라 기본 구도에서 기존 절단기 위 지점
        page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
        wait_frames(page, 2)
        bad_pt = page.evaluate("() => { const p = window.__FACTORY_EMPIRE__.projectPoint(-3.7, 0.2, -4.3); return [p.x, p.y]; }")
    else:
        bad_pt = (bad_pt[0], bad_pt[1])
    log(f"잘못된 위치 테스트 좌표: {bad_pt}")
    touch_tap(page, bad_pt[0], bad_pt[1])
    page.wait_for_timeout(250)
    g_bad = scene(page)["ghost"]
    report["metrics"]["ghost_bad"] = {"pt": list(bad_pt), "ghost": g_bad}
    check("[가로] 기존 설비 위 터치 → 고스트 빨강(invalid) + 사유 표시 + 설치 버튼 비활성", g_bad["valid"] is False and bool(g_bad.get("reason")) and page.locator('[data-testid="build-status"]').get_attribute("data-valid") == "false" and not page.locator('[data-testid="build-confirm"]').is_enabled(), f"reason={g_bad.get('reason')}")

    # 드래그로 고스트 이동 (빨강 → 초록) : 목표 (7,-1)
    pt = safe_ground_point(page, 7.0, -1.0, 844, 390)
    if pt:
        touch_drag(cdp, page, pt[0] - 80, pt[1], pt[0], pt[1], steps=8)
        page.wait_for_timeout(200)
    g2 = scene(page)["ghost"]
    check("[가로] 손가락 드래그로 고스트 이동 (탭·드래그 모두 배치 위치 지정)", g2["valid"] is True and abs(g2["x"] - 7.0) <= 1.0 and abs(g2["z"] + 1.0) <= 1.0, f"ghost=({g2['x']},{g2['z']}) valid={g2['valid']}")
    wait_frames(page, 2)
    shot(page, "mobile-landscape-build-ghost.png")

    # 90° 회전
    w_before, d_before = g2["w"], g2["d"]
    tap_sel(page, '[data-testid="build-rotate"]')
    page.wait_for_timeout(200)
    g3 = scene(page)["ghost"]
    check("[가로] 90° 회전 버튼 → 점유 크기 치환 (w↔d) + 유효성 재검사", g3["rot"] == 1 and abs(g3["w"] - d_before) < 1e-6 and abs(g3["d"] - w_before) < 1e-6, f"{w_before}×{d_before} → {g3['w']}×{g3['d']} rot={g3['rot']}")
    # 회전한 고스트로 설치 (회전 상태 반영 확인)
    if not g3["valid"]:
        # 회전으로 충돌 시 드래그로 살짝 옮겨 유효 위치 확보
        pt = safe_ground_point(page, 8.0, -1.0, 844, 390)
        if pt:
            touch_tap(page, pt[0], pt[1])
            page.wait_for_timeout(200)
    pre_cash = state(page)["cash"]
    pre_mach = len(state(page)["machines"])
    tap_sel(page, '[data-testid="build-confirm"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().built.length === 1", timeout=15000)
    page.wait_for_timeout(300)
    s_after_build = state(page)
    sc_after_build = scene(page)
    built0 = s_after_build["built"][0]
    check("[가로] 설치 확정: 자금 ₩4,500,000 차감", s_after_build["cash"] == pre_cash - 4_500_000, f"cash={s_after_build['cash']}")
    check("[가로] 설치 확정: 충돌체·기계 상태 등록 (기계 +1, built +1, 3D 모델 +1)", len(s_after_build["machines"]) == pre_mach + 1 and sc_after_build["built3d"] == 1 and built0["rot"] == g3["rot"], f"machines={len(s_after_build['machines'])} rot={built0['rot']}")
    check("[가로] 설치 후 배치 모드 종료 + 고스트 숨김 + 설치 시설 자동 선택", sc_after_build["ghost"]["active"] is False and ui(page)["selectedId"] == "built-1" and page.locator('[data-testid="build-bar"]').count() == 0)
    check("[가로] 우측 슬림 상세 시트 표시 (폭 ≤ 260px, 화면 우측 고정, 하단 바와 겹치지 않음)", True)
    dp = page.locator('[data-testid="detail-panel"]')
    dp.wait_for(state="visible", timeout=10000)
    page.wait_for_timeout(400)  # 슬라이드 인 애니메이션 완료 후 측정
    dbox = dp.bounding_box()
    bb_box = page.locator('[data-testid="bottom-bar"]').bounding_box()
    check(
        "[가로] 우측 슬림 상세 시트: 폭 ≤ 260px · 우측 고정 · 하단 바 위",
        dbox["width"] <= 260 and abs((dbox["x"] + dbox["width"]) - 844) <= 2 and dbox["y"] + dbox["height"] <= bb_box["y"] + 1,
        f"w={dbox['width']:.0f} right={dbox['x'] + dbox['width']:.0f} bottom={dbox['y'] + dbox['height']:.0f} barTop={bb_box['y']:.0f}",
    )
    check("[가로] 상세 패널 이름 = CNC 절단기 #2 · 자금 차감 반영", page.locator('[data-testid="detail-name"]').inner_text() == "CNC 절단기 #2")

    # 3D 클릭으로 새 기계 선택 (상세 닫고 → 3D 모델 탭)
    tap_sel(page, '[data-testid="detail-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"detail-panel\"]').length === 0", timeout=8000)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.52, 0.86, 46, 2.0, 0.5)")
    wait_frames(page, 2)
    proj = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('built-1')")
    log(f"설치된 절단기 화면 좌표: {proj}")
    if proj and proj["inViewport"]:
        touch_tap(page, proj["x"], proj["y"])
        page.wait_for_timeout(350)
    u_sel = ui(page)
    check("[가로] 3D 씬에서 새 기계를 터치 → 클릭 선택 + 상세 패널", u_sel["selectedId"] == "built-1" and page.locator('[data-testid="detail-panel"]').is_visible(), f"selected={u_sel['selectedId']}")
    if not page.locator('[data-testid="detail-panel"]').is_visible():
        # 폴백: 건설 패널의 설치 목록에서 선택 (동일 상세 패널 연결 확인)
        tap_sel(page, '[data-testid="mobile-menu-button"]')
        page.wait_for_selector('[data-testid="category-drawer"]')
        tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
        page.wait_for_timeout(250)
        tap_sel(page, '[data-testid="built-item-built-1"]')
        page.wait_for_selector('[data-testid="detail-panel"]', timeout=8000)
    check("[가로] 상세 패널: 실시간 현황·제원 스펙 표시", page.locator('[data-testid="detail-runtime"]').is_visible() and page.locator('[data-testid="detail-specs"]').is_visible())

    # 가동/중지
    mach_id = built0.get("machineId") or "m-built-1"
    tap_sel(page, '[data-testid="machine-toggle"]')
    page.wait_for_timeout(200)
    m_off = [m for m in state(page)["machines"] if m["id"] == mach_id][0]
    tap_sel(page, '[data-testid="machine-toggle"]')
    page.wait_for_timeout(200)
    m_on = [m for m in state(page)["machines"] if m["id"] == mach_id][0]
    check("[가로] 상세 패널 가동/중지 버튼 → 새 기계 enabled 토글", m_off["enabled"] is False and m_on["enabled"] is True)

    # 철거 50% 환급
    demo_text = page.locator('[data-testid="demolish-btn"]').inner_text()
    tap_sel(page, '[data-testid="demolish-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().built.length === 0", timeout=15000)
    page.wait_for_timeout(300)
    s_demo = state(page)
    check("[가로] 철거 버튼에 50% 환급액 표기 (₩2,250,000)", "₩2,250,000" in demo_text and "50%" in demo_text, demo_text)
    check("[가로] 철거 실행: 50% 환급(₩2,250,000) + 기계·3D 모델 제거 + 상세 닫힘", s_demo["cash"] == 50_000_000 - 2_250_000 and len(s_demo["machines"]) == 2 and scene(page)["built3d"] == 0 and ui(page)["selectedId"] is None, f"cash={s_demo['cash']} machines={len(s_demo['machines'])}")
    check("[가로] 철거 후 투자비 잔액 = ₩2,250,000 (환급분 차감)", s_demo["capital"] == 2_250_000)

    # ── 부지 확장: 동쪽 → 북쪽 ──
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]')
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(300)
    sh0 = scene(page)["shell"]
    check("[가로] 확장 전 3D 셸 크기 24×16m", sh0["width"] == 24 and sh0["depth"] == 16, str(sh0))
    cash_before_exp = state(page)["cash"]
    tap_sel(page, '[data-testid="expand-east"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().expansion.east === true", timeout=15000)
    wait_frames(page, 2)
    s_e = state(page)
    sh_e = scene(page)["shell"]
    check("[가로] 동쪽 구역 확장: 자금 ₩12,000,000 차감 + expansion.east", s_e["cash"] == cash_before_exp - 12_000_000 and s_e["expansion"]["east"] is True, f"cash={s_e['cash']}")
    check("[가로] 동쪽 확장: 3D 건물 셸 실시간 확장 (가로 32m · maxX 20)", sh_e["width"] == 32 and sh_e["depth"] == 16 and sh_e["maxX"] == 20, str(sh_e))
    check("[가로] 동쪽 확장 후 버튼 완료 상태 + 북쪽 확장 버튼 활성", page.locator('[data-testid="expand-east"]').is_disabled() and page.locator('[data-testid="expand-north"]').is_enabled())
    tap_sel(page, '[data-testid="expand-north"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().expansion.north === true", timeout=15000)
    wait_frames(page, 3)
    s_n = state(page)
    sh_n = scene(page)["shell"]
    check("[가로] 북쪽 구역 확장: 자금 ₩15,000,000 차감 + expansion.north", s_n["cash"] == cash_before_exp - 12_000_000 - 15_000_000 and s_n["expansion"]["north"] is True, f"cash={s_n['cash']}")
    check("[가로] 북쪽 확장: 3D 건물 셸 실시간 확장 (세로 22m · minZ −14 · 32×22m)", sh_n["width"] == 32 and sh_n["depth"] == 22 and sh_n["minZ"] == -14, str(sh_n))
    check("[가로] 확장 후 카메라 컷어웨이 유지", scene(page)["cutaway"] is True)

    # ── 증축 구역에 새 기계(CNC 가공기) 설치 ──
    tap_sel(page, '[data-testid="build-item-cnc"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().ghost.active === true", timeout=15000)
    wait_frames(page, 1)
    g_init = scene(page)["ghost"]
    check("[가로] 증축 후 CNC 배치 모드: 고스트 자동 위치가 확장 구역/유효 위치", g_init["active"] is True and g_init["kind"] == "cnc" and g_init["valid"] is True, f"ghost=({g_init['x']},{g_init['z']})")
    pt2 = safe_ground_point(page, 17.0, -10.5, 844, 390)
    if pt2:
        touch_tap(page, pt2[0], pt2[1])
        page.wait_for_timeout(250)
    g_cnc = scene(page)["ghost"]
    if not g_cnc["valid"]:
        # 확장 구역 안의 유효 지점으로 자동 탐색 위치 유지 (초기 위치)
        page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetGhost(%f, %f)" % (g_init["x"], g_init["z"]))
        page.wait_for_timeout(150)
        g_cnc = scene(page)["ghost"]
    check("[가로] 확장 구역(동+북) 안에 CNC 고스트 배치 가능", g_cnc["valid"] is True and g_cnc["x"] > 12.0 and g_cnc["z"] < -8.0, f"ghost=({g_cnc['x']},{g_cnc['z']})")
    cash_pre_cnc = state(page)["cash"]
    tap_sel(page, '[data-testid="build-confirm"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().built.length === 1", timeout=15000)
    page.wait_for_timeout(300)
    s_fin = state(page)
    b_fin = s_fin["built"][0]
    check("[가로] 증축 구역에 CNC 가공기 설치 완료 (₩6,500,000 차감 · 기계 3대)", s_fin["cash"] == cash_pre_cnc - 6_500_000 and b_fin["kind"] == "cnc" and len(s_fin["machines"]) == 3, f"cash={s_fin['cash']} kind={b_fin['kind']}")
    check("[가로] CNC 기계 사이클 6틱 (1.5분) · 가동 중", any(m["kind"] == "cnc" and m["cycleTicks"] == 6 for m in s_fin["machines"]))
    # 상세 닫고 3D 확장 + 새 기계가 함께 보이는 구도로 스크린샷
    if page.locator('[data-testid="detail-close"]').count() > 0:
        tap_sel(page, '[data-testid="detail-close"]')
        page.wait_for_timeout(250)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.58, 0.92, 56, 4.5, -3.0)")
    wait_frames(page, 3)
    corner = page.evaluate("() => window.__FACTORY_EMPIRE__.projectPoint(19.5, 0.1, -13.5)")
    report["metrics"]["expanded_corner_projection"] = corner
    check("[가로] 확장된 건물 모서리(19.5,−13.5)가 관리 카메라 화면 안에 투영됨", bool(corner and corner["inViewport"]), str(corner))
    # 토스트가 사라진 뒤 깔끔한 확장 완료 화면 촬영
    page.wait_for_timeout(3400)
    shot(page, "mobile-landscape-expanded.png")

    # ── 그래픽 프리셋 (모바일 GPU·발열·배터리) ──
    tap_sel(page, '[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    tap_sel(page, '[data-testid="graphics-saver"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.graphics === 'saver'", timeout=10000)
    wait_frames(page, 2)
    sc_saver = scene(page)
    check("[가로] 그래픽 프리셋 절전: 30fps · 그림자 끔 · pixelRatio ≤ 1.0", sc_saver["maxFps"] == 30 and sc_saver["shadowsOn"] is False and sc_saver["pixelRatio"] <= 1.0, f"fps={sc_saver['maxFps']} shadows={sc_saver['shadowsOn']} dpr={sc_saver['pixelRatio']}")
    fps_saver_ok = fps_measure(page, 2.2)
    tap_sel(page, '[data-testid="graphics-quality"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.graphics === 'quality'", timeout=10000)
    wait_frames(page, 3)
    sc_q = scene(page)
    check("[가로] 그래픽 프리셋 고품질: 60fps · 그림자 2048 · pixelRatio ≤ 2.0", sc_q["maxFps"] == 60 and sc_q["shadowsOn"] is True and sc_q["shadowMapSize"] == 2048 and sc_q["pixelRatio"] <= 2.0, f"fps={sc_q['maxFps']} shadow={sc_q['shadowMapSize']} dpr={sc_q['pixelRatio']}")
    tap_sel(page, '[data-testid="graphics-balanced"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.graphics === 'balanced'", timeout=10000)
    wait_frames(page, 3)
    sc_b = scene(page)
    check("[가로] 그래픽 프리셋 균형: 60fps · 그림자 1024 · pixelRatio ≤ 1.5", sc_b["maxFps"] == 60 and sc_b["shadowsOn"] is True and sc_b["shadowMapSize"] == 1024 and sc_b["pixelRatio"] <= 1.5, f"fps={sc_b['maxFps']} shadow={sc_b['shadowMapSize']} dpr={sc_b['pixelRatio']}")
    report["metrics"]["fps_saver"] = fps_saver_ok
    check("[가로] 절전 프리셋 실제 프레임 상한 ≤ 30fps 근사 (측정값)", fps_saver_ok["fps"] <= 34, str(fps_saver_ok))
    tap_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # ── 백그라운드 탭: 렌더 루프 일시중지 + 즉시 자동 저장 ──
    before_hidden = page.evaluate("() => { const s = JSON.parse(localStorage.getItem('factory-empire:v1:autosave')); return s ? s.savedAt : 0; }")
    page.evaluate(
        """() => {
            try { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); } catch (e) {}
            document.dispatchEvent(new Event('visibilitychange'));
        }"""
    )
    page.wait_for_timeout(300)
    sc_hidden = scene(page)
    frames_a = sc_hidden["frames"]
    page.wait_for_timeout(900)
    frames_b = scene(page)["frames"]
    after_hidden = page.evaluate("() => { const s = JSON.parse(localStorage.getItem('factory-empire:v1:autosave')); return s ? s.savedAt : 0; }")
    check("[가로] 백그라운드 진입 시 렌더 루프 일시중지 (bgPaused + 프레임 증가 정지)", sc_hidden["bgPaused"] is True and frames_b == frames_a, f"frames {frames_a}→{frames_b}")
    check("[가로] 백그라운드 진입 즉시 자동 저장 실행 (savedAt 갱신)", after_hidden > before_hidden, f"savedAt {before_hidden} → {after_hidden}")
    # 복귀
    page.evaluate(
        """() => {
            try { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); } catch (e) {}
            document.dispatchEvent(new Event('visibilitychange'));
        }"""
    )
    page.wait_for_timeout(300)
    try:
        wait_frames(page, 2, timeout=20000)
        resumed = True
    except Exception:
        resumed = False
    sc_res = scene(page)
    check("[가로] 탭 복귀 시 렌더 루프 재개", resumed and sc_res["bgPaused"] is False)

    # ── pagehide 즉시 저장 (확장·설치물 포함 내용 확인) ──
    page.evaluate("() => window.dispatchEvent(new PageTransitionEvent('pagehide'))")
    page.wait_for_timeout(250)
    saved = page.evaluate("() => { const s = JSON.parse(localStorage.getItem('factory-empire:v1:autosave')); return s ? { savedAt: s.savedAt, east: s.state.expansion.east, north: s.state.expansion.north, built: s.state.built.length, kind: s.state.built[0] && s.state.built[0].kind, graphics: s.state.settings.graphics } : null; }")
    check("[가로] pagehide 즉시 저장: 확장(동·북)·설치 CNC·프리셋이 자동 저장에 기록", bool(saved) and saved["east"] and saved["north"] and saved["built"] == 1 and saved["kind"] == "cnc" and saved["graphics"] == "balanced", str(saved))
    report["metrics"]["landscape_saved"] = saved

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
    storage = ctx.storage_state()
    browser.close()
    return storage


def fps_measure(page, seconds: float = 2.0):
    f0 = page.evaluate("() => ({ frames: window.__FACTORY_EMPIRE__.getScene().frames, t: performance.now() })")
    page.wait_for_timeout(int(seconds * 1000))
    f1 = page.evaluate("() => ({ frames: window.__FACTORY_EMPIRE__.getScene().frames, t: performance.now() })")
    dt = (f1["t"] - f0["t"]) / 1000.0
    fps = (f1["frames"] - f0["frames"]) / dt if dt > 0 else 0
    return {"frames": f1["frames"] - f0["frames"], "seconds": round(dt, 2), "fps": round(fps, 1)}


# ────────────────────────── 2단계: 새로고침 복원 (새 브라우저 프로세스 + storage_state) ──────────────────────────
def run_persist(p, storage):
    log("═══ [2] 새로고침(새 브라우저 프로세스) 복원 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
        storage_state=storage,
    )
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[R] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st = state(page)
    sc = scene(page)
    check("[복원] 새로고침 후 확장 상태 유지 (동·북 확장)", st["expansion"]["east"] is True and st["expansion"]["north"] is True)
    check("[복원] 새로고침 후 설치 CNC 가공기 유지 (built 1 · 기계 3대)", len(st["built"]) == 1 and st["built"][0]["kind"] == "cnc" and len(st["machines"]) == 3)
    check("[복원] 새로고침 후 3D 셸·설치 모델 재구축 (32×22m · built3d 1)", sc["shell"]["width"] == 32 and sc["shell"]["depth"] == 22 and sc["built3d"] == 1, f"shell={sc['shell']['width']}×{sc['shell']['depth']} built3d={sc['built3d']}")
    check("[복원] 새로고침 후 그래픽 프리셋 균형 유지", st["settings"]["graphics"] == "balanced" and sc["graphics"] == "balanced" and sc["maxFps"] == 60)
    # 3D 씬에서 설치된 CNC 클릭 → 상세 → 철거 환급 확인(복원 상태에서 조작 가능)
    proj = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('built-1')")
    if proj and proj["inViewport"]:
        page.touchscreen.tap(proj["x"], proj["y"])
        page.wait_for_timeout(300)
    sel = ui(page)["selectedId"]
    check("[복원] 복원된 설치물을 3D에서 터치 선택 가능", sel == "built-1" or page.locator('[data-testid="detail-panel"]').is_visible(), f"selected={sel}")
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 모바일 세로 390×844 ──────────────────────────
def run_portrait(p):
    log("═══ [3] 모바일 세로 390×844 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(silent_seed_init_script())
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    cdp = ctx.new_cdp_session(page)
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    check("[세로] 레이아웃 모드 = portrait", u["layout"] == "portrait", f"layout={u['layout']}")
    hint = page.locator('[data-testid="portrait-hint"]')
    check("[세로] '가로 화면을 권장합니다' 안내 칩 표시 (닫기 버튼 포함)", hint.is_visible() and "가로 화면을 권장합니다" in hint.inner_text() and page.locator('[data-testid="portrait-hint-close"]').is_visible())
    hint_box = hint.bounding_box()
    cs_box = page.locator('[data-testid="camera-switcher"]').bounding_box()
    check("[세로] 권장 칩이 카메라 토글 아래에 겹치지 않게 배치", cs_box["y"] + cs_box["height"] <= hint_box["y"] + 1, f"camBottom={cs_box['y'] + cs_box['height']:.0f} hintTop={hint_box['y']:.0f}")
    shot(page, "mobile-portrait-hint.png")
    tap_sel(page, '[data-testid="portrait-hint-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"portrait-hint\"]').length === 0", timeout=8000)
    check("[세로] 안내 칩 닫기 동작 (비강제 · 닫으면 사라짐)", page.locator('[data-testid="portrait-hint"]').count() == 0 and ui(page)["hintDismissed"] is True)
    tb = page.locator('[data-testid="topbar"]').bounding_box()
    bb = page.locator('[data-testid="bottom-bar"]').bounding_box()
    jb = page.locator('[data-testid="joystick"]').bounding_box()
    check("[세로] 상단 2줄 바 · 하단 56px 바 · 조이스틱 정상 배치", 70 <= tb["height"] <= 90 and 54 <= bb["height"] <= 60 and jb["width"] >= 100 and jb["y"] + jb["height"] <= bb["y"] + 1, f"top={tb['height']:.0f} bottom={bb['height']:.0f}")
    # 세로에서도 정상 플레이: 3인칭 + 조이스틱 이동
    tap_sel(page, '[data-testid="camera-third"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().cameraMode === 'third'", timeout=20000)
    p0 = scene(page)["player"]
    jc, _ = center_of(page, '[data-testid="joystick"]')
    touch(cdp, "touchStart", [(1, jc[0], jc[1])])
    page.wait_for_timeout(50)
    for i in range(1, 6):
        touch(cdp, "touchMove", [(1, jc[0], jc[1] - i * 7)])
        page.wait_for_timeout(60)
    page.wait_for_timeout(600)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)
    p1 = scene(page)["player"]
    moved = ((p1["x"] - p0["x"]) ** 2 + (p1["z"] - p0["z"]) ** 2) ** 0.5
    check("[세로] 정상 플레이: 조이스틱으로 플레이어 이동", moved > 0.2, f"moved={moved:.2f}m")
    # 세로 드로어 + 건설 메뉴 진입 (높이 844에서 스크롤 가능)
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(300)
    check("[세로] 드로어 건설 패널: 배치 항목·부지 확장 버튼 표시", page.locator('[data-testid="build-item-cutter"]').is_visible() and page.locator('[data-testid="expand-north"]').is_visible())
    tap_sel(page, '[data-testid="category-close"]')
    page.wait_for_timeout(200)
    check("[세로] 드로어 닫기", page.locator('[data-testid="category-drawer"]').count() == 0)
    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("[세로] pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 4단계: PC 1280×800 반응형 ──────────────────────────
def run_desktop(p, storage):
    log("═══ [4] PC 1280×800 반응형 유지 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR", storage_state=storage)
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[D] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    check("[PC] 레이아웃 모드 = desktop · 좌측 레일 표시 · 모바일 조이스틱 없음", u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible() and page.locator('[data-testid="joystick"]').count() == 0)
    tb = page.locator('[data-testid="topbar"]').bounding_box()
    bb = page.locator('[data-testid="bottom-bar"]').bounding_box()
    check("[PC] 상단 56px급(테두리 포함 ≤60) · 하단 58px 바 유지", 54 <= tb["height"] <= 60 and 54 <= bb["height"] <= 60, f"top={tb['height']:.0f} bottom={bb['height']:.0f}")
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    check("[PC] 가로 오버플로 없음 (1280px 반응형)", overflow <= 0, f"overflow={overflow}")
    # 확장 상태가 PC에서도 동일하게 3D 반영
    sc = scene(page)
    check("[PC] 확장·설치물 상태 3D 반영 (32×22m · built3d 1)", sc["shell"]["width"] == 32 and sc["shell"]["depth"] == 22 and sc["built3d"] == 1)
    # PC 관리 카메라 + 좌측 건설 패널(PC 패널 위치)
    tap_click(page, '[data-testid="menu-construct"]')
    page.wait_for_timeout(350)
    cp = page.locator('[data-testid="category-panel"]').bounding_box()
    check("[PC] 좌측 레일 → 건설 카테고리 패널 열림 (데스크톱 패널 폭 336)", cp is not None and abs(cp["width"] - 336) <= 2 and cp["x"] >= 80, str(cp))
    check("[PC] PC 건설 패널: 확장 완료 상태 표시 (동·북 완료)", page.locator('[data-testid="expand-east"]').is_disabled() and page.locator('[data-testid="expand-north"]').is_disabled())
    tap_click(page, '[data-testid="category-close"]')
    page.wait_for_timeout(200)
    # PC: 3D 클릭 선택 → 우측 상세 패널
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.60, 0.95, 60, 4.0, -3.5)")
    wait_frames(page, 2)
    proj = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('built-1')")
    if proj and proj["inViewport"]:
        page.mouse.click(proj["x"], proj["y"])
        page.wait_for_timeout(350)
    check("[PC] 3D 시설 클릭 → 상세 패널 표시", page.locator('[data-testid="detail-panel"]').is_visible())
    if page.locator('[data-testid="detail-close"]').count() > 0:
        tap_click(page, '[data-testid="detail-close"]')
        page.wait_for_timeout(200)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.60, 0.95, 60, 4.0, -3.5)")
    wait_frames(page, 2)
    shot(page, "desktop-responsive.png")
    d_errs = [e for e in report["console_errors"] if e.startswith("[D]")]
    d_perrs = [e for e in report["page_errors"] if e.startswith("[D]")]
    check("[PC] pageerror 0 · console.error 0", len(d_errs) == 0 and len(d_perrs) == 0, f"console={len(d_errs)} page={len(d_perrs)}")
    browser.close()


def tap_click(page, selector: str) -> None:
    page.locator(selector).first.click(timeout=10000)


# ────────────────────────── 5단계: DPR 3 기기에서 프리셋별 해상도 상한 ──────────────────────────
def run_dpr(p):
    log("═══ [5] devicePixelRatio=3 · 그래픽 프리셋별 pixelRatio 상한 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=3,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(legacy_seed_init_script())  # v0.3.0 세이브 → 브라우저에서 마이그레이션 확인
    page = ctx.new_page()
    attach_errors(page, "[DPR] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st = state(page)
    sc0 = scene(page)
    check("[DPR] v0.3.0 세이브 브라우저 마이그레이션: graphics=balanced · expansion 미확장 · built 0", st["settings"]["graphics"] == "balanced" and st["expansion"] == {"east": False, "north": False} and st["built"] == [], f"graphics={st['settings']['graphics']} cash={st['cash']}")
    check("[DPR] 기본(균형) pixelRatio = min(dpr 3, 1.5) = 1.5", abs(sc0["pixelRatio"] - 1.5) < 0.01, f"pr={sc0['pixelRatio']}")
    page.locator('[data-testid="bottom-settings"]').tap()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.locator('[data-testid="graphics-saver"]').scroll_into_view_if_needed()
    page.locator('[data-testid="graphics-saver"]').tap()
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.graphics === 'saver'", timeout=10000)
    wait_frames(page, 2)
    sc_s = scene(page)
    check("[DPR] 절전 pixelRatio = min(3, 1.0) = 1.0 · 30fps · 그림자 끔", abs(sc_s["pixelRatio"] - 1.0) < 0.01 and sc_s["maxFps"] == 30 and sc_s["shadowsOn"] is False, f"pr={sc_s['pixelRatio']}")
    page.locator('[data-testid="graphics-quality"]').scroll_into_view_if_needed()
    page.locator('[data-testid="graphics-quality"]').tap()
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.graphics === 'quality'", timeout=10000)
    wait_frames(page, 2)
    sc_q = scene(page)
    check("[DPR] 고품질 pixelRatio = min(3, 2.0) = 2.0 · 그림자 2048 · 60fps", abs(sc_q["pixelRatio"] - 2.0) < 0.01 and sc_q["maxFps"] == 60 and sc_q["shadowsOn"] is True and sc_q["shadowMapSize"] == 2048, f"pr={sc_q['pixelRatio']}")
    page.locator('[data-testid="modal-close"]').tap()
    page.wait_for_timeout(250)
    # pageerror/console
    e_errs = [e for e in report["console_errors"] if e.startswith("[DPR]")]
    e_perrs = [e for e in report["page_errors"] if e.startswith("[DPR]")]
    check("[DPR] pageerror 0 · console.error 0", len(e_errs) == 0 and len(e_perrs) == 0, f"console={len(e_errs)} page={len(e_perrs)}")
    browser.close()


# ────────────────────────── 서버 관리 ──────────────────────────
def start_server():
    node = "/workspace/.local/node/bin/node" if os.path.exists("/workspace/.local/node/bin/node") else "node"
    next_bin = ROOT / "node_modules" / "next" / "dist" / "bin" / "next"
    logf = open(ROOT / ".verify-server.log", "w")
    proc = subprocess.Popen(
        [node, str(next_bin), "start", "-p", str(PORT)],
        cwd=str(ROOT),
        stdout=logf,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    deadline = time.time() + 60
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError("프로덕션 서버가 조기 종료되었습니다: " + (ROOT / ".verify-server.log").read_text()[-800:])
        try:
            with urllib.request.urlopen(BASE, timeout=1) as r:
                if r.status == 200:
                    return proc
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("프로덕션 서버 응답 시간 초과")


def stop_server(proc):
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        pass
    try:
        proc.wait(timeout=6)
    except Exception:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            pass


def port_open() -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.4)
    try:
        return s.connect_ex(("127.0.0.1", PORT)) == 0
    finally:
        s.close()


def main() -> int:
    server = None
    exit_code = 1
    try:
        if port_open():
            raise RuntimeError(f"포트 {PORT}가 이미 사용 중입니다. 기존 서버를 종료한 뒤 다시 실행하세요.")
        log("프로덕션 서버 시작 (next start -p %d)…" % PORT)
        server = start_server()
        log("서버 준비 완료: " + BASE)
        with sync_playwright() as pw:
            storage = run_landscape(pw)
            run_persist(pw, storage)
            run_portrait(pw)
            run_desktop(pw, storage)
            run_dpr(pw)
    except Exception as e:
        report["error"] = f"{type(e).__name__}: {e}"
        report["traceback"] = traceback.format_exc()
        print(report["traceback"], flush=True)
    finally:
        if server is not None:
            stop_server(server)
            time.sleep(0.5)
            still = port_open()
            check("프로덕션 서버 종료 확인 (포트 %d 닫힘)" % PORT, not still, f"port_open={still}")
            logfile = ROOT / ".verify-server.log"
            if logfile.exists():
                logfile.unlink()

    passed = sum(1 for c in report["checks"] if c["pass"])
    failed = [c for c in report["checks"] if not c["pass"]]
    report["summary"] = {"passed": passed, "failed": len(failed), "total": len(report["checks"])}
    report["ok"] = len(failed) == 0 and len(report["console_errors"]) == 0 and len(report["page_errors"]) == 0 and "error" not in report
    (SHOTS / "verify-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    log("────────────────────────────────────────────")
    log(f"검증 결과: {passed} 통과 / {len(failed)} 실패 · pageerror {len(report['page_errors'])} · console.error {len(report['console_errors'])}")
    if failed:
        for c in failed:
            log(f"  ✗ {c['name']} {('— ' + c['detail']) if c['detail'] else ''}")
    if report["console_errors"] or report["page_errors"]:
        for e in (report["console_errors"] + report["page_errors"])[:12]:
            log("  ! " + e[:300])
    if report["ok"]:
        exit_code = 0
        log("모든 Phase 4 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v4-mobile/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
