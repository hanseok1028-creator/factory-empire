#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 12 (재무 · 회계 · 투자 심화: 일별 재무 스냅샷 · 재무 비율/기업가치 · 대차대조표 · 투자 상품 3종) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.11.0 세이브 마이그레이션 (accounting {[], [], 0, 0, 0, 0, 10,400,000} · 기존 상태 유지)
     - 재무 모달 4탭(요약 / 대출·신용 / 시장·경기 / 투자·자산) · 모든 탭 44px 이상
     - 요약 탭: 재무 비율 카드(순이익률·부채비율·ROE/ROA·순자산·기업가치·투자 평가액) · 빈 추이 그래프 안내 · 현금 불변식
     - 투자·자산 탭: 대차대조표(유동자산/고정자산/자산/부채/자본/기업가치) · 투자 상품 3종 · ₩100만/₩500만 가입 버튼 44px
       · MMF ₩100만 + 채권형 ₩500만 가입 → 자정 정산(이자 ₩88/₩740 · 일별 스냅샷 2일차) → SVG 추이 그래프(data-days=1)
       · 인덱스 펀드 ₩100만 가입 → MMF 해지(원금+이자 ₩1,000,088) · 채권형 중도 해지(원금만 ₩5,000,000)
       · 스크린샷 mobile-landscape-finance-chart.png / mobile-landscape-finance-invest.png
     - 저장 → 새로고침 복원 · 새 브라우저 프로세스 복원 (스냅샷 · 보유 상품 · 누적 투자 · 현금 불변식)
  2) 변조 세이브 거부 (totalInvested 음수 / 원금 ₩200만 / 스냅샷 netProfit 불일치 / 채권 만기일 오류) → 새 게임
  3) 모바일 세로 390×844 회귀: 재무 4탭 · 44px · 투자·자산 탭 · 가로 오버플로 없음
  4) PC 1280×800 회귀: 하단 바 'Phase 1~12 구현 · v0.12.0' · 재무 4탭 · 스크린샷 desktop-phase12.png
     · 통계 stats-phase12 · 기업 관리 로드맵 Phase 12 완료 · AI 보고 '재무 · 기업가치' 스탯
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v12-accounting/ 저장

실행: python3 scripts/verify_phase12.py  (먼저 npm run build 필요)
"""
import copy
import json
import math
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
SHOTS = ROOT / "screenshots" / "v12-accounting"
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

V011 = json.loads((ROOT / "scripts" / "fixtures" / "v0.11.0-state.json").read_text(encoding="utf-8"))
DEFAULT_ACCOUNTING_KEYS = [
    "dailySnapshots",
    "deposits",
    "totalInvested",
    "totalWithdrawn",
    "totalInvestmentIncome",
    "lastCloseRevenue",
    "lastCloseExpenses",
]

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
    print(f"[verify12] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify12] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                production: { ...s.production, productId: s.production.productId },
                economy: { ...s.economy },
                finance: { ...s.finance },
                research: { rp: s.research.rp, unlockedTechs: s.research.unlockedTechs.slice() },
                logistics: {
                    warehouseLevel: s.logistics.warehouseLevel,
                    safetyStock: s.logistics.safetyStock,
                    truckCount: s.logistics.truckCount,
                    expressMode: s.logistics.expressMode,
                    shipmentLogs: s.logistics.shipmentLogs.map(e => ({ ...e })),
                },
                machines: s.machines.map(m => ({ id: m.id, kind: m.kind, durability: m.durability, level: m.level, broken: m.broken })),
                built: s.built.map(b => ({ kind: b.kind, purchasePrice: b.purchasePrice, machineId: b.machineId || null })),
                expansion: { ...s.expansion },
                clients: s.clients.map(c => ({ id: c.id, trust: c.trust })),
                accounting: {
                    dailySnapshots: s.accounting.dailySnapshots.map(d => ({ ...d })),
                    deposits: s.accounting.deposits.map(d => ({ ...d })),
                    totalInvested: s.accounting.totalInvested,
                    totalWithdrawn: s.accounting.totalWithdrawn,
                    totalInvestmentIncome: s.accounting.totalInvestmentIncome,
                    lastCloseRevenue: s.accounting.lastCloseRevenue,
                    lastCloseExpenses: s.accounting.lastCloseExpenses,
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
            log(f"스크린샷 저장: screenshots/v12-accounting/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage", tick_of_day: int | None = None) -> dict:
    s = copy.deepcopy(fixture)
    s["clock"]["speed"] = speed
    if tick_of_day is not None:
        s["clock"]["tickOfDay"] = tick_of_day  # 자정 직전으로 당겨 정산 대기 시간 단축
    s["settings"]["cameraMode"] = camera
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
    # v0.11.0 세이브 형태 유지 (accounting 없음 → 마이그레이션 경로 검증)
    s.pop("accounting", None)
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
                const sc = document.querySelector('[data-testid=\"modal\"] .scroll-thin');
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


def jsround(x: float) -> int:
    return int(math.floor(x + 0.5)) if x >= 0 else -int(math.floor(-x + 0.5))


def jsround1(x: float) -> float:
    return jsround(x * 10) / 10


def fmt_won(n: int) -> str:
    n = jsround(n)
    sign = "-" if n < 0 else ""
    return f"{sign}₩{abs(n):,}"


def fmt_signed_won(n: int) -> str:
    n = jsround(n)
    if n > 0:
        return f"+₩{n:,}"
    if n < 0:
        return f"-₩{abs(n):,}"
    return "₩0"


def parse_won(text: str) -> int:
    t = text.strip().replace("₩", "").replace(",", "").replace("+", "")
    neg = t.startswith("-")
    t = t.lstrip("-")
    try:
        v = int(t)
    except Exception:
        return -10**18
    return -v if neg else v


GRADE_MULT = {"S": 1.12, "A": 1.0, "B": 0.92}
MACHINE_PRICES = {"cutter": 4_500_000, "assembler": 5_200_000, "press": 3_800_000, "cnc": 6_500_000, "packager": 2_800_000}
WAREHOUSE_BOOK = {1: 0, 2: 2_000_000, 3: 6_500_000, 4: 14_500_000}
PRODUCT_PRICE = {"hb-100": 15_000, "hp-200": 34_000, "he-300": 62_000}


def expected_valuation(st: dict) -> dict:
    """accounting.ts getValuation 과 동일한 순수 계산 (Python 포팅)."""
    mat = st["economy"]["materialPrice"]
    grade_mult = GRADE_MULT[st["economy"]["qualityGrade"]]
    prod = st["production"]["productId"]
    raw = st["inventory"]["rawMaterial"] * mat
    cut = st["inventory"]["cutParts"] * (mat * 1 + 1500)  # hb-100 rawPerUnit 1 · processingCost 1,500
    unit = jsround(PRODUCT_PRICE[prod] * st["economy"]["demandMultiplier"] * grade_mult)
    finished = st["inventory"]["finishedGoods"] * unit
    stored = 0
    for pid, qty in st["productStock"].items():
        if pid == prod or not qty:
            continue
        stored += qty * jsround(PRODUCT_PRICE[pid] * st["economy"]["demandMultiplier"] * grade_mult)
    inventory_value = raw + cut + finished + stored
    deposit_value = sum(max(0, d["principal"] + d["accrued"]) for d in st["accounting"]["deposits"])
    current_assets = st["cash"] + inventory_value + deposit_value
    built_by_machine = {b["machineId"]: b["purchasePrice"] for b in st["built"] if b["machineId"]}
    machine_value = sum(b["purchasePrice"] for b in st["built"] if not b["machineId"])
    for m in st["machines"]:
        base = built_by_machine.get(m["id"], MACHINE_PRICES[m["kind"]])
        factor = 0.5 + 0.5 * max(0.0, min(100.0, m["durability"])) / 100
        machine_value += jsround(base * factor)
    warehouse_value = WAREHOUSE_BOOK[st["logistics"]["warehouseLevel"]]
    truck_value = st["logistics"]["truckCount"] * 3_500_000
    land_value = 10_000_000 + (12_000_000 if st["expansion"]["east"] else 0) + (15_000_000 if st["expansion"]["north"] else 0)
    fixed_assets = machine_value + warehouse_value + truck_value + land_value
    total_assets = current_assets + fixed_assets
    liabilities = st["finance"]["loanBalance"]
    equity = total_assets - liabilities
    avg_trust = sum(c["trust"] for c in st["clients"]) / len(st["clients"]) if st["clients"] else 50
    trust_bonus = jsround((avg_trust - 50) * 200_000)
    snaps = st["accounting"]["dailySnapshots"]
    latest_daily_profit = snaps[-1]["netProfit"] if snaps else 0
    ev = equity + latest_daily_profit * 10 + trust_bonus
    profit = st["revenue"] - st["expenses"]
    return {
        "cash": st["cash"],
        "raw": raw,
        "cut": cut,
        "finished": finished,
        "inventory_value": inventory_value,
        "deposit_value": deposit_value,
        "current_assets": current_assets,
        "machine_value": machine_value,
        "warehouse_value": warehouse_value,
        "truck_value": truck_value,
        "land_value": land_value,
        "fixed_assets": fixed_assets,
        "total_assets": total_assets,
        "liabilities": liabilities,
        "equity": equity,
        "trust_bonus": trust_bonus,
        "latest_daily_profit": latest_daily_profit,
        "enterprise_value": ev,
        "net_margin_pct": jsround1(profit / st["revenue"] * 100) if st["revenue"] > 0 else 0,
        "debt_ratio_pct": jsround1(liabilities / equity * 100) if equity > 0 else None,
        "roe_pct": jsround1(profit / equity * 100) if equity > 0 else None,
        "roa_pct": jsround1(profit / total_assets * 100) if total_assets > 0 else None,
    }


def cash_invariant(st: dict) -> bool:
    ac = st["accounting"]
    return st["cash"] == (
        50_000_000
        + st["revenue"]
        - st["expenses"]
        + st["finance"]["totalBorrowed"]
        - st["finance"]["totalRepaid"]
        - (ac["totalInvested"] - ac["totalWithdrawn"])
    )


def open_finance(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="bottom-finance"]')
    else:
        click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-content"]', timeout=10000)
    page.wait_for_timeout(250)


def close_modal(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="modal-close"]')
    else:
        click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    page.wait_for_timeout(150)


def pct_str(p):
    return "—" if p is None else f"{p:.1f}%"


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 12 재무·회계·투자 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V011, tick_of_day=5700)))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] 레이아웃 = landscape · v0.12.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.12.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.11.0 세이브 마이그레이션: accounting 기본값 보강 · 자금 ₩39,600,000 · 2일차 유지 · 현금 불변식",
        ac["dailySnapshots"] == [] and ac["deposits"] == [] and ac["totalInvested"] == 0 and ac["totalWithdrawn"] == 0
        and ac["totalInvestmentIncome"] == 0 and ac["lastCloseRevenue"] == 0 and ac["lastCloseExpenses"] == 10400000
        and list(ac.keys()) == DEFAULT_ACCOUNTING_KEYS
        and st["cash"] == 39600000 and st["day"] == 2 and st["tickOfDay"] == 5700
        and st["logistics"]["warehouseLevel"] == 1 and st["logistics"]["truckCount"] == 1
        and st["inventory"]["rawMaterial"] == 100 and st["inventory"]["cutParts"] == 20 and st["inventory"]["finishedGoods"] == 8
        and cash_invariant(st),
        f"cash={st['cash']} lastExp={ac['lastCloseExpenses']} keys={list(ac.keys())}",
    )

    open_finance(page)
    modal_txt = text_of(page, '[data-testid="modal"]')
    tab_boxes = [
        box_of(page, '[data-testid="finance-tab-summary"]'),
        box_of(page, '[data-testid="finance-tab-loan"]'),
        box_of(page, '[data-testid="finance-tab-market"]'),
        box_of(page, '[data-testid="finance-tab-invest"]'),
    ]
    check(
        "[가로] 재무 모달: 제목 '재무' · 4탭(요약 / 대출·신용 / 시장·경기 / 투자·자산) · 모든 탭 44px 이상",
        "재무" in text_of(page, '[data-testid="modal-title"]')
        and all(b is not None and b["height"] >= 43.5 for b in tab_boxes)
        and "요약" in modal_txt and "대출·신용" in modal_txt and "시장·경기" in modal_txt and "투자·자산" in modal_txt
        and page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1,
        "tabH=" + "/".join(str(round(b["height"], 1)) if b else "None" for b in tab_boxes),
    )

    # 요약 탭 — 재무 비율 카드 · 빈 추이 그래프 · 현금 불변식
    val = expected_valuation(st)
    sum_txt = text_of(page, '[data-testid="finance-tab-panel-summary"]')
    check(
        "[가로] 요약 탭 재무 비율 카드: 순이익률 · 부채비율 · ROE·ROA · 순자산 · 기업가치 · 투자 평가액",
        text_of(page, '[data-testid="finance-net-margin"]').strip() == pct_str(val["net_margin_pct"])
        and text_of(page, '[data-testid="finance-debt-ratio"]').strip() == pct_str(val["debt_ratio_pct"])
        and text_of(page, '[data-testid="finance-roe-roa"]').strip() == f"{pct_str(val['roe_pct'])} · {pct_str(val['roa_pct'])}"
        and text_of(page, '[data-testid="finance-equity"]').strip() == fmt_won(val["equity"])
        and text_of(page, '[data-testid="finance-enterprise-value"]').strip() == fmt_won(val["enterprise_value"])
        and text_of(page, '[data-testid="finance-investment-value"]').strip() == "₩0",
        f"margin={text_of(page, '[data-testid="finance-net-margin"]').strip()} debt={text_of(page, '[data-testid="finance-debt-ratio"]').strip()} EV={text_of(page, '[data-testid="finance-enterprise-value"]').strip()} expectedEV={fmt_won(val['enterprise_value'])}",
    )
    check(
        "[가로] 요약 탭 초기 추이 그래프: 스냅샷 0일 → 빈 안내(자정 정산 시 기록) · 기록 0일 / 최대 30일 · 현금 불변식 일치 · 투자 활동 행",
        page.locator('[data-testid="finance-daily-empty"]').count() == 1
        and page.locator('[data-testid="finance-daily-chart"]').count() == 0
        and "최근 0일 / 최대 30일" in text_of(page, '[data-testid="finance-daily-count"]')
        and "현금 불변식 일치" in text_of(page, '[data-testid="cash-flow-balanced"]')
        and "투자 활동 (Phase 12)" in sum_txt and "투자 상품 가입" in sum_txt and "투자 해지 · 만기 상환" in sum_txt,
    )

    # 투자·자산 탭 — 대차대조표
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    inv_txt = text_of(page, '[data-testid="finance-tab-panel-invest"]')
    check(
        "[가로] 투자·자산 탭 대차대조표: 유동자산(현금·재고 시가·투자) / 고정자산(설비·창고·트럭·부지) / 자산·부채·자본·기업가치",
        text_of(page, '[data-testid="balance-cash"]').strip() == fmt_won(val["cash"])
        and text_of(page, '[data-testid="balance-inventory"]').strip() == fmt_won(val["inventory_value"])
        and text_of(page, '[data-testid="balance-deposits"]').strip() == "₩0"
        and text_of(page, '[data-testid="balance-current-assets"]').strip() == fmt_won(val["current_assets"])
        and text_of(page, '[data-testid="balance-machines"]').strip() == fmt_won(val["machine_value"])
        and text_of(page, '[data-testid="balance-warehouse"]').strip() == "₩0"
        and text_of(page, '[data-testid="balance-trucks"]').strip() == "₩3,500,000"
        and text_of(page, '[data-testid="balance-land"]').strip() == "₩10,000,000"
        and text_of(page, '[data-testid="balance-fixed-assets"]').strip() == fmt_won(val["fixed_assets"])
        and text_of(page, '[data-testid="balance-total-assets"]').strip() == fmt_won(val["total_assets"])
        and text_of(page, '[data-testid="balance-liabilities"]').strip() == "₩0"
        and text_of(page, '[data-testid="balance-equity"]').strip() == fmt_won(val["equity"])
        and text_of(page, '[data-testid="balance-enterprise-value"]').strip() == fmt_won(val["enterprise_value"])
        and "현금 불변식 일치" in text_of(page, '[data-testid="balance-cash-balanced"]'),
        f"eq={text_of(page, '[data-testid="balance-equity"]').strip()} exp={fmt_won(val['equity'])} assets={text_of(page, '[data-testid="balance-total-assets"]').strip()}",
    )
    check(
        "[가로] 투자 상품 3종 카드: 수시 입출금 MMF(연 3.2%) · 안정 채권형(연 5.4% · 7일 만기) · 산업 인덱스 펀드(경기 연동) · 가입 버튼 6개 44px",
        all(page.locator(f'[data-testid="invest-product-{p}"]').count() == 1 for p in ("mmf", "bond", "stock-index"))
        and "수시 입출금 MMF" in inv_txt and "연 3.2%" in inv_txt
        and "안정 채권형" in inv_txt and "연 5.4%" in inv_txt and "7일 만기" in inv_txt
        and "산업 인덱스 펀드" in inv_txt and "경기 연동" in inv_txt
        and all(
            (box_of(page, f'[data-testid="invest-{prod}-{amt}"]') or {"height": 0})["height"] >= 43.5
            for prod in ("mmf", "bond", "stock-index")
            for amt in (1000000, 5000000)
        )
        and page.locator('[data-testid="deposits-empty"]').count() == 1,
    )

    # MMF ₩100만 가입
    modal_scroll(page, target_sel='[data-testid="invest-mmf-1000000"]', offset=140)
    tap_sel(page, '[data-testid="invest-mmf-1000000"]')
    wait_toast_gone(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] MMF ₩100만 가입: 현금 −₩1,000,000 (₩38,600,000) · 비용 불변 · dep-1(만기 null · accrued 0) · 현금 불변식",
        len(ac["deposits"]) == 1
        and list(ac["deposits"][0].keys()) == ["id", "product", "principal", "openedDay", "openedTick", "maturityDay", "accrued"]
        and ac["deposits"][0]["id"] == "dep-1" and ac["deposits"][0]["product"] == "mmf" and ac["deposits"][0]["principal"] == 1000000
        and ac["deposits"][0]["openedDay"] == 2 and ac["deposits"][0]["maturityDay"] is None and ac["deposits"][0]["accrued"] == 0
        and ac["totalInvested"] == 1000000 and ac["totalWithdrawn"] == 0 and ac["totalInvestmentIncome"] == 0
        and st["cash"] == 38600000 and st["expenses"] == 10400000 and cash_invariant(st)
        and any("투자 상품 가입" in e["message"] and "수시 입출금 MMF" in e["message"] and e.get("amount") == -1000000 for e in st["eventLog"]),
        f"cash={st['cash']} deposits={ac['deposits']}",
    )
    check(
        "[가로] 가입 후 UI: 보유 상품 목록에 dep-1(수시 입출금 MMF · 원금 ₩1,000,000 → 평가액 ₩1,000,000) · 해지 버튼 44px",
        page.locator('[data-testid="deposit-row-dep-1"]').count() == 1
        and page.locator('[data-testid="deposits-empty"]').count() == 0
        and "수시 입출금 MMF" in text_of(page, '[data-testid="deposit-row-dep-1"]')
        and "₩1,000,000" in text_of(page, '[data-testid="deposit-row-dep-1"]')
        and (box_of(page, '[data-testid="withdraw-dep-1"]') or {"height": 0})["height"] >= 43.5,
    )

    # 채권형 ₩500만 가입
    modal_scroll(page, target_sel='[data-testid="invest-bond-5000000"]', offset=140)
    tap_sel(page, '[data-testid="invest-bond-5000000"]')
    wait_toast_gone(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] 채권형 ₩500만 가입: dep-2(만기 9일차 = 2일차+7) · 현금 ₩33,600,000 · 누적 가입 ₩6,000,000 · UI 만기 D-7 표시",
        len(ac["deposits"]) == 2 and ac["deposits"][1]["id"] == "dep-2" and ac["deposits"][1]["product"] == "bond"
        and ac["deposits"][1]["principal"] == 5000000 and ac["deposits"][1]["maturityDay"] == 9 and ac["deposits"][1]["accrued"] == 0
        and ac["totalInvested"] == 6000000 and st["cash"] == 33600000 and cash_invariant(st)
        and "만기 9일차 (D-7)" in text_of(page, '[data-testid="deposit-row-dep-2"]')
        and (box_of(page, '[data-testid="withdraw-dep-2"]') or {"height": 0})["height"] >= 43.5,
        f"cash={st['cash']} dep2={ac['deposits'][1] if len(ac['deposits']) > 1 else None}",
    )
    check(
        "[가로] 투자·자산 탭 요약 갱신: 투자 상품 평가액 ₩6,000,000 · 보유 2/12건 · 대차대조표 투자 상품 ₩6,000,000 · 유동자산 +₩6,000,000",
        text_of(page, '[data-testid="invest-total-value"]').strip() == "₩6,000,000"
        and text_of(page, '[data-testid="invest-deposit-count"]').strip() == "2 / 12건"
        and text_of(page, '[data-testid="invest-available-cash"]').strip() == "₩33,600,000"
        and text_of(page, '[data-testid="balance-deposits"]').strip() == "₩6,000,000",
        f"value={text_of(page, '[data-testid="invest-total-value"]').strip()}",
    )
    close_modal(page)

    # 10x 배속으로 자정 통과 (tickOfDay 5700 → 5760: 60틱 = 15게임분)
    tap_sel(page, '[data-testid="speed-10"]')
    try:
        page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day >= 3", timeout=60000)
    except Exception as e:
        log(f"자정 대기 실패: {str(e)[:90]}")
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    st = state(page)
    ac = st["accounting"]
    d = st["day"]
    check("[가로] 10x 배속 → 자정 통과: 3일차 진입 · 배속 0 복귀", d == 3 and st["speed"] == 0, f"day={d} speed={st['speed']}")
    snap = ac["dailySnapshots"][0] if ac["dailySnapshots"] else None
    cash_after_mid = st["cash"]
    cash_bridge = (
        snap is not None
        and st["cash"] == snap["cash"] + (st["revenue"] - ac["lastCloseRevenue"]) - (st["expenses"] - ac["lastCloseExpenses"])
    )
    check(
        "[가로] 자정 정산: 일별 스냅샷 1건(2일차 마감) · 일 증분 매출/비용 · netProfit = 매출−비용 · 기말 현금/대출/기업가치 · 현금 연결",
        len(ac["dailySnapshots"]) == 1 and snap is not None and snap["day"] == 2
        and snap["netProfit"] == snap["revenue"] - snap["expenses"]
        and snap["revenue"] > 0 and snap["revenue"] <= st["revenue"]
        and snap["expenses"] > 0 and snap["expenses"] <= st["expenses"]
        and ac["lastCloseRevenue"] >= snap["revenue"] and ac["lastCloseRevenue"] <= st["revenue"]
        and ac["lastCloseExpenses"] >= snap["expenses"] and ac["lastCloseExpenses"] <= st["expenses"]
        and snap["loanBalance"] == 0 == st["finance"]["loanBalance"]
        and isinstance(snap["cash"], int) and isinstance(snap["enterpriseValue"], int) and snap["enterpriseValue"] > 0
        and cash_bridge and cash_invariant(st) and snap["expenses"] > 0,
        f"snap={snap} bridge={cash_bridge} lastCloseRev={ac['lastCloseRevenue']} revNow={st['revenue']}",
    )
    mmf_acc = jsround(1_000_000 * 3.2 / 100 / 365)
    bond_acc = jsround(5_000_000 * 5.4 / 100 / 365)
    check(
        "[가로] 자정 이자 반영: MMF 100만 +₩88 · 채권형 500만 +₩740 (미실현 · 현금 변동 없음) · '투자 일일 정산' 로그",
        mmf_acc == 88 and bond_acc == 740
        and ac["deposits"][0]["accrued"] == 88 and ac["deposits"][1]["accrued"] == 740
        and ac["totalWithdrawn"] == 0 and ac["totalInvestmentIncome"] == 0
        and any("투자 일일 정산" in e["message"] and e["message"].endswith("2일차 마감)") for e in st["eventLog"]),
        f"mmf={ac['deposits'][0]['accrued']} bond={ac['deposits'][1]['accrued']}",
    )
    val2 = expected_valuation(st)
    check(
        "[가로] 스냅샷 기업가치 = 순자산 + 당일 순이익×10 + 신뢰도 보너스 (Python 독립 계산과 1% 이내 일치)",
        snap is not None and abs(snap["enterpriseValue"] - val2["enterprise_value"]) <= abs(val2["enterprise_value"]) * 0.01,
        f"snapEV={snap['enterpriseValue'] if snap else None} expectedNow={val2['enterprise_value']}",
    )

    # 인덱스 펀드 가입 (3일차)
    open_finance(page)
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    modal_scroll(page, target_sel='[data-testid="invest-stock-index-1000000"]', offset=140)
    tap_sel(page, '[data-testid="invest-stock-index-1000000"]')
    wait_toast_gone(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] 산업 인덱스 펀드 ₩100만 가입: dep-3(만기 null) · 현금 −₩1,000,000 · 누적 가입 ₩7,000,000 · 현금 불변식",
        len(ac["deposits"]) == 3 and ac["deposits"][2]["id"] == "dep-3" and ac["deposits"][2]["product"] == "stock-index"
        and ac["deposits"][2]["maturityDay"] is None and ac["totalInvested"] == 7000000 and st["cash"] == cash_after_mid - 1000000
        and cash_invariant(st),
        f"cash={st['cash']} dep3={ac['deposits'][2] if len(ac['deposits']) > 2 else None}",
    )

    # MMF 해지 (원금 + 이자 ₩88)
    modal_scroll(page, target_sel='[data-testid="withdraw-dep-1"]', offset=160)
    tap_sel(page, '[data-testid="withdraw-dep-1"]')
    wait_toast_gone(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] MMF 해지: 원금 ₩1,000,000 + 이자 ₩88 = +₩1,000,088 입금 · 누적 해지 ₩1,000,088 · 실현손익 +₩88 · dep-1 제거 · 현금 불변식",
        len(ac["deposits"]) == 2 and not any(x["id"] == "dep-1" for x in ac["deposits"])
        and st["cash"] == cash_after_mid - 1000000 + 1000088 and ac["totalWithdrawn"] == 1000088 and ac["totalInvestmentIncome"] == 88
        and page.locator('[data-testid="deposit-row-dep-1"]').count() == 0 and cash_invariant(st)
        and any("투자 상품 해지" in e["message"] and e.get("amount") == 1000088 for e in st["eventLog"]),
        f"cash={st['cash']} withdrawn={ac['totalWithdrawn']} income={ac['totalInvestmentIncome']}",
    )
    # 채권형 중도 해지 (원금만 ₩5,000,000 · 이자 ₩740 미지급)
    modal_scroll(page, target_sel='[data-testid="withdraw-dep-2"]', offset=160)
    tap_sel(page, '[data-testid="withdraw-dep-2"]')
    wait_toast_gone(page)
    st = state(page)
    ac = st["accounting"]
    check(
        "[가로] 채권형 중도 해지(만기 9일차 전): 원금 ₩5,000,000만 입금 · 이자 ₩740 미지급(실현손익 +₩88 유지) · dep-2 제거",
        len(ac["deposits"]) == 1 and ac["deposits"][0]["id"] == "dep-3"
        and st["cash"] == cash_after_mid - 1000000 + 1000088 + 5000000 and ac["totalWithdrawn"] == 6000088 and ac["totalInvestmentIncome"] == 88
        and cash_invariant(st) and any("중도 해지" in e["message"] for e in st["eventLog"]),
        f"cash={st['cash']} withdrawn={ac['totalWithdrawn']} income={ac['totalInvestmentIncome']}",
    )
    check(
        "[가로] 잔여 보유 상품 1건(dep-3 인덱스 펀드) · 투자 요약: 평가액 ₩1,000,000 · 누적 실현 +₩88 · 보유 1/12건 · 평가손익 0",
        text_of(page, '[data-testid="invest-total-value"]').strip() == "₩1,000,000"
        and text_of(page, '[data-testid="invest-realized-income"]').strip() == "+₩88"
        and text_of(page, '[data-testid="invest-deposit-count"]').strip() == "1 / 12건"
        and page.locator('[data-testid="deposit-row-dep-3"]').count() == 1
        and "산업 인덱스 펀드" in text_of(page, '[data-testid="deposit-row-dep-3"]'),
    )
    modal_scroll(page, top=True)
    modal_scroll(page, target_sel='[data-testid="balance-sheet"]', offset=10)
    shot(page, "mobile-landscape-finance-invest.png")

    # 요약 탭 — SVG 추이 그래프 · 비율
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="finance-tab-summary"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-summary"]', timeout=8000)
    page.wait_for_timeout(250)
    val3 = expected_valuation(st)
    chart = page.locator('[data-testid="finance-daily-chart"]')
    svg_paths = page.locator('[data-testid="finance-daily-chart"] svg path').count()
    check(
        "[가로] 요약 탭 SVG 추이 그래프: data-days=1 · 매출/비용/순이익 선 3개 · 최신 2일차 요약 · 기록 1일 / 최대 30일",
        chart.count() == 1 and chart.get_attribute("data-days") == "1" and chart.get_attribute("data-last-day") == "2"
        and svg_paths >= 4
        and page.locator('[data-testid="finance-chart-revenue"]').count() == 1
        and page.locator('[data-testid="finance-chart-expenses"]').count() == 1
        and page.locator('[data-testid="finance-chart-profit"]').count() == 1
        and "2일차 · 매출" in text_of(page, '[data-testid="finance-daily-latest"]')
        and fmt_won(snap["netProfit"]).lstrip("-") in text_of(page, '[data-testid="finance-daily-latest"]')
        and "최근 1일 / 최대 30일" in text_of(page, '[data-testid="finance-daily-count"]')
        and page.locator('[data-testid="finance-daily-empty"]').count() == 0,
        f"days={chart.get_attribute('data-days') if chart.count() else None} latest={text_of(page, '[data-testid="finance-daily-latest"]')[:70]}",
    )
    check(
        "[가로] 요약 탭 비율·기업가치 갱신: 순이익률 · 부채비율 · 순자산 · 기업가치 일치 · 투자 상품 평가액 ₩1,000,000 · 현금 불변식",
        text_of(page, '[data-testid="finance-net-margin"]').strip() == pct_str(val3["net_margin_pct"])
        and text_of(page, '[data-testid="finance-debt-ratio"]').strip() == pct_str(val3["debt_ratio_pct"])
        and text_of(page, '[data-testid="finance-equity"]').strip() == fmt_won(val3["equity"])
        and text_of(page, '[data-testid="finance-enterprise-value"]').strip() == fmt_won(val3["enterprise_value"])
        and text_of(page, '[data-testid="finance-investment-value"]').strip() == "₩1,000,000"
        and "현금 불변식 일치" in text_of(page, '[data-testid="cash-flow-balanced"]')
        and "투자 상품 가입" in text_of(page, '[data-testid="finance-tab-panel-summary"]'),
        f"EV={text_of(page, '[data-testid="finance-enterprise-value"]').strip()} margin={text_of(page, '[data-testid="finance-net-margin"]').strip()} expMargin={pct_str(val3['net_margin_pct'])}",
    )
    modal_scroll(page, top=True)
    modal_scroll(page, target_sel='[data-testid="finance-daily-chart"]', offset=42)
    shot(page, "mobile-landscape-finance-chart.png")
    close_modal(page)

    # 저장 → 새로고침 유지
    saved = page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    check("[가로] 저장(flushSave) 성공", bool(saved and saved.get("saved")), str(saved and saved.get("status")))
    pre_reload = state(page)
    page.reload(wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st_r = state(page)
    ac_r = st_r["accounting"]
    check(
        "[가로] 새로고침 복원: 일별 스냅샷 1건 · 보유 상품 dep-3 · 누적 가입 ₩7,000,000 · 해지 ₩6,000,088 · 실현손익 ₩88 · 현금·현금 불변식 유지",
        len(ac_r["dailySnapshots"]) == 1 and ac_r["dailySnapshots"][0] == pre_reload["accounting"]["dailySnapshots"][0]
        and len(ac_r["deposits"]) == 1 and ac_r["deposits"][0]["id"] == "dep-3"
        and ac_r["totalInvested"] == 7000000 and ac_r["totalWithdrawn"] == 6000088 and ac_r["totalInvestmentIncome"] == 88
        and st_r["cash"] == pre_reload["cash"] and st_r["day"] == 3 and st_r["speed"] == 0 and cash_invariant(st_r),
        f"cash={st_r['cash']} deposits={[x['id'] for x in ac_r['deposits']]} inv={ac_r['totalInvested']} wd={ac_r['totalWithdrawn']}",
    )
    open_finance(page)
    check(
        "[가로] 새로고침 후 재무 모달(요약 기본 탭): 추이 그래프 data-days=1 · 최신 2일차 · 기업가치 표시",
        page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1
        and page.locator('[data-testid="finance-daily-chart"]').get_attribute("data-days") == "1"
        and "2일차 · 매출" in text_of(page, '[data-testid="finance-daily-latest"]')
        and text_of(page, '[data-testid="finance-enterprise-value"]').strip() == fmt_won(expected_valuation(st_r)["enterprise_value"]),
    )
    tap_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[가로] 새로고침 후 투자·자산 탭: 보유 1건(dep-3 인덱스 펀드) · 투자 평가액 ₩1,000,000 · 누적 실현 +₩88",
        page.locator('[data-testid="deposit-row-dep-3"]').count() == 1
        and text_of(page, '[data-testid="invest-total-value"]').strip() == "₩1,000,000"
        and text_of(page, '[data-testid="invest-realized-income"]').strip() == "+₩88",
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
    ac = st["accounting"]
    check(
        "[복원] Phase 12 상태 유지: 스냅샷 1건(2일차) · dep-3 · 누적 가입 ₩7,000,000 · 해지 ₩6,000,088 · 실현 +₩88 · 현금 불변식",
        len(ac["dailySnapshots"]) == 1 and ac["dailySnapshots"][0]["day"] == 2
        and len(ac["deposits"]) == 1 and ac["deposits"][0]["id"] == "dep-3"
        and ac["totalInvested"] == 7000000 and ac["totalWithdrawn"] == 6000088 and ac["totalInvestmentIncome"] == 88
        and st["day"] == 3 and cash_invariant(st),
        f"cash={st['cash']} inv={ac['totalInvested']} wd={ac['totalWithdrawn']}",
    )
    open_finance(page)
    check(
        "[복원] 재무 요약 탭: SVG 추이 그래프(data-days=1) · 기업가치 = 독립 계산 일치 · 현금 불변식 일치",
        page.locator('[data-testid="finance-daily-chart"]').get_attribute("data-days") == "1"
        and text_of(page, '[data-testid="finance-enterprise-value"]').strip() == fmt_won(expected_valuation(st)["enterprise_value"])
        and "현금 불변식 일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
    )
    tap_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[복원] 투자·자산 탭: 대차대조표 · 보유 dep-3 · 투자 평가액 ₩1,000,000 · 버튼 44px",
        page.locator('[data-testid="balance-sheet"]').count() == 1
        and page.locator('[data-testid="deposit-row-dep-3"]').count() == 1
        and text_of(page, '[data-testid="invest-total-value"]').strip() == "₩1,000,000"
        and (box_of(page, '[data-testid="invest-mmf-1000000"]') or {"height": 0})["height"] >= 43.5
        and (box_of(page, '[data-testid="withdraw-dep-3"]') or {"height": 0})["height"] >= 43.5,
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (totalInvested 음수 / 원금 ₩200만 / 스냅샷 netProfit 불일치 / 채권 만기일 오류) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    DEFAULT_ACCOUNTING = {
        "dailySnapshots": [],
        "deposits": [],
        "totalInvested": 0,
        "totalWithdrawn": 0,
        "totalInvestmentIncome": 0,
        "lastCloseRevenue": 0,
        "lastCloseExpenses": 10400000,
    }

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V011)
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
            and s["accounting"]["dailySnapshots"] == [] and s["accounting"]["deposits"] == []
            and s["accounting"]["totalInvested"] == 0 and s["logistics"]["warehouseLevel"] == 1
            and s["research"]["rp"] == 20 and s["inventory"]["rawMaterial"] == 120
        )

    ctx_a, page_a, sa = fresh_after_tamper(
        "T1",
        lambda s: s.__setitem__("accounting", {**DEFAULT_ACCOUNTING, "totalInvested": -1}),
    )
    check(
        "[변조] accounting.totalInvested = −1 → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · 기본 회계)",
        is_new_game(sa),
        f"day={sa['day']} cash={sa['cash']} inv={sa['accounting']['totalInvested']}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] totalInvested: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    bad_deposit = {
        "id": "dep-1", "product": "mmf", "principal": 2000000, "openedDay": 1, "openedTick": 0, "maturityDay": None, "accrued": 0,
    }
    ctx_b, page_b, sb = fresh_after_tamper(
        "T2",
        lambda s: s.__setitem__(
            "accounting",
            {**DEFAULT_ACCOUNTING, "deposits": [bad_deposit], "totalInvested": 2000000},
        ),
    )
    check("[변조] 보유 상품 principal ₩2,000,000 (가입 단위 ₩100만/₩500만 아님) → 세이브 거부 · 새 게임", is_new_game(sb), f"cash={sb['cash']} deposits={len(sb['accounting']['deposits'])}")
    t2_errs = [e for e in report["console_errors"] if e.startswith("[T2]")]
    t2_perrs = [e for e in report["page_errors"] if e.startswith("[T2]")]
    check("[변조] 원금 단위: pageerror 0 · console.error 0", len(t2_errs) == 0 and len(t2_perrs) == 0, f"console={len(t2_errs)} page={len(t2_perrs)}")
    ctx_b.close()

    bad_snap = {
        "day": 1, "revenue": 100000, "expenses": 50000, "netProfit": 60000, "cash": 39600000, "loanBalance": 0, "enterpriseValue": 70000000,
    }
    ctx_c, page_c, sc = fresh_after_tamper(
        "T3",
        lambda s: s.__setitem__("accounting", {**DEFAULT_ACCOUNTING, "dailySnapshots": [bad_snap]}),
    )
    check("[변조] 일별 스냅샷 netProfit 60,000 ≠ 매출 100,000 − 비용 50,000 → 세이브 거부 · 새 게임", is_new_game(sc), f"snaps={len(sc['accounting']['dailySnapshots'])} cash={sc['cash']}")
    t3_errs = [e for e in report["console_errors"] if e.startswith("[T3]")]
    t3_perrs = [e for e in report["page_errors"] if e.startswith("[T3]")]
    check("[변조] 스냅샷 순이익 불일치: pageerror 0 · console.error 0", len(t3_errs) == 0 and len(t3_perrs) == 0, f"console={len(t3_errs)} page={len(t3_perrs)}")
    ctx_c.close()

    bad_bond = {
        "id": "dep-1", "product": "bond", "principal": 1000000, "openedDay": 1, "openedTick": 0, "maturityDay": 7, "accrued": 0,
    }
    ctx_d, page_d, sd = fresh_after_tamper(
        "T4",
        lambda s: s.__setitem__(
            "accounting",
            {**DEFAULT_ACCOUNTING, "deposits": [bad_bond], "totalInvested": 1000000},
        ),
    )
    check("[변조] 채권형 maturityDay 7 (가입일 1 + 7 = 8 아님) → 세이브 거부 · 새 게임", is_new_game(sd), f"cash={sd['cash']} deposits={len(sd['accounting']['deposits'])}")
    t4_errs = [e for e in report["console_errors"] if e.startswith("[T4]")]
    t4_perrs = [e for e in report["page_errors"] if e.startswith("[T4]")]
    check("[변조] 채권 만기일: pageerror 0 · console.error 0", len(t4_errs) == 0 and len(t4_perrs) == 0, f"console={len(t4_errs)} page={len(t4_perrs)}")
    ctx_d.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V011)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check(
        "[세로] 레이아웃 = portrait · 가로 오버플로 없음",
        u["layout"] == "portrait" and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0,
    )
    open_finance(page)
    tab_boxes = [
        box_of(page, '[data-testid="finance-tab-summary"]'),
        box_of(page, '[data-testid="finance-tab-loan"]'),
        box_of(page, '[data-testid="finance-tab-market"]'),
        box_of(page, '[data-testid="finance-tab-invest"]'),
    ]
    check(
        "[세로] 재무 모달: 4탭 모두 44px 이상 · 요약 탭 표시 · 가로 오버플로 없음",
        all(b is not None and b["height"] >= 43.5 for b in tab_boxes)
        and page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1
        and page.evaluate("() => { const m = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); return m ? m.scrollWidth - m.clientWidth : 99; }") <= 1,
        "tabH=" + "/".join(str(round(b["height"], 1)) if b else "None" for b in tab_boxes),
    )
    tap_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[세로] 투자·자산 탭: 대차대조표 · 투자 상품 3종 · 가입/해지 버튼 44px · 가로 오버플로 없음",
        page.locator('[data-testid="balance-sheet"]').count() == 1
        and all(page.locator(f'[data-testid="invest-product-{p}"]').count() == 1 for p in ("mmf", "bond", "stock-index"))
        and (box_of(page, '[data-testid="invest-mmf-1000000"]') or {"height": 0})["height"] >= 43.5
        and (box_of(page, '[data-testid="invest-bond-5000000"]') or {"height": 0})["height"] >= 43.5
        and page.evaluate("() => { const m = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); return m ? m.scrollWidth - m.clientWidth : 99; }") <= 1,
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
    ac = st["accounting"]
    check(
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원 상태(스냅샷 1건 · dep-3 · 누적 가입 ₩7,000,000)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and len(ac["dailySnapshots"]) == 1 and len(ac["deposits"]) == 1 and ac["totalInvested"] == 7000000,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: 'Phase 1~12 구현 · v0.12.0' · '재무' 버튼 4탭 반영",
        "Phase 1~12 구현 · v0.12.0" in bb_text and "P12" not in bb_text and text_of(page, '[data-testid="bottom-finance"]').strip().startswith("재무"),
        bb_text.replace("\n", " ")[-90:],
    )
    click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-content"]', timeout=10000)
    page.wait_for_timeout(300)
    db = box_of(page, '[data-testid="modal"]')
    val = expected_valuation(st)
    check(
        "[PC] 재무 모달 4탭(요약·대출·시장·투자) · 폭 760 · 요약 탭 SVG 추이 그래프 + 재무 비율 카드",
        db is not None and abs(db["width"] - 760) <= 4
        and all(page.locator(f'[data-testid="finance-tab-{t}"]').count() == 1 for t in ("summary", "loan", "market", "invest"))
        and page.locator('[data-testid="finance-daily-chart"]').get_attribute("data-days") == "1"
        and text_of(page, '[data-testid="finance-enterprise-value"]').strip() == fmt_won(val["enterprise_value"])
        and text_of(page, '[data-testid="finance-net-margin"]').strip() == pct_str(val["net_margin_pct"])
        and text_of(page, '[data-testid="finance-debt-ratio"]').strip() == pct_str(val["debt_ratio_pct"])
        and "현금 불변식 일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
        f"w={db['width']:.0f} EV={text_of(page, '[data-testid="finance-enterprise-value"]').strip()}" if db else "none",
    )
    modal_scroll(page, top=True)
    shot(page, "desktop-phase12.png")

    # 대출·신용 / 시장·경기 탭 회귀
    click_sel(page, '[data-testid="finance-tab-loan"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-loan"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[PC] 대출·신용 탭 회귀: 기업 신용도 70.x / 100 · 대출 잔액 ₩0 · 대출 상품 3종",
        text_of(page, '[data-testid="loan-credit"]').strip().startswith("70.") and "/ 100" in text_of(page, '[data-testid="loan-credit"]')
        and text_of(page, '[data-testid="loan-balance"]').strip() == "₩0"
        and page.locator('[data-testid^="loan-offer-row-"]').count() == 3,
    )
    click_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[PC] 시장·경기 탭 회귀: 경기 사이클 · 원자재 시세 · 품질 등급 · 제품별 마진 표시",
        page.locator('[data-testid="finance-tab-panel-market"]').count() == 1
        and page.locator('[data-testid="market-cycle"]').count() == 1
        and page.locator('[data-testid="market-material-price"]').count() == 1
        and page.locator('[data-testid="market-quality-grade"]').count() == 1,
    )

    # 투자·자산 탭 (PC)
    click_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(200)
    check(
        "[PC] 투자·자산 탭: 대차대조표 수치 일치(자산·자본·EV) · 상품 3종 · 보유 dep-3 · 버튼 44px",
        text_of(page, '[data-testid="balance-total-assets"]').strip() == fmt_won(val["total_assets"])
        and text_of(page, '[data-testid="balance-equity"]').strip() == fmt_won(val["equity"])
        and text_of(page, '[data-testid="balance-enterprise-value"]').strip() == fmt_won(val["enterprise_value"])
        and all(page.locator(f'[data-testid="invest-product-{p}"]').count() == 1 for p in ("mmf", "bond", "stock-index"))
        and page.locator('[data-testid="deposit-row-dep-3"]').count() == 1
        and (box_of(page, '[data-testid="invest-stock-index-5000000"]') or {"height": 0})["height"] >= 43.5,
    )
    close_modal(page, tap=False)

    # 통계 모달: stats-phase12
    click_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase12"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 통계 stats-phase12: 기업가치 · 순자산 · 부채비율·순이익률 · 투자 상품 평가액 ₩1,000,000",
        text_of(page, '[data-testid="stats-enterprise-value"]').strip() == fmt_won(val["enterprise_value"])
        and text_of(page, '[data-testid="stats-equity"]').strip() == fmt_won(val["equity"])
        and text_of(page, '[data-testid="stats-debt-ratio"]').strip() == f"{pct_str(val['debt_ratio_pct'])} · {pct_str(val['net_margin_pct'])}"
        and text_of(page, '[data-testid="stats-investment-value"]').strip() == "₩1,000,000",
        f"EV={text_of(page, '[data-testid="stats-enterprise-value"]').strip()} eq={text_of(page, '[data-testid="stats-equity"]').strip()} ratio={text_of(page, '[data-testid="stats-debt-ratio"]').strip()}",
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # AI 보고: '재무 · 기업가치' 스탯
    click_sel(page, '[data-testid="bottom-ai"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(400)
    ai_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] AI 보고: '재무 · 기업가치' 스탯 카드에 기업가치·순자산·부채비율 표시",
        "재무 · 기업가치" in ai_txt and fmt_won(val["enterprise_value"]) in ai_txt and "순자산" in ai_txt and "부채비율" in ai_txt,
        ai_txt.replace("\n", " ")[:120],
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # 기업 관리: 로드맵 Phase 12 완료
    click_sel(page, '[data-testid="bottom-company"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    company_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 기업 관리: 로드맵 'Phase 1~12 구현 완료' · '재무 · 회계 · 투자' 완료(예정 아님) · 기업 현황 유지",
        "Phase 1~12 구현 완료" in company_txt and "재무 · 회계 · 투자" in company_txt and "재무 · 회계 · 투자\n예정" not in company_txt
        and "Phase 1~12 완료" in company_txt and "한빛정밀" in company_txt,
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
        log("프로덕션 서버 시작 (next start -p %d · Phase 12 오프라인 모드)…" % PORT)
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
        log("모든 Phase 12 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
