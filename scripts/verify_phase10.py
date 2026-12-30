#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 10 (연구개발 · 기술 트리: 3트랙 9기술 · RP 자정 적립 · 실제 효과) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.9.0 세이브 마이그레이션 (research {rp 20, [], null} · expenseBreakdown.research 0 · 기존 상태 유지)
     - 좌측 '연구' 드로어(더 이상 잠금 아님) → 3트랙(자동화·소재·품질·공정·경영) · 9기술 카드 · 선행 관계 표시
       · 필요 자금/RP/게임 시간 · 44px '연구 시작' 버튼 · 선행 미완료 기술은 비활성+사유
       · 스크린샷 mobile-landscape-research-tree.png
     - 연구 시작(합금 가공 최적화): 자금 −₩900,000 · RP 20→0 · 연구개발비 ₩900,000 · activeResearch(6h/6h)
       · 진행 바 · '취소 (50% 환급 ₩450,000)' 44px 버튼 · 다른 연구 시작 버튼 비활성(진행 중 사유)
     - 10x 배속 → 게임 시간 6시간 경과 → 연구 완료: unlockedTechs ['alloy-opt'] · activeResearch null
       · 이벤트 로그 '연구 완료' · 완료 배지 · RP 추가 차감 없음 · 현금 불변식 유지
     - 효과 반영: 생산 패널 적용 출하 단가 ₩15,000 → ₩15,900 (+6%, '기술 1.06')
     - 저장 → 새로고침/새 브라우저 프로세스 복원 (완료 기술 · 연구개발비 · RP 유지)
     - 스크린샷 mobile-landscape-research-active.png (진행 중 바 + 완료 배지, 진행 중 연구 취소 50% 환급 포함)
  2) 변조 세이브 거부 (research 선행 기술 누락 / RP 음수) → 새 게임
  3) 모바일 세로 390×844 회귀: 연구 드로어 · 9카드 · 44px 버튼 · 가로 오버플로 없음
  4) PC 1280×800 회귀: 좌측 레일 '연구' · 'Phase 1~10 구현 · v0.10.0' · 재무 모달 연구개발비 행 · 통계 완료 기술 1/9
     · 스크린샷 desktop-phase10.png
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v10-research/ 저장

실행: python3 scripts/verify_phase10.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v10-research"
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

V090 = json.loads((ROOT / "scripts" / "fixtures" / "v0.9.0-state.json").read_text(encoding="utf-8"))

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
    print(f"[verify10] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify10] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                employees: s.employees.map(e => ({ ...e })),
                contracts: {
                    offers: s.contracts.offers.map(o => ({ ...o })),
                    active: s.contracts.active.map(a => ({ ...a })),
                    offerSeq: s.contracts.offerSeq, contractSeq: s.contracts.contractSeq,
                },
                research: {
                    rp: s.research.rp,
                    unlockedTechs: s.research.unlockedTechs.slice(),
                    activeResearch: s.research.activeResearch ? { ...s.research.activeResearch } : null,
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
            log(f"스크린샷 저장: screenshots/v10-research/{name}")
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
    # v0.9.0 세이브 형태 유지 (research · expenseBreakdown.research 없음 → 마이그레이션 경로 검증)
    s.pop("research", None)
    s["company"]["expenseBreakdown"].pop("research", None)
    return s


def make_active_seed() -> dict:
    """진행 중 연구 + 완료 기술이 있는 유효한 Phase 10 상태 (진행 바·완료 배지·취소 검증용)"""
    s = copy.deepcopy(V090)
    s["company"]["expenseBreakdown"]["research"] = 1_700_000
    s["company"]["totalExpenses"] = s["company"]["totalExpenses"] + 1_700_000
    s["company"]["cash"] = s["company"]["cash"] - 1_700_000
    s["research"] = {
        "rp": 45,
        "unlockedTechs": ["alloy-opt"],
        "activeResearch": {"techId": "vision-qc", "remainingHours": 9.5, "totalHours": 10},
    }
    s["clock"]["speed"] = 0
    s["settings"]["cameraMode"] = "manage"
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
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


def panel_scroll(page, top: bool = True, target_sel: str | None = None) -> None:
    if target_sel:
        page.evaluate(
            """([ts, off]) => {
                const sc = document.querySelector('[data-testid="category-panel"] .scroll-thin');
                const t = document.querySelector(ts);
                if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().top - sc.getBoundingClientRect().top - off);
            }""",
            [target_sel, 6],
        )
    else:
        page.evaluate(
            "() => { const sc = document.querySelector('[data-testid=\"category-panel\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }"
        )


def wait_toast_gone(page, timeout: int = 6000) -> None:
    try:
        page.wait_for_function("() => document.querySelectorAll('[data-testid=\"toast\"]').length === 0", timeout=timeout)
    except Exception:
        pass
    page.wait_for_timeout(150)


def open_research(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="mobile-menu-button"]')
        page.wait_for_selector('[data-testid="category-drawer"]', timeout=8000)
        tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-research"]')
    else:
        click_sel(page, '[data-testid="menu-research"]')
    page.wait_for_selector('[data-testid="research-panel"]', timeout=10000)
    page.wait_for_timeout(250)


def close_panel(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="category-close"]')
    else:
        click_sel(page, '[data-testid="category-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"category-panel\"]').length === 0", timeout=8000)
    page.wait_for_timeout(150)


def cash_invariant(st: dict) -> bool:
    return st["cash"] == 50_000_000 + st["revenue"] - st["expenses"]


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 10 연구개발·기술 트리 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V090)))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check(
        "[가로] 레이아웃 = landscape · v0.10.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.10.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.9.0 세이브 마이그레이션: research {rp 20, [], null} · 연구개발비 0 · 자금 ₩39,600,000 · 2일차 유지",
        st["research"]["rp"] == 20 and st["research"]["unlockedTechs"] == [] and st["research"]["activeResearch"] is None
        and st["breakdown"]["research"] == 0 and st["cash"] == 39600000 and st["day"] == 2 and st["tickOfDay"] == 1920
        and len(st["machines"]) == 3 and all(m["durability"] == 100 and not m["broken"] for m in st["machines"]) and cash_invariant(st),
        f"rp={st['research']['rp']} cash={st['cash']} researchExp={st['breakdown']['research']}",
    )

    # 연구 드로어 열기 — 3트랙 · 9기술 카드
    open_research(page)
    panel = page.locator('[data-testid="category-panel"]')
    ptxt = panel.inner_text()
    tracks = {k: page.locator(f'[data-testid="research-track-{k}"]').count() for k in ["automation", "materials", "process"]}
    cards = page.locator('[data-testid^="tech-card-"]')
    check(
        "[가로] 연구 드로어 활성(잠금/예정 아님): 3트랙(자동화 · 소재·품질 · 공정·경영) · 9기술 카드 · Phase 10 문구",
        all(v == 1 for v in tracks.values()) and cards.count() == 9 and "Phase 1~10" in ptxt and "예정" not in ptxt and "5축 CNC" not in ptxt and "공장 메뉴" in ptxt,
        f"tracks={tracks} cards={cards.count()}",
    )
    check(
        "[가로] 연구 요약: RP 20 · 완료 0/9 · 자정 적립 +21 RP(기본 10 + 숙련 +5 + 설비 3대 +6) · 연구개발비 ₩0",
        text_of(page, '[data-testid="research-rp"]').strip() == "20 RP"
        and text_of(page, '[data-testid="research-unlocked-count"]').strip() == "0/9"
        and text_of(page, '[data-testid="research-daily-rp"]').strip() == "+21 RP"
        and text_of(page, '[data-testid="research-expense"]').strip() == "₩0"
        and page.locator('[data-testid="research-idle-summary"]').count() == 1,
        f"rp={text_of(page, '[data-testid=\"research-rp\"]').strip()} daily={text_of(page, '[data-testid=\"research-daily-rp\"]').strip()}",
    )
    # 선행 관계 · 비용/RP/시간 표기 · 시작 버튼 상태
    t1_ids = ["auto-feeder", "alloy-opt", "lean-ops"]
    t2_ids = ["predictive-maint", "vision-qc", "erp-sync"]
    t3_ids = ["smart-factory", "nano-coating", "eco-power"]
    start_boxes = {tid: box_of(page, f'[data-testid="tech-start-{tid}"]') for tid in t1_ids}
    check(
        "[가로] 1티어 3기술 연구 시작 버튼 활성 · 44px 이상 · 카드에 연구비/RP/게임 시간 표시",
        all(box_of(page, f'[data-testid="tech-start-{tid}"]') is not None and not page.locator(f'[data-testid="tech-start-{tid}"]').is_disabled() for tid in t1_ids)
        and all(b is not None and b["height"] >= 43.5 for b in start_boxes.values())
        and "₩800,000" in text_of(page, '[data-testid="tech-card-auto-feeder"]')
        and "20 RP" in text_of(page, '[data-testid="tech-card-auto-feeder"]')
        and "게임 6시간" in text_of(page, '[data-testid="tech-card-auto-feeder"]')
        and "생산 속도 +12%" in text_of(page, '[data-testid="tech-card-auto-feeder"]'),
        f"startBtnH={[round(b['height'], 1) for b in start_boxes.values() if b]}",
    )
    check(
        "[가로] 2·3티어 선행 기술 잠금: predictive-maint 등 비활성 + '선행 기술 필요: 자동 공급 장치' 표시",
        all(page.locator(f'[data-testid="tech-start-{tid}"]').is_disabled() for tid in t2_ids + t3_ids)
        and page.locator('[data-testid="tech-card-predictive-maint"]').get_attribute("data-state") == "locked"
        and "선행 기술 필요" in text_of(page, '[data-testid="tech-block-predictive-maint"]')
        and "자동 공급 장치" in text_of(page, '[data-testid="tech-block-predictive-maint"]')
        and "선행: 자동 공급 장치" in text_of(page, '[data-testid="tech-requires-predictive-maint"]'),
        f"block={text_of(page, '[data-testid=\"tech-block-predictive-maint\"]')[:40]}",
    )
    check(
        "[가로] 3트랙 전체 기술명·효과 라벨 표시 (9기술)",
        all(name in ptxt for name in ["자동 공급 장치", "예지 보전 센서", "스마트 팩토리 관제", "합금 가공 최적화", "비전 품질검사", "정밀 나노 코팅", "린 생산 관리", "ERP 공정 동기화", "친환경 자가발전"])
        and "생산 속도 +12%" in ptxt and "기계 마모율 −25%" in ptxt and "출하 단가 +6%" in ptxt and "불량률 −35%" in ptxt
        and "관리·전기료 −20%" in ptxt and "위약금 −25%" in ptxt and "기업 신용도 자정 +0.2" in ptxt,
    )
    panel_scroll(page, top=True)
    panel_scroll(page, target_sel='[data-testid="research-track-automation"]')
    shot(page, "mobile-landscape-research-tree.png")

    # 생산 패널 기준 단가 기록 (완료 후 +6% 효과 비교용)
    close_panel(page)
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=8000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-production"]')
    page.wait_for_selector('[data-testid="production-panel"]', timeout=10000)
    page.wait_for_timeout(200)
    price_before_txt = text_of(page, '[data-testid="production-unit-price"]').strip()
    close_panel(page)

    # 연구 시작: 합금 가공 최적화 (₩900,000 · 20 RP · 6게임시간)
    open_research(page)
    panel_scroll(page, target_sel='[data-testid="tech-card-alloy-opt"]')
    tap_sel(page, '[data-testid="tech-start-alloy-opt"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[가로] 연구 시작: 합금 가공 최적화 — 자금 −₩900,000 · RP 20→0 · 연구개발비 ₩900,000 · activeResearch(6h/6h) · 현금 불변식",
        st["research"]["activeResearch"] is not None and st["research"]["activeResearch"]["techId"] == "alloy-opt"
        and st["research"]["activeResearch"]["totalHours"] == 6 and st["research"]["activeResearch"]["remainingHours"] == 6
        and st["research"]["rp"] == 0 and st["research"]["unlockedTechs"] == []
        and st["cash"] == 39600000 - 900000 and st["breakdown"]["research"] == 900000
        and st["expenses"] == 10400000 + 900000 and cash_invariant(st),
        f"cash={st['cash']} rp={st['research']['rp']} exp={st['breakdown']['research']}",
    )
    check(
        "[가로] 시작 이벤트 로그: '연구 시작 — 합금 가공 최적화' · 연구비 −₩900,000",
        any("연구 시작" in e["message"] and "합금 가공 최적화" in e["message"] and e.get("amount") == -900000 for e in st["eventLog"]),
    )
    panel_scroll(page, target_sel='[data-testid="tech-card-alloy-opt"]')
    cancel_box = box_of(page, '[data-testid="tech-cancel-alloy-opt"]')
    check(
        "[가로] 진행 중 UI: 진행 바 · 남은 6.0h · '취소 (50% 환급 ₩450,000)' 44px 버튼 · 완료 0/9 · RP 0 · 연구개발비 ₩900,000",
        page.locator('[data-testid="tech-progress-alloy-opt"]').count() == 1
        and page.locator('[data-testid="tech-active-alloy-opt"]').count() == 1
        and "0%" in text_of(page, '[data-testid="tech-progress-label-alloy-opt"]')
        and "남은 6.0h / 6h" in text_of(page, '[data-testid="tech-progress-label-alloy-opt"]')
        and cancel_box is not None and cancel_box["height"] >= 43.5
        and "취소 (50% 환급 ₩450,000)" in text_of(page, '[data-testid="tech-cancel-alloy-opt"]')
        and text_of(page, '[data-testid="research-rp"]').strip() == "0 RP"
        and text_of(page, '[data-testid="research-unlocked-count"]').strip() == "0/9"
        and text_of(page, '[data-testid="research-expense"]').strip() == "₩900,000"
        and page.locator('[data-testid="research-active-summary"]').count() == 1,
        f"cancelH={round(cancel_box['height'], 1) if cancel_box else None}",
    )
    check(
        "[가로] 다른 연구 동시 시작 불가: auto-feeder 버튼 비활성 + '다른 연구가 진행 중입니다 (합금 가공 최적화)'",
        page.locator('[data-testid="tech-start-auto-feeder"]').is_disabled()
        and "다른 연구가 진행 중" in text_of(page, '[data-testid="tech-block-auto-feeder"]')
        and "합금 가공 최적화" in text_of(page, '[data-testid="tech-block-auto-feeder"]'),
        text_of(page, '[data-testid="tech-block-auto-feeder"]')[:50],
    )

    # 10x 배속 → 게임 시간 6시간(1440틱) 경과 → 완료
    close_panel(page)
    tap_sel(page, '[data-testid="speed-10"]')
    st0 = state(page)
    check("[가로] 10x 배속 설정", st0["speed"] == 10, f"speed={st0['speed']}")
    try:
        page.wait_for_function(
            "() => window.__FACTORY_EMPIRE__.getState().research.unlockedTechs.length === 1 && window.__FACTORY_EMPIRE__.getState().research.activeResearch === null",
            timeout=120000,
        )
    except Exception as e:
        log(f"연구 완료 대기 실패: {str(e)[:80]}")
    # 완료 직후 일시정지 (추가 진행 방지)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    st = state(page)
    check(
        "[가로] 시간 배속 완료: unlockedTechs ['alloy-opt'] · activeResearch null · RP 추가 차감 없음(0) · 연구개발비 ₩900,000 · 현금 불변식",
        st["research"]["unlockedTechs"] == ["alloy-opt"] and st["research"]["activeResearch"] is None and st["research"]["rp"] == 0
        and st["breakdown"]["research"] == 900000 and st["day"] == 2 and cash_invariant(st),
        f"unlocked={st['research']['unlockedTechs']} day={st['day']} tick={st['tickOfDay']} cash={st['cash']}",
    )
    check(
        "[가로] 완료 이벤트 로그: '연구 완료 — 합금 가공 최적화' · 누적 완료 1/9",
        any("연구 완료" in e["message"] and "합금 가공 최적화" in e["message"] and "누적 완료 1/9" in e["message"] for e in st["eventLog"]),
    )

    # 완료 배지 UI + 효과 반영(생산 패널 단가 +6%)
    open_research(page)
    panel_scroll(page, target_sel='[data-testid="tech-card-alloy-opt"]')
    check(
        "[가로] 완료 UI: 합금 가공 최적화 '완료' 배지 · 연구 시작 버튼 사라짐 · 완료 1/9 · 다음 티어는 선행 충족·RP 부족 사유",
        page.locator('[data-testid="tech-done-alloy-opt"]').count() == 1
        and page.locator('[data-testid="tech-start-alloy-opt"]').count() == 0
        and page.locator('[data-testid="tech-card-alloy-opt"]').get_attribute("data-state") == "done"
        and text_of(page, '[data-testid="research-unlocked-count"]').strip() == "1/9"
        and page.locator('[data-testid="tech-card-vision-qc"]').get_attribute("data-state") == "available"
        and "선행 기술 필요" not in text_of(page, '[data-testid="tech-block-vision-qc"]')
        and "연구 포인트 부족" in text_of(page, '[data-testid="tech-block-vision-qc"]'),
        text_of(page, '[data-testid="tech-block-vision-qc"]')[:50],
    )
    close_panel(page)
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=8000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-production"]')
    page.wait_for_selector('[data-testid="production-panel"]', timeout=10000)
    page.wait_for_timeout(250)
    price_after_txt = text_of(page, '[data-testid="production-unit-price"]').strip()
    prod_txt = text_of(page, '[data-testid="production-panel"]')
    grade_mult = {"S": 1.12, "A": 1.0, "B": 0.92}[st["economy"]["qualityGrade"]]
    expected_base = int(15000 * st["economy"]["demandMultiplier"] * grade_mult + 0.5)
    expected_after = int(15000 * st["economy"]["demandMultiplier"] * grade_mult * 1.06 + 0.5)
    expected_txt = f"₩{expected_after:,}"
    check(
        "[가로] 효과 반영: 생산 패널 적용 출하 단가 ₩15,000 → 기술 ×1.06 적용 단가 · 단가 산식에 '기술 1.06' 표시",
        price_before_txt == "₩15,000" and price_after_txt == expected_txt and "기술 1.06" in prod_txt,
        f"before={price_before_txt} after={price_after_txt} expected={expected_txt} grade={st['economy']['qualityGrade']} demand={st['economy']['demandMultiplier']}",
    )
    check(
        "[가로] 기술 효과 단가 검증: 기술 없을 때 기대 단가 대비 정확히 ×1.06 (합금 가공 최적화 반영)",
        expected_after != expected_base and price_after_txt == expected_txt,
        f"base={expected_base} after={expected_after}",
    )
    close_panel(page)

    # 저장 → 새로고침 유지
    saved = page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    check("[가로] 저장(flushSave) 성공", bool(saved and saved.get("saved")), str(saved and saved.get("status")))
    page.reload(wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st_r = state(page)
    check(
        "[가로] 새로고침 복원: 완료 기술 ['alloy-opt'] · 연구개발비 ₩900,000 · RP 0 · 2일차 · 배속 0 유지",
        st_r["research"]["unlockedTechs"] == ["alloy-opt"] and st_r["research"]["activeResearch"] is None
        and st_r["breakdown"]["research"] == 900000 and st_r["research"]["rp"] == 0 and st_r["day"] == 2 and st_r["speed"] == 0,
        f"unlocked={st_r['research']['unlockedTechs']} cash={st_r['cash']}",
    )
    open_research(page)
    check(
        "[가로] 새로고침 후 연구 패널: 완료 1/9 · alloy-opt 완료 배지 · 자정 적립 +21 RP",
        text_of(page, '[data-testid="research-unlocked-count"]').strip() == "1/9"
        and page.locator('[data-testid="tech-done-alloy-opt"]').count() == 1
        and text_of(page, '[data-testid="research-daily-rp"]').strip() == "+21 RP",
    )
    close_panel(page)

    l_errs = [e for e in report["console_errors"] if e.startswith("[L]")]
    l_perrs = [e for e in report["page_errors"] if e.startswith("[L]")]
    check("[가로] pageerror 0 · console.error 0", len(l_errs) == 0 and len(l_perrs) == 0, f"console={len(l_errs)} page={len(l_perrs)}")
    storage = ctx.storage_state()
    browser.close()
    return storage


# ────────────────────────── 1-b단계: 진행 중 바 + 완료 배지 스크린샷 · 진행 취소 50% 환급 ──────────────────────────
def run_active(p):
    log("═══ [1-b] 진행 중 연구 + 완료 배지 스크린샷 · 연구 취소 50% 환급 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    seed = make_active_seed()
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[A] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st = state(page)
    check(
        "[진행] Phase 10 상태 로드(저장 검증 통과): alloy-opt 완료 · vision-qc 진행 중(9.5h/10h, 5%) · RP 45 · 연구개발비 ₩1,700,000",
        st["research"]["unlockedTechs"] == ["alloy-opt"] and st["research"]["activeResearch"] is not None
        and st["research"]["activeResearch"]["techId"] == "vision-qc" and st["research"]["activeResearch"]["remainingHours"] == 9.5
        and st["research"]["rp"] == 45 and st["breakdown"]["research"] == 1700000 and st["cash"] == 37900000,
        f"research={st['research']}",
    )
    open_research(page)
    panel_scroll(page, top=True)
    check(
        "[진행] 연구 패널: 완료 1/9 · alloy-opt 완료 배지 · vision-qc 진행 바(5% · 남은 9.5h) · 취소 44px 버튼",
        text_of(page, '[data-testid="research-unlocked-count"]').strip() == "1/9"
        and page.locator('[data-testid="tech-done-alloy-opt"]').count() == 1
        and page.locator('[data-testid="tech-progress-vision-qc"]').count() == 1
        and page.locator('[data-testid="tech-active-vision-qc"]').count() == 1
        and "5%" in text_of(page, '[data-testid="tech-progress-label-vision-qc"]')
        and "9.5h" in text_of(page, '[data-testid="tech-progress-label-vision-qc"]'),
        text_of(page, '[data-testid="tech-progress-label-vision-qc"]'),
    )
    # 완료 배지(alloy-opt)와 진행 바·취소 버튼(vision-qc)이 한 화면에 보이도록 스크롤
    panel_scroll(page, target_sel='[data-testid="tech-card-alloy-opt"]')
    shot(page, "mobile-landscape-research-active.png")

    # 진행 중 취소: 연구비 50% 환급 (₩1,700,000 → ₩850,000) · RP 미환급(45 유지) · 완료 기술 유지
    panel_scroll(page, target_sel='[data-testid="tech-card-vision-qc"]')
    cancel_box = box_of(page, '[data-testid="tech-cancel-vision-qc"]')
    tap_sel(page, '[data-testid="tech-cancel-vision-qc"]')
    wait_toast_gone(page)
    st2 = state(page)
    check(
        "[진행] 연구 취소: 비전 품질검사 — activeResearch null · 연구비 50% ₩850,000 환급 · 연구개발비 ₩1,700,000→₩850,000 · RP 45 유지 · alloy-opt 완료 유지 · 현금 불변식",
        cancel_box is not None and cancel_box["height"] >= 43.5
        and st2["research"]["activeResearch"] is None and st2["research"]["unlockedTechs"] == ["alloy-opt"] and st2["research"]["rp"] == 45
        and st2["breakdown"]["research"] == 850000 and st2["cash"] == 37900000 + 850000 and st2["expenses"] == 10400000 + 850000
        and cash_invariant(st2),
        f"cash={st2['cash']} researchExp={st2['breakdown']['research']} rp={st2['research']['rp']}",
    )
    check(
        "[진행] 취소 이벤트 로그: '연구 취소 — 비전 품질검사 · 연구비 50% 환급 ₩850,000 (RP 40 미환급)'",
        any("연구 취소" in e["message"] and "비전 품질검사" in e["message"] and "₩850,000" in e["message"] and "RP 40 미환급" in e["message"] for e in st2["eventLog"]),
    )
    panel_scroll(page, top=True)
    check(
        "[진행] 취소 후 UI: 진행 바·취소 버튼 사라짐 · vision-qc 연구 시작 버튼 복귀(비활성: 선행은 충족·RP 45≥40이지만 자금 충족 → 활성)",
        page.locator('[data-testid="tech-progress-vision-qc"]').count() == 0
        and page.locator('[data-testid="tech-start-vision-qc"]').count() == 1
        and not page.locator('[data-testid="tech-start-vision-qc"]').is_disabled()
        and page.locator('[data-testid="research-idle-summary"]').count() == 1
        and text_of(page, '[data-testid="research-expense"]').strip() == "₩850,000"
        and text_of(page, '[data-testid="research-rp"]').strip() == "45 RP",
    )
    a_errs = [e for e in report["console_errors"] if e.startswith("[A]")]
    a_perrs = [e for e in report["page_errors"] if e.startswith("[A]")]
    check("[진행] pageerror 0 · console.error 0", len(a_errs) == 0 and len(a_perrs) == 0, f"console={len(a_errs)} page={len(a_perrs)}")
    browser.close()


# ────────────────────────── 2단계: 새 브라우저 프로세스 복원 ──────────────────────────
def run_persist(p, storage):
    log("═══ [2] 새 브라우저 프로세스로 새로고침 복원 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR", storage_state=storage)
    ctx.set_default_timeout(60000)
    page = ctx.new_page()
    attach_errors(page, "[R] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st = state(page)
    check(
        "[복원] 완료 기술 ['alloy-opt'] · 연구개발비 ₩900,000 · RP 0 · 2일차 유지 · 현금 불변식",
        st["research"]["unlockedTechs"] == ["alloy-opt"] and st["research"]["activeResearch"] is None and st["breakdown"]["research"] == 900000
        and st["research"]["rp"] == 0 and st["day"] == 2 and st["speed"] == 0 and cash_invariant(st),
        f"unlocked={st['research']['unlockedTechs']} cash={st['cash']}",
    )
    open_research(page)
    check(
        "[복원] 연구 패널: 완료 1/9 · alloy-opt 완료 배지 · vision-qc 선행 충족(연구 포인트 부족 사유만 표시)",
        text_of(page, '[data-testid="research-unlocked-count"]').strip() == "1/9"
        and page.locator('[data-testid="tech-done-alloy-opt"]').count() == 1
        and "선행 기술 필요" not in text_of(page, '[data-testid="tech-block-vision-qc"]')
        and "연구 포인트 부족" in text_of(page, '[data-testid="tech-block-vision-qc"]'),
        text_of(page, '[data-testid="tech-block-vision-qc"]')[:60],
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (research 선행 기술 누락 / RP 음수) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V090)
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
            s["ticks"] <= 60 and s["day"] == 1 and s["cash"] == 50000000 and s["research"]["rp"] == 20
            and s["research"]["unlockedTechs"] == [] and s["research"]["activeResearch"] is None and s["breakdown"]["research"] == 0
            and len(s["employees"]) == 2 and len(s["contracts"]["active"]) == 0
        )

    ctx_a, page_a, sa = fresh_after_tamper(
        "T1", lambda s: s.__setitem__("research", {"rp": 20, "unlockedTechs": ["predictive-maint"], "activeResearch": None})
    )
    check(
        "[변조] research.unlockedTechs 선행 기술 누락(predictive-maint ← auto-feeder 없음) → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · RP 20)",
        is_new_game(sa),
        f"day={sa['day']} cash={sa['cash']} unlocked={sa['research']['unlockedTechs']}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] 선행 기술 누락: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    ctx_b, page_b, sb = fresh_after_tamper("T2", lambda s: s.__setitem__("research", {"rp": -5, "unlockedTechs": [], "activeResearch": None}))
    check("[변조] research.rp 음수 → 세이브 거부 · 새 게임", is_new_game(sb), f"rp={sb['research']['rp']} cash={sb['cash']}")
    t2_errs = [e for e in report["console_errors"] if e.startswith("[T2]")]
    t2_perrs = [e for e in report["page_errors"] if e.startswith("[T2]")]
    check("[변조] RP 음수: pageerror 0 · console.error 0", len(t2_errs) == 0 and len(t2_perrs) == 0, f"console={len(t2_errs)} page={len(t2_perrs)}")
    ctx_b.close()

    ctx_c, page_c, sc = fresh_after_tamper(
        "T3",
        lambda s: s.__setitem__("research", {"rp": 30, "unlockedTechs": ["alloy-opt"], "activeResearch": {"techId": "alloy-opt", "remainingHours": 3, "totalHours": 6}}),
    )
    check("[변조] 이미 완료된 기술이 activeResearch → 세이브 거부 · 새 게임", is_new_game(sc), f"active={sc['research']['activeResearch']}")
    t3_errs = [e for e in report["console_errors"] if e.startswith("[T3]")]
    t3_perrs = [e for e in report["page_errors"] if e.startswith("[T3]")]
    check("[변조] activeResearch 중복: pageerror 0 · console.error 0", len(t3_errs) == 0 and len(t3_perrs) == 0, f"console={len(t3_errs)} page={len(t3_perrs)}")
    ctx_c.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V090)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check(
        "[세로] 레이아웃 = portrait · 가로 오버플로 없음 · 메뉴 버튼 표시",
        u["layout"] == "portrait"
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and page.locator('[data-testid="mobile-menu-button"]').is_visible(),
    )
    open_research(page)
    cards = page.locator('[data-testid^="tech-card-"]')
    start_box = box_of(page, '[data-testid="tech-start-auto-feeder"]')
    check(
        "[세로] 연구 패널: 3트랙 · 9카드 · RP 20 · 완료 0/9 · 44px 연구 시작 버튼",
        page.locator('[data-testid="research-track-automation"]').count() == 1 and page.locator('[data-testid="research-track-materials"]').count() == 1
        and page.locator('[data-testid="research-track-process"]').count() == 1 and cards.count() == 9
        and text_of(page, '[data-testid="research-rp"]').strip() == "20 RP"
        and text_of(page, '[data-testid="research-unlocked-count"]').strip() == "0/9"
        and start_box is not None and start_box["height"] >= 43.5,
    )
    # 세로에서도 연구 시작 버튼 동작
    tap_sel(page, '[data-testid="tech-start-lean-ops"]')
    wait_toast_gone(page)
    st = state(page)
    check(
        "[세로] 연구 시작(린 생산 관리): activeResearch lean-ops · 자금 −₩700,000 · RP 0 · 취소 버튼 44px",
        st["research"]["activeResearch"] is not None and st["research"]["activeResearch"]["techId"] == "lean-ops"
        and st["cash"] == 39600000 - 700000 and st["research"]["rp"] == 0 and st["breakdown"]["research"] == 700000
        and (box_of(page, '[data-testid="tech-cancel-lean-ops"]') or {"height": 0})["height"] >= 43.5,
        f"cash={st['cash']} active={st['research']['activeResearch']}",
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
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원 상태(alloy-opt 완료 · 연구개발비 ₩900,000)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["research"]["unlockedTechs"] == ["alloy-opt"] and st["breakdown"]["research"] == 900000,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check("[PC] 하단 바: 'Phase 1~10 구현 · v0.10.0' 표시", "Phase 1~10 구현 · v0.10.0" in bb_text, bb_text.replace("\n", " ")[-80:])
    click_sel(page, '[data-testid="menu-research"]')
    page.wait_for_selector('[data-testid="research-panel"]', timeout=10000)
    page.wait_for_timeout(300)
    pb = box_of(page, '[data-testid="category-panel"]')
    check(
        "[PC] 좌측 '연구' 패널: 3트랙 · 9카드 · 완료 1/9 · alloy-opt 완료 배지 · 'Phase 10 구현' 부제",
        pb is not None and abs(pb["width"] - 336) <= 2
        and page.locator('[data-testid^="tech-card-"]').count() == 9
        and text_of(page, '[data-testid="research-unlocked-count"]').strip() == "1/9"
        and page.locator('[data-testid="tech-done-alloy-opt"]').count() == 1
        and "Phase 10 구현 — 연구개발 · 기술 트리" in text_of(page, '[data-testid="category-panel"]'),
        f"w={pb['width']:.0f}" if pb else "none",
    )
    shot(page, "desktop-phase10.png")
    close_panel(page, tap=False)

    # 재무 모달: 연구개발비 행
    click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="finance-tab-panel-summary"]', timeout=10000)
    page.wait_for_timeout(250)
    fin_txt = page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
    check(
        "[PC] 재무 요약: 비용 구성에 '연구개발비 (기술 연구)' 행 · 누적 ₩900,000 · RP/완료 기술 1/9 · 현금 불변식 일치",
        "연구개발비 (기술 연구)" in fin_txt and "연구개발비 · 기술 (Phase 10)" in fin_txt and "누적 ₩900,000" in fin_txt
        and "완료 기술 1/9" in fin_txt and "현금 불변식 일치" in fin_txt,
    )
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)

    # 통계 모달: 완료 기술 수 · 연구개발비 · RP
    click_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase10"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 통계: 완료 기술 1/9 · RP 0 RP(자정 적립 +21) · 연구개발비 ₩900,000 · 기술 효과 ×1.00 · ×1.06",
        text_of(page, '[data-testid="stats-research-done"]').strip() == "1/9"
        and text_of(page, '[data-testid="stats-research-rp"]').strip() == "0 RP"
        and "자정 적립 +21 RP" in page.locator('[data-testid="stats-phase10"]').inner_text()
        and text_of(page, '[data-testid="stats-research-cost"]').strip() == "₩900,000"
        and text_of(page, '[data-testid="stats-research-mods"]').strip() == "×1.00 · ×1.06",
        f"done={text_of(page, '[data-testid=\"stats-research-done\"]').strip()} mods={text_of(page, '[data-testid=\"stats-research-mods\"]').strip()}",
    )
    # 기업 관리 로드맵: Phase 10 완료 표기
    click_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"modal\"]').length === 0", timeout=8000)
    click_sel(page, '[data-testid="bottom-company"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    company_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 기업 관리: 로드맵 'Phase 1~10 구현 완료' · 연구개발 · 기술 트리 완료(예정 아님)",
        "Phase 1~10 구현 완료" in company_txt and "연구개발 · 기술 트리" in company_txt and "Phase 1~10 완료" in company_txt,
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
    env.pop("GEMINI_API_KEY", None)  # Phase 10 검증은 오프라인 경로만 사용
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
        log("프로덕션 서버 시작 (next start -p %d · Phase 10 오프라인 모드)…" % PORT)
        server = start_server()
        log("서버 준비 완료: " + BASE)
        with sync_playwright() as pw:
            storage = run_landscape(pw)
            run_active(pw)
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
        log("모든 Phase 10 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
