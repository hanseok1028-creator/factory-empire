#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 1~3 실제 브라우저 검증 (Playwright · SwiftShader WebGL)
  · 프로덕션 서버(next start, 3100)를 직접 띄우고 검증 후 반드시 종료
  · PC 1280×800: 카메라 3종 전환, WASD·Shift·클릭 이동·AABB 충돌, 시간 배속(정지/1x/4x/10x),
                  좌측 메뉴 5종·예정 안내, 3D 시설 클릭 상세 패널, 하단 모달 6종·설정,
                  저장 슬롯 저장→브라우저 재시작(새로고침과 동일한 localStorage 복원)→불러오기
  · 모바일 390×844: 가상 조이스틱(터치 드래그)·달리기 토글·드로어·하단 시트·터치 선택
  · 사운드: 첫 제스처 후 AudioContext 생성·토글 동작
  · pageerror / console.error 0 검증, 스크린샷 screenshots/v1-3/ 저장

참고(검증 환경 한계): 이 헤드리스 컨테이너의 SwiftShader는 (1) AudioContext가 생기거나
(2) 같은 브라우저 프로세스에서 페이지를 다시 불러오면(fps 25→2) 렌더링이 급격히 느려진다.
그래서 실제 제품과 같은 '소리 끔' 설정을 자동 저장에 미리 심어 두고(소리 끔이면
SoundManager가 AudioContext를 만들지 않음), 단계마다 새 브라우저 프로세스를 띄우며
저장 데이터는 Playwright storage_state로 넘긴다. 사운드 검증은 별도 마지막 단계에서한다.

실행: python3 scripts/verify_phase1_3.py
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
SHOTS = ROOT / "screenshots" / "v1-3"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = int(os.environ.get("VERIFY_PORT", "3100"))
BASE = f"http://127.0.0.1:{PORT}"

# SwiftShader WebGL을 위한 chromium 공유 라이브러리 경로 (환경에 있으면 추가)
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
    print(f"[verify] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
    return ok


def attach_errors(page, prefix: str = "") -> None:
    page.on(
        "console",
        lambda m: report["console_errors"].append(f"{prefix}console.{m.type}: {m.text}") if m.type == "error" else None,
    )
    page.on("pageerror", lambda e: report["page_errors"].append(f"{prefix}pageerror: {e}"))


def wait_ready(page, timeout: int = 45000) -> None:
    page.wait_for_function(
        "() => window.__FACTORY_EMPIRE__ && window.__FACTORY_EMPIRE__.getUi().ready === true",
        timeout=timeout,
    )


def wait_frames(page, n: int = 3, timeout: int = 30000) -> int:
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
                expenses: s.company.totalExpenses, shipped: s.production.unitsShipped,
                produced: s.production.unitsProduced, batches: s.production.batchesShipped,
                raw: s.inventory.rawMaterial, cut: s.inventory.cutParts, finished: s.inventory.finishedGoods,
                shutterOpen: s.facilities.shutterOpen,
                machines: s.machines.map(m => ({ id: m.id, kind: m.kind, enabled: m.enabled, unitsDone: m.unitsDone, progressTicks: m.progressTicks, cycleTicks: m.cycleTicks })),
                settings: { ...s.settings },
            };
        }"""
    )


def _is_black_frame(path: Path) -> bool:
    """캡처 중앙 영역 평균 밝기로 검은(빈) 프레임 판정 (PIL 없으면 검사 생략)"""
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


def shot(page, name: str, retries: int = 5) -> None:
    path = SHOTS / name
    last_err = None
    for attempt in range(retries):
        try:
            # 캡처 직전 새 프레임을 기다려 SwiftShader 버퍼가 빈 순간(검은 화면)을 피한다
            try:
                wait_frames(page, 2 if attempt == 0 else 3, timeout=15000)
            except Exception:
                pass
            page.wait_for_timeout(150 + attempt * 250)
            page.screenshot(path=str(path), timeout=25000)
            if _is_black_frame(path) and attempt < retries - 1:
                log(f"스크린샷이 검은 화면 → 재시도 {attempt + 1}/{retries}: {name}")
                page.wait_for_timeout(900)
                continue
            report["screenshots"].append(str(path.relative_to(ROOT)))
            log(f"스크린샷 저장: screenshots/v1-3/{name}")
            return
        except Exception as e:  # SwiftShader 가 바쁜 순간 캡처가 거부될 수 있어 재시도
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def initial_state(sound: bool = True) -> dict:
    """createInitialState()와 동일한 스키마 v1 초기 상태 (검증 시드용)"""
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
            "expenseBreakdown": {"material": 0, "processing": 0, "assembly": 0, "utilities": 0, "rent": 0},
        },
        "clock": {"day": 1, "tickOfDay": 1920, "elapsedTicks": 0, "carry": 0, "speed": 1},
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
        "settings": {"cameraMode": "third", "autosave": True, "shadows": "medium", "sound": sound, "lookSensitivity": 1.0, "fov": 58},
    }


def silent_seed_init_script() -> str:
    """소리 끔 자동 저장을 페이지 스크립트보다 먼저 localStorage에 심는다 (없을 때만)."""
    save = {"format": "factory-empire-save", "version": 1, "savedAt": 1772000000000, "state": initial_state(sound=False)}
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    return (
        "(() => { try { const k = 'factory-empire:v1:autosave'; "
        f"if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, {payload});"
        " } catch (e) {} })();"
    )


# ────────────────────────── PC 1단계: 상호작용 검증 ──────────────────────────
def run_desktop_interactive(p):
    log("═══ PC 1280×800 검증 시작 (상호작용) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
    ctx.add_init_script(silent_seed_init_script())
    page = ctx.new_page()
    attach_errors(page, "[PC] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    sc = scene(page)
    st = state(page)
    report["metrics"]["desktop_gl"] = sc["glRenderer"]
    log(f"WebGL: {sc['glRenderer']} · pixelRatio={sc['pixelRatio']} · drawCalls={sc['drawCalls']}")
    check("PC: 3D 씬 준비 완료 (ready, frames>0)", sc["ready"] and sc["frames"] > 0, f"frames={sc['frames']}")
    check("PC: SwiftShader WebGL 컨텍스트 사용", "SwiftShader" in sc["glRenderer"], sc["glRenderer"][:70])
    check("PC: 초기 자금 ₩50,000,000 · 기계 2대 · 1일차", st["cash"] == 50_000_000 and len(st["machines"]) == 2 and st["day"] == 1)
    check("PC: 초기 상태 매출 0 · 셔터 닫힘 · 기본 3인칭 · 소리 끔 시드", st["revenue"] == 0 and st["shutterOpen"] is False and st["settings"]["cameraMode"] == "third" and st["settings"]["sound"] is False)
    canvas_box = page.locator('[data-testid="game-canvas"]').bounding_box()
    check("PC: 캔버스가 뷰포트 전체(1280×800) 차지", canvas_box is not None and canvas_box["width"] >= 1279 and canvas_box["height"] >= 799)
    check("PC: 상단 바·좌측 레일·카메라 전환·하단 바 표시", all(page.locator(f'[data-testid="{t}"]').is_visible() for t in ["topbar", "left-rail", "camera-switcher", "bottom-bar"]))
    check("PC: 상단 바 초기 표기 (날짜·시간·자금)", "2026년 3월 2일 (월)" in page.locator('[data-testid="game-date"]').inner_text() and page.locator('[data-testid="game-time"]').inner_text() == "08:00" and page.locator('[data-testid="cash"]').inner_text() == "₩50,000,000")
    check("PC: 소리 끔 설정 → AudioContext 미생성", page.evaluate("() => window.__FACTORY_EMPIRE__.getSound().started") is False)

    # 카메라·선택 테스트 동안 시간 고정
    page.click('[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    check("PC: 일시정지 버튼으로 시간 정지", state(page)["speed"] == 0)

    # ── 카메라 3종 ──
    page.click('[data-testid="camera-manage"]')
    wait_frames(page, 3)
    sc = scene(page)
    check("카메라: 관리 모드 전환 · 컷어웨이(지붕/남벽 숨김) 활성", sc["cameraMode"] == "manage" and sc["cutaway"] is True, f"mode={sc['cameraMode']} cutaway={sc['cutaway']}")
    check("카메라: 관리 모드 활성 버튼 표시", page.locator('[data-testid="camera-manage"]').get_attribute("aria-pressed") == "true")
    shot(page, "desktop-manage-overview.png")

    page.click('[data-testid="camera-third"]')
    wait_frames(page, 3)
    sc = scene(page)
    check("카메라: 3인칭 전환 · 컷어웨이 해제 · 추적 거리 유지", sc["cameraMode"] == "third" and sc["cutaway"] is False and 2.0 <= sc["thirdBoom"] <= 12.1, f"boom={sc['thirdBoom']:.2f}")
    shot(page, "desktop-thirdperson-interior.png")

    page.click('[data-testid="camera-first"]')
    wait_frames(page, 3)
    sc = scene(page)
    check("카메라: 1인칭 전환 · 조준점 표시", sc["cameraMode"] == "first" and page.locator('[data-testid="crosshair"]').is_visible())
    shot(page, "desktop-firstperson-interior.png")

    # 1인칭 드래그 회전
    yaw0 = scene(page)["player"]["yaw"]
    page.mouse.move(640, 400)
    page.mouse.down()
    page.mouse.move(720, 400, steps=6)
    page.mouse.up()
    wait_frames(page, 2)
    yaw1 = scene(page)["player"]["yaw"]
    check("1인칭: 마우스 드래그로 시점 회전", abs(yaw1 - yaw0) > 0.05, f"yaw {yaw0:.2f} → {yaw1:.2f}")

    page.click('[data-testid="camera-third"]')
    wait_frames(page, 3)
    sc = scene(page)
    check("카메라: 3인칭 복귀", sc["cameraMode"] == "third" and sc["cutaway"] is False)

    # 3인칭 휠 줌 + 드래그 회전
    d0 = scene(page)["thirdDist"]
    page.mouse.move(640, 420)
    page.mouse.wheel(0, -400)
    wait_frames(page, 2)
    d1 = scene(page)["thirdDist"]
    check("3인칭: 휠 줌 동작", d1 < d0 - 0.1, f"dist {d0:.2f} → {d1:.2f}")
    cy0 = scene(page)["camYaw"]
    page.mouse.move(640, 420)
    page.mouse.down()
    page.mouse.move(560, 420, steps=5)
    page.mouse.up()
    wait_frames(page, 2)
    cy1 = scene(page)["camYaw"]
    check("3인칭: 드래그로 카메라 회전", abs(cy1 - cy0) > 0.05, f"camYaw {cy0:.2f} → {cy1:.2f}")
    # 줌 복귀 (휠 업)
    page.mouse.wheel(0, 420)
    wait_frames(page, 2)

    # ── 3D 클릭 선택 (관리 카메라) ──
    page.click('[data-testid="camera-manage"]')
    wait_frames(page, 3)
    proj = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('machine-cutter-1')")
    log(f"절단기 화면 좌표: ({proj['x']:.0f}, {proj['y']:.0f}) visible={proj['visible']}")
    page.mouse.click(proj["x"], proj["y"])
    page.wait_for_timeout(400)
    u = ui(page)
    sc = scene(page)
    check("3D 선택: 관리 뷰에서 절단기 클릭 → 선택 + 상세 패널", u["selectedId"] == "machine-cutter-1" and sc["selectedId"] == "machine-cutter-1" and page.locator('[data-testid="detail-name"]').inner_text() == "CNC 절단기 #1", f"selected={u['selectedId']}")
    check("3D 선택: 상세 패널에 실시간 수치(누적 생산) 표시", "누적 생산" in page.locator('[data-testid="detail-runtime"]').inner_text())
    shot(page, "desktop-machine-selected.png")
    proj_a = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('machine-assembler-1')")
    page.mouse.click(proj_a["x"], proj_a["y"])
    page.wait_for_timeout(400)
    check("3D 선택: 조립기 클릭 → 선택 변경", ui(page)["selectedId"] == "machine-assembler-1" and page.locator('[data-testid="detail-name"]').inner_text() == "자동 조립기 #1", f"selected={ui(page)['selectedId']}")
    proj_z = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('zone-receiving')")
    page.mouse.click(proj_z["x"], proj_z["y"])
    page.wait_for_timeout(400)
    check("3D 선택: 구역(원자재 입고 존) 클릭 → 상세 표시", ui(page)["selectedId"] == "zone-receiving" and page.locator('[data-testid="detail-name"]').inner_text() == "원자재 입고 존", f"selected={ui(page)['selectedId']}")
    proj_p = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('zone-parking')")
    page.mouse.click(proj_p["x"], proj_p["y"])
    page.wait_for_timeout(400)
    check("3D 선택: 외부 시설(주차장) 클릭 → 상세 표시", ui(page)["selectedId"] == "zone-parking", f"selected={ui(page)['selectedId']}")
    # 빈 바닥 클릭 → 선택 해제
    page.mouse.click(proj["x"] - 150, proj["y"] + 170)
    page.wait_for_timeout(350)
    log(f"빈 바닥 클릭 후 선택: {ui(page)['selectedId']}")
    if ui(page)["selectedId"] is not None:
        page.click('[data-testid="detail-close"]')
        page.wait_for_timeout(150)

    # 선택 해제 후 이동 테스트를 위해 3인칭으로 복귀
    page.click('[data-testid="camera-third"]')
    wait_frames(page, 2)


    # ── 플레이어 이동: WASD + Shift 달리기 + 충돌 + 클릭 자동 이동 ──
    p0 = scene(page)["player"]
    page.keyboard.down("KeyW")
    page.wait_for_timeout(600)
    mid = scene(page)
    page.keyboard.down("ShiftLeft")
    page.wait_for_timeout(500)
    mid_run = scene(page)
    page.wait_for_timeout(1500)
    blocked = scene(page)
    page.keyboard.up("ShiftLeft")
    page.keyboard.up("KeyW")
    wait_frames(page, 2)
    check("이동: W 키로 캐릭터 전진", mid["player"]["z"] < p0["z"] - 0.3 and mid["moving"] is True, f"z {p0['z']:.2f} → {mid['player']['z']:.2f}")
    check("이동: Shift 달리기 속도 증가", mid_run["running"] is True and mid_run["player"]["speed"] > 3.8, f"speed={mid_run['player']['speed']:.2f}")
    check("이동: AABB 충돌로 설비 관통 차단 (전진 정지)", blocked["player"]["z"] > -3.75 and blocked["player"]["z"] < -1.0, f"z={blocked['player']['z']:.2f}")

    # 뒤로 물러나기 + 바닥 클릭 자동 이동
    page.keyboard.down("KeyS")
    page.wait_for_timeout(900)
    page.keyboard.up("KeyS")
    wait_frames(page, 2)
    before_click = scene(page)
    page.mouse.click(640, 640)
    page.wait_for_timeout(120)
    after_click = scene(page)
    page.wait_for_function(
        f"() => {{ const p = window.__FACTORY_EMPIRE__.getScene().player; return Math.hypot(p.x - {before_click['player']['x']}, p.z - {before_click['player']['z']}) > 0.5; }}",
        timeout=8000,
    )
    after_walk = scene(page)
    moved = ((after_walk["player"]["x"] - before_click["player"]["x"]) ** 2 + (after_walk["player"]["z"] - before_click["player"]["z"]) ** 2) ** 0.5
    check("이동: 바닥 클릭 → 자동 이동 목표 설정·도달", after_click["moveTarget"] is not None and moved > 0.5, f"moved={moved:.2f}m")

    # 3인칭 벽 충돌 보정: 카메라를 벽 쪽으로 회전시켜 붐이 줄어드는지
    page.mouse.move(640, 420)
    page.mouse.down()
    page.mouse.move(1040, 420, steps=8)
    page.mouse.up()
    wait_frames(page, 4)
    sc = scene(page)
    report["metrics"]["desktop_third_boom_after_wall_turn"] = round(sc["thirdBoom"], 2)
    log(f"3인칭 붐(벽 쪽 회전 후) = {sc['thirdBoom']:.2f} (요청 거리 {sc['thirdDist']:.2f})")

    # ── 시간 배속 ──
    t_before = state(page)["ticks"]
    page.click('[data-testid="speed-10"]')
    page.wait_for_function(
        f"() => {{ const s = window.__FACTORY_EMPIRE__.getState(); return s.clock.elapsedTicks >= {t_before + 12} && s.production.unitsShipped > 0 && s.company.totalRevenue > 0; }}",
        timeout=30000,
    )
    s10 = state(page)
    adv10 = s10["ticks"] - t_before
    report["metrics"]["desktop_10x_ticks_in_2.4s"] = adv10
    check("배속 10x: 틱 진행·생산·출하·매출 발생", adv10 >= 12 and s10["produced"] > 0 and s10["shipped"] > 0 and s10["revenue"] > 0, f"+{adv10}틱 · 생산 {s10['produced']} · 출하 {s10['shipped']} · 매출 ₩{s10['revenue']:,}")
    check("경제 불변식: 현금 = 초기자금 + 매출 - 비용", abs(s10["cash"] - (50_000_000 + s10["revenue"] - s10["expenses"])) < 1e-6, f"cash=₩{s10['cash']:,}")
    check("출하: 배치(5개) 단위 자동 정산 (매출 = 출하 × ₩15,000)", s10["shipped"] > 0 and s10["shipped"] % 5 == 0 and s10["revenue"] == s10["shipped"] * 15000)
    page.click('[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    tp0 = state(page)["ticks"]
    page.wait_for_timeout(800)
    tp1 = state(page)["ticks"]
    check("배속 일시정지: 0.8초 동안 틱 변화 없음", tp0 == tp1, f"ticks={tp0}")
    check("배속 일시정지: 상단 바 속도 버튼 aria-pressed", page.locator('[data-testid="speed-0"]').get_attribute("aria-pressed") == "true")

    def measure_speed(btn):
        """같은 조건(최소 1.3초 + 최소 3프레임, 최대 8초)에서 속도별 틱 진행량 측정 (프레임률 변동 보정)"""
        page.click(f'[data-testid="{btn}"]')
        page.wait_for_timeout(200)
        a = state(page)["ticks"]
        f0 = scene(page)["frames"]
        t0 = time.time()
        while time.time() - t0 < 8.0:
            page.wait_for_timeout(160)
            if time.time() - t0 >= 1.3 and scene(page)["frames"] - f0 >= 3:
                break
        b = state(page)["ticks"]
        return b - a

    d1 = measure_speed("speed-1")
    d4 = measure_speed("speed-4")
    d10 = measure_speed("speed-10")
    report["metrics"]["desktop_speed_ticks"] = {"1x": d1, "4x": d4, "10x": d10}
    check("배속 1x: 시간 진행 (>0)", d1 >= 1, f"{d1}틱")
    check("배속 4x: 1x보다 빠름 (≈4배, 프레임 한계 허용)", d4 >= max(2, d1 * 1.5), f"1x={d1} · 4x={d4}")
    check("배속 10x: 4x보다 빠름", d10 > d4 * 1.2, f"4x={d4} · 10x={d10}")
    page.click('[data-testid="speed-0"]')
    page.wait_for_timeout(300)

    # ── 좌측 메뉴 5종 · 예정 안내 · 기계 목록 ──
    page.click('[data-testid="menu-machine"]')
    page.wait_for_selector('[data-testid="category-panel"]')
    check("좌측 메뉴: 기계 패널에 2대 표시", page.locator('[data-testid="machine-item-cutter-1"]').is_visible() and page.locator('[data-testid="machine-item-assembler-1"]').is_visible())
    page.click('[data-testid="machine-item-cutter-1"]')
    page.wait_for_timeout(250)
    u = ui(page)
    check("좌측 메뉴: 기계 선택 → 3D 선택 + 상세 패널", u["selectedId"] == "machine-cutter-1" and page.locator('[data-testid="detail-panel"]').is_visible())
    check("상세 패널: 절단기 이름·실시간 현황·스펙 표시", page.locator('[data-testid="detail-name"]').inner_text() == "CNC 절단기 #1" and "누적 생산" in page.locator('[data-testid="detail-runtime"]').inner_text() and "HC-3015" in page.locator('[data-testid="detail-specs"]').inner_text())
    rt = page.locator('[data-testid="detail-runtime"]').inner_text()
    check("상세 패널: 기계 상태 실시간 표시", any(k in rt or k in page.locator('[data-testid="detail-panel"]').inner_text() for k in ["가동 중", "자재 부족", "반제품 대기", "정지"]), rt.replace("\n", " ")[:80])
    # 기계 가동 중지/재개 (실제 동작)
    en0 = state(page)["machines"][0]["enabled"]
    page.click('[data-testid="machine-toggle"]')
    page.wait_for_timeout(200)
    en1 = state(page)["machines"][0]["enabled"]
    st_off = page.locator('[data-testid="detail-panel"]').inner_text()
    page.click('[data-testid="machine-toggle"]')
    page.wait_for_timeout(200)
    en2 = state(page)["machines"][0]["enabled"]
    check("조작: 절단기 가동 중지 → '정지' 표시 → 가동 재개", en0 is True and en1 is False and en2 is True and ("정지" in st_off), f"enabled {en0}→{en1}→{en2}")

    page.click('[data-testid="menu-construct"]')
    page.wait_for_timeout(200)
    panel_text = page.locator('[data-testid="category-panel"]').inner_text()
    check("좌측 메뉴: 건설 = 현재 시설 목록 + 'Phase 4 예정' 잠김 안내", "Phase 4 예정" in panel_text and page.locator('[data-testid="facility-item-door-shutter"]').is_visible() and page.locator('[data-testid="facility-item-zone-parking"]').is_visible())
    page.click('[data-testid="facility-item-door-shutter"]')
    page.wait_for_timeout(200)
    check("좌측 메뉴: 셔터 선택 → 상세 패널", page.locator('[data-testid="detail-name"]').inner_text() == "대형 셔터 출입문")
    page.click('[data-testid="shutter-toggle"]')
    page.wait_for_timeout(300)
    sh1 = state(page)["shutterOpen"]
    page.click('[data-testid="shutter-toggle"]')
    page.wait_for_timeout(300)
    sh2 = state(page)["shutterOpen"]
    check("조작: 셔터 출입문 열기/닫기", sh1 is True and sh2 is False)

    page.click('[data-testid="menu-production"]')
    page.wait_for_timeout(200)
    prod_text = page.locator('[data-testid="category-panel"]').inner_text()
    check("좌측 메뉴: 생산 = HB-100 제품 카드 + 'Phase 6 예정'", "HB-100" in prod_text and "Phase 6 예정" in prod_text and page.locator('[data-testid="production-goto-assembler"]').is_visible())
    page.click('[data-testid="menu-staff"]')
    page.wait_for_timeout(200)
    staff_text = page.locator('[data-testid="category-panel"]').inner_text()
    check("좌측 메뉴: 직원 = 현재 인원 + 'Phase 7 예정'", "대표 1명" in staff_text and "Phase 7 예정" in staff_text)
    page.click('[data-testid="menu-research"]')
    page.wait_for_timeout(200)
    res_text = page.locator('[data-testid="category-panel"]').inner_text()
    check("좌측 메뉴: 연구 = 잠긴 기술 트리 + 'Phase 8 예정'", "Phase 8 예정" in res_text and "5축 CNC" in res_text)
    page.click('[data-testid="category-close"]')
    page.wait_for_timeout(200)
    check("좌측 메뉴: 패널 닫기", page.locator('[data-testid="category-panel"]').count() == 0)
    page.click('[data-testid="detail-close"]')
    page.wait_for_timeout(200)

    # ── 하단 메뉴 모달 5종 ──
    def open_modal(btn_id, title):
        page.click(f'[data-testid="{btn_id}"]')
        page.wait_for_selector('[data-testid="modal"]')
        return page.locator('[data-testid="modal-title"]').inner_text() == title

    ok = open_modal("bottom-company", "기업 관리")
    body = page.locator('[data-testid="modal"]').inner_text()
    check("하단 메뉴: 기업 관리 모달 (기업 요약 + 14단계 로드맵)", ok and "한빛정밀" in body and "개발 로드맵" in body and body.count("P1") >= 1 and body.count("예정") >= 10)
    page.click('[data-testid="modal-close"]')

    ok = open_modal("bottom-finance", "재무")
    body = page.locator('[data-testid="modal"]').inner_text()
    fin_cash = page.locator('[data-testid="finance-cash"]').inner_text()
    cur = state(page)
    check("하단 메뉴: 재무 모달 (매출·비용·손익 실데이터)", ok and "비용 구성" in body and "개당 수익성" in body and fin_cash.replace("₩", "").replace(",", "") == str(int(round(cur["cash"]))))
    page.click('[data-testid="modal-close"]')

    ok = open_modal("bottom-contacts", "거래처")
    body = page.locator('[data-testid="modal"]').inner_text()
    check("하단 메뉴: 거래처 모달 (기본 판로 실데이터 + Phase 10 예정 안내)", ok and "한빛기계상사" in body and "Phase 10 예정" in body)
    page.click('[data-testid="modal-close"]')

    ok = open_modal("bottom-logistics", "물류")
    body = page.locator('[data-testid="modal"]').inner_text()
    check("하단 메뉴: 물류 모달 (재고·도크 실데이터 + Phase 11 예정 안내)", ok and "원자재" in body and "Phase 11 예정" in body)
    page.click('[data-testid="modal-close"]')

    ok = open_modal("bottom-stats", "통계")
    body = page.locator('[data-testid="modal"]').inner_text()
    check("하단 메뉴: 통계 모달 (설비별 실적 + 이벤트 로그)", ok and "설비별 실적" in body and "이벤트 로그" in body and "절단기" in body)
    page.click('[data-testid="modal-close"]')

    # ── 설정 모달: 자동저장/그림자/FOV/감도/카메라 ──
    ok = open_modal("bottom-settings", "설정")
    check("하단 메뉴: 설정 모달 열림", ok and page.locator('[data-testid="settings-content"]').is_visible())

    a0 = state(page)["settings"]["autosave"]
    page.click('[data-testid="autosave-toggle"]')
    page.wait_for_timeout(120)
    a1 = state(page)["settings"]["autosave"]
    page.click('[data-testid="autosave-toggle"]')
    page.wait_for_timeout(120)
    a2 = state(page)["settings"]["autosave"]
    check("설정: 자동 저장 토글 실제 반영", a0 is True and a1 is False and a2 is True, f"{a0}→{a1}→{a2}")

    page.click('[data-testid="shadow-high"]')
    wait_frames(page, 2)
    sh_hi = scene(page)["shadowMapSize"]
    page.click('[data-testid="shadow-low"]')
    wait_frames(page, 2)
    sh_lo = scene(page)["shadowMapSize"]
    page.click('[data-testid="shadow-medium"]')
    wait_frames(page, 2)
    sh_md = scene(page)["shadowMapSize"]
    check("설정: 그림자 품질 높음/낮음/보통 → 2048/512/1024 적용", sh_hi == 2048 and sh_lo == 512 and sh_md == 1024, f"{sh_hi}/{sh_lo}/{sh_md}")

    page.locator('[data-testid="fov-slider"]').fill("70")
    page.wait_for_timeout(150)
    fov70 = state(page)["settings"]["fov"]
    page.locator('[data-testid="fov-slider"]').fill("58")
    page.wait_for_timeout(150)
    sens0 = state(page)["settings"]["lookSensitivity"]
    page.locator('[data-testid="sens-slider"]').fill("1.5")
    page.wait_for_timeout(150)
    sens1 = state(page)["settings"]["lookSensitivity"]
    page.locator('[data-testid="sens-slider"]').fill("1")
    page.wait_for_timeout(150)
    check("설정: 시야각(FOV) 슬라이더 → 70° 적용 후 58° 복원", fov70 == 70 and state(page)["settings"]["fov"] == 58)
    check("설정: 시점 감도 슬라이더 실제 반영", sens0 == 1 and sens1 == 1.5)

    page.click('[data-testid="settings-camera-manage"]')
    wait_frames(page, 3)
    cm1 = (state(page)["settings"]["cameraMode"], scene(page)["cameraMode"], scene(page)["cutaway"])
    page.click('[data-testid="settings-camera-third"]')
    wait_frames(page, 3)
    cm2 = (state(page)["settings"]["cameraMode"], scene(page)["cameraMode"], scene(page)["cutaway"])
    check("설정: 카메라 모드 전환 (관리 ↔ 3인칭) 실제 반영", cm1 == ("manage", "manage", True) and cm2 == ("third", "third", False), f"{cm1} → {cm2}")

    # ── 저장 슬롯: 저장 (일시정지 상태에서 시점 고정) ──
    page.click('[data-testid="modal-close"]')
    page.wait_for_timeout(200)
    page.click('[data-testid="speed-0"]')
    page.wait_for_timeout(350)
    saved = state(page)
    report["metrics"]["saved_snapshot"] = {"ticks": saved["ticks"], "cash": saved["cash"], "revenue": saved["revenue"], "shipped": saved["shipped"], "produced": saved["produced"], "day": saved["day"]}
    log(f"저장 시점 스냅샷: {saved['ticks']}틱 · 현금 ₩{saved['cash']:,} · 매출 ₩{saved['revenue']:,} · 출하 {saved['shipped']}개")
    page.click('[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]')
    page.click('[data-testid="slot-save-1"]')
    page.wait_for_timeout(300)
    row_txt = page.locator('[data-testid="slot-row-1"]').inner_text()
    ls_slot = page.evaluate("() => window.localStorage.getItem('factory-empire:v1:slot1')")
    check("저장: 슬롯 1에 저장 → 행에 요약 표시 + localStorage 기록", "1일차" in row_txt and "₩" in row_txt and ls_slot is not None and '"format":"factory-empire-save"' in ls_slot, row_txt.replace("\n", " ")[:70])
    check("저장: 토스트 알림 표시", "슬롯 1" in page.locator('[data-testid="toast"]').inner_text())
    page.click('[data-testid="slot-save-2"]')
    page.wait_for_timeout(250)
    ex2_before = "1일차" in page.locator('[data-testid="slot-row-2"]').inner_text()
    page.click('[data-testid="slot-delete-2"]')
    page.wait_for_timeout(250)
    ex2_after = "비어 있음" in page.locator('[data-testid="slot-row-2"]').inner_text()
    check("저장: 슬롯 2 저장 → 삭제 → 비어 있음 (슬롯 1 유지)", ex2_before and ex2_after and "1일차" in page.locator('[data-testid="slot-row-1"]').inner_text())
    # 기계 가동 등 상태 변경 후 '저장 시점'으로 되돌아오는지 PC-2에서 불러오기로 확인한다
    page.click('[data-testid="modal-close"]')
    page.wait_for_timeout(200)

    pc_errs = [e for e in report["console_errors"] if e.startswith("[PC]")]
    pc_perrs = [e for e in report["page_errors"] if e.startswith("[PC]")]
    check("PC: pageerror 0 · console.error 0", len(pc_errs) == 0 and len(pc_perrs) == 0, f"console={len(pc_errs)} page={len(pc_perrs)}")

    # 화면 이탈(pagehide) → 자동 저장 기록 → localStorage 스냅샷을 다음 브라우저로 전달
    page.goto("about:blank")
    page.wait_for_timeout(150)
    storage = ctx.storage_state()
    browser.close()
    return storage, saved


# ────────────────────────── PC 2단계: 재시작(새로고침) 지속성·불러오기 ──────────────────────────
def run_desktop_persist(p, storage, saved):
    log("═══ PC 1280×800 검증 (브라우저 재시작 = 새로고침 유지 · 슬롯 불러오기) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR", storage_state=storage)
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)

    restored = state(page)
    check(
        "새로고침 유지: 자동 저장에서 상태 복원 (틱·자금·매출·출하·배속 0)",
        restored["ticks"] == saved["ticks"] and abs(restored["cash"] - saved["cash"]) < 1e-6 and restored["revenue"] == saved["revenue"] and restored["shipped"] == saved["shipped"] and restored["speed"] == 0 and restored["settings"]["sound"] is False,
        f"ticks {saved['ticks']} → {restored['ticks']}, cash ₩{restored['cash']:,}",
    )
    check("새로고침 유지: 상단 바 자금 표기 일치", page.locator('[data-testid="cash"]').inner_text() == f"₩{int(round(restored['cash'])):,}", page.locator('[data-testid="cash"]').inner_text())

    # 시간 진행 후 슬롯 1 불러오기 → 저장 시점으로 복원
    page.click('[data-testid="speed-4"]')
    page.wait_for_function(f"() => window.__FACTORY_EMPIRE__.getState().clock.elapsedTicks > {saved['ticks'] + 4}", timeout=15000)
    page.click('[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    advanced = state(page)["ticks"]
    page.click('[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]')
    row_txt = page.locator('[data-testid="slot-row-1"]').inner_text()
    check("불러오기: 재시작 후에도 슬롯 1 요약이 남아 있음", "1일차" in row_txt and "₩" in row_txt, row_txt.replace("\n", " ")[:70])
    page.click('[data-testid="slot-load-1"]')
    page.wait_for_function(f"() => window.__FACTORY_EMPIRE__.getState().clock.elapsedTicks === {saved['ticks']}", timeout=8000)
    page.wait_for_timeout(250)
    loaded = state(page)
    check(
        "불러오기: 슬롯 1 → 저장 시점과 완전히 동일 (틱·자금·매출·출하·배속 0)",
        advanced > saved["ticks"] and loaded["ticks"] == saved["ticks"] and abs(loaded["cash"] - saved["cash"]) < 1e-6 and loaded["revenue"] == saved["revenue"] and loaded["shipped"] == saved["shipped"] and loaded["speed"] == 0,
        f"진행 {advanced}틱 → 복원 {loaded['ticks']}틱",
    )
    check("불러오기: 완료 토스트 표시", "슬롯 1" in page.locator('[data-testid="toast"]').inner_text())
    page.click('[data-testid="modal-close"]')
    page.wait_for_timeout(200)

    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("PC(재시작 후): pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 모바일 390×844 ──────────────────────────
def touch(cdp, kind: str, x: float, y: float) -> None:
    cdp.send(
        "Input.dispatchTouchEvent",
        {
            "type": kind,
            "touchPoints": [] if kind == "touchEnd" else [{"x": round(x, 1), "y": round(y, 1), "id": 1}],
        },
    )


def run_mobile(p) -> None:
    log("═══ 모바일 390×844 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
        user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    )
    ctx.add_init_script(silent_seed_init_script())
    page = ctx.new_page()
    attach_errors(page, "[M] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    sc = scene(page)
    u = ui(page)
    check("모바일: 3D 씬 준비 · 모바일 레이아웃 감지", sc["ready"] and u["isMobile"] is True, f"gl={sc['glRenderer'][:40]}")
    overflow = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight })")
    check("모바일: 가로 스크롤 없음 (390px 뷰포트에 맞음)", overflow["sw"] <= 390 and overflow["iw"] == 390, str(overflow))
    check("모바일: 상단 바·카메라 전환·하단 바 표시", all(page.locator(f'[data-testid="{t}"]').is_visible() for t in ["topbar", "camera-switcher", "bottom-bar"]))
    check("모바일: 가상 조이스틱·달리기 토글 표시", page.locator('[data-testid="joystick"]').is_visible() and page.locator('[data-testid="run-toggle"]').is_visible())
    check("모바일: 좌측 레일 대신 메뉴 버튼(드로어)", page.locator('[data-testid="left-rail"]').count() == 0 and page.locator('[data-testid="mobile-menu-button"]').is_visible())
    check("모바일: 소리 끔 시드 → AudioContext 미생성", page.evaluate("() => window.__FACTORY_EMPIRE__.getSound().started") is False)

    jb = page.locator('[data-testid="joystick"]').bounding_box()
    nb = page.locator('[data-testid="bottom-bar"]').bounding_box()
    cb = page.locator('[data-testid="camera-switcher"]').bounding_box()
    tb = page.locator('[data-testid="topbar"]').bounding_box()
    check("모바일: UI 배치 비겹침 (상단바 < 카메라전환, 조이스틱은 하단바 위·좌측 절반)", tb["y"] + tb["height"] <= cb["y"] + 1 and jb["y"] + jb["height"] <= nb["y"] + 1 and jb["x"] >= 0 and jb["x"] + jb["width"] <= 195, f"topbar h={tb['height']:.0f} camY={cb['y']:.0f} joyY={jb['y']:.0f} navY={nb['y']:.0f}")
    page.wait_for_timeout(300)
    shot(page, "mobile-thirdperson-joystick.png")

    # ── 조이스틱 터치 드래그 (CDP) ──
    cdp = ctx.new_cdp_session(page)
    jx = jb["x"] + jb["width"] / 2
    jy = jb["y"] + jb["height"] / 2
    p0 = scene(page)["player"]
    touch(cdp, "touchStart", jx, jy)
    touch(cdp, "touchMove", jx, jy - 14)
    touch(cdp, "touchMove", jx, jy - 38)
    page.wait_for_function(
        f"() => {{ const d = window.__FACTORY_EMPIRE__.getScene(); return d.joystick.y > 0.5 && Math.hypot(d.player.x - {p0['x']}, d.player.z - {p0['z']}) > 0.45; }}",
        timeout=15000,
    )
    mid_sc = scene(page)
    knob_style = page.locator('[data-testid="joystick-knob"]').get_attribute("style") or ""
    d_walk = ((mid_sc["player"]["x"] - p0["x"]) ** 2 + (mid_sc["player"]["z"] - p0["z"]) ** 2) ** 0.5
    touch(cdp, "touchEnd", jx, jy)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().joystick.y === 0", timeout=8000)
    page.wait_for_timeout(300)
    end_sc = scene(page)
    report["metrics"]["mobile_joystick_walk_dist"] = round(d_walk, 2)
    check("모바일 조이스틱: 위로 드래그 → 전진 입력·노브 이동", mid_sc["joystick"]["y"] > 0.5 and "translate" in knob_style and abs(mid_sc["joystick"]["x"]) < 0.2, f"joy.y={mid_sc['joystick']['y']:.2f}")
    check("모바일 조이스틱: 캐릭터 실제 이동 + 이동 상태", d_walk > 0.45 and (mid_sc["moving"] or end_sc["moving"]), f"이동 {d_walk:.2f}m")
    check("모바일 조이스틱: 손을 떼면 입력 0 · 정지", end_sc["joystick"]["y"] == 0 and end_sc["joystick"]["x"] == 0)

    # 조이스틱으로 계속 전진 → AABB 충돌 확인 (전방 컨베이어에 막혀 z≈-3.63 정지)
    touch(cdp, "touchStart", jx, jy)
    touch(cdp, "touchMove", jx, jy - 56)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().player.z < -3.5", timeout=25000)
    page.wait_for_timeout(600)
    blocked = scene(page)["player"]
    touch(cdp, "touchEnd", jx, jy)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().joystick.y === 0", timeout=8000)
    check("모바일: 조이스틱 전진 → AABB 충돌로 관통 차단", -3.8 < blocked["z"] < -3.4, f"z={blocked['z']:.2f}")

    # ── 달리기 토글: 걷기 속도 vs 달리기 속도 ──
    touch(cdp, "touchStart", jx, jy)
    touch(cdp, "touchMove", jx, jy - 56)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().player.speed > 2.6", timeout=12000)
    walk_sc = scene(page)
    touch(cdp, "touchEnd", jx, jy)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().player.speed < 0.2", timeout=8000)
    page.wait_for_timeout(200)
    page.tap('[data-testid="run-toggle"]')
    page.wait_for_timeout(250)
    rt_on = (ui(page)["runToggle"], scene(page)["runToggle"], page.locator('[data-testid="run-toggle"]').get_attribute("aria-pressed"))
    touch(cdp, "touchStart", jx, jy)
    touch(cdp, "touchMove", jx, jy - 56)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().player.speed > 4.4 && window.__FACTORY_EMPIRE__.getScene().running === true", timeout=12000)
    run_sc = scene(page)
    touch(cdp, "touchEnd", jx, jy)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().player.speed < 0.2", timeout=8000)
    page.wait_for_timeout(200)
    page.tap('[data-testid="run-toggle"]')
    page.wait_for_timeout(250)
    run_off = ui(page)["runToggle"]
    walk_speed = walk_sc["player"]["speed"]
    run_speed = run_sc["player"]["speed"]
    report["metrics"]["mobile_walk_vs_run_speed"] = {"walk": round(walk_speed, 2), "run": round(run_speed, 2)}
    check("모바일 달리기 토글: 켜짐 상태 반영 + 달리기 상태", rt_on == (True, True, "true") and run_off is False and run_sc["running"] is True)
    check("모바일 달리기: 걷기보다 빠른 이동 속도", walk_speed <= 3.3 and run_speed >= 5.0 and run_speed > walk_speed + 1.2, f"걷기 {walk_speed:.2f} m/s · 달리기 {run_speed:.2f} m/s")

    # ── 터치 카메라 전환 + 터치 선택 + 상세 시트 ──
    page.tap('[data-testid="camera-manage"]')
    wait_frames(page, 3)
    sc = scene(page)
    check("모바일: 관리 카메라 전환 + 컷어웨이", sc["cameraMode"] == "manage" and sc["cutaway"] is True)
    proj = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('machine-cutter-1')")
    log(f"모바일 절단기 화면 좌표: ({proj['x']:.0f}, {proj['y']:.0f})")
    page.touchscreen.tap(proj["x"], proj["y"])
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=8000)
    page.wait_for_function(
        """() => {
            const el = document.querySelector('[data-testid="detail-panel"]');
            const nav = document.querySelector('[data-testid="bottom-bar"]');
            if (!el || !nav) return false;
            const r = el.getBoundingClientRect();
            const n = nav.getBoundingClientRect();
            return Math.abs(r.bottom - n.top) <= 2 && r.width >= 389;
        }""",
        timeout=8000,
    )
    u = ui(page)
    dp = page.locator('[data-testid="detail-panel"]')
    dbox = dp.bounding_box()
    nb2 = page.locator('[data-testid="bottom-bar"]').bounding_box()
    check("모바일 선택: 3D 탭 → 시설 선택 + 하단 시트 상세 패널", u["selectedId"] == "machine-cutter-1" and dp.is_visible() and page.locator('[data-testid="detail-name"]').inner_text() == "CNC 절단기 #1", f"selected={u['selectedId']}")
    check("모바일 상세 시트: 하단 바 위에 배치·뷰포트 폭 맞음", dbox is not None and dbox["width"] >= 389 and abs((dbox["y"] + dbox["height"]) - nb2["y"]) <= 2, f"sheet bottom={dbox['y'] + dbox['height']:.0f} nav top={nb2['y']:.0f}" if dbox else "no box")
    page.tap('[data-testid="detail-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"detail-panel\"]').length === 0", timeout=8000)
    check("모바일 상세 시트: 닫기 동작", page.locator('[data-testid="detail-panel"]').count() == 0)

    # ── 메뉴 드로어 (관리 뷰 + 패널) ──
    page.tap('[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]')
    page.tap('[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(300)
    drawer_text = page.locator('[data-testid="category-panel"]').inner_text()
    check("모바일 드로어: 건설 탭 → 시설 목록 + Phase 4 예정 안내", "Phase 4 예정" in drawer_text and page.locator('[data-testid="facility-item-door-shutter"]').is_visible())
    wait_frames(page, 2)
    shot(page, "mobile-manage-drawer.png")
    page.tap('[data-testid="category-drawer"] [data-testid="menu-machine"]')
    page.wait_for_timeout(300)
    check("모바일 드로어: 기계 탭 → 기계 2대 목록", page.locator('[data-testid="machine-item-cutter-1"]').is_visible() and page.locator('[data-testid="machine-item-assembler-1"]').is_visible())
    page.tap('[data-testid="machine-item-cutter-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getUi().selectedId === 'machine-cutter-1'", timeout=8000)
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=8000)
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"category-drawer\"]').length === 0", timeout=8000)
    check("모바일 드로어: 기계 선택 → 드로어 닫히고 상세 시트 표시", ui(page)["selectedId"] == "machine-cutter-1" and page.locator('[data-testid="category-drawer"]').count() == 0 and page.locator('[data-testid="detail-panel"]').is_visible())
    page.wait_for_timeout(450)
    page.tap('[data-testid="detail-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"detail-panel\"]').length === 0", timeout=8000)

    # ── 모바일 하단 메뉴 → 설정 시트 ──
    page.tap('[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=8000)
    mtitle = page.locator('[data-testid="modal-title"]').inner_text()
    mbox = page.locator('[data-testid="modal"]').bounding_box()
    check("모바일: 하단 설정 → 설정 시트 열림", mtitle == "설정" and page.locator('[data-testid="settings-content"]').is_visible() and mbox["width"] >= 389)
    page.tap('[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    check("모바일: 설정 시트 닫기", page.locator('[data-testid="modal"]').count() == 0)

    m_errs = [e for e in report["console_errors"] if e.startswith("[M]")]
    m_perrs = [e for e in report["page_errors"] if e.startswith("[M]")]
    check("모바일: pageerror 0 · console.error 0", len(m_errs) == 0 and len(m_perrs) == 0, f"console={len(m_errs)} page={len(m_perrs)}")
    browser.close()


# ────────────────────────── 사운드 + 첫 실행(저장 없음) ──────────────────────────
def run_sound(p) -> None:
    log("═══ 사운드(Web Audio) · 첫 실행 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[S] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)

    # 저장 데이터가 없는 첫 실행: createInitialState() 경로
    st = state(page)
    check("첫 실행: 저장 없이 새 게임 생성 (자금 ₩50,000,000 · 08:00 · 소리 켜짐)", st["cash"] == 50_000_000 and st["day"] == 1 and st["revenue"] == 0 and st["settings"]["sound"] is True and st["settings"]["cameraMode"] == "third")
    check("첫 실행: 상단 바 표기 (날짜 · 08:00 · 자금)", "2026년 3월 2일 (월)" in page.locator('[data-testid="game-date"]').inner_text() and page.locator('[data-testid="game-time"]').inner_text() == "08:00" and page.locator('[data-testid="cash"]').inner_text() == "₩50,000,000")
    sdbg0 = page.evaluate("() => window.__FACTORY_EMPIRE__.getSound()")
    check("사운드: 첫 제스처 전에는 AudioContext 미생성 (자동재생 정책 준수)", sdbg0["started"] is False, str(sdbg0))

    # 설정 버튼 클릭 = 첫 사용자 제스처. 기본 소리 켜짐 → AudioContext 생성
    page.click('[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getSound().started === true", timeout=30000)
    page.wait_for_timeout(400)
    sdbg1 = page.evaluate("() => window.__FACTORY_EMPIRE__.getSound()")
    check("사운드: 첫 사용자 제스처 후 AudioContext 생성·실행", sdbg1["started"] is True and sdbg1["state"] == "running" and sdbg1["enabled"] is True, str(sdbg1))
    # 끄기
    page.click('[data-testid="sound-toggle"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.sound === false", timeout=20000)
    sdbg2 = page.evaluate("() => window.__FACTORY_EMPIRE__.getSound()")
    # 다시 켜기
    page.click('[data-testid="sound-toggle"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().settings.sound === true", timeout=20000)
    sdbg3 = page.evaluate("() => window.__FACTORY_EMPIRE__.getSound()")
    report["metrics"]["sound_debug"] = {"before": sdbg0, "after": sdbg1, "off": sdbg2, "on": sdbg3}
    check("사운드: 설정 토글 끄기/켜기 → AudioContext enabled 반영", sdbg2["enabled"] is False and sdbg3["enabled"] is True, f"off={sdbg2['enabled']} on={sdbg3['enabled']}")
    page.click('[data-testid="modal-close"]')
    page.wait_for_timeout(500)
    s_errs = [e for e in report["console_errors"] if e.startswith("[S]")]
    s_perrs = [e for e in report["page_errors"] if e.startswith("[S]")]
    check("사운드: pageerror 0 · console.error 0", len(s_errs) == 0 and len(s_perrs) == 0, f"{s_errs[:2]}")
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
            storage, saved = run_desktop_interactive(pw)
            run_desktop_persist(pw, storage, saved)
            run_mobile(pw)
            run_sound(pw)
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
        log("모든 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v1-3/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
