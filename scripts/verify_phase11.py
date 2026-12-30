#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 11 (물류 · 창고 · 운송: 통합 창고 Lv1~4 · 안전재고 · 트럭 배차 · 운송비 · 급행 옵션) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.10.0 세이브 마이그레이션 (logistics {Lv1, 40, 1대, 일반, []} · expenseBreakdown.logistics 0 · 기존 상태 유지)
     - 하단 '물류' 버튼에 P11 예정 배지 없음 → 물류 모달 2탭(창고·재고 / 배차·운송) · 44px 이상 탭
     - 창고·재고 탭: 사용률 42.7% (128/300개) · Lv1 300개 · 원자재 100개 · 완제품 8개
       · 창고 확장 Lv1→2 (₩2,000,000 · 수용 600개 · 사용률 21.3%) 44px 버튼 → Lv3 버튼 갱신
       · 안전재고 −10/+10 44px 버튼 (40→60→50) · 슬라이더(20~200, step 10) · 이벤트 로그
       · 스크린샷 mobile-landscape-logistics-warehouse.png
     - 배차·운송 탭: 보유 트럭 1대/4대 · 물류·운송비 ₩0 · 일반 운송 · 빈 이력 안내
       · 트럭 추가 구매 (₩3,500,000) → 2대 · 운송비 견적 ₩10,000 → ₩7,000
       · 급행 운송 전환 → 견적 ×1.45 (₩7,000 → ₩10,150) · 5게임분 · 계약 신뢰도 +1
     - 10x 배속으로 실제 출하/입고 발생 → 운송 이력(출발 시각·품목·수량·유형·운송비·완료 여부) · 물류·운송비 누적
       · 스크린샷 mobile-landscape-logistics-fleet.png
     - 저장 → 새로고침/새 브라우저 프로세스 복원 (창고 Lv2 · 안전재고 50 · 트럭 2대 · 급행 · 운송 이력 · 물류·운송비)
  2) 변조 세이브 거부 (safetyStock 5 / truckCount 5 / 운송 소요 61틱) → 새 게임
  3) 모바일 세로 390×844 회귀: 물류 모달 2탭 · 44px 버튼 · 안전재고 조정 · 가로 오버플로 없음
  4) PC 1280×800 회귀: 하단 바 'Phase 1~11 구현 · v0.11.0' · 물류 모달 2탭 · 스크린샷 desktop-phase11.png
     · 재무 모달 물류·운송비 행 · 통계 stats-phase11 (창고 사용률/트럭 수) · 기업 관리 로드맵 Phase 11 완료
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v11-logistics/ 저장

실행: python3 scripts/verify_phase11.py  (먼저 npm run build 필요)
"""
import copy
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
SHOTS = ROOT / "screenshots" / "v11-logistics"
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

V010 = json.loads((ROOT / "scripts" / "fixtures" / "v0.10.0-state.json").read_text(encoding="utf-8"))
DEFAULT_LOGISTICS = {"warehouseLevel": 1, "safetyStock": 40, "truckCount": 1, "expressMode": False, "shipmentLogs": []}

REPORT_PATH = SHOTS / "verify-report.json"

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
    print(f"[verify11] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify11] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                inventory: { ...s.inventory },
                productStock: { ...s.productStock },
                production: { ...s.production },
                economy: { ...s.economy },
                research: { rp: s.research.rp, unlockedTechs: s.research.unlockedTechs.slice() },
                logistics: {
                    warehouseLevel: s.logistics.warehouseLevel,
                    safetyStock: s.logistics.safetyStock,
                    truckCount: s.logistics.truckCount,
                    expressMode: s.logistics.expressMode,
                    shipmentLogs: s.logistics.shipmentLogs.map(e => ({ ...e })),
                },
                eventLog: s.eventLog.slice(0, 20).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v11-logistics/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage") -> dict:
    s = copy.deepcopy(fixture)
    s["clock"]["speed"] = speed
    s["settings"]["cameraMode"] = camera
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
    # v0.10.0 세이브 형태 유지 (logistics · expenseBreakdown.logistics 없음 → 마이그레이션 경로 검증)
    s.pop("logistics", None)
    s["company"]["expenseBreakdown"].pop("logistics", None)
    return s


def seed_init_script(st: dict) -> str:
    save = {"format": "factory-empire-save", "version": 1, "savedAt": 1772000000000, "state": st}
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    return (
        "(() => { try { const k = 'factory-empire:v1:autosave'; "
        f"if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, {payload});"
        " } catch (e) {} })();"
    )


def tap_sel(page, selector: str) -> None:
    loc = page.locator(selector).first
    loc.scroll_into_view_if_needed(timeout=8000)
    page.wait_for_timeout(80)
    loc.tap(timeout=10000)


def click_sel(page, selector: str) -> None:
    loc = page.locator(selector).first
    loc.scroll_into_view_if_needed(timeout=8000)
    page.wait_for_timeout(80)
    loc.click(timeout=10000)


def box_of(page, selector: str):
    loc = page.locator(selector)
    if loc.count() == 0:
        return None
    return loc.first.bounding_box()


def text_of(page, selector: str) -> str:
    loc = page.locator(selector)
    if loc.count() == 0:
        return ""
    return loc.first.inner_text()


def modal_scroll(page, top: bool = True, target_sel: str | None = None, offset: int = 10) -> None:
    if target_sel:
        page.evaluate(
            """([ts, off]) => {
                const sc = document.querySelector('[data-testid="modal"] .scroll-thin');
                const t = document.querySelector(ts);
                if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().top - sc.getBoundingClientRect().top - off);
            }""",
            [target_sel, offset],
        )
    else:
        page.evaluate("() => { const sc = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }")
    page.wait_for_timeout(120)


def wait_toast_gone(page, timeout: int = 6000) -> None:
    try:
        page.wait_for_function("() => document.querySelectorAll('[data-testid=\"toast\"]').length === 0", timeout=timeout)
    except Exception:
        pass
    page.wait_for_timeout(150)


def cash_invariant(st: dict) -> bool:
    return st["cash"] == 50_000_000 + st["revenue"] - st["expenses"]


def usage_info(st: dict):
    total = st["inventory"]["rawMaterial"] + st["inventory"]["cutParts"] + st["inventory"]["finishedGoods"] + sum(st["productStock"].values())
    cap = {1: 300, 2: 600, 3: 1000, 4: 1600}[st["logistics"]["warehouseLevel"]]
    pct = round(total / cap * 1000) / 10
    pct_str = f"{pct:.1f}".rstrip("0").rstrip(".") + "%"
    return pct_str, total, cap


def fmt_won(n: int) -> str:
    return f"₩{n:,}"


def open_logistics(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="bottom-logistics"]')
    else:
        click_sel(page, '[data-testid="bottom-logistics"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="logistics-content"]', timeout=10000)
    page.wait_for_timeout(250)


def close_modal(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="modal-close"]')
    else:
        click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    page.wait_for_timeout(150)


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 11 물류·창고·운송 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V010)))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check(
        "[가로] 레이아웃 = landscape · v0.11.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.11.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.10.0 세이브 마이그레이션: logistics {Lv1, 40, 1대, 일반, []} · 물류·운송비 0 · 자금 ₩39,600,000 · 2일차 유지",
        st["logistics"] == DEFAULT_LOGISTICS
        and st["breakdown"]["logistics"] == 0
        and st["cash"] == 39600000
        and st["day"] == 2
        and st["tickOfDay"] == 1920
        and st["research"]["rp"] == 20
        and st["inventory"]["rawMaterial"] == 100
        and st["inventory"]["cutParts"] == 20
        and st["inventory"]["finishedGoods"] == 8
        and cash_invariant(st),
        f"logistics={st['logistics']} cash={st['cash']} logisticsExp={st['breakdown']['logistics']}",
    )

    # 하단 '물류' 버튼 — P11 예정 배지 제거 확인
    bb_txt = text_of(page, '[data-testid="bottom-logistics"]').strip()
    check(
        "[가로] 하단 '물류' 버튼: P11 예정 배지 없음 (텍스트 = '물류') · 예정 점 없음",
        bb_txt == "물류" and "P11" not in bb_txt and page.locator('[data-testid="bottom-logistics"] [title*="예정"]').count() == 0,
        f"text={bb_txt!r}",
    )

    open_logistics(page)
    modal_txt = text_of(page, '[data-testid="modal"]')
    tab_w = box_of(page, '[data-testid="logistics-tab-warehouse"]')
    tab_f = box_of(page, '[data-testid="logistics-tab-fleet"]')
    check(
        "[가로] 물류 모달: 제목 '물류' · 2탭(창고·재고 / 배차·운송) · 44px 이상 · 예정 배너 없음",
        "물류" in text_of(page, '[data-testid="modal-title"]')
        and tab_w is not None and tab_f is not None and tab_w["height"] >= 43.5 and tab_f["height"] >= 43.5
        and "창고·재고" in modal_txt and "배차·운송" in modal_txt and page.locator('[data-testid="planned-banner"]').count() == 0
        and page.locator('[data-testid="logistics-tab-panel-warehouse"]').count() == 1,
        f"tabH={round(tab_w['height'], 1) if tab_w else None}/{round(tab_f['height'], 1) if tab_f else None}",
    )
    check(
        "[가로] 창고·재고 탭 요약: 사용률 42.7% (128/300개 · 잔여 172개) · Lv1 300개 · 원자재 100개 · 완제품 8개(배치 5)",
        text_of(page, '[data-testid="logistics-usage-pct"]').strip() == "42.7%"
        and "128 / 300개" in modal_txt and "잔여 172개" in modal_txt
        and text_of(page, '[data-testid="logistics-warehouse-level"]').strip() == "Lv1 · 300개"
        and text_of(page, '[data-testid="logistics-raw"]').strip() == "100개"
        and text_of(page, '[data-testid="logistics-finished"]').strip() == "8개"
        and "원자재 (안전재고 40)" in modal_txt and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "40개",
        f"pct={text_of(page, '[data-testid=\"logistics-usage-pct\"]').strip()} level={text_of(page, '[data-testid=\"logistics-warehouse-level\"]').strip()}",
    )
    up_w_box = box_of(page, '[data-testid="logistics-upgrade-warehouse"]')
    up_w_txt = text_of(page, '[data-testid="logistics-upgrade-warehouse"]').strip()
    check(
        "[가로] 창고 확장 버튼 44px 이상 · '창고 확장 (Lv2) · ₩2,000,000' 활성",
        up_w_box is not None and up_w_box["height"] >= 43.5 and not page.locator('[data-testid="logistics-upgrade-warehouse"]').is_disabled()
        and "창고 확장 (Lv2)" in up_w_txt and "₩2,000,000" in up_w_txt,
        f"h={round(up_w_box['height'], 1) if up_w_box else None} txt={up_w_txt[:40]}",
    )
    modal_scroll(page, target_sel='[data-testid="logistics-upgrade-warehouse"]')
    tap_sel(page, '[data-testid="logistics-upgrade-warehouse"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 창고 확장 Lv1→2: 자금 −₩2,000,000 (₩37,600,000) · 투자비 ₩12,400,000 · 수용 300→600개 · 물류·운송비 불변 · 현금 불변식",
        st["logistics"]["warehouseLevel"] == 2 and st["cash"] == 37600000 and st["breakdown"]["capital"] == 12400000
        and st["breakdown"]["logistics"] == 0 and st["expenses"] == 12400000 and cash_invariant(st)
        and any("창고 확장 완료" in e["message"] and "Lv2" in e["message"] and e.get("amount") == -2000000 for e in st["eventLog"]),
        f"cash={st['cash']} capital={st['breakdown']['capital']}",
    )
    modal_scroll(page, top=True)
    check(
        "[가로] 확장 후 UI: 창고 등급 'Lv2 · 600개' · 사용률 21.3% (128/600) · 확장 버튼 '창고 확장 (Lv3) · ₩4,500,000'",
        text_of(page, '[data-testid="logistics-warehouse-level"]').strip() == "Lv2 · 600개"
        and text_of(page, '[data-testid="logistics-usage-pct"]').strip() == "21.3%"
        and "창고 확장 (Lv3)" in text_of(page, '[data-testid="logistics-upgrade-warehouse"]')
        and "₩4,500,000" in text_of(page, '[data-testid="logistics-upgrade-warehouse"]'),
        f"pct={text_of(page, '[data-testid=\"logistics-usage-pct\"]').strip()} up={text_of(page, '[data-testid=\"logistics-upgrade-warehouse\"]').strip()[:40]}",
    )

    # 안전재고 설정 — −10/+10 44px · 슬라이더 20~200 step 10
    modal_scroll(page, target_sel='[data-testid="logistics-safety-value"]', offset=110)
    dec_box = box_of(page, '[data-testid="logistics-safety-dec"]')
    inc_box = box_of(page, '[data-testid="logistics-safety-inc"]')
    rng = page.locator('[data-testid="logistics-safety-range"]')
    check(
        "[가로] 안전재고 UI: 44px ±10 버튼 · 슬라이더(20~200 · step 10) · 초기값 40개",
        dec_box is not None and inc_box is not None and dec_box["height"] >= 43.5 and inc_box["height"] >= 43.5
        and rng.count() == 1 and rng.get_attribute("min") == "20" and rng.get_attribute("max") == "200" and rng.get_attribute("step") == "10"
        and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "40개",
        f"h={round(dec_box['height'], 1) if dec_box else None}/{round(inc_box['height'], 1) if inc_box else None}",
    )
    tap_sel(page, '[data-testid="logistics-safety-inc"]')
    wait_toast_gone(page)
    tap_sel(page, '[data-testid="logistics-safety-inc"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 안전재고 40→60개 (+10 ×2): 자금 변동 없음 · 이벤트 로그 · UI 60개",
        st["logistics"]["safetyStock"] == 60 and st["cash"] == 37600000 and st["breakdown"]["logistics"] == 0
        and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "60개"
        and any("안전재고 목표 40개 → 50개" in e["message"] for e in st["eventLog"])
        and any("안전재고 목표 50개 → 60개" in e["message"] for e in st["eventLog"]),
        f"safety={st['logistics']['safetyStock']}",
    )
    tap_sel(page, '[data-testid="logistics-safety-dec"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 안전재고 60→50개 (−10): UI 50개 · 상태 50",
        st["logistics"]["safetyStock"] == 50 and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "50개",
        f"safety={st['logistics']['safetyStock']}",
    )
    modal_scroll(page, target_sel='[data-testid="logistics-safety-value"]', offset=120)
    shot(page, "mobile-landscape-logistics-warehouse.png")

    # 배차·운송 탭
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="logistics-tab-fleet"]')
    page.wait_for_selector('[data-testid="logistics-tab-panel-fleet"]', timeout=8000)
    page.wait_for_timeout(200)
    fleet_txt = text_of(page, '[data-testid="logistics-tab-panel-fleet"]')
    check(
        "[가로] 배차·운송 탭: 보유 트럭 1대/4대 · 물류·운송비 ₩0 · 일반 운송 · 빈 운송 이력 안내",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "1대 / 4대"
        and text_of(page, '[data-testid="logistics-expense"]').strip() == "₩0"
        and text_of(page, '[data-testid="logistics-mode"]').strip() == "일반"
        and page.locator('[data-testid="shipment-empty"]').count() == 1
        and "최근 운송 이력" in fleet_txt,
        f"truck={text_of(page, '[data-testid=\"logistics-truck-count\"]').strip()} expense={text_of(page, '[data-testid=\"logistics-expense\"]').strip()}",
    )
    check(
        "[가로] 예상 운송비(일반): 원자재 100개 ₩10,000 · 배치 5개 ₩1,500",
        text_of(page, '[data-testid="logistics-quote-raw"]').strip() == "₩10,000"
        and "일반 ₩10,000" in fleet_txt and "배치 5개 ₩1,500" in fleet_txt,
        f"quote={text_of(page, '[data-testid=\"logistics-quote-raw\"]').strip()}",
    )
    buy_t_box = box_of(page, '[data-testid="logistics-buy-truck"]')
    buy_t_txt = text_of(page, '[data-testid="logistics-buy-truck"]').strip()
    check(
        "[가로] 트럭 추가 구매 버튼 44px 이상 · '트럭 추가 구매 · ₩3,500,000' 활성",
        buy_t_box is not None and buy_t_box["height"] >= 43.5 and not page.locator('[data-testid="logistics-buy-truck"]').is_disabled()
        and "트럭 추가 구매" in buy_t_txt and "₩3,500,000" in buy_t_txt,
        f"h={round(buy_t_box['height'], 1) if buy_t_box else None} txt={buy_t_txt[:40]}",
    )
    modal_scroll(page, target_sel='[data-testid="logistics-buy-truck"]')
    tap_sel(page, '[data-testid="logistics-buy-truck"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 트럭 구매 1→2대: 자금 −₩3,500,000 (₩34,100,000) · 투자비 ₩15,900,000 · 운송비 견적 ₩10,000 → ₩7,000 (1배차)",
        st["logistics"]["truckCount"] == 2 and st["cash"] == 34100000 and st["breakdown"]["capital"] == 15900000
        and st["breakdown"]["logistics"] == 0 and cash_invariant(st)
        and any("트럭 추가 구매" in e["message"] and "5톤 트럭 2대" in e["message"] and e.get("amount") == -3500000 for e in st["eventLog"]),
        f"truck={st['logistics']['truckCount']} cash={st['cash']}",
    )
    modal_scroll(page, top=True)
    check(
        "[가로] 트럭 2대 후 UI: '2대 / 4대' · 예상 운송비 ₩7,000 · 트럭 추가 구매 버튼 유지",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "2대 / 4대"
        and text_of(page, '[data-testid="logistics-quote-raw"]').strip() == "₩7,000"
        and not page.locator('[data-testid="logistics-buy-truck"]').is_disabled(),
        f"truck={text_of(page, '[data-testid=\"logistics-truck-count\"]').strip()} quote={text_of(page, '[data-testid=\"logistics-quote-raw\"]').strip()}",
    )
    # 급행 운송 전환
    modal_scroll(page, target_sel='[data-testid="logistics-mode-express"]')
    tap_sel(page, '[data-testid="logistics-mode-express"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 급행 운송 전환: expressMode true · 자금 변동 없음 · 견적 ₩7,000 → ₩10,150 (×1.45) · 이벤트 로그",
        st["logistics"]["expressMode"] is True and st["cash"] == 34100000
        and text_of(page, '[data-testid="logistics-mode"]').strip() == "급행"
        and text_of(page, '[data-testid="logistics-quote-raw"]').strip() == "₩10,150"
        and page.locator('[data-testid="logistics-mode-express"]').get_attribute("aria-pressed") == "true"
        and any("급행 운송" in e["message"] and "×1.45" in e["message"] for e in st["eventLog"]),
        f"mode={st['logistics']['expressMode']} quote={text_of(page, '[data-testid=\"logistics-quote-raw\"]').strip()}",
    )
    close_modal(page)

    # 10x 배속 → 실제 출하·입고 운송 이력 생성
    tap_sel(page, '[data-testid="speed-10"]')
    st0 = state(page)
    check("[가로] 10x 배속 설정", st0["speed"] == 10, f"speed={st0['speed']}")
    try:
        page.wait_for_function(
            "() => { const l = window.__FACTORY_EMPIRE__.getState().logistics.shipmentLogs; return l.length >= 4 && l.some(e => e.completed) && l.some(e => !e.completed); }",
            timeout=120000,
        )
    except Exception as e:
        log(f"운송 이력 생성 대기 실패: {str(e)[:90]}")
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    st = state(page)
    logs = st["logistics"]["shipmentLogs"]
    check(
        "[가로] 10x 진행: 운송 이력 4건 이상 · 완료/운송 중 혼재 · 물류·운송비 누적 > 0 · 급행 표시 · 현금 불변식",
        len(logs) >= 4 and any(e["completed"] for e in logs) and any(not e["completed"] for e in logs)
        and st["breakdown"]["logistics"] > 0 and all(e["express"] for e in logs)
        and all(e["arriveTick"] == e["departTick"] + 20 for e in logs)
        and any(e["kind"] in ("batch_shipment", "raw_delivery") for e in logs)
        and cash_invariant(st),
        f"logs={len(logs)} logisticsExp={st['breakdown']['logistics']} batches={st['production']['batchesShipped']} deliveries={st['production']['deliveriesReceived']}",
    )
    sum_logs = sum(e["cost"] for e in logs)
    check(
        "[가로] 운송비 원장 일치: 최근 이력 운송비 합 ≤ 누적 물류·운송비 (12건 상한으로 오래된 이력은 잘림)",
        st["breakdown"]["logistics"] >= sum_logs and len(logs) <= 12 and st["breakdown"]["logistics"] > 0,
        f"sumLogs={sum_logs} total={st['breakdown']['logistics']}",
    )

    # 운송 이력 UI 확인 + 스크린샷
    open_logistics(page)
    tap_sel(page, '[data-testid="logistics-tab-fleet"]')
    page.wait_for_selector('[data-testid="logistics-tab-panel-fleet"]', timeout=8000)
    page.wait_for_timeout(200)
    st_ui = state(page)
    logs_ui = st_ui["logistics"]["shipmentLogs"]
    rows = page.locator('[data-testid^="shipment-row-"]')
    row0_txt = text_of(page, '[data-testid="shipment-row-0"]')
    fleet_txt = text_of(page, '[data-testid="logistics-tab-panel-fleet"]')
    check(
        "[가로] 운송 이력 UI: 최신순 목록 · 각 행에 출발 시각·품목·수량·유형·운송비·완료 여부(완료/운송 중) · 급행 표시",
        rows.count() == min(12, len(logs_ui)) and rows.count() >= 4
        and "출발" in row0_txt and "수량" in row0_txt and "운송비" in row0_txt
        and (text_of(page, '[data-testid="shipment-status-0"]').strip() in ("완료", "운송 중"))
        and ("완료" in fleet_txt or "운송 중" in fleet_txt)
        and page.locator('[data-testid="shipment-empty"]').count() == 0
        and ("제품 출하" in fleet_txt or "원자재 입고" in fleet_txt)
        and "급행" in fleet_txt,
        f"rows={rows.count()} row0={row0_txt.replace(chr(10), ' · ')[:90]}",
    )
    check(
        "[가로] 배차·운송 탭 요약 갱신: 보유 트럭 2대/4대 · 물류·운송비 누적 표시 · 급행 · 운송 중 건수",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "2대 / 4대"
        and text_of(page, '[data-testid="logistics-expense"]').strip() == fmt_won(st_ui["breakdown"]["logistics"])
        and text_of(page, '[data-testid="logistics-mode"]').strip() == "급행"
        and "운송 중" in text_of(page, '[data-testid="logistics-truck-count"]') + fleet_txt,
        f"expense={text_of(page, '[data-testid=\"logistics-expense\"]').strip()} expected={fmt_won(st_ui['breakdown']['logistics'])}",
    )
    modal_scroll(page, top=True)
    modal_scroll(page, target_sel='[data-testid="shipment-list"]', offset=150)
    shot(page, "mobile-landscape-logistics-fleet.png")
    close_modal(page)

    # 저장 → 새로고침 유지
    saved = page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    check("[가로] 저장(flushSave) 성공", bool(saved and saved.get("saved")), str(saved and saved.get("status")))
    pre_reload = state(page)
    page.reload(wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st_r = state(page)
    check(
        "[가로] 새로고침 복원: 창고 Lv2 · 안전재고 50 · 트럭 2대 · 급행 · 운송 이력 · 물류·운송비 · 자금 유지",
        st_r["logistics"]["warehouseLevel"] == 2 and st_r["logistics"]["safetyStock"] == 50 and st_r["logistics"]["truckCount"] == 2
        and st_r["logistics"]["expressMode"] is True and len(st_r["logistics"]["shipmentLogs"]) == len(pre_reload["logistics"]["shipmentLogs"])
        and st_r["breakdown"]["logistics"] == pre_reload["breakdown"]["logistics"] and st_r["breakdown"]["capital"] == 15900000
        and st_r["cash"] == pre_reload["cash"] and st_r["speed"] == 0 and cash_invariant(st_r),
        f"cash={st_r['cash']} logisticsExp={st_r['breakdown']['logistics']} logs={len(st_r['logistics']['shipmentLogs'])}",
    )
    open_logistics(page)
    check(
        "[가로] 새로고침 후 물류 모달(창고·재고 기본 탭): Lv2 · 600개 · 안전재고 50개",
        page.locator('[data-testid="logistics-tab-panel-warehouse"]').count() == 1
        and text_of(page, '[data-testid="logistics-warehouse-level"]').strip() == "Lv2 · 600개"
        and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "50개",
        f"level={text_of(page, '[data-testid=\"logistics-warehouse-level\"]').strip()} safety={text_of(page, '[data-testid=\"logistics-safety-value\"]').strip()}",
    )
    close_modal(page)

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
    storage = ctx.storage_state()
    browser.close()
    return storage


# ────────────────────────── 2단계: 새 브라우저 프로세스 복원 ──────────────────────────
def run_persist(p, storage):
    log("═══ [2] 새 브라우저 프로세스로 새로고침 복원 검증 ═══")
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
    check(
        "[복원] 창고 Lv2 · 안전재고 50 · 트럭 2대 · 급행 · 운송 이력 · 물류·운송비 · 현금 불변식 유지",
        st["logistics"]["warehouseLevel"] == 2 and st["logistics"]["safetyStock"] == 50 and st["logistics"]["truckCount"] == 2
        and st["logistics"]["expressMode"] is True and len(st["logistics"]["shipmentLogs"]) >= 4
        and st["breakdown"]["logistics"] > 0 and st["breakdown"]["capital"] == 15900000 and cash_invariant(st),
        f"cash={st['cash']} logisticsExp={st['breakdown']['logistics']}",
    )
    open_logistics(page)
    tap_sel(page, '[data-testid="logistics-tab-fleet"]')
    page.wait_for_selector('[data-testid="logistics-tab-panel-fleet"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[복원] 배차·운송 탭: 2대 / 4대 · 급행 · 운송 이력 행 표시",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "2대 / 4대"
        and text_of(page, '[data-testid="logistics-mode"]').strip() == "급행"
        and page.locator('[data-testid^="shipment-row-"]').count() >= 4,
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (safetyStock 5 / truckCount 5 / 운송 소요 61틱) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V010)
        mutate(st)
        ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
        ctx.set_default_timeout(60000)
        ctx.add_init_script(seed_init_script(st))
        page = ctx.new_page()
        attach_errors(page, f"[{tag}] ")
        page.goto(BASE, wait_until="domcontentloaded")
        wait_ready(page)
        wait_frames(page, 2)
        s = state(page)
        page.wait_for_timeout(200)
        return ctx, page, s

    def is_new_game(s):
        return (
            s["ticks"] <= 60 and s["day"] == 1 and s["cash"] == 50000000
            and s["logistics"] == DEFAULT_LOGISTICS and s["breakdown"]["logistics"] == 0
            and s["research"]["rp"] == 20 and len(s["inventory"]) > 0 and s["inventory"]["rawMaterial"] == 120
        )

    ctx_a, page_a, sa = fresh_after_tamper(
        "T1",
        lambda s: s.__setitem__("logistics", {"warehouseLevel": 1, "safetyStock": 5, "truckCount": 1, "expressMode": False, "shipmentLogs": []}),
    )
    check(
        "[변조] logistics.safetyStock 5 (하한 20 미만) → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · 기본 물류)",
        is_new_game(sa),
        f"day={sa['day']} cash={sa['cash']} safety={sa['logistics']['safetyStock']}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] safetyStock: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    ctx_b, page_b, sb = fresh_after_tamper(
        "T2",
        lambda s: s.__setitem__("logistics", {"warehouseLevel": 1, "safetyStock": 40, "truckCount": 5, "expressMode": False, "shipmentLogs": []}),
    )
    check("[변조] logistics.truckCount 5 (최대 4대 초과) → 세이브 거부 · 새 게임", is_new_game(sb), f"trucks={sb['logistics']['truckCount']} cash={sb['cash']}")
    t2_errs = [e for e in report["console_errors"] if e.startswith("[T2]")]
    t2_perrs = [e for e in report["page_errors"] if e.startswith("[T2]")]
    check("[변조] truckCount: pageerror 0 · console.error 0", len(t2_errs) == 0 and len(t2_perrs) == 0, f"console={len(t2_errs)} page={len(t2_perrs)}")
    ctx_b.close()

    ctx_c, page_c, sc = fresh_after_tamper(
        "T3",
        lambda s: s.__setitem__(
            "logistics",
            {
                "warehouseLevel": 2,
                "safetyStock": 60,
                "truckCount": 2,
                "expressMode": False,
                "shipmentLogs": [
                    {"kind": "batch_shipment", "typeLabel": "제품 출하", "label": "HB-100 5개 배치", "qty": 5, "departTick": 100, "arriveTick": 161, "cost": 1500, "express": False, "completed": False}
                ],
            },
        ),
    )
    check("[변조] 운송 이력 arriveTick−departTick = 61틱 (소요 60틱 초과) → 세이브 거부 · 새 게임", is_new_game(sc), f"logs={len(sc['logistics']['shipmentLogs'])} cash={sc['cash']}")
    t3_errs = [e for e in report["console_errors"] if e.startswith("[T3]")]
    t3_perrs = [e for e in report["page_errors"] if e.startswith("[T3]")]
    check("[변조] 운송 소요 시간: pageerror 0 · console.error 0", len(t3_errs) == 0 and len(t3_perrs) == 0, f"console={len(t3_errs)} page={len(t3_perrs)}")
    ctx_c.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V010)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check(
        "[세로] 레이아웃 = portrait · 가로 오버플로 없음 · 하단 '물류' P11 배지 없음",
        u["layout"] == "portrait"
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and text_of(page, '[data-testid="bottom-logistics"]').strip() == "물류",
    )
    open_logistics(page)
    tab_w = box_of(page, '[data-testid="logistics-tab-warehouse"]')
    tab_f = box_of(page, '[data-testid="logistics-tab-fleet"]')
    check(
        "[세로] 물류 모달: 2탭 44px 이상 · 창고·재고 탭 표시 · 사용률 42.7%",
        tab_w is not None and tab_f is not None and tab_w["height"] >= 43.5 and tab_f["height"] >= 43.5
        and page.locator('[data-testid="logistics-tab-panel-warehouse"]').count() == 1
        and text_of(page, '[data-testid="logistics-usage-pct"]').strip() == "42.7%",
    )
    modal_scroll(page, target_sel='[data-testid="logistics-safety-inc"]', offset=120)
    inc_box = box_of(page, '[data-testid="logistics-safety-inc"]')
    tap_sel(page, '[data-testid="logistics-safety-inc"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[세로] 안전재고 +10 동작: 40→50개 · 44px 버튼",
        st["logistics"]["safetyStock"] == 50 and inc_box is not None and inc_box["height"] >= 43.5,
        f"safety={st['logistics']['safetyStock']}",
    )
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="logistics-tab-fleet"]')
    page.wait_for_selector('[data-testid="logistics-tab-panel-fleet"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[세로] 배차·운송 탭: 보유 트럭 1대/4대 · 트럭 추가 구매 버튼 44px",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "1대 / 4대"
        and (box_of(page, '[data-testid="logistics-buy-truck"]') or {"height": 0})["height"] >= 43.5,
    )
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
    st = state(page)
    check(
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원 상태(창고 Lv2 · 안전재고 50 · 트럭 2대 · 급행)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["logistics"]["warehouseLevel"] == 2 and st["logistics"]["safetyStock"] == 50
        and st["logistics"]["truckCount"] == 2 and st["logistics"]["expressMode"] is True,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: 'Phase 1~11 구현 · v0.11.0' · '물류' 버튼 P11 배지 없음",
        "Phase 1~11 구현 · v0.11.0" in bb_text and "P11" not in bb_text and text_of(page, '[data-testid="bottom-logistics"]').strip().startswith("물류"),
        bb_text.replace("\n", " ")[-90:],
    )
    click_sel(page, '[data-testid="bottom-logistics"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="logistics-content"]', timeout=10000)
    page.wait_for_timeout(300)
    db = box_of(page, '[data-testid="modal"]')
    pc_pct, pc_total, pc_cap = usage_info(st)
    check(
        "[PC] 물류 모달(창고·재고 탭): 2탭 · Lv2 · 600개 · 사용률/안전재고 50개 · 창고 확장 (Lv3) ₩4,500,000",
        db is not None and abs(db["width"] - 760) <= 4
        and page.locator('[data-testid="logistics-tab-warehouse"]').count() == 1 and page.locator('[data-testid="logistics-tab-fleet"]').count() == 1
        and text_of(page, '[data-testid="logistics-warehouse-level"]').strip() == "Lv2 · 600개"
        and text_of(page, '[data-testid="logistics-usage-pct"]').strip() == pc_pct
        and text_of(page, '[data-testid="logistics-safety-value"]').strip() == "50개"
        and "창고 확장 (Lv3)" in text_of(page, '[data-testid="logistics-upgrade-warehouse"]'),
        f"w={db['width']:.0f} pct={text_of(page, '[data-testid=\"logistics-usage-pct\"]').strip()} expected={pc_pct} ({pc_total}/{pc_cap})" if db else "none",
    )
    modal_scroll(page, top=True)
    shot(page, "desktop-phase11.png")
    # PC 배차·운송 탭 확인 후 닫기
    click_sel(page, '[data-testid="logistics-tab-fleet"]')
    page.wait_for_selector('[data-testid="logistics-tab-panel-fleet"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[PC] 배차·운송 탭: 2대 / 4대 · 급행 · 물류·운송비 · 운송 이력 행",
        text_of(page, '[data-testid="logistics-truck-count"]').strip() == "2대 / 4대"
        and text_of(page, '[data-testid="logistics-mode"]').strip() == "급행"
        and text_of(page, '[data-testid="logistics-expense"]').strip() == fmt_won(st["breakdown"]["logistics"])
        and page.locator('[data-testid^="shipment-row-"]').count() >= 4,
    )
    close_modal(page, tap=False)

    # 재무 모달: 물류·운송비 행
    click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-tab-panel-summary"]', timeout=10000)
    page.wait_for_timeout(250)
    fin_txt = page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
    check(
        "[PC] 재무 요약: '물류·운송비 (창고·트럭)' 행 · '물류·창고 (Phase 11)' 창고 사용률/트럭 수 · 현금 불변식 일치",
        "물류·운송비 (창고·트럭)" in fin_txt and "물류·창고 (Phase 11)" in fin_txt and "트럭 2대" in fin_txt
        and f"운송비 {fmt_won(st['breakdown']['logistics'])}" in fin_txt and "현금 불변식 일치" in fin_txt,
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # 통계 모달: stats-phase11
    click_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase11"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 통계 stats-phase11: 물류·운송비 누적 · 창고 사용률 · 보유 트럭 2대 · 안전재고 50개",
        text_of(page, '[data-testid="stats-logistics-cost"]').strip() == fmt_won(st["breakdown"]["logistics"])
        and text_of(page, '[data-testid="stats-warehouse-usage"]').strip() == pc_pct
        and text_of(page, '[data-testid="stats-truck-count"]').strip() == "2대"
        and text_of(page, '[data-testid="stats-safety-stock"]').strip() == "50개",
        f"cost={text_of(page, '[data-testid=\"stats-logistics-cost\"]').strip()} usage={text_of(page, '[data-testid=\"stats-warehouse-usage\"]').strip()} expected={pc_pct} truck={text_of(page, '[data-testid=\"stats-truck-count\"]').strip()}",
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # 기업 관리: 로드맵 Phase 11 완료 · 야드 트럭 수
    click_sel(page, '[data-testid="bottom-company"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    company_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 기업 관리: 로드맵 'Phase 1~11 구현 완료' · '물류 · 창고 · 운송' 완료(예정 아님) · 야드 5톤 트럭 2대",
        "Phase 1~11 구현 완료" in company_txt and "물류 · 창고 · 운송" in company_txt and "물류 · 창고 · 운송\n예정" not in company_txt
        and "5톤 트럭 2대" in company_txt and "Phase 1~11 완료" in company_txt,
    )
    d_errs = [e for e in report["console_errors"] if e.startswith("[D]")]
    d_perrs = [e for e in report["page_errors"] if e.startswith("[D]")]
    check("[PC] pageerror 0 · console.error 0", len(d_errs) == 0 and len(d_perrs) == 0, f"console={len(d_errs)} page={len(d_perrs)}")
    browser.close()


# ────────────────────────── 서버 관리 ──────────────────────────
def start_server():
    node = "/workspace/.local/node/bin/node" if os.path.exists("/workspace/.local/node/bin/node") else "node"
    next_bin = ROOT / "node_modules" / "next" / "dist" / "bin" / "next"
    logf = open(ROOT / ".verify-server.log", "w")
    env = dict(os.environ)
    env.pop("GEMINI_API_KEY", None)
    proc = subprocess.Popen(
        [node, str(next_bin), "start", "-p", str(PORT)],
        cwd=str(ROOT),
        stdout=logf,
        stderr=subprocess.STDOUT,
        start_new_session=True,
        env=env,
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
        log("프로덕션 서버 시작 (next start -p %d · Phase 11 오프라인 모드)…" % PORT)
        server = start_server()
        log("서버 준비 완료: " + BASE)
        with sync_playwright() as pw:
            storage = run_landscape(pw)
            run_persist(pw, storage)
            run_tamper(pw)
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
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2))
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
        log("모든 Phase 11 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
