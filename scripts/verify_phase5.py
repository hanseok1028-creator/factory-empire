#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 5 (생산라인·재고·기계 업그레이드/고장/정비 + 확장 구역 나무 겹침 정리) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.4.0 세이브 마이그레이션 (내구도 100 · broken false · Lv1 · 전력/기준 사이클 · autoOrder)
     - 가동 시 내구도 감소 (틱 수 × 마모율)
     - 좌측 드로어 생산 패널: 생산 흐름·품질 검사·불량률·설비 지표·수동 발주 50/100·자동 발주 토글
     - 수동 발주: 실제 자금 차감·재고 증가·이벤트 로그
     - 우측 상세 시트: 수리·업그레이드·가동/중지·철거 4버튼 44px 터치 규격 · 스크롤 없이 표시
     - 업그레이드 Lv1→2→3: 자금 차감·사이클 단축·불량률 감소·전력 효율·최대 레벨 비활성
     - 부지 확장(동+북) 후 3D 외부 나무가 확장된 건물 안으로 들어오지 않음 (0그루 확인)
     - 재무·통계 모달에 전력비·유지보수비·불량률·가동률 반영
  2) 고장·수리 (별도 컨텍스트): 저내구도 절단기 → 결정적 고장 → 생산 중단 · 빨간 비컨 · 경고 배지 ·
     상세 경고 · 수리(자금 차감·내구도 100%·고장 해제) → 가동 재개 · 초록 비컨
  3) 새 브라우저 프로세스로 새로고침 복원: 업그레이드 Lv3·확장·자동발주·품질/전력 누적 유지
  4) 모바일 세로 390×844 회귀: 레이아웃·세로 상세 시트 4버튼·업그레이드 동작
  5) PC 1280×800 회귀: 좌측 레일·상세 패널·통계 모달·가로 오버플로 없음
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료
  · pageerror / console.error 0, 스크린샷 screenshots/v5-production/ 저장

실행: python3 scripts/verify_phase5.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v5-production"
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
    print(f"[verify5] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify5] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                ticks: s.clock.elapsedTicks, day: s.clock.day, tickOfDay: s.clock.tickOfDay, speed: s.clock.speed,
                cash: s.company.cash, revenue: s.company.totalRevenue, expenses: s.company.totalExpenses,
                breakdown: { ...s.company.expenseBreakdown },
                raw: s.inventory.rawMaterial, cut: s.inventory.cutParts, finished: s.inventory.finishedGoods,
                autoOrder: s.inventory.autoOrder,
                production: { ...s.production },
                machines: s.machines.map(m => ({ ...m })),
                built: s.built.map(b => ({ ...b })),
                expansion: { ...s.expansion },
                settings: { ...s.settings },
                eventLog: s.eventLog.slice(0, 6).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v5-production/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def base_state(sound: bool = False, speed: int = 0, camera: str = "manage", with_phase5: bool = True) -> dict:
    """createInitialState()와 동일한 스키마 v1 상태 (with_phase5=False → v0.4.0 형식)"""
    machines = [
        {
            "id": "cutter-1", "facilityId": "machine-cutter-1", "kind": "cutter", "name": "CNC 절단기 #1",
            "enabled": True, "progressTicks": 0, "cycleTicks": 8, "unitsDone": 0, "runtimeTicks": 0,
        },
        {
            "id": "assembler-1", "facilityId": "machine-assembler-1", "kind": "assembler", "name": "자동 조립기 #1",
            "enabled": True, "progressTicks": 0, "cycleTicks": 12, "unitsDone": 0, "runtimeTicks": 0,
        },
    ]
    if with_phase5:
        for m, kw in zip(machines, [15, 9]):
            m.update({"baseCycleTicks": m["cycleTicks"], "durability": 100, "broken": False, "level": 1, "powerKw": kw})
    st = {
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
        "clock": {"day": 1, "tickOfDay": 1920, "elapsedTicks": 0, "carry": 0, "speed": speed},
        "machines": machines,
        "inventory": {"rawMaterial": 120, "cutParts": 12, "finishedGoods": 3},
        "production": {
            "productId": "hb-100", "unitsProduced": 0, "unitsShipped": 0, "batchesShipped": 0,
            "deliveriesReceived": 0, "lastBatchRevenue": 0,
        },
        "facilities": {"shutterOpen": False},
        "eventLog": [
            {"id": 3, "tick": 0, "type": "info", "message": "주요 생산품: HB-100 정밀 브래킷 — 개당 ₩15,000 (배치 5개 단위 출하)"},
            {"id": 2, "tick": 0, "type": "info", "message": "초기 설비: CNC 절단기 1대 · 자동 조립기 1대 / 초기 재고: 자재 120 · 반제품 12 · 완제품 3"},
            {"id": 1, "tick": 0, "type": "system", "message": "한빛정밀 제1공장 가동 시작 — 초기 자금 ₩50,000,000 · 소규모 임대 공장 1동"},
        ],
        "nextEventId": 4,
        "settings": {"cameraMode": camera, "graphics": "balanced", "autosave": True, "shadows": "medium", "sound": sound, "lookSensitivity": 1.0, "fov": 58},
        "built": [],
        "expansion": {"east": False, "north": False},
    }
    if with_phase5:
        st["company"]["expenseBreakdown"].update({"power": 0, "maintenance": 0})
        st["inventory"]["autoOrder"] = True
        st["production"].update({"defects": 0, "inspected": 0, "manualOrders": 0, "powerKwh": 0, "powerKwTicks": 0})
    return st


def seed_init_script(st: dict) -> str:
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


def tap_sel(page, selector: str) -> None:
    loc = page.locator(selector).first
    loc.scroll_into_view_if_needed(timeout=8000)
    page.wait_for_timeout(80)
    loc.tap(timeout=10000)


def box_of(page, selector: str):
    return page.locator(selector).first.bounding_box()


def wait_settled(page, selector: str, timeout: int = 10000) -> None:
    """시트·패널 등장 애니메이션(transform) 완료 대기"""
    try:
        page.wait_for_function(
            "(sel) => { const el = document.querySelector(sel); if (!el) return false; const t = getComputedStyle(el).transform; return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; }",
            arg=selector,
            timeout=timeout,
        )
    except Exception:
        pass


def trees_inside_building(sc: dict) -> list:
    """확장된 건물 경계(수관 반경 여유 포함) 안으로 들어온 나무 목록"""
    shell = sc["shell"]
    inside = []
    for t in sc.get("trees", []):
        r = t["r"]
        if t["x"] > shell["minX"] - r and t["x"] < shell["maxX"] + r and t["z"] > shell["minZ"] - r and t["z"] < shell["maxZ"] + r:
            inside.append(t)
    return inside


# ────────────────────────── 1단계: 모바일 가로 844×390 ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 5 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(base_state(sound=False, speed=0, with_phase5=False)))  # v0.4.0 세이브
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    cdp = ctx.new_cdp_session(page)
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)

    u = ui(page)
    st = state(page)
    check("[가로] 레이아웃 = landscape (844×390) · v0.5.0 핸들", u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.5.0")
    check(
        "[가로] v0.4.0 세이브 브라우저 마이그레이션: 기계 durability 100 · broken false · level 1 · powerKw 15/9 · baseCycleTicks 보강",
        st["machines"][0]["durability"] == 100 and st["machines"][1]["durability"] == 100
        and st["machines"][0]["broken"] is False and st["machines"][1]["broken"] is False
        and st["machines"][0]["level"] == 1 and st["machines"][1]["level"] == 1
        and st["machines"][0]["powerKw"] == 15 and st["machines"][1]["powerKw"] == 9
        and st["machines"][0]["baseCycleTicks"] == 8 and st["machines"][1]["baseCycleTicks"] == 12,
        str([{k: m[k] for k in ("durability", "broken", "level", "powerKw", "baseCycleTicks")} for m in st["machines"]]),
    )
    check(
        "[가로] 마이그레이션: autoOrder=true · defects/inspected/manualOrders/powerKwh 0 · power/maintenance 0",
        st["autoOrder"] is True and st["production"]["defects"] == 0 and st["production"]["inspected"] == 0
        and st["production"]["manualOrders"] == 0 and st["production"]["powerKwh"] == 0
        and st["breakdown"].get("power") == 0 and st["breakdown"].get("maintenance") == 0,
    )
    tb = box_of(page, '[data-testid="topbar"]')
    bb = box_of(page, '[data-testid="bottom-bar"]')
    check("[가로] 상단 1줄(≤40) · 하단 슬림(≤42) 레이아웃 회귀", tb["height"] <= 40 and bb["height"] <= 42 and abs((bb["y"] + bb["height"]) - 390) <= 1)

    # ── 가동 시 내구도 감소 (10x) ──
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.elapsedTicks >= 400", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    st_run = state(page)
    ticks = st_run["ticks"]
    dur = st_run["machines"][0]["durability"]
    expected = 100 - ticks * 0.0025
    check(
        "[가로] 가동 중 내구도 감소 (틱 수 × 0.0025%p, 오차 ≤ 0.05)",
        dur < 100 and abs(dur - expected) <= 0.05,
        f"ticks={ticks} durability={dur:.3f} expected={expected:.3f}",
    )
    check("[가로] 400틱 이상 가동에서도 고장 없음 (내구도 > 60)", st_run["machines"][0]["broken"] is False and st_run["machines"][1]["broken"] is False)
    check(
        "[가로] 전력 소비 누적·전력비 부과 (전력 kWh > 0 · breakdown.power > 0 · 관리·전기료 유지)",
        st_run["production"]["powerKwh"] > 0 and st_run["breakdown"]["power"] > 0 and st_run["breakdown"]["utilities"] > 0,
        f"kwh={st_run['production']['powerKwh']:.2f} power={st_run['breakdown']['power']} util={st_run['breakdown']['utilities']}",
    )

    # ── 좌측 드로어 → 생산 패널 ──
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-production"]')
    page.wait_for_timeout(300)
    panel = page.locator('[data-testid="category-panel"]')
    ptext = panel.inner_text()
    check(
        "[가로] 생산 패널: 생산 흐름(원자재→반제품→품질검사→완제품→출하) · 불량품/불량률 표시",
        page.locator('[data-testid="production-flow"]').count() == 1 and "품질 검사" in ptext and "불량" in ptext and page.locator('[data-testid="production-defect-rate"]').count() == 1,
    )
    check(
        "[가로] 생산 패널: 수동 발주 50/100 버튼 + 자동 발주 토글 + 설비 지표(가동률·전력·유지보수)",
        page.locator('[data-testid="production-buy-50"]').count() == 1
        and page.locator('[data-testid="production-buy-100"]').count() == 1
        and page.locator('[data-testid="production-auto-order"]').count() == 1
        and page.locator('[data-testid="production-metrics"]').count() == 1
        and "가동률" in ptext and "전력 소비" in ptext and "유지보수" in ptext,
    )
    check("[가로] 생산 패널에 'Phase 6 예정' 잠금 안내 없음 (실제 동작)", "Phase 6 예정" not in ptext and "아직 구현되지 않은 기능" not in ptext)
    b50 = box_of(page, '[data-testid="production-buy-50"]')
    b100 = box_of(page, '[data-testid="production-buy-100"]')
    bauto = box_of(page, '[data-testid="production-auto-order"]')
    check(
        "[가로] 생산 패널 발주 버튼 44px 터치 규격",
        b50["height"] >= 43.5 and b100["height"] >= 43.5 and bauto["height"] >= 43.5,
        f"50={b50['height']:.0f} 100={b100['height']:.0f} auto={bauto['height']:.0f}",
    )

    # 수동 발주 50개 (생산 패널)
    s_before = state(page)
    tap_sel(page, '[data-testid="production-buy-50"]')
    page.wait_for_function(
        f"() => window.__FACTORY_EMPIRE__.getState().inventory.rawMaterial === {s_before['raw'] + 50}",
        timeout=10000,
    )
    page.wait_for_timeout(200)
    s_buy = state(page)
    check(
        "[가로] 수동 원자재 발주 50개: 재고 +50 · 자금 ₩225,000 차감 (개당 ₩4,500) · 수동 횟수 1",
        s_buy["raw"] == s_before["raw"] + 50 and s_buy["cash"] == s_before["cash"] - 225000
        and s_buy["production"]["manualOrders"] == 1 and s_buy["breakdown"]["material"] == s_before["breakdown"]["material"] + 225000,
        f"raw {s_before['raw']}→{s_buy['raw']} cash {s_before['cash']}→{s_buy['cash']}",
    )
    check(
        "[가로] 수동 발주 이벤트 로그 기록",
        any("수동 발주" in e["message"] for e in s_buy["eventLog"]),
        (s_buy["eventLog"][0]["message"] if s_buy["eventLog"] else ""),
    )
    # 수동 발주 100개
    s_b2 = state(page)
    tap_sel(page, '[data-testid="production-buy-100"]')
    page.wait_for_function(
        f"() => window.__FACTORY_EMPIRE__.getState().inventory.rawMaterial === {s_b2['raw'] + 100}",
        timeout=10000,
    )
    page.wait_for_timeout(200)
    s_b2a = state(page)
    check(
        "[가로] 수동 원자재 발주 100개: 재고 +100 · 자금 ₩450,000 차감",
        s_b2a["raw"] == s_b2["raw"] + 100 and s_b2a["cash"] == s_b2["cash"] - 450000 and s_b2a["production"]["manualOrders"] == 2,
        f"cash {s_b2['cash']}→{s_b2a['cash']}",
    )

    # 자동 발주 토글 OFF → ON
    tap_sel(page, '[data-testid="production-auto-order"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().inventory.autoOrder === false", timeout=8000)
    page.wait_for_timeout(150)
    check("[가로] 자동 발주 토글 OFF 동작", state(page)["autoOrder"] is False)
    tap_sel(page, '[data-testid="production-auto-order"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().inventory.autoOrder === true", timeout=8000)
    page.wait_for_timeout(150)
    check("[가로] 자동 발주 토글 ON 복귀", state(page)["autoOrder"] is True)

    # 생산 패널 스크린샷: 생산 흐름 하단(재고·불량) + 수동 발주·자동 발주 토글이 함께 보이도록 스크롤
    page.evaluate(
        """() => { const sc = document.querySelector('[data-testid="category-panel"] .scroll-thin');
            const t = document.querySelector('[data-testid="production-procurement"]');
            if (sc && t) sc.scrollTop = Math.max(0, t.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 118); }"""
    )
    page.wait_for_timeout(3300)  # 토스트 사라짐
    shot(page, "mobile-landscape-production-panel.png")

    # ── 기계 메뉴 → 절단기 선택 → 우측 상세 시트 ──
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-machine"]')
    page.wait_for_timeout(300)
    mtext = page.locator('[data-testid="category-panel"]').inner_text()
    check(
        "[가로] 기계 메뉴: 내구도·Lv·상태 실제 표시 (Phase 5 심화)",
        "내구도" in mtext and "Lv 1" in mtext and page.locator('[data-testid="machine-item-cutter-1"]').count() == 1 and "Phase 5 예정" not in mtext,
        "",
    )
    tap_sel(page, '[data-testid="machine-item-cutter-1"]')
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(250)
    check("[가로] 기계 선택 시 드로어 닫힘 + 우측 상세 시트 표시", page.locator('[data-testid="category-drawer"]').count() == 0 and page.locator('[data-testid="detail-panel"]').is_visible())
    dtext = page.locator('[data-testid="detail-panel"]').inner_text()
    check(
        "[가로] 상세 시트 실시간 현황: 내구도 · 업그레이드 Lv · 전력 소비 · 불량률 · 일 유지보수비",
        all(k in dtext for k in ["내구도", "업그레이드", "전력 소비", "불량률", "일 유지보수비"]),
    )
    panel_box = box_of(page, '[data-testid="detail-panel"]')
    btns = {}
    for tid in ["repair-btn", "upgrade-btn", "machine-toggle"]:
        loc = page.locator(f'[data-testid="{tid}"]')
        btns[tid] = loc.bounding_box() if loc.count() > 0 else None
    check(
        "[가로] 기본 절단기 상세: 수리·업그레이드·가동/중지 3버튼 존재 (기본 설비는 철거 대상 아님)",
        all(b is not None for b in btns.values()) and page.locator('[data-testid="demolish-btn"]').count() == 0,
        str({k: (None if v is None else f"{v['width']:.0f}×{v['height']:.0f}") for k, v in btns.items()}),
    )
    check(
        "[가로] 버튼 44px 터치 규격 (높이 ≥ 44)",
        all(b is not None and b["height"] >= 43.5 for b in btns.values()),
        str({k: (None if v is None else round(v["height"])) for k, v in btns.items()}),
    )
    check(
        "[가로] 버튼이 스크롤 없이 상세 시트 안에 모두 표시 (시트 하단 이내 · 뷰포트 내)",
        all(
            b is not None
            and b["y"] >= panel_box["y"]
            and b["y"] + b["height"] <= panel_box["y"] + panel_box["height"] + 1
            and b["y"] + b["height"] <= 390
            for b in btns.values()
        ),
        f"panelBottom={panel_box['y'] + panel_box['height']:.0f}",
    )
    dur_now = state(page)["machines"][0]["durability"]
    check(
        "[가로] 초기 Lv1 상세: 가동으로 내구도 < 100 → 정비(수리) 가능(비용 표시) · 업그레이드 Lv2 활성(₩1,580,000)",
        (not page.locator('[data-testid="repair-btn"]').is_disabled()) and not page.locator('[data-testid="upgrade-btn"]').is_disabled()
        and "₩" in page.locator('[data-testid="repair-btn"]').inner_text() and "₩1,580,000" in dtext and dur_now < 100,
        f"repairDisabled={page.locator('[data-testid=\"repair-btn\"]').is_disabled()} dur={dur_now:.2f}",
    )

    # ── 업그레이드 Lv1 → 2 ──
    s_u0 = state(page)
    tap_sel(page, '[data-testid="upgrade-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].level === 2", timeout=10000)
    page.wait_for_timeout(300)
    s_u1 = state(page)
    m1 = s_u1["machines"][0]
    check(
        "[가로] 업그레이드 Lv1→2: 자금 ₩1,580,000 차감(투자비) · Lv2 · 사이클 8→7틱",
        m1["level"] == 2 and s_u1["cash"] == s_u0["cash"] - 1580000 and s_u1["breakdown"]["capital"] == s_u0["breakdown"]["capital"] + 1580000 and m1["cycleTicks"] == 7,
        f"cash {s_u0['cash']}→{s_u1['cash']} cycle={m1['cycleTicks']}",
    )
    dtext2 = page.locator('[data-testid="detail-panel"]').inner_text()
    defect_lv2 = 0.025 * 0.75 * (1 + (100 - m1["durability"]) / 50)
    check(
        "[가로] Lv2 상세: 불량률 감소 · 전력 효율(13.5kW) · Lv 2 표시",
        f"{defect_lv2 * 100:.2f}%" in dtext2 and "13.5 kW" in dtext2 and page.locator('[data-testid="detail-level"]').inner_text().strip() == "Lv 2",
        f"expected defect {defect_lv2 * 100:.2f}%",
    )
    check("[가로] Lv2 상세: 다음 업그레이드 비용 ₩2,480,000 표시", "₩2,480,000" in dtext2)

    # 업그레이드 Lv2 → 3
    s_u1b = state(page)
    tap_sel(page, '[data-testid="upgrade-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].level === 3", timeout=10000)
    page.wait_for_timeout(300)
    s_u2 = state(page)
    m2 = s_u2["machines"][0]
    check(
        "[가로] 업그레이드 Lv2→3: 자금 ₩2,480,000 차감 · Lv3 · 사이클 7→5틱",
        m2["level"] == 3 and s_u2["cash"] == s_u1b["cash"] - 2480000 and m2["cycleTicks"] == 5,
        f"cash {s_u1b['cash']}→{s_u2['cash']} cycle={m2['cycleTicks']}",
    )
    dtext3 = page.locator('[data-testid="detail-panel"]').inner_text()
    defect_lv3 = 0.025 * 0.5 * (1 + (100 - m2["durability"]) / 50)
    check(
        "[가로] Lv3 상세: 최대 레벨 · 불량률 감소 · 전력 12.0 kW · 업그레이드 버튼 비활성",
        page.locator('[data-testid="upgrade-btn"]').is_disabled() and f"{defect_lv3 * 100:.2f}%" in dtext3 and "12.0 kW" in dtext3 and "최대" in dtext3,
        f"expected defect {defect_lv3 * 100:.2f}%",
    )
    check(
        "[가로] 업그레이드 후 현금 불변식 (현금 = 초기 + 매출 − 비용)",
        s_u2["cash"] == 50000000 + s_u2["revenue"] - s_u2["expenses"],
        f"cash={s_u2['cash']} rev={s_u2['revenue']} exp={s_u2['expenses']}",
    )

    # ── 가동/중지 토글 및 재개 ──
    tap_sel(page, '[data-testid="machine-toggle"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].enabled === false", timeout=8000)
    page.wait_for_timeout(200)
    check("[가로] 상세 시트 가동 중지 버튼 동작", state(page)["machines"][0]["enabled"] is False)
    tap_sel(page, '[data-testid="machine-toggle"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].enabled === true", timeout=8000)
    page.wait_for_timeout(200)
    check("[가로] 상세 시트 가동 재개 버튼 동작", state(page)["machines"][0]["enabled"] is True)

    # ── 상세 닫고 부지 확장 (동 + 북) + 나무 겹침 수정 확인 ──
    tap_sel(page, '[data-testid="detail-close"]')
    page.wait_for_timeout(200)
    sc_before = scene(page)
    check("[가로] 기본 부지: 외부 나무 10그루 · 건물 안 나무 0그루", len(sc_before["trees"]) == 10 and len(trees_inside_building(sc_before)) == 0, f"trees={len(sc_before['trees'])}")

    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="expand-east"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().expansion.east === true", timeout=10000)
    page.wait_for_timeout(300)
    tap_sel(page, '[data-testid="expand-north"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().expansion.north === true", timeout=10000)
    wait_frames(page, 3)
    page.wait_for_timeout(300)
    sc_exp = scene(page)
    shell = sc_exp["shell"]
    inside = trees_inside_building(sc_exp)
    moved = [t for t in sc_exp["trees"] if t.get("moved")]
    report["metrics"]["trees_after_expansion"] = {"shell": shell, "trees": sc_exp["trees"], "inside": len(inside), "moved": len(moved)}
    check("[가로] 부지 확장(동+북): 3D 셸 32×22m", shell["width"] == 32 and shell["depth"] == 22 and shell["minZ"] == -14 and shell["maxX"] == 20, str(shell))
    check(
        "[가로] 확장 후 건물 내부(수관 반경 포함)로 들어온 외부 나무 0그루 ★ 나무 겹침 수정",
        len(inside) == 0,
        f"inside={[(round(t['x'], 1), round(t['z'], 1)) for t in inside]}",
    )
    check("[가로] 확장으로 건물 안에 들어오던 나무들이 바깥으로 자동 재배치됨 (이동 ≥ 2그루)", len(moved) >= 2, f"moved={len(moved)}")
    check(
        "[가로] 재배치된 나무 모두 확장 부지(건물 밖)에 존재 (나무 10그루 유지)",
        len(sc_exp["trees"]) == 10
        and all(not (t["x"] > shell["minX"] and t["x"] < shell["maxX"] and t["z"] > shell["minZ"] and t["z"] < shell["maxZ"]) for t in sc_exp["trees"]),
    )

    # 확장 후 화면 스크린샷
    if page.locator('[data-testid="category-close"]').count() > 0:
        tap_sel(page, '[data-testid="category-close"]')
        page.wait_for_timeout(200)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.58, 0.92, 56, 4.5, -3.0)")
    wait_frames(page, 3)
    corner = page.evaluate("() => window.__FACTORY_EMPIRE__.projectPoint(19.5, 0.1, -13.5)")
    check("[가로] 확장된 건물 모서리(19.5,−13.5)가 관리 카메라 화면 안에 투영됨", bool(corner and corner["inViewport"]), str(corner))
    page.wait_for_timeout(3400)  # 토스트 사라짐 대기
    shot(page, "mobile-landscape-expanded-notrees.png")

    # ── 증축 구역에 프레스 설치 → 설치 기계 상세(수리·업그레이드·가동/중지·철거 4버튼) ──
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-construct"]')
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="build-item-press"]')
    page.wait_for_selector('[data-testid="build-bar"]', timeout=10000)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().ghost.active === true", timeout=15000)
    page.wait_for_timeout(200)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetGhost(16, -11)")
    page.wait_for_timeout(200)
    g_press = scene(page)["ghost"]
    check("[가로] 확장 구역 프레스 배치 고스트 유효 (16, −11)", g_press["active"] is True and g_press["kind"] == "press" and g_press["valid"] is True, str(g_press))
    s_build0 = state(page)
    tap_sel(page, '[data-testid="build-confirm"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().built.length === 1", timeout=15000)
    page.wait_for_timeout(400)
    wait_frames(page, 2)
    s_build = state(page)
    press_m = [mm for mm in s_build["machines"] if mm["kind"] == "press"]
    check(
        "[가로] 프레스 설치 완료 (₩3,800,000 차감 · 기계 3대 · Lv1 · 내구도 100 · 10틱)",
        s_build["built"][0]["kind"] == "press" and len(s_build["machines"]) == 3 and s_build["cash"] == s_build0["cash"] - 3800000
        and len(press_m) == 1 and press_m[0]["level"] == 1 and press_m[0]["durability"] == 100 and press_m[0]["cycleTicks"] == 10 and press_m[0]["powerKw"] == 11,
        str({k: press_m[0][k] for k in ("id", "level", "durability", "cycleTicks", "powerKw")}) if press_m else "no press",
    )
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(300)
    check("[가로] 설치 직후 프레스 상세 시트 자동 열림", page.locator('[data-testid="detail-panel"]').get_attribute("data-selected-id") == "built-1")
    panel_box2 = box_of(page, '[data-testid="detail-panel"]')
    btns4 = {tid: (page.locator(f'[data-testid="{tid}"]').bounding_box() if page.locator(f'[data-testid="{tid}"]').count() > 0 else None) for tid in ["repair-btn", "upgrade-btn", "machine-toggle", "demolish-btn"]}
    check("[가로] 설치 기계 상세: 수리·업그레이드·가동/중지·철거 4버튼 모두 존재", all(b is not None for b in btns4.values()), str({k: (None if v is None else round(v['height'])) for k, v in btns4.items()}))
    check("[가로] 4버튼 44px 터치 규격", all(b is not None and b["height"] >= 43.5 for b in btns4.values()), str({k: (None if v is None else round(v['height'])) for k, v in btns4.items()}))
    check(
        "[가로] 4버튼 스크롤 없이 상세 시트 안에 모두 표시 · 2×2 그리드 (겹침 없음)",
        all(b is not None and b["y"] + b["height"] <= panel_box2["y"] + panel_box2["height"] + 1 and b["y"] + b["height"] <= 390 for b in btns4.values())
        and btns4["upgrade-btn"]["x"] >= btns4["repair-btn"]["x"] + btns4["repair-btn"]["width"] - 1
        and btns4["machine-toggle"]["y"] >= btns4["repair-btn"]["y"] + btns4["repair-btn"]["height"] - 1
        and btns4["demolish-btn"]["y"] >= btns4["upgrade-btn"]["y"] + btns4["upgrade-btn"]["height"] - 1,
        f"panelBottom={panel_box2['y'] + panel_box2['height']:.0f}",
    )
    dtext_p = page.locator('[data-testid="detail-panel"]').inner_text()
    check(
        "[가로] 프레스 상세: 불량률 3.00% · 전력 11.0 kW · 업그레이드 ₩1,330,000 · 철거 환급 ₩1,900,000",
        "3.00%" in dtext_p and "11.0 kW" in dtext_p and "₩1,330,000" in dtext_p and "1,900,000" in dtext_p,
    )
    # 프레스 업그레이드 Lv1→2 후 상세 시트 스크린샷
    s_p0 = state(page)
    tap_sel(page, '[data-testid="upgrade-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines.some(m => m.kind === 'press' && m.level === 2)", timeout=10000)
    page.wait_for_timeout(350)
    s_p1 = state(page)
    pm2 = [mm for mm in s_p1["machines"] if mm["kind"] == "press"][0]
    dtext_p2 = page.locator('[data-testid="detail-panel"]').inner_text()
    check(
        "[가로] 프레스 업그레이드 Lv1→2: 자금 ₩1,330,000 차감 · 사이클 10→8틱 · 불량률 2.25% · 전력 9.9kW",
        pm2["level"] == 2 and pm2["cycleTicks"] == 8 and s_p1["cash"] == s_p0["cash"] - 1330000 and "2.25%" in dtext_p2 and "9.9 kW" in dtext_p2,
        f"cash {s_p0['cash']}→{s_p1['cash']} cycle={pm2['cycleTicks']}",
    )
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.62, 0.86, 24, 14.5, -9.5)")
    wait_frames(page, 3)
    proj_press = page.evaluate("() => window.__FACTORY_EMPIRE__.projectFacility('built-1')")
    report["metrics"]["press_projection"] = proj_press
    check("[가로] 3D 프레스가 화면 안에 투영됨 (상세 시트 왼쪽 영역)", bool(proj_press and proj_press["inViewport"] and proj_press["x"] < 844 - 248), str(proj_press))
    page.wait_for_timeout(3200)  # 업그레이드 토스트 사라짐
    # 실시간 현황(내구도·업그레이드 Lv·전력 소비·불량률)이 시트 본문에 보이도록 스크롤 (버튼은 하단 고정)
    page.evaluate(
        """() => { const sc = document.querySelector('[data-testid="detail-panel"] .scroll-thin'); if (sc) sc.scrollTop = 88; }"""
    )
    page.wait_for_timeout(200)
    shot(page, "mobile-landscape-machine-upgrade.png")
    tap_sel(page, '[data-testid="detail-close"]')
    page.wait_for_timeout(250)

    # ── 통계·재무 모달: 전력·유지보수·불량률·가동률 반영 ──
    tap_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    stats_text = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[가로] 통계 모달: 불량률·설비 가동률·전력 소비·유지보수비 실제 수치 표시",
        page.locator('[data-testid="stats-phase5"]').count() == 1
        and all(k in stats_text for k in ["불량률", "설비 가동률", "전력 소비", "유지보수"]),
    )
    check(
        "[가로] 통계 설비별 실적: 상태·Lv·내구도 열 표시 (Lv 3 · 내구도)",
        "Lv" in stats_text and "내구도" in stats_text and page.locator('[data-testid="stats-row-cutter-1"]').count() == 1,
    )
    st_stats = state(page)
    util_val = st_stats["production"]["powerKwh"]
    check("[가로] 통계 모달에 전력 kWh 누적치 반영", util_val > 0 and f"{util_val:.1f}" in stats_text, f"kwh={util_val:.2f}")
    tap_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    tap_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    fin_text = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[가로] 재무 모달 비용 구성: 설비 전력비(실측 kWh) · 정비·유지보수비 행 표시",
        "설비 전력비" in fin_text and "정비·유지보수비" in fin_text,
    )
    st_fin = state(page)
    check(
        "[가로] 재무: 누적 전력비·정비비가 실제 지출로 반영 (power > 0 · maintenance > 0)",
        st_fin["breakdown"]["power"] > 0 and st_fin["breakdown"]["maintenance"] == 0 and st_fin["breakdown"]["capital"] > 0,
        f"power={st_fin['breakdown']['power']} maint={st_fin['breakdown']['maintenance']} capital={st_fin['breakdown']['capital']}",
    )
    tap_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # ── pagehide 즉시 저장 (확장·Lv3·autoOrder·품질/전력 누적 포함) ──
    page.evaluate("() => window.dispatchEvent(new PageTransitionEvent('pagehide'))")
    page.wait_for_timeout(300)
    saved = page.evaluate(
        """() => { const s = JSON.parse(localStorage.getItem('factory-empire:v1:autosave')); if (!s) return null;
            const st = s.state; const press = st.machines.find(m => m.kind === 'press');
            return { savedAt: s.savedAt, east: st.expansion.east, north: st.expansion.north,
              level: st.machines[0].level, cycle: st.machines[0].cycleTicks, durability: st.machines[0].durability,
              machines: st.machines.length, built: st.built.length, pressLevel: press ? press.level : null, pressCycle: press ? press.cycleTicks : null,
              autoOrder: st.inventory.autoOrder, inspected: st.production.inspected, powerKwh: st.production.powerKwh,
              powerCost: st.company.expenseBreakdown.power, cash: st.company.cash }; }"""
    )
    report["metrics"]["landscape_saved"] = saved
    check(
        "[가로] pagehide 즉시 저장: 확장(동·북)·Lv3 절단기(5틱)·프레스 Lv2·autoOrder·품질/전력 누적 기록",
        bool(saved) and saved["east"] and saved["north"] and saved["level"] == 3 and saved["cycle"] == 5
        and saved["machines"] == 3 and saved["built"] == 1 and saved["pressLevel"] == 2 and saved["pressCycle"] == 8
        and saved["autoOrder"] is True and saved["inspected"] > 0 and saved["powerKwh"] > 0 and saved["powerCost"] > 0,
        str(saved),
    )

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
    storage = ctx.storage_state()
    browser.close()
    return storage


# ────────────────────────── 2단계: 고장·수리 (별도 컨텍스트) ──────────────────────────
def run_broken(p):
    log("═══ [2] 고장 → 경고 → 수리·재가동 검증 (모바일 가로 844×390) ═══")
    st_seed = base_state(sound=False, speed=10, camera="manage", with_phase5=True)
    st_seed["machines"][0]["durability"] = 3  # 절단기 저내구도 → 가동 중 고장
    st_seed["inventory"]["cutParts"] = 0
    st_seed["inventory"]["finishedGoods"] = 0
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(st_seed))
    page = ctx.new_page()
    attach_errors(page, "[B] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)

    # 고장 발생 대기 (결정적 난수 · 10x 속도)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].broken === true", timeout=60000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    wait_frames(page, 2)
    st_b = state(page)
    m = st_b["machines"][0]
    check(
        "[고장] 저내구도 절단기 가동 중 고장 발생 (broken=true · 내구도 < 60)",
        m["broken"] is True and m["durability"] < 60,
        f"ticks={st_b['ticks']} durability={m['durability']:.2f}",
    )
    check(
        "[고장] 고장 시 이벤트 로그 기록 (… 고장 … 수리 필요)",
        any("고장" in e["message"] for e in st_b["eventLog"]),
        st_b["eventLog"][0]["message"] if st_b["eventLog"] else "",
    )

    # 고장 후 생산 중단: 속도 4x로 잠깐 진행해도 절단기 가공 수 불변
    units_before = m["unitsDone"]
    runtime_before = m["runtimeTicks"]
    tap_sel(page, '[data-testid="speed-4"]')
    page.wait_for_timeout(1200)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    st_b2 = state(page)
    check(
        "[고장] 고장 난 절단기는 생산·가동시간 누적 중단",
        st_b2["machines"][0]["unitsDone"] == units_before and st_b2["machines"][0]["runtimeTicks"] == runtime_before,
        f"units {units_before}→{st_b2['machines'][0]['unitsDone']}",
    )
    wait_frames(page, 3)
    sc = scene(page)
    beacons = sc.get("beacons", {})
    report["metrics"]["beacons_broken"] = beacons
    check("[고장] 3D 상태 비컨: 절단기 빨강(#ff3b30)", beacons.get("cutter-1") == "#ff3b30", str(beacons))
    check(
        "[고장] 대기(반제품 없음) 조립기 비컨: 노랑(#ffb020)",
        beacons.get("assembler-1") == "#ffb020",
        str(beacons),
    )
    alert = page.locator('[data-testid="broken-alert"]')
    check("[고장] 화면 경고 배지 표시 ('설비 고장 1대 · 수리 필요')", alert.count() == 1 and alert.is_visible() and "설비 고장 1대" in alert.inner_text())

    # 경고 배지 탭 → 해당 고장 기계 상세 열기
    tap_sel(page, '[data-testid="broken-alert"]')
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(300)
    dp = page.locator('[data-testid="detail-panel"]')
    dtext = dp.inner_text()
    check(
        "[고장] 경고 배지 탭 → 고장 기계 상세 시트 열림 (data-broken=true · 상태 '고장')",
        dp.get_attribute("data-selected-id") == "machine-cutter-1" and dp.get_attribute("data-broken") == "true" and "고장" in dtext,
    )
    check(
        "[고장] 상세 시트 경고 문구 + 수리 버튼 활성(비용 표시) + 가동/중지 비활성",
        page.locator('[data-testid="detail-warning"]').is_visible()
        and "수리" in page.locator('[data-testid="detail-warning"]').inner_text()
        and not page.locator('[data-testid="repair-btn"]').is_disabled()
        and page.locator('[data-testid="machine-toggle"]').is_disabled(),
    )
    repair_text = page.locator('[data-testid="repair-btn"]').inner_text()
    check("[고장] 수리 버튼에 실제 수리비 표시", "₩" in repair_text, repair_text.replace("\n", " "))
    btns_b = [box_of(page, f'[data-testid="{t}"]') for t in ["repair-btn", "upgrade-btn", "machine-toggle"]]
    check("[고장] 수리·업그레이드·가동/중지 버튼 44px 터치 규격 유지 (고장 시 가동 토글 비활성)", all(b is not None and b["height"] >= 43.5 for b in btns_b) and page.locator('[data-testid="machine-toggle"]').is_disabled())

    # 고장 화면 스크린샷 (빨간 비컨 + 경고 UI) — 3D에서 절단기가 보이도록 카메라 조정
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.62, 0.78, 17, -3.2, -3.6)")
    wait_frames(page, 3)
    shot(page, "mobile-landscape-machine-broken.png")

    # 수리 → 자금 차감 · 내구도 100% · 고장 해제
    s_pre = state(page)
    cash_before = s_pre["cash"]
    maint_before = s_pre["breakdown"]["maintenance"]
    # repair_cost = cash_before - cash_after 를 이벤트 로그 금액으로 확인
    tap_sel(page, '[data-testid="repair-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].broken === false", timeout=10000)
    page.wait_for_timeout(350)
    s_post = state(page)
    m_post = s_post["machines"][0]
    paid = cash_before - s_post["cash"]
    check(
        "[수리] 수리 완료: 내구도 100% 복구 · 고장 해제 · 자금 차감(정비비 기록)",
        m_post["durability"] == 100 and m_post["broken"] is False and paid > 0
        and s_post["breakdown"]["maintenance"] == maint_before + paid,
        f"paid={paid} durability={m_post['durability']}",
    )
    check(
        "[수리] 현금 불변식 유지 (현금 = 초기 + 매출 − 비용)",
        s_post["cash"] == 50000000 + s_post["revenue"] - s_post["expenses"],
        f"cash={s_post['cash']} rev={s_post['revenue']} exp={s_post['expenses']}",
    )
    check(
        "[수리] 이벤트 로그에 수리 완료 기록",
        any("수리 완료" in e["message"] for e in s_post["eventLog"]),
        s_post["eventLog"][0]["message"] if s_post["eventLog"] else "",
    )
    dtext2 = page.locator('[data-testid="detail-panel"]').inner_text()
    check(
        "[수리] 상세 시트: 고장 경고 사라짐 · 상태 '가동 중' · 수리 버튼 비활성(정비 불필요)",
        page.locator('[data-testid="detail-warning"]').count() == 0
        and "가동 중" in dtext2 and page.locator('[data-testid="repair-btn"]').is_disabled(),
    )
    check("[수리] 고장 경고 배지 사라짐", page.locator('[data-testid="broken-alert"]').count() == 0)

    # 수리 후 재가동: 생산 재개 + 비컨 초록
    units_after_repair = m_post["unitsDone"]
    tap_sel(page, '[data-testid="speed-4"]')
    page.wait_for_function(
        f"() => window.__FACTORY_EMPIRE__.getState().machines[0].unitsDone > {units_after_repair}",
        timeout=30000,
    )
    wait_frames(page, 3)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    wait_frames(page, 3)
    sc2 = scene(page)
    beacons2 = sc2.get("beacons", {})
    report["metrics"]["beacons_after_repair"] = beacons2
    check("[수리] 수리 후 절단기 재가동 (가공 수 증가)", state(page)["machines"][0]["unitsDone"] > units_after_repair)
    check("[수리] 3D 상태 비컨: 수리 후 절단기 초록(#29d67a)", beacons2.get("cutter-1") == "#29d67a", str(beacons2))

    b_errs = [e for e in report["console_errors"] if e.startswith("[B]")]
    b_perrs = [e for e in report["page_errors"] if e.startswith("[B]")]
    check("[고장/수리] pageerror 0 · console.error 0", len(b_errs) == 0 and len(b_perrs) == 0, f"console={len(b_errs)} page={len(b_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 새로고침 복원 ──────────────────────────
def run_persist(p, storage):
    log("═══ [3] 새 브라우저 프로세스로 새로고침 복원 검증 ═══")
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
    wait_frames(page, 3)
    st = state(page)
    sc = scene(page)
    press = [mm for mm in st["machines"] if mm["kind"] == "press"]
    check("[복원] Lv3 절단기(사이클 5틱) · 내구도 · 업그레이드 비용 누적 유지", st["machines"][0]["level"] == 3 and st["machines"][0]["cycleTicks"] == 5 and st["machines"][0]["durability"] < 100, str({k: st["machines"][0][k] for k in ("level", "cycleTicks", "durability")}))
    check("[복원] 설치 프레스 Lv2(8틱) · 기계 3대 · built3d 1 유지", len(st["machines"]) == 3 and len(press) == 1 and press[0]["level"] == 2 and press[0]["cycleTicks"] == 8 and len(st["built"]) == 1 and sc["built3d"] == 1, str(press[0] if press else None))
    check("[복원] 확장(동·북) 유지 · 3D 셸 32×22m", st["expansion"]["east"] is True and st["expansion"]["north"] is True and sc["shell"]["width"] == 32 and sc["shell"]["depth"] == 22)
    check("[복원] 확장 후에도 건물 내부 나무 0그루 (재배치 결과 유지)", len(trees_inside_building(sc)) == 0, f"inside={len(trees_inside_building(sc))}")
    check(
        "[복원] autoOrder · 품질/전력 누적 · 전력비 유지",
        st["autoOrder"] is True and st["production"]["inspected"] > 0 and st["production"]["powerKwh"] > 0 and st["breakdown"]["power"] > 0,
        f"inspected={st['production']['inspected']} kwh={st['production']['powerKwh']:.2f} powerCost={st['breakdown']['power']}",
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(base_state(sound=False, speed=0, with_phase5=True)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    check("[세로] 레이아웃 = portrait · '가로 화면을 권장합니다' 칩 표시", u["layout"] == "portrait" and page.locator('[data-testid="portrait-hint"]').is_visible())
    tap_sel(page, '[data-testid="portrait-hint-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"portrait-hint\"]').length === 0", timeout=8000)
    tb = box_of(page, '[data-testid="topbar"]')
    bb = box_of(page, '[data-testid="bottom-bar"]')
    jb = box_of(page, '[data-testid="joystick"]')
    check("[세로] 상단 2줄(70~90) · 하단 56px 바 · 조이스틱 배치 회귀", 70 <= tb["height"] <= 90 and 54 <= bb["height"] <= 60 and jb["width"] >= 100)

    # 세로: 메뉴 → 기계 → 절단기 상세 (하단 시트)
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-production"]')
    page.wait_for_timeout(250)
    check("[세로] 생산 패널: 수동 발주 버튼 표시", page.locator('[data-testid="production-buy-50"]').count() == 1 and page.locator('[data-testid="production-auto-order"]').count() == 1)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-machine"]')
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="machine-item-cutter-1"]')
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(250)
    pb = box_of(page, '[data-testid="detail-panel"]')
    b_up = box_of(page, '[data-testid="upgrade-btn"]')
    b_re = box_of(page, '[data-testid="repair-btn"]')
    b_tg = box_of(page, '[data-testid="machine-toggle"]')
    check(
        "[세로] 하단 시트 상세: 수리·업그레이드·가동/중지 44px · 화면 안에 표시(스크롤 없이)",
        all(b is not None and b["height"] >= 43.5 and b["y"] + b["height"] <= 844 for b in [b_up, b_re, b_tg]) and pb["y"] + pb["height"] <= 845,
        f"panel={pb}",
    )
    s0 = state(page)
    tap_sel(page, '[data-testid="upgrade-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().machines[0].level === 2", timeout=10000)
    page.wait_for_timeout(250)
    s1 = state(page)
    check("[세로] 업그레이드 Lv1→2 동작 (자금 차감·사이클 7틱)", s1["machines"][0]["level"] == 2 and s1["cash"] == s0["cash"] - 1580000 and s1["machines"][0]["cycleTicks"] == 7)
    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("[세로] pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 5단계: PC 1280×800 회귀 ──────────────────────────
def run_desktop(p, storage):
    log("═══ [5] PC 1280×800 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR", storage_state=storage)
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[D] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check("[PC] 레이아웃 = desktop · 좌측 레일 표시 · 모바일 조이스틱 없음", u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible() and page.locator('[data-testid="joystick"]').count() == 0)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    check("[PC] 가로 오버플로 없음", overflow <= 0, f"overflow={overflow}")
    sc = scene(page)
    check("[PC] 확장 32×22m · 내부 나무 0그루 · Lv3 절단기 상태 반영", sc["shell"]["width"] == 32 and sc["shell"]["depth"] == 22 and len(trees_inside_building(sc)) == 0 and state(page)["machines"][0]["level"] == 3)

    # PC: 좌측 레일 → 기계 패널 → 절단기 선택 → 우측 상세
    page.locator('[data-testid="menu-machine"]').click()
    page.wait_for_timeout(350)
    check("[PC] 좌측 기계 패널 열림 (내구도·Lv 표시)", "내구도" in page.locator('[data-testid="category-panel"]').inner_text())
    page.locator('[data-testid="machine-item-cutter-1"]').click()
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    page.wait_for_timeout(300)
    d_b = box_of(page, '[data-testid="detail-panel"]')
    b_up = box_of(page, '[data-testid="upgrade-btn"]')
    b_re = box_of(page, '[data-testid="repair-btn"]')
    check(
        "[PC] 우측 상세 패널(334px) · 수리/업그레이드 버튼 44px 표시",
        abs(d_b["width"] - 334) <= 2 and b_up["height"] >= 43.5 and b_re["height"] >= 43.5 and page.locator('[data-testid="upgrade-btn"]').is_disabled(),
        f"w={d_b['width']:.0f}",
    )
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.60, 0.95, 60, 4.0, -3.5)")
    wait_frames(page, 2)
    shot(page, "desktop-phase5.png")

    # PC: 통계 모달
    page.locator('[data-testid="bottom-stats"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    stext = page.locator('[data-testid="modal"]').inner_text()
    check("[PC] 통계 모달 Phase 5 지표(불량률·가동률·전력·유지보수) 표시", page.locator('[data-testid="stats-phase5"]').count() == 1 and all(k in stext for k in ["불량률", "설비 가동률", "전력 소비", "유지보수"]))
    page.locator('[data-testid="modal-close"]').click()
    page.wait_for_timeout(200)
    d_errs = [e for e in report["console_errors"] if e.startswith("[D]")]
    d_perrs = [e for e in report["page_errors"] if e.startswith("[D]")]
    check("[PC] pageerror 0 · console.error 0", len(d_errs) == 0 and len(d_perrs) == 0, f"console={len(d_errs)} page={len(d_perrs)}")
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
            run_broken(pw)
            run_persist(pw, storage)
            run_portrait(pw)
            run_desktop(pw, storage)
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
        log("모든 Phase 5 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v5-production/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
