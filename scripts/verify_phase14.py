#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 14 (다중 공장 · 기업 그룹 · 승급 · v1.0.0 최종) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위 · 메인 흐름):
     - v0.13.0 세이브 마이그레이션 (group 없음 → { tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false } · 키 순서)
     - 기업 관리 모달: 기업 등급 배지(1단계 스타트업 공방) · 승급 진행 바 5단계(step-1 current, 2~5 locked) · 다음 등급 조건(EV 충족)
       · 로드맵 14/14 전 단계 완료 · 다중 공장 카드 3장(제1공장 가동 · 제2공장 설립 가능 · 제3공장 잠김 '제2공장 설립 후 해금')
       · 모든 버튼 44px · 모달 가로 오버플로 없음
     - 제2공장 설립 → 자금 −₩35,000,000(capital) · 지점 공장 장부가 반영(EV 보존) · 즉시 2단계 승급(보너스 ₩2,000,000) · 토스트
       · 승급 로그 · 현금 불변식
     - 자동화 Lv1→2 업그레이드 (−₩12,000,000 · 일일 순매출 ₩3,360,000 · 장부가 ₩47,000,000)
     - 제3공장 설립 (−₩80,000,000 · 일일 ₩6,000,000 · 가동 지점 일일 수익 ₩9,360,000)
     - 제2공장 가동 일시정지 → 가동 재개 토글 (가동 지점 일일 수익 ₩6,000,000 → ₩9,360,000)
       · 스크린샷 mobile-landscape-group-empire.png
     - 10x 배속 → 3일차 자정 지점 수익 자동 반영: 제2공장 Lv2 ₩3,360,000 + 제3공장 Lv1 ₩6,000,000 = ₩9,360,000
       · 일별 스냅샷 매출 포함 · 공장별 로그 · 현금 불변식
     - 저장 → 새로고침 복원 · 새 브라우저 프로세스 복원
     - 완성판 메인 가로 HUD 스크린샷 mobile-landscape-final-hud.png (v1.0.0 · 기업 등급 2단계)
  2) 변조 세이브 거부 (tier 6 / 엔딩 불일치 / 제3공장 단독 / 공장 이름 변조 / 레벨 4 / 4단계인데 제2공장 없음) → 새 게임 · 대조군은 정상 로드
  3) 모바일 세로 390×844 회귀: 기업 관리 모달 승급 바·공장 카드 렌더 · 버튼 44px · 가로 오버플로 없음
  4) PC 1280×800 회귀 (엔딩 달성 상태): 엔딩 배너 · 엔딩 카드 · 5단계 글로벌 제조 제국 · 제2·3공장 Lv3 · 대차대조표 지점 공장 ₩227,000,000
     · 통계 stats-phase14 · AI 보고 '기업 그룹' · 설정 푸터 v1.0.0 · 하단 바 'Phase 1~14 완성 · v1.0.0' · 스크린샷 desktop-final-v1.png
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v14-final/ 저장

실행: python3 scripts/verify_phase14.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v14-final"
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

V013 = json.loads((ROOT / "scripts" / "fixtures" / "v0.13.0-state.json").read_text(encoding="utf-8"))
DEFAULT_GROUP_KEYS = ["tier", "plants", "totalPlantRevenue", "endingAchieved"]
PLANT_KEYS = ["id", "name", "active", "level", "establishedDay"]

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
    print(f"[verify14] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify14] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                finance: { ...s.finance },
                accounting: {
                    dailySnapshots: s.accounting.dailySnapshots.map(d => ({ ...d })),
                    totalInvested: s.accounting.totalInvested,
                    totalWithdrawn: s.accounting.totalWithdrawn,
                    lastCloseRevenue: s.accounting.lastCloseRevenue,
                    lastCloseExpenses: s.accounting.lastCloseExpenses,
                },
                research: { rp: s.research.rp, unlockedTechs: s.research.unlockedTechs.slice() },
                clients: s.clients.map(c => ({ id: c.id, trust: c.trust, completedContracts: c.completedContracts })),
                market: {
                    playerShare: s.market.playerShare,
                    competitors: s.market.competitors.map(c => ({ ...c })),
                    activeEvent: s.market.activeEvent ? { ...s.market.activeEvent } : null,
                    eventHistory: s.market.eventHistory.map(e => ({ ...e })),
                },
                group: {
                    tier: s.group.tier,
                    plants: s.group.plants.map(p => ({ ...p })),
                    totalPlantRevenue: s.group.totalPlantRevenue,
                    endingAchieved: s.group.endingAchieved,
                },
                eventLog: s.eventLog.slice(0, 30).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v14-final/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage", with_group=None, extra_cash: int = 0) -> dict:
    """v0.13.0 픽스처(2일차 23:45 · group 없음) 시드. extra_cash 는 현금·누적 매출을 같은 금액만큼 늘려 현금 불변식 유지."""
    s = copy.deepcopy(fixture)
    s["clock"]["speed"] = speed
    s["settings"]["cameraMode"] = camera
    s["settings"]["sound"] = False
    s["settings"]["autosave"] = True
    s.pop("group", None)
    if with_group is not None:
        s["group"] = copy.deepcopy(with_group)
    if extra_cash:
        s["company"]["cash"] += extra_cash
        s["company"]["totalRevenue"] += extra_cash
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


def parse_won(text: str) -> int:
    """'₩9,360,000/일' 또는 '-₩35,000,000' → 정수 원"""
    neg = "-" in text
    digits = "".join(ch for ch in text if ch.isdigit())
    v = int(digits) if digits else 0
    return -v if neg else v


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


def default_group(st: dict) -> bool:
    return (
        st["group"]["tier"] == 1
        and st["group"]["plants"] == []
        and st["group"]["totalPlantRevenue"] == 0
        and st["group"]["endingAchieved"] is False
        and list(st["group"].keys()) == DEFAULT_GROUP_KEYS
    )


def plant_obj(pid: str, level: int, active: bool = True, day: int = 2) -> dict:
    name = "안산 자동화 제2공장" if pid == "plant-2" else "평택 스마트 제3공장"
    return {"id": pid, "name": name, "active": active, "level": level, "establishedDay": day}


def build_ending_state() -> dict:
    """PC 회귀용 엔딩(5단계 · 제2·3공장 Lv3) 상태 — v0.13.0 픽스처 기반, 저장 검증을 통과하는 유효 상태."""
    s = make_seed(V013, speed=0, camera="manage", extra_cash=400_000_000)
    s["group"] = {
        "tier": 5,
        "plants": [plant_obj("plant-2", 3, True, 2), plant_obj("plant-3", 3, True, 2)],
        "totalPlantRevenue": 12_000_000,
        "endingAchieved": True,
    }
    s["clients"][0]["completedContracts"] = 5
    s["research"]["unlockedTechs"] = ["auto-feeder", "predictive-maint", "smart-factory"]
    s["market"]["playerShare"] = 38.0
    shares = [21.0, 20.5, 20.5]
    for i, c in enumerate(s["market"]["competitors"]):
        c["share"] = shares[i]
        c["growthDelta"] = 0
    return s


def open_company(page, *, tap: bool = True) -> None:
    if tap:
        tap_sel(page, '[data-testid="bottom-company"]')
    else:
        click_sel(page, '[data-testid="bottom-company"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="company-content"]', timeout=10000)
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


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 14 다중 공장·기업 그룹·승급·v1.0.0 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    # v0.13.0 세이브 (2일차 23:45 · group 없음) + 현금·매출 +₩1억 2,000만 (불변식 유지 · 설립·업그레이드·제3공장 여유)
    ctx.add_init_script(seed_init_script(make_seed(V013, extra_cash=120_000_000)))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check(
        "[가로] 레이아웃 = landscape · v1.0.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "1.0.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.13.0 세이브 마이그레이션: group 기본값 보강 — { tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false } · 키 순서 · 현금/매출/지출 유지",
        default_group(st)
        and st["cash"] == 159_600_000 and st["revenue"] == 120_000_000 and st["expenses"] == 10_400_000 and st["day"] == 2
        and st["market"]["playerShare"] == 25.5 and cash_invariant(st),
        f"group={st['group']} cash={st['cash']}",
    )
    check(
        "[가로] HUD 버전 칩 v1.0.0 표시",
        text_of(page, '[data-testid="hud-version"]').strip() == "v1.0.0",
        text_of(page, '[data-testid="hud-version"]').strip(),
    )

    # ── 기업 관리 모달 열기 ──
    open_company(page)
    check(
        "[가로] 기업 관리 모달: 기업 등급 배지 '1단계 · 스타트업 공방' · 승급 바 5단계(1 current · 2~5 locked) · EV 조건 충족으로 진행률 100%",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "1단계 · 스타트업 공방"
        and attr_of(page, '[data-testid="group-tier-bar"]', "data-tier") == "1"
        and attr_of(page, '[data-testid="group-tier-bar"]', "data-step-pct") == "0"
        and attr_of(page, '[data-testid="tier-step-1"]', "data-state") == "current"
        and all(attr_of(page, f'[data-testid="tier-step-{k}"]', "data-state") == "locked" for k in (2, 3, 4, 5))
        and all(page.locator(f'[data-testid="tier-step-{k}"]').count() == 1 for k in (1, 2, 3, 4, 5))
        and text_of(page, '[data-testid="tier-step-5"]').find("엔딩") >= 0
        and text_of(page, '[data-testid="tier-progress-pct"]').strip() == "다음 등급까지 100%",
        f"badge='{text_of(page, '[data-testid=\"group-tier-badge\"]').strip()}' pct='{text_of(page, '[data-testid=\"tier-progress-pct\"]').strip()}'",
    )
    check(
        "[가로] 다음 등급 '중소 정밀 제조사' 조건: EV 충족(data-met=true) · '조건 충족 — 다음 자정 자동 승급!' 배지",
        text_of(page, '[data-testid="tier-next-name"]').strip() == "중소 정밀 제조사"
        and attr_of(page, '[data-testid="tier-req-ev"]', "data-met") == "true"
        and "기업가치 (EV)" in text_of(page, '[data-testid="tier-req-ev"]')
        and "₩80,000,000" in text_of(page, '[data-testid="tier-req-ev"]')
        and "조건 충족" in text_of(page, '[data-testid="tier-next-ready"]')
        and "자동 승급" in text_of(page, '[data-testid="tier-next-ready"]'),
        text_of(page, '[data-testid="tier-req-ev"]').replace("\n", " "),
    )
    check(
        "[가로] 로드맵 14/14 전 단계 완료: data-completed=14 · '14 / 14 완료 · v1.0.0' · 14단계 모두 done · 'Phase 1~14 전 단계 완료'",
        attr_of(page, '[data-testid="roadmap-progress"]', "data-completed") == "14"
        and "14 / 14 완료" in text_of(page, '[data-testid="roadmap-progress"]')
        and "v1.0.0" in text_of(page, '[data-testid="roadmap-progress"]')
        and "Phase 1~14 전 단계 완료" in text_of(page, '[data-testid="modal"]')
        and all(page.locator(f'[data-testid="roadmap-phase-{k}"]').count() == 1 and attr_of(page, f'[data-testid="roadmap-phase-{k}"]', "data-status") == "done" for k in range(1, 15))
        and "다중 공장 · 기업 그룹 · 승급" in text_of(page, '[data-testid="roadmap-phase-14"]'),
    )
    check(
        "[가로] 다중 공장 카드 3장(초기): 제1공장 본사 가동 중 · 제2공장 미설립(설립 버튼 활성 '제2공장 설립 · ₩35,000,000') · 제3공장 미설립 잠김(🔒 '제2공장 설립 후 해금')",
        page.locator('[data-testid="plant-card-plant-1"]').count() == 1
        and attr_of(page, '[data-testid="plant-card-plant-1"]', "data-established") == "true"
        and attr_of(page, '[data-testid="plant-card-plant-1"]', "data-active") == "true"
        and "가동 중" in text_of(page, '[data-testid="plant-status-plant-1"]')
        and attr_of(page, '[data-testid="plant-card-plant-2"]', "data-established") == "false"
        and text_of(page, '[data-testid="plant-status-plant-2"]').strip() == "미설립"
        and "제2공장 설립 · ₩35,000,000" in text_of(page, '[data-testid="plant-establish-plant-2"]')
        and not page.locator('[data-testid="plant-establish-plant-2"]').is_disabled()
        and attr_of(page, '[data-testid="plant-card-plant-3"]', "data-established") == "false"
        and text_of(page, '[data-testid="plant-status-plant-3"]').strip() == "미설립"
        and "🔒" in text_of(page, '[data-testid="plant-establish-plant-3"]')
        and "제2공장 설립 후 해금" in text_of(page, '[data-testid="plant-establish-plant-3"]')
        and page.locator('[data-testid="plant-establish-plant-3"]').is_disabled()
        and page.locator('[data-testid="plant-upgrade-plant-2"]').count() == 0
        and page.locator('[data-testid="plant-toggle-plant-2"]').count() == 0,
    )
    btn_boxes = {
        "establish2": box_of(page, '[data-testid="plant-establish-plant-2"]'),
        "establish3": box_of(page, '[data-testid="plant-establish-plant-3"]'),
    }
    check(
        "[가로] 공장 버튼 44px 이상 · 모달 가로 오버플로 없음",
        all(b is not None and b["height"] >= 43.5 for b in btn_boxes.values()) and modal_no_hscroll(page),
        "h=" + "/".join(f"{round(b['height'], 1)}" if b else "None" for b in btn_boxes.values()),
    )

    # EV 기준값 (UI 표시값)
    ev_before = parse_won(text_of(page, '[data-testid="group-stat-ev"]'))
    report["metrics"]["ev_before"] = ev_before
    pre = state(page)

    # ── 제2공장 설립 → 즉시 2단계 승급 ──
    modal_scroll(page, target_sel='[data-testid="plant-establish-plant-2"]', offset=150)
    tap_sel(page, '[data-testid="plant-establish-plant-2"]')
    page.wait_for_timeout(150)
    toast1 = text_of(page, '[data-testid="toast"]')
    st1 = state(page)
    g1 = st1["group"]
    ev_after1 = parse_won(text_of(page, '[data-testid="group-stat-ev"]'))
    expected_plant2 = {"id": "plant-2", "name": "안산 자동화 제2공장", "active": True, "level": 1, "establishedDay": 2}
    check(
        "[가로] 제2공장 설립: ₩35,000,000 capital 차감 · group.plants[0] Lv1 가동(2일차 설립) · 설립 로그(−₩35,000,000)",
        len(g1["plants"]) == 1
        and g1["plants"][0] == expected_plant2
        and list(g1["plants"][0].keys()) == PLANT_KEYS
        and st1["breakdown"]["capital"] == pre["breakdown"]["capital"] + 35_000_000
        and st1["expenses"] == pre["expenses"] + 35_000_000
        and any(e["type"] == "group" and "지점 공장 설립 — 안산 자동화 제2공장" in e["message"] and e.get("amount") == -35_000_000 for e in st1["eventLog"]),
        f"plants={g1['plants']}",
    )
    check(
        "[가로] 설립 즉시 자동 승급: 1→2단계 중소 정밀 제조사 · 보너스 ₩2,000,000(현금·매출) · 승급 로그 · EV = 설립 전 + ₩2,000,000 (설립비는 장부가로 자산 대체 → EV 보존) · 현금 불변식",
        g1["tier"] == 2 and g1["endingAchieved"] is False
        and st1["cash"] == pre["cash"] - 35_000_000 + 2_000_000
        and st1["revenue"] == pre["revenue"] + 2_000_000
        and ev_after1 == ev_before + 2_000_000
        and any(e["type"] == "group" and "기업 승급 — 중소 정밀 제조사" in e["message"] and e.get("amount") == 2_000_000 for e in st1["eventLog"])
        and cash_invariant(st1),
        f"cash={st1['cash']} ev {ev_before}→{ev_after1} tier={g1['tier']}",
    )
    check(
        "[가로] 설립 후 UI 갱신: 등급 배지 '2단계 · 중소 정밀 제조사' · step-1 done·step-2 current · 제2공장 카드 가동 중 Lv1 ₩2,400,000/일 장부가 ₩35,000,000 · 버튼(업그레이드 Lv2 ₩12,000,000 · 가동 일시정지) · 승급 토스트",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "2단계 · 중소 정밀 제조사"
        and attr_of(page, '[data-testid="group-tier-bar"]', "data-tier") == "2"
        and attr_of(page, '[data-testid="tier-step-1"]', "data-state") == "done"
        and attr_of(page, '[data-testid="tier-step-2"]', "data-state") == "current"
        and attr_of(page, '[data-testid="tier-step-3"]', "data-state") == "locked"
        and attr_of(page, '[data-testid="plant-card-plant-2"]', "data-established") == "true"
        and attr_of(page, '[data-testid="plant-card-plant-2"]', "data-active") == "true"
        and attr_of(page, '[data-testid="plant-card-plant-2"]', "data-level") == "1"
        and text_of(page, '[data-testid="plant-status-plant-2"]').strip() == "가동 중"
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv1"
        and text_of(page, '[data-testid="plant-daily-rev-plant-2"]').strip() == "₩2,400,000/일"
        and text_of(page, '[data-testid="plant-book-plant-2"]').strip() == "₩35,000,000"
        and "자동화 Lv2 · ₩12,000,000" in text_of(page, '[data-testid="plant-upgrade-plant-2"]')
        and text_of(page, '[data-testid="plant-toggle-plant-2"]').strip() == "가동 일시정지"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩2,400,000"
        and text_of(page, '[data-testid="group-stat-plants"]').strip() == "2 / 3곳"
        and ("승급" in toast1 or "제2공장 설립" in toast1),
        f"toast='{toast1[:60]}'",
    )
    wait_toast_gone(page)

    # ── 제2공장 자동화 Lv1→2 업그레이드 ──
    pre = state(page)
    modal_scroll(page, target_sel='[data-testid="plant-upgrade-plant-2"]', offset=150)
    tap_sel(page, '[data-testid="plant-upgrade-plant-2"]')
    page.wait_for_timeout(150)
    toast2 = text_of(page, '[data-testid="toast"]')
    st2 = state(page)
    check(
        "[가로] 제2공장 자동화 Lv1→2: ₩12,000,000 capital · Lv2 · 일일 순매출 ₩3,360,000(×1.4) · 장부가 ₩47,000,000 · 로그 · 현금 불변식",
        st2["group"]["plants"][0]["level"] == 2
        and st2["cash"] == pre["cash"] - 12_000_000
        and st2["breakdown"]["capital"] == pre["breakdown"]["capital"] + 12_000_000
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv2"
        and text_of(page, '[data-testid="plant-daily-rev-plant-2"]').strip() == "₩3,360,000/일"
        and text_of(page, '[data-testid="plant-book-plant-2"]').strip() == "₩47,000,000"
        and "자동화 Lv3 · ₩22,000,000" in text_of(page, '[data-testid="plant-upgrade-plant-2"]')
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩3,360,000"
        and any(e["type"] == "group" and "자동화 업그레이드 완료 — Lv2" in e["message"] and e.get("amount") == -12_000_000 for e in st2["eventLog"])
        and "업그레이드" in toast2
        and cash_invariant(st2),
        f"toast='{toast2[:50]}' cash={st2['cash']}",
    )
    wait_toast_gone(page)

    # ── 제3공장 설립 (제2공장 설립 후 해금) ──
    pre = state(page)
    modal_scroll(page, target_sel='[data-testid="plant-establish-plant-3"]', offset=150)
    check(
        "[가로] 제3공장 해금: 버튼 활성('평택 스마트 제3공장 설립 · ₩80,000,000') · 잠금 안내 없음",
        not page.locator('[data-testid="plant-establish-plant-3"]').is_disabled()
        and "제3공장 설립 · ₩80,000,000" in text_of(page, '[data-testid="plant-establish-plant-3"]')
        and "🔒" not in text_of(page, '[data-testid="plant-establish-plant-3"]'),
        text_of(page, '[data-testid="plant-establish-plant-3"]').strip(),
    )
    tap_sel(page, '[data-testid="plant-establish-plant-3"]')
    page.wait_for_timeout(150)
    toast3 = text_of(page, '[data-testid="toast"]')
    st3 = state(page)
    check(
        "[가로] 제3공장 설립: ₩80,000,000 capital · 평택 스마트 제3공장 Lv1 가동 · 두 공장 일일 수익 ₩9,360,000 (3.36M + 6.0M) · 2단계 유지(3단계 요건 미달) · 현금 불변식",
        len(st3["group"]["plants"]) == 2
        and st3["group"]["plants"][1] == {"id": "plant-3", "name": "평택 스마트 제3공장", "active": True, "level": 1, "establishedDay": 2}
        and st3["cash"] == pre["cash"] - 80_000_000
        and st3["breakdown"]["capital"] == pre["breakdown"]["capital"] + 80_000_000
        and st3["group"]["tier"] == 2
        and text_of(page, '[data-testid="plant-status-plant-3"]').strip() == "가동 중"
        and text_of(page, '[data-testid="plant-daily-rev-plant-3"]').strip() == "₩6,000,000/일"
        and text_of(page, '[data-testid="plant-book-plant-3"]').strip() == "₩80,000,000"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩9,360,000"
        and text_of(page, '[data-testid="group-stat-plants"]').strip() == "3 / 3곳"
        and "제3공장 설립" in toast3
        and any(e["type"] == "group" and "지점 공장 설립 — 평택 스마트 제3공장" in e["message"] and e.get("amount") == -80_000_000 for e in st3["eventLog"])
        and cash_invariant(st3),
        f"toast='{toast3[:50]}' cash={st3['cash']}",
    )
    wait_toast_gone(page)

    # ── 가동/일시중지 토글 ──
    pre = state(page)
    modal_scroll(page, target_sel='[data-testid="plant-toggle-plant-2"]', offset=150)
    tap_sel(page, '[data-testid="plant-toggle-plant-2"]')
    page.wait_for_timeout(150)
    toast4 = text_of(page, '[data-testid="toast"]')
    st4 = state(page)
    check(
        "[가로] 제2공장 가동 일시정지: active false · 가동 지점 일일 수익 ₩6,000,000(제3공장만) · 상태 '일시중지' · 버튼 '가동 재개' · 자금 변동 없음 · 현금 불변식",
        st4["group"]["plants"][0]["active"] is False
        and st4["cash"] == pre["cash"] and st4["expenses"] == pre["expenses"]
        and text_of(page, '[data-testid="plant-status-plant-2"]').strip() == "일시중지"
        and attr_of(page, '[data-testid="plant-card-plant-2"]', "data-active") == "false"
        and text_of(page, '[data-testid="plant-toggle-plant-2"]').strip() == "가동 재개"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩6,000,000"
        and "일시중지" in toast4
        and any(e["type"] == "group" and "가동 일시중지" in e["message"] for e in st4["eventLog"])
        and cash_invariant(st4),
        f"toast='{toast4[:50]}'",
    )
    wait_toast_gone(page)
    tap_sel(page, '[data-testid="plant-toggle-plant-2"]')
    page.wait_for_timeout(150)
    wait_toast_gone(page)
    st5 = state(page)
    check(
        "[가로] 제2공장 가동 재개: active true · 두 공장 일일 수익 ₩9,360,000 복귀 · 상태 '가동 중' · 버튼 '가동 일시정지'",
        st5["group"]["plants"][0]["active"] is True
        and text_of(page, '[data-testid="plant-status-plant-2"]').strip() == "가동 중"
        and text_of(page, '[data-testid="plant-toggle-plant-2"]').strip() == "가동 일시정지"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩9,360,000"
        and st5["group"]["tier"] == 2,
    )

    # ── 스크린샷: 기업 관리 (승급 바 · 다중 공장) ──
    modal_scroll(page, target_sel='[data-testid="group-tier-bar"]', offset=6)
    shot(page, "mobile-landscape-group-empire.png")
    modal_scroll(page, target_sel='[data-testid="group-plants"]', offset=4)
    shot(page, "mobile-landscape-group-plants.png")
    close_modal(page)

    # ── 10x 배속 → 3일차 자정: 지점 공장 수익 자동 반영 ──
    pre_mid = state(page)
    report["metrics"]["pre_midnight_cash"] = pre_mid["cash"]
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day >= 3", timeout=30000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    st6 = state(page)
    snap2 = st6["accounting"]["dailySnapshots"][-1] if st6["accounting"]["dailySnapshots"] else None
    check(
        "[가로] 자정 지점 수익 자동 반영: 제2공장 Lv2 ₩3,360,000 + 제3공장 Lv1 ₩6,000,000 = 누적 지점 수익 ₩9,360,000 · 공장별 group 로그",
        st6["day"] >= 3 and st6["group"]["totalPlantRevenue"] == 9_360_000
        and any(e["type"] == "group" and e["message"] == "지점 공장 일일 순매출 — 안산 자동화 제2공장 Lv2 ₩3,360,000 입금 (2일차 마감)" and e.get("amount") == 3_360_000 for e in st6["eventLog"])
        and any(e["type"] == "group" and e["message"] == "지점 공장 일일 순매출 — 평택 스마트 제3공장 Lv1 ₩6,000,000 입금 (2일차 마감)" and e.get("amount") == 6_000_000 for e in st6["eventLog"]),
        f"day={st6['day']} totalPlantRevenue={st6['group']['totalPlantRevenue']}",
    )
    check(
        "[가로] 일별 스냅샷(2일차 마감) 매출에 지점 수익 포함(≥ ₩9,360,000) · 현금 불변식 유지 · 2단계 유지",
        snap2 is not None and snap2["day"] == 2 and snap2["revenue"] >= 9_360_000
        and st6["revenue"] > pre_mid["revenue"] and cash_invariant(st6) and st6["group"]["tier"] == 2,
        f"snap={snap2}",
    )

    # ── 저장 → 새로고침 복원 ──
    flush = page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    check("[가로] 즉시 저장(flushSave) 성공", bool(flush and flush.get("saved")), str(flush))
    pre_reload = state(page)
    report["metrics"]["reload_cash"] = pre_reload["cash"]
    page.reload(wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st_r = state(page)
    check(
        "[가로] 새로고침 복원: 2단계 · 제2공장 Lv2 가동 · 제3공장 Lv1 가동 · 누적 지점 수익 ₩9,360,000 · 현금·3일차 유지 · 현금 불변식",
        st_r["group"]["tier"] == 2 and not st_r["group"]["endingAchieved"]
        and st_r["group"]["plants"] == [plant_obj("plant-2", 2, True, 2), plant_obj("plant-3", 1, True, 2)]
        and st_r["group"]["totalPlantRevenue"] == 9_360_000
        and st_r["cash"] == pre_reload["cash"] and st_r["day"] == pre_reload["day"] and st_r["speed"] == 0
        and cash_invariant(st_r)
        and page.locator('[data-testid="ending-banner"]').count() == 0,
        f"tier={st_r['group']['tier']} plants={st_r['group']['plants']} cash={st_r['cash']}",
    )

    # ── 완성판 메인 가로 HUD 스크린샷 ──
    page.wait_for_timeout(400)
    shot(page, "mobile-landscape-final-hud.png")
    open_company(page)
    check(
        "[가로] 새로고침 후 기업 관리: 등급 배지 2단계 · 제2공장 Lv2·제3공장 Lv1 카드 · 로드맵 14/14 유지",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "2단계 · 중소 정밀 제조사"
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv2"
        and text_of(page, '[data-testid="plant-level-plant-3"]').strip() == "Lv1"
        and attr_of(page, '[data-testid="roadmap-progress"]', "data-completed") == "14"
        and text_of(page, '[data-testid="group-plant-total-revenue"]').strip() == "₩9,360,000",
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
    exp_cash = report["metrics"].get("reload_cash")
    check(
        "[복원] Phase 14 상태 유지: 2단계 · 제2공장 Lv2·제3공장 Lv1 가동 · 누적 지점 수익 ₩9,360,000 · 현금 유지 · 현금 불변식",
        st["group"]["tier"] == 2
        and st["group"]["plants"] == [plant_obj("plant-2", 2, True, 2), plant_obj("plant-3", 1, True, 2)]
        and st["group"]["totalPlantRevenue"] == 9_360_000
        and exp_cash is not None and st["cash"] == exp_cash
        and st["day"] >= 3 and cash_invariant(st),
        f"cash={st['cash']} plants={st['group']['plants']}",
    )
    open_company(page)
    check(
        "[복원] 기업 관리: 2단계 중소 정밀 제조사 · 보유 공장 3/3곳 · 일일 지점 수익 ₩9,360,000 · 공장 카드 Lv2/Lv1",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "2단계 · 중소 정밀 제조사"
        and text_of(page, '[data-testid="group-stat-plants"]').strip() == "3 / 3곳"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩9,360,000"
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv2"
        and text_of(page, '[data-testid="plant-level-plant-3"]').strip() == "Lv1",
    )
    close_modal(page)
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (group tier 6 / 엔딩 불일치 / 제3공장 단독 / 이름 변조 / 레벨 4 / 4단계 제2공장 없음) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_seed(tag: str, st: dict):
        ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
        ctx.set_default_timeout(60000)
        ctx.add_init_script(seed_init_script(st))
        page = ctx.new_page()
        attach_errors(page, f"[{tag}] ")
        page.goto(BASE, wait_until="domcontentloaded")
        wait_ready(page)
        wait_frames(page, 2)
        s = state(page)
        page.wait_for_timeout(150)
        return ctx, page, s

    def is_new_game(s):
        return (
            s["ticks"] <= 60 and s["day"] == 1 and s["cash"] == 50_000_000 and default_group(s)
            and s["market"]["playerShare"] == 26.3 and s["inventory"]["rawMaterial"] == 120 and s["research"]["rp"] == 20
        )

    cases = [
        ("T1", "group.tier = 6 (범위 1~5 초과)", {"tier": 6, "plants": [], "totalPlantRevenue": 0, "endingAchieved": False}),
        ("T2", "endingAchieved true 인데 tier 2 (불일치)", {"tier": 2, "plants": [], "totalPlantRevenue": 0, "endingAchieved": True}),
        ("T3", "제3공장 단독 설립 (제2공장 없음 — 선행 공장 오류)", {"tier": 1, "plants": [plant_obj("plant-3", 1)], "totalPlantRevenue": 0, "endingAchieved": False}),
        ("T4", "공장 이름 변조('안산 공장')", {"tier": 1, "plants": [dict(plant_obj("plant-2", 1), name="안산 공장")], "totalPlantRevenue": 0, "endingAchieved": False}),
        ("T5", "공장 자동화 레벨 4 (1~3 초과)", {"tier": 1, "plants": [plant_obj("plant-2", 4)], "totalPlantRevenue": 0, "endingAchieved": False}),
        ("T6", "tier 4 인데 제2공장 없음", {"tier": 4, "plants": [], "totalPlantRevenue": 0, "endingAchieved": False}),
    ]
    for tag, desc, grp in cases:
        ctx, page, s = fresh_after_seed(tag, make_seed(V013, with_group=grp))
        check(f"[변조] {desc} → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · group 기본값)", is_new_game(s), f"day={s['day']} cash={s['cash']} group={s['group']}")
        errs = [e for e in report["console_errors"] if e.startswith(f"[{tag}]")]
        perrs = [e for e in report["page_errors"] if e.startswith(f"[{tag}]")]
        check(f"[변조] {tag}: pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
        ctx.close()

    # 대조군: 정상 group (2단계 · 제2공장 Lv2) 은 그대로 로드
    ok_grp = {"tier": 2, "plants": [plant_obj("plant-2", 2)], "totalPlantRevenue": 2_400_000, "endingAchieved": False}
    ctx, page, s = fresh_after_seed("T7", make_seed(V013, with_group=ok_grp))
    check(
        "[대조군] 정상 group(2단계 · 제2공장 Lv2 · 누적 지점 수익 ₩2,400,000) → 그대로 불러오기(2일차 · 현금 ₩39,600,000 · group 유지)",
        s["day"] == 2 and s["cash"] == 39_600_000 and s["group"]["tier"] == 2 and s["group"]["plants"] == [plant_obj("plant-2", 2)] and s["group"]["totalPlantRevenue"] == 2_400_000,
        f"day={s['day']} cash={s['cash']} group={s['group']}",
    )
    errs = [e for e in report["console_errors"] if e.startswith("[T7]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[T7]")]
    check("[대조군] pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    ctx.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 (기업 관리 모달 · 승급 바 · 공장 카드) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    grp = {"tier": 2, "plants": [plant_obj("plant-2", 1)], "totalPlantRevenue": 0, "endingAchieved": False}
    ctx.add_init_script(seed_init_script(make_seed(V013, with_group=grp, extra_cash=50_000_000)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    st = state(page)
    check(
        "[세로] 레이아웃 = portrait · 가로 오버플로 없음 · group 유지(2단계 · 제2공장)",
        u["layout"] == "portrait"
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["group"]["tier"] == 2 and len(st["group"]["plants"]) == 1,
    )
    open_company(page, tap=True)
    check(
        "[세로] 기업 관리 모달: 등급 배지 2단계 · 승급 바 5단계 · 제2공장 카드(가동 중 Lv1) · 제3공장 설립 버튼 활성 · 모달 가로 오버플로 없음",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "2단계 · 중소 정밀 제조사"
        and all(page.locator(f'[data-testid="tier-step-{k}"]').count() == 1 for k in (1, 2, 3, 4, 5))
        and attr_of(page, '[data-testid="tier-step-2"]', "data-state") == "current"
        and text_of(page, '[data-testid="plant-status-plant-2"]').strip() == "가동 중"
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv1"
        and not page.locator('[data-testid="plant-establish-plant-3"]').is_disabled()
        and modal_no_hscroll(page),
        f"badge='{text_of(page, '[data-testid=\"group-tier-badge\"]').strip()}' p3disabled={page.locator('[data-testid=\"plant-establish-plant-3\"]').is_disabled()} hscroll={not modal_no_hscroll(page)}",
    )
    modal_scroll(page, target_sel='[data-testid="plant-toggle-plant-2"]', offset=200)
    b_up = box_of(page, '[data-testid="plant-upgrade-plant-2"]')
    b_tg = box_of(page, '[data-testid="plant-toggle-plant-2"]')
    check(
        "[세로] 공장 업그레이드·가동 토글 버튼 44px 이상 · 두 버튼 모두 표시",
        b_up is not None and b_up["height"] >= 43.5 and b_tg is not None and b_tg["height"] >= 43.5,
        f"up={round(b_up['height'], 1) if b_up else None} toggle={round(b_tg['height'], 1) if b_tg else None}",
    )
    modal_scroll(page, top=True)
    b_close = box_of(page, '[data-testid="modal-close"]')
    check("[세로] 모달 닫기 버튼 표시 · 36px 이상", b_close is not None and b_close["height"] >= 35.5, f"h={round(b_close['height'], 1) if b_close else None}")
    close_modal(page, tap=True)
    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("[세로] pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 5단계: PC 1280×800 회귀 (엔딩 달성 상태) ──────────────────────────
def run_desktop(p):
    log("═══ [5] PC 1280×800 회귀 검증 (엔딩 달성 5단계 · 글로벌 제조 제국 · v1.0.0) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(build_ending_state()))
    page = ctx.new_page()
    attach_errors(page, "[D] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    st = state(page)
    check(
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 엔딩 상태 로드(5단계 · 두 공장 Lv3 · endingAchieved)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["group"]["tier"] == 5 and st["group"]["endingAchieved"] is True and len(st["group"]["plants"]) == 2
        and st["group"]["plants"][0]["level"] == 3 and st["group"]["plants"][1]["level"] == 3,
    )
    check(
        "[PC] 엔딩 축하 배너(ending-banner) 표시: '글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩!' · 보유 공장 3곳 · 계속 플레이 가능 · 버튼 44px",
        page.locator('[data-testid="ending-banner"]').count() == 1
        and "글로벌 제조 제국 달성" in text_of(page, '[data-testid="ending-banner"]')
        and "보유 공장 3곳" in text_of(page, '[data-testid="ending-banner"]')
        and "계속 플레이 가능" in text_of(page, '[data-testid="ending-banner"]')
        and box_of(page, '[data-testid="ending-banner-close"]')["height"] >= 43.5
        and box_of(page, '[data-testid="ending-banner-open"]')["height"] >= 43.5,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: 'Phase 1~14 완성 · v1.0.0' 표시 · P14 예정 배지 없음",
        "Phase 1~14 완성 · v1.0.0" in bb_text and "P14" not in bb_text,
        bb_text.replace("\n", " ")[-70:],
    )

    # 엔딩 배너 → 기업 관리 열기
    click_sel(page, '[data-testid="ending-banner-open"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="company-content"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 기업 관리(엔딩): 배지 '5단계 · 글로벌 제조 제국' · 엔딩 배지 · 엔딩 카드 · step 1~4 done·5 current · '최종 등급 달성' · tier-max 문구",
        text_of(page, '[data-testid="group-tier-badge"]').strip() == "5단계 · 글로벌 제조 제국"
        and page.locator('[data-testid="group-ending-badge"]').count() == 1
        and page.locator('[data-testid="group-ending-card"]').count() == 1
        and "글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩!" in text_of(page, '[data-testid="group-ending-card"]')
        and "계속 플레이" in text_of(page, '[data-testid="group-ending-card"]')
        and all(attr_of(page, f'[data-testid="tier-step-{k}"]', "data-state") == "done" for k in (1, 2, 3, 4))
        and attr_of(page, '[data-testid="tier-step-5"]', "data-state") == "current"
        and attr_of(page, '[data-testid="group-tier-bar"]', "data-tier") == "5"
        and attr_of(page, '[data-testid="group-tier-bar"]', "data-step-pct") == "100"
        and text_of(page, '[data-testid="tier-progress-pct"]').strip() == "최종 등급 달성"
        and page.locator('[data-testid="tier-max"]').count() == 1
        and "글로벌 제조 제국" in text_of(page, '[data-testid="tier-max"]')
        and page.locator('[data-testid="tier-next"]').count() == 0,
    )
    check(
        "[PC] 엔딩 그룹 지표: 보유 공장 '3 / 3곳' · 가동 지점 일일 수익 ₩15,960,000 (제2공장 Lv3 ₩4,560,000 + 제3공장 Lv3 ₩11,400,000) · 누적 지점 수익 ₩12,000,000",
        text_of(page, '[data-testid="group-stat-plants"]').strip() == "3 / 3곳"
        and text_of(page, '[data-testid="group-daily-plant-revenue"]').strip() == "₩15,960,000"
        and text_of(page, '[data-testid="group-plant-total-revenue"]').strip() == "₩12,000,000"
        and text_of(page, '[data-testid="plant-level-plant-2"]').strip() == "Lv3"
        and text_of(page, '[data-testid="plant-daily-rev-plant-2"]').strip() == "₩4,560,000/일"
        and text_of(page, '[data-testid="plant-book-plant-2"]').strip() == "₩69,000,000"
        and text_of(page, '[data-testid="plant-level-plant-3"]').strip() == "Lv3"
        and text_of(page, '[data-testid="plant-daily-rev-plant-3"]').strip() == "₩11,400,000/일"
        and text_of(page, '[data-testid="plant-book-plant-3"]').strip() == "₩158,000,000"
        and "최고 레벨 Lv3" in text_of(page, '[data-testid="plant-upgrade-plant-2"]')
        and page.locator('[data-testid="plant-upgrade-plant-3"]').is_disabled()
        and text_of(page, '[data-testid="plant-toggle-plant-3"]').strip() == "가동 일시정지",
    )
    modal_scroll(page, top=True)
    shot(page, "desktop-final-v1.png")
    close_modal(page, tap=False)
    check(
        "[PC] 모달을 닫으면 엔딩 배너가 다시 보임(모달 열려 있을 때는 배너를 숨겨 헤더 가림 방지) · 배너 닫기 후 사라짐",
        page.locator('[data-testid="ending-banner"]').count() == 1,
    )
    click_sel(page, '[data-testid="ending-banner-close"]')
    page.wait_for_timeout(150)
    check("[PC] 엔딩 배너 닫기 → 사라짐 · HUD 유지", page.locator('[data-testid="ending-banner"]').count() == 0 and page.locator('[data-testid="bottom-bar"]').count() == 1)

    # 대차대조표 (재무 → 투자·자산): 지점 공장 장부가 ₩227,000,000
    click_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="finance-content"]', timeout=10000)
    click_sel(page, '[data-testid="finance-tab-invest"]')
    page.wait_for_selector('[data-testid="finance-tab-panel-invest"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[PC] 대차대조표: 지점 공장 장부가 ₩227,000,000 (제2공장 ₩69,000,000 + 제3공장 ₩158,000,000) · 고정자산에 합산 · 현금 불변식 일치",
        text_of(page, '[data-testid="balance-plants"]').strip() == "₩227,000,000"
        and "현금 불변식 일치" in text_of(page, '[data-testid="balance-cash-balanced"]')
        and parse_won(text_of(page, '[data-testid="balance-fixed-assets"]')) == parse_won(text_of(page, '[data-testid="balance-machines"]')) + parse_won(text_of(page, '[data-testid="balance-warehouse"]')) + parse_won(text_of(page, '[data-testid="balance-trucks"]')) + parse_won(text_of(page, '[data-testid="balance-land"]')) + 227_000_000,
        text_of(page, '[data-testid="balance-plants"]').strip(),
    )
    close_modal(page, tap=False)

    # 통계: stats-phase14
    click_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="stats-phase14"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 통계 stats-phase14: 기업 등급 '5단계 · 글로벌 제조 제국' · 보유 공장 '3곳 · 가동 지점 2곳' · 지점 일일 수익 '₩15,960,000/일' · '🏆 엔딩 달성'",
        text_of(page, '[data-testid="stats-group-tier"]').strip() == "5단계 · 글로벌 제조 제국"
        and text_of(page, '[data-testid="stats-group-plants"]').strip() == "3곳 · 가동 지점 2곳"
        and text_of(page, '[data-testid="stats-group-daily"]').strip() == "₩15,960,000/일"
        and text_of(page, '[data-testid="stats-group-ending"]').strip() == "🏆 엔딩 달성"
        and "누적 지점 수익 ₩12,000,000" in text_of(page, '[data-testid="stats-phase14"]')
        and "매일 자정 자동 입금" in text_of(page, '[data-testid="stats-phase14"]'),
        f"tier='{text_of(page, '[data-testid=\"stats-group-tier\"]').strip()}' ending='{text_of(page, '[data-testid=\"stats-group-ending\"]').strip()}'",
    )
    close_modal(page, tap=False)

    # AI 보고: 기업 그룹 스탯 카드
    click_sel(page, '[data-testid="bottom-ai"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(400)
    ai_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] AI 보고: '기업 그룹' 스탯 카드 — '5단계 · 글로벌 제조 제국' · '보유 공장 3곳 (가동 지점 2곳)' · '🏆 엔딩 달성' · 헤드라인에 기업 등급·보유 공장 수",
        "기업 그룹" in ai_txt and "5단계 · 글로벌 제조 제국" in ai_txt and "보유 공장 3곳 (가동 지점 2곳)" in ai_txt
        and "일일 지점 수익 ₩15,960,000" in ai_txt and "🏆 엔딩 달성" in ai_txt
        and "기업 등급 글로벌 제조 제국(보유 공장 3곳)" in ai_txt,
        ai_txt.replace("\n", " ")[:120],
    )
    close_modal(page, tap=False)

    # 설정 푸터 v1.0.0
    click_sel(page, '[data-testid="bottom-settings"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(300)
    set_txt = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 설정 푸터: 'FACTORY EMPIRE v1.0.0 — Phase 1~14 전 단계 완성' · 다중 공장·기업 그룹·승급 문구",
        "FACTORY EMPIRE v1.0.0 — Phase 1~14 전 단계 완성" in set_txt and "다중 공장·기업 그룹·승급" in set_txt and "글로벌 제조 제국 엔딩" in set_txt,
    )
    close_modal(page, tap=False)

    # 엔딩 배너는 앞에서 닫음 — 최종 화면에서도 계속 플레이 가능(강제 종료 없음 · 모달·HUD 정상)
    check(
        "[PC] 엔딩 배너 닫은 뒤에도 게임 계속 진행 가능(강제 종료 없음 · 모달·HUD 정상 · 5단계 유지)",
        page.locator('[data-testid="ending-banner"]').count() == 0
        and page.locator('[data-testid="topbar"]').count() == 1
        and page.locator('[data-testid="bottom-bar"]').count() == 1
        and page.locator('[data-testid="modal"]').count() == 0
        and st["group"]["tier"] == 5,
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
        log("프로덕션 서버 시작 (next start -p %d · Phase 14 오프라인 모드)…" % PORT)
        server = start_server()
        log("서버 준비 완료: " + BASE)
        with sync_playwright() as pw:
            storage = run_landscape(pw)
            run_persist(pw, storage)
            run_tamper(pw)
            run_portrait(pw)
            run_desktop(pw)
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
        log("모든 Phase 14 (v1.0.0 최종) 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
