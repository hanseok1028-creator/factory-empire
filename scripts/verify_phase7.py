#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 7 (제품 판매·품질 등급·경제 심화: 시세/경기·은행 대출/신용도·법인세·현금흐름표·파산 경고) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.6.0 세이브 마이그레이션 (economy·finance·productStock·interest/tax 기본값 보강, 프레스·포장기 설치 상태)
     - 좌측 생산 드로어: 활성 생산품 카드 · 다품종 3종 전환 카드 · 오늘 원자재 시세 · 품질 등급 · 44px 버튼
     - 생산품 전환 HB-100 → HP-200 → HE-300 → HP-200 (제품별 보관 재고 교체 · 적용 단가/마진·자재 투입량 변화)
     - 재무 모달 3탭(요약 / 대출·신용 / 시장·경기) · 44px 탭
     - 요약: 현금 흐름·손익표 · 현금 불변식 일치 표시
     - 대출·신용: 신용도 70 · 연이율 5.7% → ₩1,000만 대출 실행(자금 +, 신용도 68, 연이율 5.8%) → 부분 상환(₩100만) → 전액 상환(자금 원복, 신용도 73)
     - 시장·경기: 경기 안정 · 원자재 ₩4,500 · 수요 ×1.000 · 품질 A · 제품별 적용 단가표 · 법인세 8일차
     - 저장(flushSave) → 새 브라우저 프로세스 복원 (전환 제품·보관 재고·대출 잔액·신용도)
  2) 자정 시장 갱신: 2일차 시세 ₩4,470 · 수요 ×1.001 · 자동 발주 100개가 오늘 시세로 결제
  3) 자정 이자·법인세: 대출 이자 일일 납부(₩4,041) · 주간 법인세 10% 정산 · 신용도 +0.2 · 현금 불변식(재무 포함)
  4) 파산 위험 경고: 자금 −₩5,000,000 이하 → 경고 배지 · 경고 로그 · 강제 종료 없음 → 대출로 자금 회복 시 배지 해제
  5) 변조 세이브 거부: economy.materialPrice / finance.creditScore / production.productId 변조 → 새 게임으로 시작
  6) 모바일 세로 390×844 회귀: 생산품 전환 · 재무 탭 · 대출 실행
  7) PC 1280×800 회귀: 좌측 생산 패널 다품종 · 재무 모달 3탭 · 통계 Phase 6 지표 · 스크린샷 desktop-phase7.png
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v7-economy/ 저장

실행: python3 scripts/verify_phase7.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v7-economy"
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

V06 = json.loads((ROOT / "scripts" / "fixtures" / "v0.6.0-state.json").read_text(encoding="utf-8"))
V07 = json.loads((ROOT / "scripts" / "fixtures" / "v0.7.0-state.json").read_text(encoding="utf-8"))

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
    print(f"[verify7] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify7] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                machines: s.machines.map(m => ({ ...m })),
                inventory: { ...s.inventory },
                production: { ...s.production },
                economy: { ...s.economy },
                finance: { ...s.finance },
                productStock: { ...s.productStock },
                built: s.built.map(b => ({ ...b })),
                eventLog: s.eventLog.slice(0, 12).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v7-economy/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage", day=None, tick_of_day=None, cash=None, raw=None, auto_order=None, revenue=None,
              expenses=None, machines_enabled=None, finance=None, economy=None, st=None) -> dict:
    """fixture(딥카피)에 테스트용 값을 덮어써 저장 상태를 만든다."""
    s = copy.deepcopy(st if st is not None else fixture)
    s["clock"]["speed"] = speed
    s["settings"]["cameraMode"] = camera
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
    if day is not None:
        s["clock"]["day"] = day
    if tick_of_day is not None:
        s["clock"]["tickOfDay"] = tick_of_day
    if cash is not None:
        s["company"]["cash"] = cash
    if revenue is not None:
        s["company"]["totalRevenue"] = revenue
    if expenses is not None:
        s["company"]["totalExpenses"] = expenses
    if raw is not None:
        s["inventory"]["rawMaterial"] = raw
    if auto_order is not None:
        s["inventory"]["autoOrder"] = auto_order
    if machines_enabled is not None:
        for m in s["machines"]:
            m["enabled"] = machines_enabled
    if finance is not None:
        s["finance"] = {**s["finance"], **finance}
    if economy is not None:
        s["economy"] = {**s["economy"], **economy}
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


def wait_settled(page, selector: str, timeout: int = 10000) -> None:
    try:
        page.wait_for_function(
            "(sel) => { const el = document.querySelector(sel); if (!el) return false; const t = getComputedStyle(el).transform; return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; }",
            arg=selector,
            timeout=timeout,
        )
    except Exception:
        pass


def open_production_drawer(page) -> None:
    if page.locator('[data-testid="category-drawer"]').count() == 0:
        tap_sel(page, '[data-testid="mobile-menu-button"]')
        page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-production"]')
    page.wait_for_timeout(300)


def open_finance(page) -> None:
    tap_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)


def close_modal(page) -> None:
    tap_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    page.wait_for_timeout(180)


def scroll_to(page, container_sel: str, target_sel: str, offset: int = 4) -> None:
    page.evaluate(
        """([cs, ts, off]) => {
            const sc = document.querySelector(cs);
            const t = document.querySelector(ts);
            if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().top - sc.getBoundingClientRect().top - off);
        }""",
        [container_sel, target_sel, offset],
    )
    page.wait_for_timeout(240)


def scroll_panel_to(page, container_sel: str, target_sel: str, extra: int = 14) -> None:
    page.evaluate(
        """([cs, ts, extra]) => {
            const sc = document.querySelector(cs);
            const t = document.querySelector(ts);
            if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom + extra);
        }""",
        [container_sel, target_sel, extra],
    )
    page.wait_for_timeout(220)


# ────────────────────────── 1단계: 모바일 가로 844×390 ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 7 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    seed = make_seed(V06)
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check("[가로] 레이아웃 = landscape · v0.7.0 핸들", u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.7.0")
    eco = st["economy"]
    fin = st["finance"]
    check(
        "[가로] v0.6.0 세이브 마이그레이션: economy 기본값 (1일차 안정 · 시세 ₩4,500 · 수요 ×1.00 · 품질 A · 다음 세금 8일차)",
        eco["cycle"] == "stable" and eco["cycleStartDay"] == 1 and eco["cycleEndDay"] == 3 and eco["materialPrice"] == 4500
        and eco["demandMultiplier"] == 1 and eco["qualityGrade"] == "A" and eco["nextTaxDay"] == 8
        and eco["qWindowInspected"] == 0 and eco["bankruptcyWarned"] is False,
        str(eco),
    )
    check(
        "[가로] 마이그레이션: finance 신용도 70 · 대출 0 · productStock 3종 0 · interest/tax 0 · 활성 제품 HB-100",
        fin["creditScore"] == 70 and fin["loanBalance"] == 0 and fin["totalBorrowed"] == 0 and fin["totalRepaid"] == 0 and fin["loanCount"] == 0
        and st["productStock"] == {"hb-100": 0, "hp-200": 0, "he-300": 0}
        and st["breakdown"].get("interest") == 0 and st["breakdown"].get("tax") == 0
        and st["production"]["productId"] == "hb-100",
        str(fin),
    )
    check(
        "[가로] 마이그레이션된 설비 4대 (절단기·조립기 + 설치 프레스·포장기) · 세이브 자금 ₩43,400,000 유지",
        len(st["machines"]) == 4 and len(st["built"]) == 2 and st["cash"] == 43400000,
        f"machines={len(st['machines'])} cash={st['cash']}",
    )

    # ── 좌측 드로어 → 생산 패널 (다품종 3종 · 품질 등급 · 시세) ──
    open_production_drawer(page)
    panel = page.locator('[data-testid="category-panel"]')
    ptext = panel.inner_text()
    check(
        "[가로] 생산 패널: 활성 생산품 HB-100 · 적용 단가 ₩15,000 · 'Phase 7 예정' 잠금 안내 없음",
        page.locator('[data-testid="production-panel"]').count() == 1
        and page.locator('[data-testid="product-active-hb-100"]').count() == 1
        and text_of(page, '[data-testid="production-unit-price"]').strip() == "₩15,000"
        and "HB-100" in text_of(page, '[data-testid="production-active-product"]')
        and "Phase 7 예정" not in ptext and "아직 구현되지 않은 기능" not in ptext,
    )
    check(
        "[가로] 다품종 생산품 3종 카드 (HB-100 · HP-200 · HE-300) · 전환 버튼 2개 (프레스·포장기 설치로 해금)",
        page.locator('[data-testid^="product-card-"]').count() == 3
        and page.locator('[data-testid="product-card-hp-200"]').count() == 1
        and page.locator('[data-testid="product-card-he-300"]').count() == 1
        and page.locator('[data-testid="product-switch-hp-200"]').count() == 1
        and page.locator('[data-testid="product-switch-he-300"]').count() == 1
        and page.locator('[data-testid^="product-locked-"]').count() == 0,
    )
    hp_card = text_of(page, '[data-testid="product-card-hp-200"]')
    he_card = text_of(page, '[data-testid="product-card-he-300"]')
    check(
        "[가로] 제품별 단가·마진·원자재 투입량 개별 표시 (HP-200 ₩34,000·마진 ₩15,000·자재 2개 / HE-300 ₩62,000·마진 ₩31,000·자재 3개)",
        "₩34,000" in hp_card and "₩15,000" in hp_card and "자재 2개" in hp_card and "₩62,000" in he_card and "₩31,000" in he_card and "자재 3개" in he_card,
        hp_card.replace("\n", " ")[:160],
    )
    sw_box = box_of(page, '[data-testid="product-switch-hp-200"]')
    sw_box2 = box_of(page, '[data-testid="product-switch-he-300"]')
    check(
        "[가로] 생산품 전환 버튼 44px 터치 규격",
        sw_box is not None and sw_box["height"] >= 43.5 and sw_box2 is not None and sw_box2["height"] >= 43.5,
        f"h={sw_box['height']:.0f}/{sw_box2['height']:.0f}" if sw_box and sw_box2 else "none",
    )
    check(
        "[가로] 오늘 시장·품질 등급: 원자재 시세 ₩4,500/개 · 경기 안정 D-3 · 수요 ×1.00 · 품질 A등급 ×1.00 (다음 판정까지 100개)",
        "₩4,500" in text_of(page, '[data-testid="production-material-price"]')
        and "안정" in text_of(page, '[data-testid="production-cycle-box"]')
        and "×1.00" in text_of(page, '[data-testid="production-cycle-box"]')
        and "A 등급" in text_of(page, '[data-testid="production-quality-grade"]')
        and "×1.00" in text_of(page, '[data-testid="production-quality-grade"]')
        and "다음 판정까지 100개" in text_of(page, '[data-testid="production-quality-box"]'),
        text_of(page, '[data-testid="production-market"]').replace("\n", " ")[:180],
    )
    # 스크린샷: 다품종 생산품 전환 카드 + 오늘 시장·품질 등급이 함께 보이도록 스크롤
    scroll_to(page, '[data-testid="category-panel"] .scroll-thin', '[data-testid="production-products"]', 6)
    shot(page, "mobile-landscape-product-switch.png")
    page.evaluate(
        """() => { const sc = document.querySelector('[data-testid="category-panel"] .scroll-thin'); if (sc) sc.scrollTop = 0; }"""
    )
    page.wait_for_timeout(150)

    # ── 생산품 전환: HB-100 → HP-200 ──
    s0 = state(page)
    tap_sel(page, '[data-testid="product-switch-hp-200"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'hp-200'", timeout=10000)
    page.wait_for_timeout(300)
    s_hp = state(page)
    check(
        "[가로] 생산품 전환 HB-100 → HP-200: 활성 제품 변경 · HB-100 완제품 3개는 보관 재고로 이동 · 활성 재고 0",
        s_hp["production"]["productId"] == "hp-200" and s_hp["productStock"]["hb-100"] == s0["inventory"]["finishedGoods"] == 3
        and s_hp["productStock"]["hp-200"] == 0 and s_hp["inventory"]["finishedGoods"] == 0,
        f"stock={s_hp['productStock']} finished={s_hp['inventory']['finishedGoods']}",
    )
    check(
        "[가로] 전환 후 생산 패널: HP-200 생산 중 · 적용 단가 ₩34,000 (기준 ₩34,000 × 수요 1.00 × 품질 A 1.00)",
        page.locator('[data-testid="product-active-hp-200"]').count() == 1
        and text_of(page, '[data-testid="production-unit-price"]').strip() == "₩34,000"
        and "HP-200" in text_of(page, '[data-testid="production-active-product"]')
        and "생산품 전환" in (s_hp["eventLog"][0]["message"] if s_hp["eventLog"] else ""),
        s_hp["eventLog"][0]["message"] if s_hp["eventLog"] else "",
    )
    check("[가로] HP-200 카드: 변동 원가 ₩19,000 (자재 2개 ₩9,000 + 가공 ₩3,600 + 조립 ₩6,400) · 마진 ₩15,000", "₩19,000" in text_of(page, '[data-testid="production-active-product"]') and "₩15,000" in text_of(page, '[data-testid="production-active-product"]'))

    # ── HE-300 전환 → 다시 HP-200 (저장 유지용) ──
    tap_sel(page, '[data-testid="product-switch-he-300"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'he-300'", timeout=10000)
    page.wait_for_timeout(300)
    s_he = state(page)
    check(
        "[가로] 생산품 전환 HP-200 → HE-300: 적용 단가 ₩62,000 · 변동 원가 ₩31,000 (자재 3개 ₩13,500 + 가공 ₩6,200 + 조립 ₩11,300) · 배치 3개",
        s_he["production"]["productId"] == "he-300" and text_of(page, '[data-testid="production-unit-price"]').strip() == "₩62,000"
        and "₩31,000" in text_of(page, '[data-testid="production-active-product"]') and "배치 3개" in text_of(page, '[data-testid="product-card-he-300"]'),
        text_of(page, '[data-testid="production-active-product"]').replace("\n", " ")[:140],
    )
    tap_sel(page, '[data-testid="product-switch-hp-200"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'hp-200'", timeout=10000)
    page.wait_for_timeout(250)
    s_back = state(page)
    check(
        "[가로] HE-300 → HP-200 재전환: HB-100 보관 재고 3개 그대로 유지",
        s_back["production"]["productId"] == "hp-200" and s_back["productStock"]["hb-100"] == 3 and s_back["inventory"]["finishedGoods"] == 0,
        str(s_back["productStock"]),
    )
    tap_sel(page, '[data-testid="category-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"category-drawer\"]').length === 0", timeout=8000)
    page.wait_for_timeout(200)

    # ── 재무 모달: 3탭 ──
    page.wait_for_timeout(1200)
    open_finance(page)
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["finance-tab-summary", "finance-tab-loan", "finance-tab-market"]}
    check(
        "[가로] 재무 모달 3탭(요약 / 대출·신용 / 시장·경기) 존재 · 44px 터치 규격",
        all(b is not None and b["height"] >= 43.5 for b in tabs.values()),
        str({k: (None if v is None else round(v["height"])) for k, v in tabs.items()}),
    )
    check(
        "[가로] 재무 요약 탭: 보유 자금 ₩43,400,000 · 현금 흐름표 · 현금 불변식 일치 표시",
        page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1
        and text_of(page, '[data-testid="finance-cash"]').strip() == "₩43,400,000"
        and page.locator('[data-testid="cash-flow"]').count() == 1
        and "일치" in text_of(page, '[data-testid="cash-flow-balanced"]')
        and all(k in text_of(page, '[data-testid="cash-flow"]') for k in ["제품 판매 매출", "영업 순이익", "은행 대출 실행", "순현금흐름", "기초 자금", "기말 자금"]),
        text_of(page, '[data-testid="cash-flow-balanced"]'),
    )
    sum_text = page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
    check(
        "[가로] 손익표 비용 항목에 대출 이자·법인세 포함 · 개당 수익성 HP-200 (적용 단가 ₩34,000 · 마진 ₩15,000)",
        "대출 이자" in sum_text and "법인세" in sum_text and "HP-200" in sum_text and "₩34,000" in sum_text and "₩15,000" in sum_text,
    )
    # 스크린샷: 요약 탭 상단(지표 카드 4종) → 이어서 현금 흐름·손익표
    shot(page, "mobile-landscape-finance-overview.png")
    scroll_to(page, '[data-testid="modal"] .scroll-thin', '[data-testid="cash-flow"]', 30)
    shot(page, "mobile-landscape-finance-summary.png")
    page.evaluate("() => { const sc = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }")
    page.wait_for_timeout(150)

    # ── 대출·신용 탭 ──
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[가로] 대출·신용 탭: 신용도 70.0/100 · 연이율 5.7% · 대출 잔액 ₩0 · 일일 이자 ₩0",
        text_of(page, '[data-testid="loan-credit"]').strip() == "70.0 / 100"
        and text_of(page, '[data-testid="loan-rate"]').strip() == "5.7%"
        and text_of(page, '[data-testid="loan-balance"]').strip() == "₩0"
        and text_of(page, '[data-testid="loan-daily-interest"]').strip() == "₩0",
        f"credit={text_of(page, '[data-testid=\"loan-credit\"]')} rate={text_of(page, '[data-testid=\"loan-rate\"]')}",
    )
    loan_btns = {amt: box_of(page, f'[data-testid="take-loan-{amt}"]') for amt in [10000000, 25000000, 50000000]}
    check(
        "[가로] 대출 실행 버튼 3종 (₩1,000만 / ₩2,500만 / ₩5,000만) · 44px · 신용도 70으로 모두 활성",
        all(b is not None and b["height"] >= 43.5 for b in loan_btns.values())
        and all(not page.locator(f'[data-testid="take-loan-{amt}"]').is_disabled() for amt in [10000000, 25000000, 50000000]),
        str({k: (None if v is None else round(v["height"])) for k, v in loan_btns.items()}),
    )
    rp_box = box_of(page, '[data-testid="repay-partial"]')
    rf_box = box_of(page, '[data-testid="repay-full"]')
    check(
        "[가로] 상환 버튼(부분 ₩1,000,000 / 전액) 44px · 대출 없을 때 비활성",
        rp_box is not None and rp_box["height"] >= 43.5 and rf_box is not None and rf_box["height"] >= 43.5
        and page.locator('[data-testid="repay-partial"]').is_disabled() and page.locator('[data-testid="repay-full"]').is_disabled(),
    )

    # 대출 실행 ₩1,000만
    s_pre = state(page)
    tap_sel(page, '[data-testid="take-loan-10000000"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 10000000", timeout=10000)
    page.wait_for_timeout(300)
    s_loan = state(page)
    exp_daily = round(10_000_000 * 5.8 / 100 / 365)
    check(
        "[가로] 대출 실행 ₩1,000만: 자금 +₩1,000만 (₩43,400,000 → ₩53,400,000) · 잔액/누적 ₩1,000만 · 신용도 70 → 68",
        s_loan["cash"] == s_pre["cash"] + 10000000 and s_loan["finance"]["loanBalance"] == 10000000
        and s_loan["finance"]["totalBorrowed"] == 10000000 and s_loan["finance"]["loanCount"] == 1
        and s_loan["finance"]["creditScore"] == 68 and s_loan["expenses"] == s_pre["expenses"],
        f"cash {s_pre['cash']}→{s_loan['cash']} credit={s_loan['finance']['creditScore']}",
    )
    check(
        f"[가로] 대출 후 UI: 잔액 ₩10,000,000 · 신용도 68.0 · 연이율 5.8% · 일일 이자 ₩{exp_daily:,} · 상환 버튼 활성",
        text_of(page, '[data-testid="loan-balance"]').strip() == "₩10,000,000"
        and text_of(page, '[data-testid="loan-credit"]').strip() == "68.0 / 100"
        and text_of(page, '[data-testid="loan-rate"]').strip() == "5.8%"
        and text_of(page, '[data-testid="loan-daily-interest"]').strip() == f"₩{exp_daily:,}"
        and not page.locator('[data-testid="repay-partial"]').is_disabled() and not page.locator('[data-testid="repay-full"]').is_disabled(),
        f"rate={text_of(page, '[data-testid=\"loan-rate\"]')} daily={text_of(page, '[data-testid=\"loan-daily-interest\"]')}",
    )
    check("[가로] 대출 실행 이벤트 로그 (+₩10,000,000)", any("대출 실행" in e["message"] and e.get("amount") == 10000000 for e in s_loan["eventLog"]), str(s_loan["eventLog"][0]))
    # 스크린샷 1: 신용도·연이율·잔액·일일 이자 (모달 상단)
    page.evaluate("() => { const sc = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }")
    page.wait_for_timeout(250)
    shot(page, "mobile-landscape-finance-loan.png")
    # 스크린샷 2: 대출 상품 3종·상환 버튼
    scroll_to(page, '[data-testid="modal"] .scroll-thin', '[data-testid="loan-offer-row-10000000"]', 34)
    shot(page, "mobile-landscape-finance-loan-actions.png")
    page.evaluate("() => { const sc = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }")
    page.wait_for_timeout(150)

    # 부분 상환 ₩100만
    tap_sel(page, '[data-testid="repay-partial"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 9000000", timeout=10000)
    page.wait_for_timeout(300)
    s_rep = state(page)
    check(
        "[가로] 부분 상환 ₩1,000,000: 자금 −₩100만 (₩52,400,000) · 잔액 ₩900만 · 신용도 68 → 68.5 · 비용(손익) 불변",
        s_rep["cash"] == s_loan["cash"] - 1000000 and s_rep["finance"]["loanBalance"] == 9000000
        and s_rep["finance"]["totalRepaid"] == 1000000 and s_rep["finance"]["creditScore"] == 68.5
        and s_rep["expenses"] == s_loan["expenses"],
        f"cash={s_rep['cash']} bal={s_rep['finance']['loanBalance']} credit={s_rep['finance']['creditScore']}",
    )
    check("[가로] 상환 후 UI: 잔액 ₩9,000,000 · 신용도 68.5", text_of(page, '[data-testid="loan-balance"]').strip() == "₩9,000,000" and text_of(page, '[data-testid="loan-credit"]').strip() == "68.5 / 100")

    # 전액 상환
    tap_sel(page, '[data-testid="repay-full"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 0", timeout=10000)
    page.wait_for_timeout(300)
    s_full = state(page)
    check(
        "[가로] 전액 상환: 자금 −₩900만 (₩43,400,000 원복) · 잔액 0 · 누적 상환 ₩1,000만 · 신용도 68.5 → 73.0",
        s_full["cash"] == 43400000 and s_full["finance"]["loanBalance"] == 0 and s_full["finance"]["totalRepaid"] == 10000000
        and s_full["finance"]["creditScore"] == 73 and text_of(page, '[data-testid="loan-balance"]').strip() == "₩0"
        and text_of(page, '[data-testid="loan-credit"]').strip() == "73.0 / 100"
        and page.locator('[data-testid="repay-partial"]').is_disabled() and page.locator('[data-testid="repay-full"]').is_disabled(),
        f"cash={s_full['cash']} credit={s_full['finance']['creditScore']}",
    )
    check(
        "[가로] 대출·상환 후 현금 불변식: 현금 = 초기 + 매출 − 비용 + 대출 실행 − 원금 상환",
        s_full["cash"] == 50000000 + s_full["revenue"] - s_full["expenses"] + s_full["finance"]["totalBorrowed"] - s_full["finance"]["totalRepaid"],
        f"cash={s_full['cash']} rev={s_full['revenue']} exp={s_full['expenses']}",
    )

    # ── 시장·경기 탭 ──
    tap_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)
    market_panel_text = page.locator('[data-testid="finance-tab-panel-market"]').inner_text()
    check(
        "[가로] 시장·경기 탭: 경기 안정(1~3일차 D-3) · 원자재 시세 ₩4,500/개 · 수요 ×1.000 · 품질 A 등급 ×1.00",
        "안정" in text_of(page, '[data-testid="market-cycle"]') and "1~3일차 · D-3" in market_panel_text
        and text_of(page, '[data-testid="market-material-price"]').strip().startswith("₩4,500")
        and text_of(page, '[data-testid="market-demand-multiplier"]').strip() == "×1.000"
        and "A 등급" in text_of(page, '[data-testid="market-quality-grade"]'),
        f"cycle={text_of(page, '[data-testid=\"market-cycle\"]')} mat={text_of(page, '[data-testid=\"market-material-price\"]')}",
    )
    check(
        "[가로] 제품별 적용 단가표 3행 (HP-200 생산 중 · 적용 단가 ₩34,000 · 원가 ₩19,000 · 마진 ₩15,000) · 법인세 다음 정산 8일차",
        page.locator('[data-testid^="market-product-row-"]').count() == 3
        and "₩34,000" in text_of(page, '[data-testid="market-product-row-hp-200"]')
        and "생산 중" in text_of(page, '[data-testid="market-product-row-hp-200"]')
        and "₩19,000" in text_of(page, '[data-testid="market-product-row-hp-200"]')
        and "8일차 자정" in page.locator('[data-testid="finance-tab-panel-market"]').inner_text()
        and "10%" in page.locator('[data-testid="finance-tab-panel-market"]').inner_text(),
    )
    close_modal(page)

    # 재무 모달을 다시 열면 요약 탭으로 시작
    open_finance(page)
    check("[가로] 재무 모달 재오픈 시 요약 탭이 기본 선택", page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1 and page.locator('[data-testid="finance-tab-summary"]').get_attribute("aria-selected") == "true")
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    tap_sel(page, '[data-testid="take-loan-25000000"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 25000000", timeout=10000)
    page.wait_for_timeout(250)
    s_hold = state(page)
    check(
        "[가로] ₩2,500만 대출 실행 (저장 유지 검증용): 잔액 ₩25,000,000 · 자금 ₩68,400,000 · 신용도 73 → 68",
        s_hold["finance"]["loanBalance"] == 25000000 and s_hold["cash"] == 68400000 and s_hold["finance"]["creditScore"] == 68
        and s_hold["finance"]["totalBorrowed"] == 35000000 and s_hold["finance"]["totalRepaid"] == 10000000,
        f"cash={s_hold['cash']} credit={s_hold['finance']['creditScore']}",
    )
    close_modal(page)

    page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    storage = ctx.storage_state()

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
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
    fin = st["finance"]
    check(
        "[복원] 전환 제품·보관 재고 유지: 활성 HP-200 · HB-100 보관 재고 3개 · 활성 완제품 0",
        st["production"]["productId"] == "hp-200" and st["productStock"]["hb-100"] == 3 and st["inventory"]["finishedGoods"] == 0,
        f"product={st['production']['productId']} stock={st['productStock']}",
    )
    check(
        "[복원] 대출·신용도 유지: 잔액 ₩25,000,000 · 누적 대출 ₩35,000,000 · 누적 상환 ₩10,000,000 · 신용도 68.0",
        fin["loanBalance"] == 25000000 and fin["totalBorrowed"] == 35000000 and fin["totalRepaid"] == 10000000 and fin["creditScore"] == 68,
        str(fin),
    )
    check(
        "[복원] 시장·품질·자금 유지: 시세 ₩4,500 · 수요 ×1.0 · 품질 A · 자금 ₩68,400,000",
        st["economy"]["materialPrice"] == 4500 and st["economy"]["demandMultiplier"] == 1 and st["economy"]["qualityGrade"] == "A" and st["cash"] == 68400000,
        f"cash={st['cash']} eco={st['economy']['materialPrice']}/{st['economy']['demandMultiplier']}",
    )
    open_finance(page)
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[복원] 대출·신용 탭: 잔액 ₩25,000,000 · 신용도 68.0 · 연이율 5.8% · 일일 이자 ₩3,973",
        text_of(page, '[data-testid="loan-balance"]').strip() == "₩25,000,000"
        and text_of(page, '[data-testid="loan-credit"]').strip() == "68.0 / 100"
        and text_of(page, '[data-testid="loan-rate"]').strip() == "5.8%"
        and text_of(page, '[data-testid="loan-daily-interest"]').strip() == f"₩{round(25000000 * 5.8 / 100 / 365):,}",
        f"daily={text_of(page, '[data-testid=\"loan-daily-interest\"]')}",
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 자정 시장 갱신 + 자동 발주 시세 반영 ──────────────────────────
def run_market_midnight(p):
    log("═══ [3] 자정 시장 갱신 · 원자재 시세 반영 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    seed = make_seed(V07, day=1, tick_of_day=5759, raw=10, auto_order=True)
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[M] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st0 = state(page)
    check("[시장] 1일차 23:59:45 시작: 시세 ₩4,500 · 수요 ×1.0 · 원자재 10개 · 자동 발주 켜짐", st0["economy"]["materialPrice"] == 4500 and st0["inventory"]["rawMaterial"] == 10 and st0["inventory"]["autoOrder"] is True)
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day === 2", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    st1 = state(page)
    eco1 = st1["economy"]
    check(
        "[시장] 자정 경과 → 2일차 시세 ₩4,470 · 수요 ×1.001 · 경기 안정(1~3일차) — 결정적 시드 갱신",
        st1["day"] == 2 and eco1["materialPrice"] == 4470 and eco1["demandMultiplier"] == 1.001 and eco1["cycle"] == "stable"
        and eco1["cycleStartDay"] == 1 and eco1["cycleEndDay"] == 3,
        str(eco1),
    )
    cut_done = sum(m["unitsDone"] for m in st1["machines"] if m["kind"] in ("cutter", "press", "cnc"))
    check(
        "[시장] 자동 발주 100개가 2일차 시세로 결제: 원자재비 +₩447,000 (100 × ₩4,470) · 재고 10 + 100 − 절단 소모",
        st1["breakdown"]["material"] == 447000 and st1["inventory"]["rawMaterial"] == 110 - cut_done and cut_done >= 0
        and any("자동 입고" in e["message"] and "시세" in e["message"] for e in st1["eventLog"]),
        f"material={st1['breakdown']['material']} raw={st1['inventory']['rawMaterial']} cut={cut_done}",
    )
    open_finance(page)
    tap_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)
    mtext = page.locator('[data-testid="finance-tab-panel-market"]').inner_text()
    check(
        "[시장] 시장·경기 탭 UI: 원자재 시세 ₩4,470/개 · 수요 ×1.001 · 품질 숙련도 50",
        text_of(page, '[data-testid="market-material-price"]').strip().startswith("₩4,470")
        and text_of(page, '[data-testid="market-demand-multiplier"]').strip() == "×1.001"
        and "50 / 100" in mtext,
        f"mat={text_of(page, '[data-testid=\"market-material-price\"]')} dem={text_of(page, '[data-testid=\"market-demand-multiplier\"]')}",
    )
    m_errs = [e for e in report["console_errors"] if e.startswith("[M]")]
    m_perrs = [e for e in report["page_errors"] if e.startswith("[M]")]
    check("[시장] pageerror 0 · console.error 0", len(m_errs) == 0 and len(m_perrs) == 0, f"console={len(m_errs)} page={len(m_perrs)}")
    browser.close()


# ────────────────────────── 4단계: 자정 대출 이자 + 주간 법인세 정산 ──────────────────────────
def run_interest_tax(p):
    log("═══ [4] 자정 대출 이자 자동 납부 · 주간 법인세 정산 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    # 7일차 23:59:45 · 대출 잔액 ₩2,500만 (신용도 66 → 연 5.9%) · 누적 매출 ₩2,000만/비용 ₩500만 (아직 과세 전)
    seed = make_seed(
        V07,
        day=7,
        tick_of_day=5759,
        machines_enabled=False,
        revenue=20_000_000,
        expenses=5_000_000,
        cash=90_000_000,
        finance={"creditScore": 66, "loanBalance": 25_000_000, "totalBorrowed": 25_000_000, "totalRepaid": 0, "loanCount": 1},
    )
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[I] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st0 = state(page)
    check(
        "[이자·세금] 시작 상태: 7일차 23:59:45 · 신용도 66 · 대출 ₩25,000,000 · 세금 정산 전(taxSettlements 0 · 다음 8일차)",
        st0["day"] == 7 and st0["finance"]["creditScore"] == 66 and st0["finance"]["loanBalance"] == 25000000
        and st0["economy"]["taxSettlements"] == 0 and st0["economy"]["nextTaxDay"] == 8 and st0["breakdown"]["tax"] == 0,
    )
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day === 8", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    st1 = state(page)
    eb = st1["breakdown"]
    exp_interest = round(25_000_000 * 5.9 / 100 / 365)  # 4,041
    rent, maint, payroll, util = 240_000, 98_000, 255_000, 4_000
    taxable = 20_000_000 - (5_000_000 + rent + maint + payroll + exp_interest)
    exp_tax = round(taxable * 0.1)
    check(
        "[이자] 일일 대출 이자 자동 납부: expenseBreakdown.interest = ₩4,041 (₩25,000,000 × 5.9% ÷ 365)",
        eb["interest"] == exp_interest == 4041 and any("대출 이자 일일 납부" in e["message"] for e in st1["eventLog"]),
        f"interest={eb['interest']} log={st1['eventLog'][0]['message'][:60]}",
    )
    check(
        f"[세금] 8일차 자정 주간 법인세 정산: 과세표준 ₩{taxable:,} × 10% = ₩{exp_tax:,} · taxSettlements 1 · 다음 정산 15일차",
        eb["tax"] == exp_tax and st1["economy"]["taxSettlements"] == 1 and st1["economy"]["nextTaxDay"] == 15
        and st1["economy"]["lastTaxAmount"] == exp_tax and any("주간 법인세 정산" in e["message"] for e in st1["eventLog"]),
        f"tax={eb['tax']} expected={exp_tax} set={st1['economy']['taxSettlements']}",
    )
    check(
        "[이자·세금] 신용도 정상 납부 +0.2: 66 → 66.2 · 현금 불변식(재무 포함) 유지",
        st1["finance"]["creditScore"] == 66.2
        and st1["cash"] == 50000000 + st1["revenue"] - st1["expenses"] + st1["finance"]["totalBorrowed"] - st1["finance"]["totalRepaid"],
        f"credit={st1['finance']['creditScore']} cash={st1['cash']} exp={st1['expenses']}",
    )
    exp_cash = 90_000_000 - rent - maint - payroll - exp_interest - exp_tax - util
    check(f"[이자·세금] 자금 계산 검증: ₩90,000,000 − 임대·유지보수·급여·이자·세금·관리전기료 = ₩{exp_cash:,}", st1["cash"] == exp_cash, f"cash={st1['cash']} expected={exp_cash}")

    open_finance(page)
    check(
        "[이자·세금] 재무 요약: 현금 불변식 일치 표시 · 보유 자금 표시 = 실제 자금",
        "일치" in text_of(page, '[data-testid="cash-flow-balanced"]') and text_of(page, '[data-testid="finance-cash"]').strip() == f"₩{st1['cash']:,}",
        f"cash_ui={text_of(page, '[data-testid=\"finance-cash\"]')}",
    )
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[이자·세금] 대출·신용 탭: 신용도 66.2 · 연이율 5.9% · 일일 이자 ₩4,041 · 누적 이자 ₩4,041",
        text_of(page, '[data-testid="loan-credit"]').strip() == "66.2 / 100" and text_of(page, '[data-testid="loan-rate"]').strip() == "5.9%"
        and text_of(page, '[data-testid="loan-daily-interest"]').strip() == "₩4,041" and "누적 이자 ₩4,041" in page.locator('[data-testid="finance-tab-panel-loan"]').inner_text(),
        f"credit={text_of(page, '[data-testid=\"loan-credit\"]')} daily={text_of(page, '[data-testid=\"loan-daily-interest\"]')}",
    )
    i_errs = [e for e in report["console_errors"] if e.startswith("[I]")]
    i_perrs = [e for e in report["page_errors"] if e.startswith("[I]")]
    check("[이자·세금] pageerror 0 · console.error 0", len(i_errs) == 0 and len(i_perrs) == 0, f"console={len(i_errs)} page={len(i_perrs)}")
    browser.close()


# ────────────────────────── 5단계: 파산 위험 경고 ──────────────────────────
def run_bankruptcy(p):
    log("═══ [5] 파산 위험 경고 (자금 ≤ −₩5,000,000) — 강제 종료 없음 · 대출 안내 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    seed = make_seed(V07, day=1, tick_of_day=5759, cash=-6_000_000, machines_enabled=False, auto_order=False)
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[B] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st0 = state(page)
    check("[파산] 시작: 자금 −₩6,000,000 (기준 −₩5,000,000 이하) · 위험 배지 표시", st0["cash"] == -6000000 and page.locator('[data-testid="bankruptcy-alert"]').count() == 1 and "파산 위험" in text_of(page, '[data-testid="bankruptcy-alert"]'))
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day === 2", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    st1 = state(page)
    check(
        "[파산] 자정 경과: 경고 로그 1회 기록 · bankruptcyWarned true · 게임 계속 진행 (강제 게임오버 없음)",
        st1["day"] == 2 and st1["economy"]["bankruptcyWarned"] is True and any("파산 위험" in e["message"] for e in st1["eventLog"])
        and st1["machines"] is not None and st1["cash"] < -6_000_000,
        f"cash={st1['cash']} log={st1['eventLog'][0]['message'][:60]}",
    )
    check("[파산] 무대출 + 자금 마이너스 1일 → 신용도 70 → 68.5 (−1.5)", st1["finance"]["creditScore"] == 68.5, f"credit={st1['finance']['creditScore']}")
    check("[파산] 위험 배지 유지 · 탭하면 재무 대출·신용 탭 열림", page.locator('[data-testid="bankruptcy-alert"]').count() == 1)
    page.wait_for_timeout(300)
    tap_sel(page, '[data-testid="bankruptcy-alert"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(300)
    check("[파산] 경고 배지 탭 → 재무 모달 '대출·신용' 탭 열림", page.locator('[data-testid="finance-tab-panel-loan"]').count() == 1 and page.locator('[data-testid="finance-tab-loan"]').get_attribute("aria-selected") == "true")
    close_modal(page)
    open_finance(page)
    check(
        "[파산] 재무 요약 탭에 파산 위험 경고 배너 + 대출·구조조정 안내 표시",
        page.locator('[data-testid="finance-bankruptcy-warning"]').count() == 1 and "파산 위험" in text_of(page, '[data-testid="finance-bankruptcy-warning"]') and "대출" in text_of(page, '[data-testid="finance-bankruptcy-warning"]'),
        text_of(page, '[data-testid="finance-bankruptcy-warning"]')[:80],
    )
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(200)
    s_b0 = state(page)
    tap_sel(page, '[data-testid="take-loan-10000000"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 10000000", timeout=10000)
    page.wait_for_timeout(300)
    s_b1 = state(page)
    check(
        "[파산] 구조조정 대출 ₩1,000만 실행: 자금 +₩1,000만 → 기준 위로 회복 → 경고 배지 해제",
        s_b1["cash"] == s_b0["cash"] + 10000000 and s_b1["cash"] > -5000000 and s_b1["finance"]["loanBalance"] == 10000000,
        f"cash {s_b0['cash']}→{s_b1['cash']}",
    )
    close_modal(page)
    page.wait_for_timeout(400)
    check("[파산] 자금 회복 후 파산 위험 배지 사라짐", page.locator('[data-testid="bankruptcy-alert"]').count() == 0)
    b_errs = [e for e in report["console_errors"] if e.startswith("[B]")]
    b_perrs = [e for e in report["page_errors"] if e.startswith("[B]")]
    check("[파산] pageerror 0 · console.error 0", len(b_errs) == 0 and len(b_perrs) == 0, f"console={len(b_errs)} page={len(b_perrs)}")
    browser.close()


# ────────────────────────── 6단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [6] 변조 세이브 거부 (economy / finance / production.productId) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V07)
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

    ctx_a, page_a, sa = fresh_after_tamper("T1", lambda s: s["economy"].__setitem__("materialPrice", 999999))
    check(
        "[변조] economy.materialPrice = 999,999 → 세이브 거부 · 새 게임(1일차 · 자금 ₩50,000,000 · 시세 ₩4,500 · 신용도 70 · HB-100)",
        sa["ticks"] <= 60 and sa["day"] == 1 and sa["cash"] == 50000000 and sa["economy"]["materialPrice"] == 4500
        and sa["finance"]["creditScore"] == 70 and sa["production"]["productId"] == "hb-100" and len(sa["built"]) == 0,
        f"ticks={sa['ticks']} cash={sa['cash']} mat={sa['economy']['materialPrice']}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] materialPrice 변조: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    ctx_b, page_b, sb = fresh_after_tamper("T2", lambda s: s["finance"].__setitem__("creditScore", 150))
    check(
        "[변조] finance.creditScore = 150 → 세이브 거부 · 새 게임(신용도 70 · 대출 0)",
        sb["ticks"] <= 60 and sb["day"] == 1 and sb["cash"] == 50000000 and sb["finance"]["creditScore"] == 70 and sb["finance"]["loanBalance"] == 0,
        f"credit={sb['finance']['creditScore']} cash={sb['cash']}",
    )
    ctx_b.close()

    ctx_c, page_c, sc = fresh_after_tamper("T3", lambda s: s["production"].__setitem__("productId", "zz-999"))
    check(
        "[변조] production.productId = 'zz-999' → 세이브 거부 · 새 게임(HB-100)",
        sc["ticks"] <= 60 and sc["day"] == 1 and sc["cash"] == 50000000 and sc["production"]["productId"] == "hb-100",
        f"product={sc['production']['productId']} cash={sc['cash']}",
    )
    ctx_c.close()

    ctx_d, page_d, sd = fresh_after_tamper("T4", lambda s: s["finance"].__setitem__("loanBalance", 5_000_000))
    check(
        "[변조] finance.loanBalance만 ₩5,000,000 (누적 대출·상환 불일치) → 세이브 거부 · 새 게임",
        sd["ticks"] <= 60 and sd["day"] == 1 and sd["cash"] == 50000000 and sd["finance"]["loanBalance"] == 0,
        f"bal={sd['finance']['loanBalance']} cash={sd['cash']}",
    )
    t4_errs = [e for e in report["console_errors"] if e.startswith("[T4]")]
    t4_perrs = [e for e in report["page_errors"] if e.startswith("[T4]")]
    check("[변조] loanBalance 변조: pageerror 0 · console.error 0", len(t4_errs) == 0 and len(t4_perrs) == 0, f"console={len(t4_errs)} page={len(t4_perrs)}")
    ctx_d.close()
    browser.close()


# ────────────────────────── 7단계: 모바일 세로 390×844 ──────────────────────────
def run_portrait(p):
    log("═══ [7] 모바일 세로 390×844 회귀 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V06)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    check("[세로] 레이아웃 = portrait · v0.6.0 마이그레이션 (신용도 70 · 시세 ₩4,500)", u["layout"] == "portrait" and state(page)["finance"]["creditScore"] == 70 and state(page)["economy"]["materialPrice"] == 4500)
    tap_sel(page, '[data-testid="portrait-hint-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"portrait-hint\"]').length === 0", timeout=8000)
    open_production_drawer(page)
    sb = box_of(page, '[data-testid="product-switch-hp-200"]')
    check(
        "[세로] 생산 패널: 다품종 3종 카드 · 전환 버튼 44px · 원자재 시세 · 품질 등급",
        page.locator('[data-testid^="product-card-"]').count() == 3 and sb is not None and sb["height"] >= 43.5
        and "₩4,500" in text_of(page, '[data-testid="production-material-price"]') and "A 등급" in text_of(page, '[data-testid="production-quality-grade"]'),
        f"h={sb['height']:.0f}" if sb else "none",
    )
    tap_sel(page, '[data-testid="product-switch-hp-200"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'hp-200'", timeout=10000)
    page.wait_for_timeout(300)
    s1 = state(page)
    check("[세로] 생산품 전환 동작: HP-200 · 적용 단가 ₩34,000 · HB-100 보관 재고 3개", s1["production"]["productId"] == "hp-200" and text_of(page, '[data-testid="production-unit-price"]').strip() == "₩34,000" and s1["productStock"]["hb-100"] == 3)
    tap_sel(page, '[data-testid="category-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"category-drawer\"]').length === 0", timeout=8000)
    page.wait_for_timeout(200)
    open_finance(page)
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["finance-tab-summary", "finance-tab-loan", "finance-tab-market"]}
    check("[세로] 재무 모달 3탭 · 44px · 요약 탭 표시", all(b is not None and b["height"] >= 43.5 for b in tabs.values()) and page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1)
    tap_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(200)
    s0 = state(page)
    tap_sel(page, '[data-testid="take-loan-10000000"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().finance.loanBalance === 10000000", timeout=10000)
    page.wait_for_timeout(250)
    s2 = state(page)
    check("[세로] 대출 실행 동작: 잔액 ₩1,000만 · 자금 +₩1,000만 · 신용도 68", s2["finance"]["loanBalance"] == 10000000 and s2["cash"] == s0["cash"] + 10000000 and s2["finance"]["creditScore"] == 68)
    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("[세로] pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 8단계: PC 1280×800 회귀 ──────────────────────────
def run_desktop(p, storage):
    log("═══ [8] PC 1280×800 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR", storage_state=storage)
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[D] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check("[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음", u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible() and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0)

    page.locator('[data-testid="menu-production"]').click()
    page.wait_for_timeout(400)
    check(
        "[PC] 좌측 생산 패널: 활성 HP-200 · 다품종 3종 카드 · 오늘 시장·품질 등급 · 전환 버튼",
        page.locator('[data-testid="production-panel"]').count() == 1
        and page.locator('[data-testid="product-card-hb-100"]').count() == 1 and page.locator('[data-testid="product-card-hp-200"]').count() == 1 and page.locator('[data-testid="product-card-he-300"]').count() == 1
        and page.locator('[data-testid="product-active-hp-200"]').count() == 1
        and page.locator('[data-testid="product-switch-he-300"]').count() == 1
        and "HP-200" in text_of(page, '[data-testid="production-active-product"]'),
    )
    shot(page, "desktop-phase7.png")

    # PC: 시장·경기 → HE-300 전환
    page.locator('[data-testid="product-switch-he-300"]').click()
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'he-300'", timeout=10000)
    page.wait_for_timeout(300)
    sd = state(page)
    check(
        "[PC] 생산품 전환 HP-200 → HE-300: 적용 단가 ₩62,000 · 변동 원가 ₩31,000 · 이벤트 로그",
        sd["production"]["productId"] == "he-300" and text_of(page, '[data-testid="production-unit-price"]').strip() == "₩62,000"
        and "₩31,000" in text_of(page, '[data-testid="production-active-product"]')
        and any("생산품 전환" in e["message"] for e in sd["eventLog"]),
    )

    # PC: 재무 모달 3탭 (대출 잔액 ₩25,000,000 유지)
    page.locator('[data-testid="bottom-finance"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(300)
    mb = box_of(page, '[data-testid="modal"]')
    check("[PC] 재무 모달 폭 760px · 3탭 44px · 요약 탭 현금 불변식 일치", mb is not None and abs(mb["width"] - 760) <= 2 and "일치" in text_of(page, '[data-testid="cash-flow-balanced"]')
          and all(box_of(page, f'[data-testid="{tid}"]')["height"] >= 43.5 for tid in ["finance-tab-summary", "finance-tab-loan", "finance-tab-market"]),
          f"w={mb['width']:.0f}" if mb else "none")
    page.locator('[data-testid="finance-tab-loan"]').click()
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[PC] 대출·신용 탭: 잔액 ₩25,000,000 · 신용도 68.0 · 연이율 5.8% · 대출 상품 3종 · 상환 버튼",
        text_of(page, '[data-testid="loan-balance"]').strip() == "₩25,000,000" and text_of(page, '[data-testid="loan-credit"]').strip() == "68.0 / 100"
        and text_of(page, '[data-testid="loan-rate"]').strip() == "5.8%"
        and page.locator('[data-testid="take-loan-10000000"]').count() == 1 and page.locator('[data-testid="take-loan-25000000"]').count() == 1 and page.locator('[data-testid="take-loan-50000000"]').count() == 1
        and page.locator('[data-testid="repay-partial"]').count() == 1 and page.locator('[data-testid="repay-full"]').count() == 1,
    )
    page.locator('[data-testid="finance-tab-market"]').click()
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[PC] 시장·경기 탭: 제품별 적용 단가표 3행 (HE-300 생산 중) · 경기·시세·수요·품질 등급",
        page.locator('[data-testid^="market-product-row-"]').count() == 3 and "생산 중" in text_of(page, '[data-testid="market-product-row-he-300"]')
        and page.locator('[data-testid="market-cycle"]').count() == 1 and page.locator('[data-testid="market-quality-grade"]').count() == 1,
    )
    page.locator('[data-testid="modal-close"]').click()
    page.wait_for_timeout(250)

    # PC: 통계 모달 Phase 6 지표 회귀
    page.locator('[data-testid="bottom-stats"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    check("[PC] 통계 모달 Phase 6 지표 회귀: 재직 직원 · 인건비 · 평균 숙련도 · 만족도", page.locator('[data-testid="stats-phase6"]').count() == 1 and all(k in page.locator('[data-testid="modal"]').inner_text() for k in ["재직 직원", "인건비", "평균 숙련도", "평균 만족도"]))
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
            run_persist(pw, storage)
            run_market_midnight(pw)
            run_interest_tax(pw)
            run_bankruptcy(pw)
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
        log("모든 Phase 7 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v7-economy/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
