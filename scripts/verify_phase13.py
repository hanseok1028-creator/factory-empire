#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 13 (시장 · 경쟁기업 · 돌발 이벤트: 경쟁사 3곳 · 점유율 100% · 돌발 이벤트 6종 · 위기 대응) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.12.0 세이브 마이그레이션 (market 기본값 보강: 경쟁사 3곳 · 점유율 합계 100.0 · activeEvent null · eventHistory [] · totalSubsidy 0)
     - 재무 → 시장·경기 탭: 경쟁기업 3곳(대성정밀·서진테크·미래산업) + 한빛정밀 랭킹 · 가로 바 · 점유율 합계 100.0%
       · 스크린샷 mobile-landscape-market-competitors.png
     - 10x 배속 → 3일차 자정 돌발 이벤트 '원자재 공급난'(위기 · 3~3일차) 결정적 발생
     - HUD 경고 칩 market-event-alert → 탭하면 재무 모달 시장·경기 탭 열림
     - 돌발 이벤트 배너(위기 · 효과 · 기간) + 대응 버튼 3종(44px: 원자재 비축 할인 구매 · 긴급 절감 모드 · 대응 보류)
       · 스크린샷 mobile-landscape-market-event.png
     - '원자재 비축 할인 구매' 실행 → 재고 +100 · 원자재비/현금 −₩462,000 · 이력 response 갱신 · 로그 · 현금 불변식
     - 저장 → 새로고침 복원 · 새 브라우저 프로세스 복원
     - 통계 stats-phase13 (점유율·순위 · 1위 기업 · 돌발 이벤트 · 누적 보조금)
  2) 변조 세이브 거부 (점유율 합계 불일치 / 경쟁사 share 음수 / 알 수 없는 이벤트 id / 이력 name 불일치 / 보조금 배수 아님) → 새 게임
  3) 모바일 세로 390×844 회귀: 활성 위기 이벤트 배너 + 대응 버튼 44px · 경쟁사 랭킹 · 가로 오버플로 없음
  4) PC 1280×800 회귀: 하단 바 'Phase 1~13 구현 · v0.13.0' · 시장·경기 탭(경쟁사 랭킹·배너·이력) · 스크린샷 desktop-phase13.png
     · 통계 stats-phase13 · 기업 관리 로드맵 Phase 13 완료 · AI 보고 '경기 · 원자재 시세' 점유율 + 위기 이벤트 경고
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v13-market/ 저장

실행: python3 scripts/verify_phase13.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v13-market"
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

V012 = json.loads((ROOT / "scripts" / "fixtures" / "v0.12.0-state.json").read_text(encoding="utf-8"))
DEFAULT_MARKET_KEYS = ["competitors", "playerShare", "activeEvent", "eventHistory", "totalSubsidy", "nextEventSeq", "lastEventDay"]
COMPETITOR_KEYS = ["id", "name", "style", "share", "priceIndex", "qualityScore", "growthDelta"]
COMPETITOR_NAMES = ["대성정밀", "서진테크", "미래산업"]
COMPETITOR_STYLES = ["price", "premium", "tech"]
# v0.12.0 픽스처(2일차 · ₩39,600,000)의 마이그레이션 결과 — 검증 기준값
MIG_PLAYER_SHARE = 25.5
MIG_COMP_SHARES = {"daesung": 25.9, "seojin": 24.8, "mirae": 23.8}
MIG_PRICE = {"daesung": 90.8, "seojin": 120.8, "mirae": 106.8}
MIG_QUALITY = {"daesung": 65.1, "seojin": 89.1, "mirae": 79.1}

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
    print(f"[verify13] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify13] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                clients: s.clients.map(c => ({ id: c.id, trust: c.trust, completedContracts: c.completedContracts })),
                accounting: {
                    dailySnapshots: s.accounting.dailySnapshots.map(d => ({ ...d })),
                    deposits: s.accounting.deposits.map(d => ({ ...d })),
                    totalInvested: s.accounting.totalInvested,
                    totalWithdrawn: s.accounting.totalWithdrawn,
                    totalInvestmentIncome: s.accounting.totalInvestmentIncome,
                    lastCloseRevenue: s.accounting.lastCloseRevenue,
                    lastCloseExpenses: s.accounting.lastCloseExpenses,
                },
                market: {
                    competitors: s.market.competitors.map(c => ({ ...c })),
                    playerShare: s.market.playerShare,
                    activeEvent: s.market.activeEvent ? { ...s.market.activeEvent } : null,
                    eventHistory: s.market.eventHistory.map(e => ({ ...e })),
                    totalSubsidy: s.market.totalSubsidy,
                    nextEventSeq: s.market.nextEventSeq,
                    lastEventDay: s.market.lastEventDay,
                },
                eventLog: s.eventLog.slice(0, 24).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v13-market/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage", with_market: dict | None = None) -> dict:
    s = copy.deepcopy(fixture)
    s["clock"]["speed"] = speed
    s["settings"]["cameraMode"] = camera
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
    # v0.12.0 세이브 형태 유지 (market 없음 → 마이그레이션 경로 검증). with_market 이 있으면 그 market 을 주입.
    s.pop("market", None)
    if with_market is not None:
        s["market"] = copy.deepcopy(with_market)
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


def attr_of(page, selector: str, name: str) -> str:
    loc = page.locator(selector)
    if loc.count() == 0:
        return ""
    return loc.first.get_attribute(name) or ""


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


def jsround(x: float) -> int:
    return int(math.floor(x + 0.5)) if x >= 0 else -int(math.floor(-x + 0.5))


def fmt_won(n: int) -> str:
    n = jsround(n)
    sign = "-" if n < 0 else ""
    return f"{sign}₩{abs(n):,}"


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


def share_units(mk: dict) -> int:
    return jsround(mk["playerShare"] * 10) + sum(jsround(c["share"] * 10) for c in mk["competitors"])


def open_finance(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="bottom-finance"]')
    else:
        click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-content"]', timeout=10000)
    page.wait_for_timeout(250)


def open_finance_market(page, *, tap: bool = True) -> None:
    open_finance(page, tap=tap)
    if tap:
        tap_sel(page, '[data-testid="finance-tab-market"]')
    else:
        click_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)


def close_modal(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="modal-close"]')
    else:
        click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    page.wait_for_timeout(150)


def modal_no_hscroll(page) -> bool:
    return page.evaluate("() => { const m = document.querySelector('[data-testid=\"modal\"] .scroll-thin'); return m ? m.scrollWidth - m.clientWidth : 99; }") <= 1


def build_market(active: dict | None = None, history: list | None = None, total_subsidy: int = 0, next_seq: int | None = None, last_day: int | None = None) -> dict:
    """v0.12.0 픽스처(2일차)에 맞는 유효한 market 객체 (변조/세로 테스트용)."""
    hist = history or []
    nseq = next_seq if next_seq is not None else (len(hist) + 1)
    lday = last_day if last_day is not None else (hist[0]["endDay"] if hist else 0)
    return {
        "competitors": [
            {"id": "daesung", "name": "대성정밀", "style": "price", "share": MIG_COMP_SHARES["daesung"], "priceIndex": MIG_PRICE["daesung"], "qualityScore": MIG_QUALITY["daesung"], "growthDelta": 0},
            {"id": "seojin", "name": "서진테크", "style": "premium", "share": MIG_COMP_SHARES["seojin"], "priceIndex": MIG_PRICE["seojin"], "qualityScore": MIG_QUALITY["seojin"], "growthDelta": 0},
            {"id": "mirae", "name": "미래산업", "style": "tech", "share": MIG_COMP_SHARES["mirae"], "priceIndex": MIG_PRICE["mirae"], "qualityScore": MIG_QUALITY["mirae"], "growthDelta": 0},
        ],
        "playerShare": MIG_PLAYER_SHARE,
        "activeEvent": active,
        "eventHistory": hist,
        "totalSubsidy": total_subsidy,
        "nextEventSeq": nseq,
        "lastEventDay": lday,
    }


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 13 시장·경쟁·돌발 이벤트 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    # v0.12.0 세이브 (2일차 23:45 · market 없음) → 마이그레이션 후 15게임분 뒤 3일차 자정 돌발 이벤트
    ctx.add_init_script(seed_init_script(make_seed(V012)))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    mk = st["market"]
    check(
        "[가로] 레이아웃 = landscape · v0.13.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.13.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.12.0 세이브 마이그레이션: market 기본값 보강 — 경쟁사 3곳(대성정밀·서진테크·미래산업) · 점유율 합계 100.0 · activeEvent null · 이력 [] · 보조금 0",
        list(mk.keys()) == DEFAULT_MARKET_KEYS
        and [c["id"] for c in mk["competitors"]] == ["daesung", "seojin", "mirae"]
        and [c["name"] for c in mk["competitors"]] == COMPETITOR_NAMES
        and [c["style"] for c in mk["competitors"]] == COMPETITOR_STYLES
        and all(list(c.keys()) == COMPETITOR_KEYS for c in mk["competitors"])
        and mk["playerShare"] == MIG_PLAYER_SHARE
        and [c["share"] for c in mk["competitors"]] == [MIG_COMP_SHARES["daesung"], MIG_COMP_SHARES["seojin"], MIG_COMP_SHARES["mirae"]]
        and share_units(mk) == 1000
        and all(c["growthDelta"] == 0 for c in mk["competitors"])
        and mk["activeEvent"] is None and mk["eventHistory"] == [] and mk["totalSubsidy"] == 0 and mk["nextEventSeq"] == 1 and mk["lastEventDay"] == 0,
        f"keys={list(mk.keys())} player={mk['playerShare']} comps={[c['share'] for c in mk['competitors']]}",
    )
    check(
        "[가로] v0.12.0 세이브의 기존 상태 보존: 2일차 23:45 · 자금 ₩39,600,000 · accounting 그대로(스냅샷 0 · 상품 0 · lastCloseExpenses 10,400,000) · 현금 불변식",
        st["day"] == 2 and st["tickOfDay"] == 5700 and st["cash"] == 39600000
        and st["accounting"]["dailySnapshots"] == [] and st["accounting"]["deposits"] == []
        and st["accounting"]["totalInvested"] == 0 and st["accounting"]["lastCloseExpenses"] == 10400000
        and st["inventory"]["rawMaterial"] == 100 and st["inventory"]["cutParts"] == 20 and st["inventory"]["finishedGoods"] == 8
        and st["economy"]["qualityGrade"] == "A" and cash_invariant(st) and st["market"]["activeEvent"] is None,
        f"cash={st['cash']} day={st['day']} tick={st['tickOfDay']}",
    )

    # 재무 → 시장·경기 탭
    open_finance(page)
    tab_boxes = [box_of(page, f'[data-testid="finance-tab-{t}"]') for t in ("summary", "loan", "market", "invest")]
    check(
        "[가로] 재무 모달 4탭(요약 · 대출·신용 · 시장·경기 · 투자·자산) · 모든 탭 44px 이상",
        all(b is not None and b["height"] >= 43.5 for b in tab_boxes)
        and "시장·경기" in text_of(page, '[data-testid="modal"]')
        and page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1,
        "tabH=" + "/".join(str(round(b["height"], 1)) if b else "None" for b in tab_boxes),
    )
    modal_scroll(page, top=True)
    tap_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)

    # 초기(이벤트 없음): 배너 대신 안내 · 이력 없음 · 점유율 0개 아님
    check(
        "[가로] 시장·경기 탭 초기: '돌발 이벤트 없음' 안내 · 이력 빈 안내 · 이벤트 배너 없음",
        page.locator('[data-testid="market-event-none"]').count() == 1
        and page.locator('[data-testid="market-event-banner"]').count() == 0
        and page.locator('[data-testid="market-event-history-empty"]').count() == 1
        and "돌발 이벤트가 없습니다" in text_of(page, '[data-testid="market-event-none"]'),
    )

    # 경쟁사 3곳 + 한빛정밀 랭킹 · 점유율 100.0%
    rows = {}
    for rid in ("hanbit", "daesung", "seojin", "mirae"):
        rows[rid] = {
            "exists": page.locator(f'[data-testid="market-rank-{rid}"]').count() == 1,
            "rank": attr_of(page, f'[data-testid="market-rank-{rid}"]', "data-rank"),
            "share": attr_of(page, f'[data-testid="market-rank-{rid}"]', "data-share"),
            "share_text": text_of(page, f'[data-testid="market-share-{rid}"]').strip(),
            "text": text_of(page, f'[data-testid="market-rank-{rid}"]'),
        }
    st = state(page)
    mk = st["market"]
    expected_shares = {"hanbit": mk["playerShare"], **{c["id"]: c["share"] for c in mk["competitors"]}}
    bars = page.evaluate(
        """() => [...document.querySelectorAll('[data-testid^="market-rank-"]')].map(r => {
            const bar = r.querySelector('div.rounded-full > div');
            return { id: r.getAttribute('data-testid'), width: bar ? bar.style.width : null };
        })"""
    )
    ranks = sorted(int(rows[r]["rank"]) for r in rows if rows[r]["rank"])
    check(
        "[가로] 경쟁사 랭킹 행: 4행 모두 존재(1~4위) · 기업명과 스타일 라벨(가격 공세형 · 고품질 프리미엄형 · 기술 혁신형) · 내 기업 표시",
        all(rows[r]["exists"] for r in rows)
        and ranks == [1, 2, 3, 4]
        and "한빛정밀" in rows["hanbit"]["text"] and "내 기업" in rows["hanbit"]["text"]
        and "대성정밀" in rows["daesung"]["text"] and "가격 공세형" in rows["daesung"]["text"]
        and "서진테크" in rows["seojin"]["text"] and "고품질 프리미엄형" in rows["seojin"]["text"]
        and "미래산업" in rows["mirae"]["text"] and "기술 혁신형" in rows["mirae"]["text"]
        and "가격 지수" in rows["daesung"]["text"] and "품질 점수" in rows["seojin"]["text"] and "전일" in rows["mirae"]["text"],
    )
    check(
        "[가로] 점유율 값·정렬·가로 바: 행별 표시 % = 상태값(한빛정밀 25.5% · 대성정밀 25.9% · 서진테크 24.8% · 미래산업 23.8%) · 합계 100.0% · 4개 바 너비 = 점유율",
        all(rows[r]["share_text"] == f"{expected_shares[r]:.1f}%" for r in rows)
        and all(abs(float(rows[r]["share"]) - expected_shares[r]) < 1e-9 for r in rows)
        and rank_order_ok(rows)
        and attr_of(page, '[data-testid="market-competitors"]', "data-share-sum") == "100.0"
        and "점유율 합계 100.0%" in text_of(page, '[data-testid="market-share-sum"]')
        and len(bars) == 4
        and all(b["width"] and abs(float(b["width"].replace("%", "")) - expected_shares[b["id"].replace("market-rank-", "")]) < 0.06 for b in bars),
        f"shares={ {r: rows[r]['share_text'] for r in rows} } bars={bars}",
    )
    check(
        "[가로] 경쟁사 지표 표기: 대성정밀 가격 지수 90.8 · 서진테크 품질 점수 89.1 · 한빛정밀 점수 근거(기업가치·품질 A·완료 계약 0건·완료 기술 0개)",
        "90.8" in rows["daesung"]["text"] and "89.1" in rows["seojin"]["text"]
        and "품질 A" in rows["hanbit"]["text"] and "완료 계약 0건" in rows["hanbit"]["text"] and "완료 기술 0개" in rows["hanbit"]["text"],
    )
    modal_scroll(page, target_sel='[data-testid="market-competitors"]', offset=44)
    shot(page, "mobile-landscape-market-competitors.png")

    # 10x 배속 → 3일차 자정 돌발 이벤트 발생
    modal_scroll(page, top=True)
    close_modal(page)
    tap_sel(page, '[data-testid="speed-10"]')
    try:
        page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day >= 3", timeout=60000)
    except Exception as e:
        log(f"자정 대기 실패: {str(e)[:90]}")
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    st = state(page)
    mk = st["market"]
    ev = mk["activeEvent"]
    base_mat = st["economy"]["materialPrice"]
    eff_mat = jsround(base_mat * 1.2 / 10) * 10
    check("[가로] 10x 배속 → 3일차 자정 진입 · 배속 0 복귀", st["day"] == 3 and st["speed"] == 0, f"day={st['day']} speed={st['speed']}")
    check(
        "[가로] 3일차 자정 돌발 이벤트 결정적 발생: 원자재 공급난(위기) · 3~3일차 · seq 1 · 대응 전 · nextEventSeq 2 · lastEventDay 3",
        ev is not None and ev["id"] == "material_shortage" and ev["startDay"] == 3 and ev["endDay"] == 3 and ev["seq"] == 1 and ev["response"] is None
        and mk["nextEventSeq"] == 2 and mk["lastEventDay"] == 3 and len(mk["eventHistory"]) == 1,
        f"event={ev}",
    )
    check(
        "[가로] 이벤트 이력 evt-1 기록: 원자재 공급난 · crisis · 3~3일차 · 대응 null · 효과 '원자재 시세 ×1.20' (amount 없음)",
        mk["eventHistory"][0] == {
            "id": "evt-1", "eventId": "material_shortage", "name": "원자재 공급난", "kind": "crisis",
            "startDay": 3, "endDay": 3, "response": None, "effectSummary": "원자재 시세 ×1.20",
        },
        str(mk["eventHistory"][0]),
    )
    check(
        "[가로] 이벤트 로그(type 'market') 기록 · 현금 불변식 · 점유율 합계 100.0 · 재계산(성장률 반영)",
        any(e["type"] == "market" and "⚠ 돌발 이벤트 — 원자재 공급난" in e["message"] and "3~3일차" in e["message"] for e in st["eventLog"])
        and any(e["type"] == "market" and "돌발 이벤트 종료" not in e["message"] and "원자재 공급난" in e["message"] for e in st["eventLog"])
        and cash_invariant(st) and share_units(mk) == 1000 and mk["playerShare"] != MIG_PLAYER_SHARE,
        f"playerShare={mk['playerShare']} comps={[c['share'] for c in mk['competitors']]}",
    )

    # HUD 경고 칩 market-event-alert → 탭하면 시장·경기 탭 열기
    chip = page.locator('[data-testid="market-event-alert"]')
    chip_box = box_of(page, '[data-testid="market-event-alert"]')
    chip_text = text_of(page, '[data-testid="market-event-alert"]')
    check(
        "[가로] HUD 경고 칩 market-event-alert 표시: '돌발 원자재 공급난 · 3일차까지 · 대응 필요' · data-event-id · responded=false",
        chip.count() == 1 and chip_box is not None and chip_box["height"] >= 28
        and "원자재 공급난" in chip_text and "3일차까지" in chip_text and "대응 필요" in chip_text
        and attr_of(page, '[data-testid="market-event-alert"]', "data-event-id") == "material_shortage"
        and attr_of(page, '[data-testid="market-event-alert"]', "data-responded") == "false",
        f"chip='{chip_text.strip()}' h={chip_box['height'] if chip_box else None}",
    )
    tap_sel(page, '[data-testid="market-event-alert"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[가로] 경고 칩 탭 → 재무 모달이 곧바로 시장·경기 탭으로 열림 (finance-tab-market aria-selected=true)",
        attr_of(page, '[data-testid="finance-tab-market"]', "aria-selected") == "true"
        and page.locator('[data-testid="finance-tab-panel-market"]').count() == 1
        and page.locator('[data-testid="market-event-banner"]').count() == 1,
    )

    # 돌발 이벤트 배너
    modal_scroll(page, top=True)
    banner_text = text_of(page, '[data-testid="market-event-banner"]')
    opt_boxes = {t: box_of(page, f'[data-testid="market-response-{t}"]') for t in ("stockpile", "austerity", "hold")}
    check(
        "[가로] 돌발 이벤트 배너: 위기 이벤트 '원자재 공급난' · '원자재 시세 ×1.20' · 3~3일차 · D-1 · 설명 문구",
        page.locator('[data-testid="market-event-banner"]').count() == 1
        and attr_of(page, '[data-testid="market-event-banner"]', "data-event-id") == "material_shortage"
        and attr_of(page, '[data-testid="market-event-banner"]', "data-event-kind") == "crisis"
        and text_of(page, '[data-testid="market-event-name"]').strip() == "원자재 공급난"
        and "원자재 시세 ×1.20" in text_of(page, '[data-testid="market-event-effect"]')
        and "3~3일차 · D-1" in text_of(page, '[data-testid="market-event-period"]')
        and "위기 이벤트" in banner_text and "공급망 병목" in banner_text and "할인 비축 또는 긴급 절감" in banner_text
        and page.locator('[data-testid="market-event-no-response"]').count() == 0
        and page.locator('[data-testid="market-event-response"]').count() == 0,
    )
    check(
        "[가로] 위기 대응 버튼 3종(44px): 원자재 비축 할인 구매(₩462,000) · 긴급 절감 모드(₩150,000) · 대응 보류(비용 없음)",
        all(opt_boxes[t] is not None and opt_boxes[t]["height"] >= 43.5 for t in opt_boxes)
        and "원자재 비축 할인 구매" in text_of(page, '[data-testid="market-response-stockpile"]')
        and "₩462,000" in text_of(page, '[data-testid="market-response-stockpile"]')
        and "긴급 절감 모드" in text_of(page, '[data-testid="market-response-austerity"]')
        and "₩150,000" in text_of(page, '[data-testid="market-response-austerity"]')
        and "대응 보류" in text_of(page, '[data-testid="market-response-hold"]')
        and "비용 없음" in text_of(page, '[data-testid="market-response-hold"]')
        and "85%" in text_of(page, '[data-testid="market-response-hint-stockpile"]')
        and "×0.80" in text_of(page, '[data-testid="market-response-hint-austerity"]')
        and page.locator('[data-testid="market-event-options"]').count() == 1
        and not page.locator('[data-testid="market-response-stockpile"]').is_disabled(),
        "h=" + "/".join(str(round(opt_boxes[t]["height"], 1)) if opt_boxes[t] else "None" for t in opt_boxes),
    )
    check(
        "[가로] 배너 아래 유효 시세·수요 갱신: 원자재 시세 카드 = 오늘 유효 시세(기본 부터 이벤트 반영) · 수요 무변 · 시세 sub 에 '돌발 이벤트 반영'",
        text_of(page, '[data-testid="market-material-price"]').strip() == f"{fmt_won(eff_mat)}/개"
        and text_of(page, '[data-testid="market-demand-multiplier"]').strip() == f"×{st['economy']['demandMultiplier']:.3f}"
        and "돌발 이벤트 반영" in text_of(page, '[data-testid="finance-tab-panel-market"]')
        and f"기본 {fmt_won(base_mat)} ×1.2" in text_of(page, '[data-testid="finance-tab-panel-market"]'),
        f"eff={text_of(page, '[data-testid=\"market-material-price\"]').strip()} expected={fmt_won(eff_mat)}/개 base={base_mat}",
    )
    shot(page, "mobile-landscape-market-event.png")

    # 원자재 비축 할인 구매 실행
    pre = state(page)
    pre_mat_exp = pre["breakdown"]["material"]
    eff_unit = jsround((jsround(base_mat * 1.2 / 10) * 10) * 0.85 / 10) * 10
    stock_cost = 100 * eff_unit
    modal_scroll(page, target_sel='[data-testid="market-response-stockpile"]', offset=120)
    tap_sel(page, '[data-testid="market-response-stockpile"]')
    wait_toast_gone(page)
    st = state(page)
    mk = st["market"]
    check(
        "[가로] 대응 실행 — 원자재 비축 할인 구매: 유효 시세 ₩5,440×85%=₩4,620×100개 = ₩462,000 · 재고 100→200 · 원자재비·총비용 +₩462,000 · 현금 −₩462,000",
        eff_unit == 4620 and stock_cost == 462000
        and st["inventory"]["rawMaterial"] == pre["inventory"]["rawMaterial"] + 100
        and st["breakdown"]["material"] == pre_mat_exp + 462000
        and st["expenses"] == pre["expenses"] + 462000 and st["cash"] == pre["cash"] - 462000
        and mk["activeEvent"]["response"] == "stockpile" and mk["eventHistory"][0]["response"] == "stockpile"
        and cash_invariant(st),
        f"cash={st['cash']} raw={st['inventory']['rawMaterial']} matExp={st['breakdown']['material']}",
    )
    check(
        "[가로] 대응 로그·이력: type 'market' '위기 대응 — 원자재 비축 할인 구매' −₩462,000 · 이력 evt-1.response='stockpile'",
        st["eventLog"][0]["type"] == "market" and "위기 대응 — 원자재 비축 할인 구매" in st["eventLog"][0]["message"]
        and "₩462,000" in st["eventLog"][0]["message"] and st["eventLog"][0].get("amount") == -462000
        and mk["eventHistory"][0]["response"] == "stockpile" and mk["activeEvent"]["response"] == "stockpile",
        str(st["eventLog"][0])[:140],
    )
    # UI 갱신: 대응 완료 배지 · 버튼 사라짐 · 이력 표시 · 경고 칩 '대응 완료'
    page.wait_for_timeout(250)
    modal_scroll(page, top=True)
    hist_txt = text_of(page, '[data-testid="market-history-evt-1"]')
    check(
        "[가로] 대응 후 UI: '대응 완료 — 원자재 비축 할인 구매' 배지 · 대응 버튼 0개 · 이력 1건(원자재 공급난 · 대응 원자재 비축 할인 구매) · 이력 카운트 최신 1건",
        page.locator('[data-testid="market-event-response"]').count() == 1
        and "원자재 비축 할인 구매" in text_of(page, '[data-testid="market-event-response"]')
        and "대응 완료" in text_of(page, '[data-testid="market-event-response"]')
        and page.locator('[data-testid="market-response-stockpile"]').count() == 0
        and page.locator('[data-testid="market-response-austerity"]').count() == 0
        and page.locator('[data-testid="market-event-options"]').count() == 0
        and page.locator('[data-testid="market-history-evt-1"]').count() == 1
        and "원자재 공급난" in hist_txt and "3~3일차" in hist_txt and "원자재 시세 ×1.20" in hist_txt and "대응 원자재 비축 할인 구매" in hist_txt
        and "최신 1건 / 최대 10건" in text_of(page, '[data-testid="market-event-history-count"]')
        and attr_of(page, '[data-testid="market-event-banner"]', "data-response") == "stockpile",
        f"hist='{hist_txt[:80]}'",
    )
    close_modal(page)
    page.wait_for_timeout(200)
    chip_text2 = text_of(page, '[data-testid="market-event-alert"]')
    check(
        "[가로] 대응 후 HUD 경고 칩: data-responded=true · '대응 완료' 표시(대응 전과 문구 구분)",
        page.locator('[data-testid="market-event-alert"]').count() == 1
        and attr_of(page, '[data-testid="market-event-alert"]', "data-responded") == "true"
        and "대응 완료" in chip_text2 and "원자재 공급난" in chip_text2,
        f"chip='{chip_text2.strip()}'",
    )

    # 통계 stats-phase13
    tap_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase13"]', timeout=10000)
    page.wait_for_timeout(250)
    st = state(page)
    mk = st["market"]
    total_units = share_units(mk)
    player_units = jsround(mk["playerShare"] * 10)
    rank = 1 + sum(1 for c in mk["competitors"] if jsround(c["share"] * 10) > player_units)
    leader = max([("hanbit", mk["playerShare"], "한빛정밀")] + [(c["id"], c["share"], c["name"]) for c in mk["competitors"]], key=lambda x: x[1])
    check(
        "[가로] 통계 stats-phase13: 시장 점유율·순위 = 상태값 · 1위 기업 · 돌발 이벤트 '원자재 공급난'(대응 완료) · 누적 보조금 ₩0 · 합계 100.0%",
        total_units == 1000
        and text_of(page, '[data-testid="stats-market-share"]').strip() == f"{mk['playerShare']:.1f}% · {rank}위/4"
        and text_of(page, '[data-testid="stats-market-share"]').strip() != ""
        and text_of(page, '[data-testid="stats-market-leader"]').strip() == f"{leader[2]} {leader[1]:.1f}%"
        and text_of(page, '[data-testid="stats-market-event"]').strip() == "원자재 공급난"
        and "위기" in text_of(page, '[data-testid="stats-phase13"]') and "대응 완료" in text_of(page, '[data-testid="stats-phase13"]')
        and text_of(page, '[data-testid="stats-market-subsidy"]').strip() == "₩0"
        and "점유율 합계 100.0%" in text_of(page, '[data-testid="stats-phase13"]'),
        f"share='{text_of(page, '[data-testid=\"stats-market-share\"]').strip()}' leader='{text_of(page, '[data-testid=\"stats-market-leader\"]').strip()}' ev='{text_of(page, '[data-testid=\"stats-market-event\"]').strip()}'",
    )
    close_modal(page)

    # 저장 → 새로고침 유지
    saved = page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    check("[가로] 저장(flushSave) 성공", bool(saved and saved.get("saved")), str(saved and saved.get("status")))
    pre_reload = state(page)
    report["metrics"]["reload_cash"] = pre_reload["cash"]
    report["metrics"]["reload_raw"] = pre_reload["inventory"]["rawMaterial"]
    page.reload(wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st_r = state(page)
    mk_r = st_r["market"]
    check(
        "[가로] 새로고침 복원: 활성 이벤트(원자재 공급난 · 대응 stockpile) · 이력 1건(response stockpile) · 경쟁사 3곳·점유율 · 재고·현금·현금 불변식 유지",
        mk_r["activeEvent"] == pre_reload["market"]["activeEvent"]
        and mk_r["activeEvent"]["id"] == "material_shortage" and mk_r["activeEvent"]["response"] == "stockpile"
        and mk_r["eventHistory"] == pre_reload["market"]["eventHistory"] and mk_r["eventHistory"][0]["response"] == "stockpile"
        and mk_r["competitors"] == pre_reload["market"]["competitors"] and mk_r["playerShare"] == pre_reload["market"]["playerShare"]
        and mk_r["totalSubsidy"] == 0 and mk_r["nextEventSeq"] == 2 and mk_r["lastEventDay"] == 3
        and st_r["cash"] == pre_reload["cash"] and st_r["inventory"]["rawMaterial"] == pre_reload["inventory"]["rawMaterial"]
        and st_r["day"] == 3 and st_r["speed"] == 0 and cash_invariant(st_r),
        f"cash={st_r['cash']} raw={st_r['inventory']['rawMaterial']} evt={mk_r['activeEvent']}",
    )
    open_finance_market(page)
    check(
        "[가로] 새로고침 후 시장·경기 탭: 배너 '대응 완료 — 원자재 비축 할인 구매' · 경쟁사 4행 · 이력 evt-1 유지 · HUD 칩(대응 완료) 유지",
        page.locator('[data-testid="market-event-banner"]').count() == 1
        and "대응 완료" in text_of(page, '[data-testid="market-event-response"]')
        and "원자재 비축 할인 구매" in text_of(page, '[data-testid="market-event-response"]')
        and all(page.locator(f'[data-testid="market-rank-{r}"]').count() == 1 for r in ("hanbit", "daesung", "seojin", "mirae"))
        and attr_of(page, '[data-testid="market-competitors"]', "data-share-sum") == "100.0"
        and page.locator('[data-testid="market-history-evt-1"]').count() == 1
        and page.locator('[data-testid="market-event-alert"]').count() == 1
        and attr_of(page, '[data-testid="market-event-alert"]', "data-responded") == "true",
    )
    close_modal(page)

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
    storage = ctx.storage_state()
    browser.close()
    return storage


def rank_order_ok(rows: dict) -> bool:
    """랭크 1→4 순으로 점유율이 내림차순인지 확인."""
    ordered = sorted(rows.values(), key=lambda r: int(r["rank"]))
    shares = [float(r["share"]) for r in ordered]
    return all(shares[i] >= shares[i + 1] for i in range(len(shares) - 1))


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
    mk = st["market"]
    exp_raw = report["metrics"].get("reload_raw")
    exp_cash = report["metrics"].get("reload_cash")
    check(
        "[복원] Phase 13 상태 유지: 활성 원자재 공급난 3~3일차 · 대응 stockpile · 이력 evt-1 · nextEventSeq 2 · 점유율 합계 100.0 · 재고·현금 유지 · 현금 불변식",
        mk["activeEvent"] == {"id": "material_shortage", "startDay": 3, "endDay": 3, "response": "stockpile", "seq": 1}
        and len(mk["eventHistory"]) == 1 and mk["eventHistory"][0]["id"] == "evt-1" and mk["eventHistory"][0]["response"] == "stockpile"
        and mk["nextEventSeq"] == 2 and mk["lastEventDay"] == 3 and share_units(mk) == 1000
        and exp_raw is not None and st["inventory"]["rawMaterial"] == exp_raw
        and exp_cash is not None and st["cash"] == exp_cash
        and st["day"] == 3 and cash_invariant(st),
        f"cash={st['cash']} raw={st['inventory']['rawMaterial']} evt={mk['activeEvent']}",
    )
    open_finance_market(page)
    check(
        "[복원] 시장·경기 탭: 경쟁사 랭킹 4행 · 합계 100.0% · 배너 대응 완료 · 대응 버튼 없음 · 이력 1건",
        all(page.locator(f'[data-testid="market-rank-{r}"]').count() == 1 for r in ("hanbit", "daesung", "seojin", "mirae"))
        and attr_of(page, '[data-testid="market-competitors"]', "data-share-sum") == "100.0"
        and page.locator('[data-testid="market-event-banner"]').count() == 1
        and "대응 완료" in text_of(page, '[data-testid="market-event-response"]')
        and page.locator('[data-testid="market-response-stockpile"]').count() == 0
        and page.locator('[data-testid="market-history-evt-1"]').count() == 1,
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (점유율 합계 불일치 / share 음수 / 알 수 없는 이벤트 / 이력 name 불일치 / 보조금 배수 아님) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V012)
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
            and s["market"]["activeEvent"] is None and s["market"]["eventHistory"] == []
            and s["market"]["playerShare"] == 26.3 and s["market"]["totalSubsidy"] == 0 and s["market"]["nextEventSeq"] == 1 and s["market"]["lastEventDay"] == 0
            and [c["share"] for c in s["market"]["competitors"]] == [25.6, 24.6, 23.5]
            and s["inventory"]["rawMaterial"] == 120 and s["research"]["rp"] == 20
        )

    # T1: 점유율 합계 불일치 (playerShare 99)
    m1 = build_market()
    m1["playerShare"] = 99
    ctx, page, s = fresh_after_tamper("T1", lambda st: st.__setitem__("market", copy.deepcopy(m1)))
    check("[변조] playerShare 99 (합계 100.0 아님) → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · 기본 시장)", is_new_game(s), f"day={s['day']} cash={s['cash']} share={s['market']['playerShare']}")
    errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] 점유율 합계: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()

    # T2: 경쟁사 share 음수
    m2 = build_market()
    m2["competitors"][0]["share"] = -1
    ctx, page, s = fresh_after_tamper("T2", lambda st: st.__setitem__("market", copy.deepcopy(m2)))
    check("[변조] 경쟁사 share = −1 → 세이브 거부 · 새 게임", is_new_game(s), f"share0={s['market']['competitors'][0]['share']}")
    errs = [e for e in report["console_errors"] if e.startswith("[T2]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T2]")]
    check("[변조] 경쟁사 share: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()

    # T3: 알 수 없는 돌발 이벤트 id
    m3 = build_market(active={"id": "gold_rush", "startDay": 2, "endDay": 2, "response": None, "seq": 1},
                      history=[{"id": "evt-1", "eventId": "gold_rush", "name": "금광 붐", "kind": "positive", "startDay": 2, "endDay": 2, "response": None, "effectSummary": "x"}])
    ctx, page, s = fresh_after_tamper("T3", lambda st: st.__setitem__("market", copy.deepcopy(m3)))
    check("[변조] activeEvent.id 'gold_rush' (알 수 없는 이벤트) → 세이브 거부 · 새 게임", is_new_game(s), f"evt={s['market']['activeEvent']}")
    errs = [e for e in report["console_errors"] if e.startswith("[T3]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T3]")]
    check("[변조] 알 수 없는 이벤트: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()

    # T4: 이력 name 불일치 (원자재 공급난 이력인데 이름 변조)
    m4 = build_market(active={"id": "material_shortage", "startDay": 2, "endDay": 2, "response": None, "seq": 1},
                      history=[{"id": "evt-1", "eventId": "material_shortage", "name": "가짜 공급난", "kind": "crisis", "startDay": 2, "endDay": 2, "response": None, "effectSummary": "원자재 시세 ×1.20"}])
    ctx, page, s = fresh_after_tamper("T4", lambda st: st.__setitem__("market", copy.deepcopy(m4)))
    check("[변조] 이력 name '가짜 공급난' (이벤트 정의와 불일치) → 세이브 거부 · 새 게임", is_new_game(s), f"hist={s['market']['eventHistory'][:1]}")
    errs = [e for e in report["console_errors"] if e.startswith("[T4]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T4]")]
    check("[변조] 이력 name: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()

    # T5: totalSubsidy 보조금 배수 아님 (₩1)
    m5 = build_market(total_subsidy=1)
    ctx, page, s = fresh_after_tamper("T5", lambda st: st.__setitem__("market", copy.deepcopy(m5)))
    check("[변조] totalSubsidy ₩1 (보조금 ₩1,500,000 배수 아님) → 세이브 거부 · 새 게임", is_new_game(s), f"sub={s['market']['totalSubsidy']}")
    errs = [e for e in report["console_errors"] if e.startswith("[T5]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T5]")]
    check("[변조] 보조금 배수: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()

    # T6: 정상 market 주입(대조군)은 세이브 유지 — 변조 거부가 정상 데이터를 막지 않는지 확인
    m6 = build_market(active={"id": "power_peak", "startDay": 2, "endDay": 2, "response": None, "seq": 1},
                      history=[{"id": "evt-1", "eventId": "power_peak", "name": "전력 피크 요금", "kind": "crisis", "startDay": 2, "endDay": 2, "response": None, "effectSummary": "전력·관리·유지비 ×1.25"}])
    ctx, page, s = fresh_after_tamper("T6", lambda st: st.__setitem__("market", copy.deepcopy(m6)))
    check("[대조군] 정상 market(전력 피크 요금 2~2일차 · 이력 evt-1) → 그대로 불러오기(2일차 · 현금 ₩39,600,000 · activeEvent 유지)",
          s["day"] == 2 and s["cash"] == 39600000 and s["market"]["activeEvent"]["id"] == "power_peak" and len(s["market"]["eventHistory"]) == 1,
          f"day={s['day']} evt={s['market']['activeEvent']}")
    errs = [e for e in report["console_errors"] if e.startswith("[T6]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T6]")]
    check("[대조군] pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 (활성 위기 이벤트 + 경쟁사 랭킹) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    # 2일차에 활성 위기 이벤트(전력 피크 요금)가 있는 유효한 v0.13.0 상태
    mkt = build_market(
        active={"id": "power_peak", "startDay": 2, "endDay": 3, "response": None, "seq": 1},
        history=[{"id": "evt-1", "eventId": "power_peak", "name": "전력 피크 요금", "kind": "crisis", "startDay": 2, "endDay": 3, "response": None, "effectSummary": "전력·관리·유지비 ×1.25"}],
    )
    ctx.add_init_script(seed_init_script(make_seed(V012, with_market=mkt)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    st = state(page)
    check(
        "[세로] 레이아웃 = portrait · 활성 이벤트(전력 피크 요금 2~3일차) 유지 · 가로 오버플로 없음 · 경고 칩 표시",
        u["layout"] == "portrait"
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["market"]["activeEvent"]["id"] == "power_peak" and st["market"]["activeEvent"]["endDay"] == 3
        and page.locator('[data-testid="market-event-alert"]').count() == 1,
    )
    open_finance_market(page)
    tab_boxes = [box_of(page, f'[data-testid="finance-tab-{t}"]') for t in ("summary", "loan", "market", "invest")]
    opt_boxes = {t: box_of(page, f'[data-testid="market-response-{t}"]') for t in ("austerity", "hold")}
    check(
        "[세로] 시장·경기 탭: 4탭 44px 이상 · 배너 '전력 피크 요금'('전력·관리·유지비 ×1.25' · 2~3일차 · D-2) · 대응 버튼 2종(긴급 절감·대응 보류) 44px · 비축 버튼 없음",
        all(b is not None and b["height"] >= 43.5 for b in tab_boxes)
        and page.locator('[data-testid="market-event-banner"]').count() == 1
        and text_of(page, '[data-testid="market-event-name"]').strip() == "전력 피크 요금"
        and "전력·관리·유지비 ×1.25" in text_of(page, '[data-testid="market-event-effect"]')
        and "2~3일차 · D-2" in text_of(page, '[data-testid="market-event-period"]')
        and all(opt_boxes[t] is not None and opt_boxes[t]["height"] >= 43.5 for t in opt_boxes)
        and page.locator('[data-testid="market-response-stockpile"]').count() == 0
        and page.locator('[data-testid="market-response-austerity"]').count() == 1
        and modal_no_hscroll(page),
        "tabH=" + "/".join(str(round(b["height"], 1)) if b else "None" for b in tab_boxes) + " optH=" + "/".join(str(round(opt_boxes[t]["height"], 1)) if opt_boxes[t] else "None" for t in opt_boxes),
    )
    modal_scroll(page, target_sel='[data-testid="market-competitors"]', offset=10)
    check(
        "[세로] 경쟁사 랭킹 4행 · 합계 100.0% · 가로 오버플로 없음(경쟁사 카드)",
        all(page.locator(f'[data-testid="market-rank-{r}"]').count() == 1 for r in ("hanbit", "daesung", "seojin", "mirae"))
        and attr_of(page, '[data-testid="market-competitors"]', "data-share-sum") == "100.0"
        and modal_no_hscroll(page),
    )
    # 긴급 절감 모드 실행 (전력 피크 ×1.25 → 절감 ×0.80 = ×1.00)
    modal_scroll(page, top=True)
    modal_scroll(page, target_sel='[data-testid="market-response-austerity"]', offset=120)
    pre = state(page)
    tap_sel(page, '[data-testid="market-response-austerity"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[세로] 긴급 절감 모드 실행: 현금 −₩150,000 · 유지보수비 +₩150,000 · response 'austerity' · 실효 비용 배율 ×1.00 (1.25×0.80) · 현금 불변식",
        st["market"]["activeEvent"]["response"] == "austerity" and st["market"]["eventHistory"][0]["response"] == "austerity"
        and st["cash"] == pre["cash"] - 150000 and st["breakdown"]["maintenance"] == pre["breakdown"]["maintenance"] + 150000
        and st["expenses"] == pre["expenses"] + 150000 and cash_invariant(st)
        and page.locator('[data-testid="market-event-response"]').count() == 1 and "긴급 절감 모드" in text_of(page, '[data-testid="market-event-response"]'),
        f"cash={st['cash']} maint={st['breakdown']['maintenance']}",
    )
    check(
        "[세로] 대응 후 배너 문구: 비용 배율 ×1.00 적용 안내(피크 ×1.25 · 긴급 절감 ×0.80) 표시 · 가로 오버플로 없음",
        "×1.00" in text_of(page, '[data-testid="finance-tab-panel-market"]') and modal_no_hscroll(page),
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
    mk = st["market"]
    check(
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원 상태(원자재 공급난 대응 stockpile · 이력 1건)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and mk["activeEvent"]["id"] == "material_shortage" and mk["activeEvent"]["response"] == "stockpile"
        and len(mk["eventHistory"]) == 1 and share_units(mk) == 1000,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: 'Phase 1~13 구현 · v0.13.0' 표시",
        "Phase 1~13 구현 · v0.13.0" in bb_text and "P13" not in bb_text,
        bb_text.replace("\n", " ")[-80:],
    )
    click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-content"]', timeout=10000)
    page.wait_for_timeout(300)
    db = box_of(page, '[data-testid="modal"]')
    check(
        "[PC] 재무 모달 4탭 · 폭 760 · 요약 탭 기본 표시(재무 비율 카드·현금 불변식)",
        db is not None and abs(db["width"] - 760) <= 4
        and all(page.locator(f'[data-testid="finance-tab-{t}"]').count() == 1 for t in ("summary", "loan", "market", "invest"))
        and page.locator('[data-testid="finance-tab-panel-summary"]').count() == 1
        and "현금 불변식 일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
        f"w={db['width']:.0f}" if db else "none",
    )
    click_sel(page, '[data-testid="finance-tab-market"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-market"]', timeout=8000)
    page.wait_for_timeout(250)
    rows = [page.locator(f'[data-testid="market-rank-{r}"]').count() == 1 for r in ("hanbit", "daesung", "seojin", "mirae")]
    check(
        "[PC] 시장·경기 탭: 경쟁사 랭킹 4행(점유율 합계 100.0%) · 돌발 이벤트 배너(대응 완료) · 이력 1건 · 유효 시세·수요·품질 카드 유지",
        all(rows) and attr_of(page, '[data-testid="market-competitors"]', "data-share-sum") == "100.0"
        and page.locator('[data-testid="market-event-banner"]').count() == 1
        and "대응 완료" in text_of(page, '[data-testid="market-event-response"]')
        and page.locator('[data-testid="market-history-evt-1"]').count() == 1
        and page.locator('[data-testid="market-cycle"]').count() == 1
        and page.locator('[data-testid="market-material-price"]').count() == 1
        and page.locator('[data-testid="market-quality-grade"]').count() == 1
        and page.locator('[data-testid^="market-product-row-"]').count() == 3,
    )
    modal_scroll(page, top=True)
    shot(page, "desktop-phase13.png")
    close_modal(page, tap=False)

    # 통계 모달: stats-phase13
    click_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase13"]', timeout=10000)
    page.wait_for_timeout(250)
    player_units = jsround(mk["playerShare"] * 10)
    rank = 1 + sum(1 for c in mk["competitors"] if jsround(c["share"] * 10) > player_units)
    check(
        "[PC] 통계 stats-phase13: 시장 점유율·순위 · 1위 기업 · 돌발 이벤트 · 누적 보조금 · '점유율 합계 100.0%'",
        text_of(page, '[data-testid="stats-market-share"]').strip() == f"{mk['playerShare']:.1f}% · {rank}위/4"
        and "점유율 합계 100.0%" in text_of(page, '[data-testid="stats-phase13"]')
        and text_of(page, '[data-testid="stats-market-event"]').strip() == "원자재 공급난"
        and text_of(page, '[data-testid="stats-market-subsidy"]').strip() == "₩0",
        f"share='{text_of(page, '[data-testid=\"stats-market-share\"]').strip()}'",
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # AI 보고: 위기 이벤트 경고 + 경기 카드에 시장 점유율/순위
    click_sel(page, '[data-testid="bottom-ai"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(400)
    ai_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] AI 보고: '경기 · 원자재 시세' 카드에 시장 점유율·순위 표시 · 돌발 이벤트(원자재 공급난 · 대응 완료) 경고 반영",
        "경기 · 원자재 시세" in ai_txt and f"시장 점유율 {mk['playerShare']:.1f}%" in ai_txt and f"({rank}위/4)" in ai_txt
        and "원자재 공급난" in ai_txt and "대응 완료" in ai_txt and "원자재 시세 ×1.20" in ai_txt,
        ai_txt.replace("\n", " ")[:140],
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # 기업 관리: 로드맵 Phase 13 완료
    click_sel(page, '[data-testid="bottom-company"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    company_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 기업 관리: 로드맵 'Phase 1~13 구현 완료' · '시장 · 경쟁 · 이벤트' 완료(예정 아님) · 한빛정밀 현황 유지",
        "Phase 1~13 구현 완료" in company_txt and "시장 · 경쟁 · 이벤트" in company_txt and "시장 · 경쟁 · 이벤트\n예정" not in company_txt
        and "Phase 1~13 완료" in company_txt and "한빛정밀" in company_txt,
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
        log("프로덕션 서버 시작 (next start -p %d · Phase 13 오프라인 모드)…" % PORT)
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
        log("모든 Phase 13 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
