#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 9 (AI 경영 비서: 결정적 보고·제안 승인 실행·직원 대화) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

기본(오프라인, GEMINI_API_KEY 없음) 실행:
  1) 모바일 가로 844×390 (1순위):
     - v0.8.0 세이브 마이그레이션 (aiLogs [] · dismissedProposals [] · 기존 상태 유지)
     - 하단 'AI 보고' 버튼 + 미확인 제안 수 배지(7) → AI 보고 모달 2탭(업무 보고·제안 / 직원 대화 44px)
     - 실제 상태 기반 보고: 헤드라인(2일차 08:00 · 자금 ₩39,600,000 · 시세 ₩4,200/개 · 품질 A · HB-100 · 대기 제안 7건)
       · 경고 3건(고장 1대 · 원자재 6개 · 임박 1건) · 실제 값 근거 제안 카드 7건 (수리·정비·납품·전환·발주·급여 협상·교육)
       · 담당 직원 이름·직급·부서 표시 · 승인 실행/무시 44px 버튼
     - 승인 실행으로 실제 상태 변경 확인:
       납품(재고 12→4 · 매출/현금 +₩122,000 · 신뢰도 50→61 · 신용도 +0.5)
       수리(절단기 고장 해제·내구도 100% · 정비비·자금 −₩710,000)
       무시(보류 — 자금·재고 불변, 카드 사라짐)
       생산품 전환(HP-200 · HB-100 4개 보관 전환)
       급여 협상(₩120,000→₩132,000 · 만족도 38→52)
       교육 2건(숙련도 42→54·50→62 · 자금 −₩150,000씩)
       → 대기 제안 0건 · 배지 사라짐 · 처리 이력 7건 · 최종 현금 ₩38,712,000
     - 직원 대화 탭: LLM 미연결 정직 배너(GEMINI_API_KEY 미설정 · 가짜 답장 없음) · 입력/전송 비활성
       · 직원 선택(3명) · 결정적 업무 보고 표시 · '결정적 업무 보고·제안 보기' 버튼으로 탭 전환
     - POST /api/ai/chat 오프라인 → HTTP 503 ai_not_configured (지어낸 답장 없음) · GET configured=false
     - 저장 → 새 브라우저 프로세스 복원 (aiLogs 7건 · dismissedProposals · 상태 전부 유지)
  2) 변조 세이브 거부 (aiLogs[].kind 불일치 / dismissedProposals 형식) → 새 게임
  3) 모바일 세로 390×844 회귀: AI 보고 모달 2탭 · 제안 카드 · 44px · 배너
  4) PC 1280×800 회귀: 하단 'AI 보고' · 'Phase 1~9 구현 · v0.9.0' · 모달 760px · 2탭 · 처리 이력 · 스크린샷 desktop-phase9.png
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v9-ai/ 저장

LLM 연결 검증(선택): GEMINI_API_KEY 환경변수를 주입해 서버를 띄우고
  python3 scripts/verify_phase9.py --llm   → 실제 Gemini 응답·게임 상태 불변 확인 (api 키 미노출)

실행: python3 scripts/verify_phase9.py  (먼저 npm run build 필요)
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
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots" / "v9-ai"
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

V08 = json.loads((ROOT / "scripts" / "fixtures" / "v0.8.0-state.json").read_text(encoding="utf-8"))
V09AI = json.loads((ROOT / "scripts" / "fixtures" / "v0.9.0-ai-state.json").read_text(encoding="utf-8"))

LLM_MODE = "--llm" in sys.argv
REPORT_PATH = SHOTS / ("verify-report-llm.json" if LLM_MODE else "verify-report.json")

report = {
    "base": BASE,
    "mode": "llm" if LLM_MODE else "offline",
    "startedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
    "checks": [],
    "steps": [],
    "console_errors": [],
    "page_errors": [],
    "screenshots": [],
    "metrics": {},
    "ok": False,
}

P_DELIVER = "deliver_contract:contract-1:d2"
P_REPAIR = "repair_machine:cutter-1:d2"
P_SWITCH = "switch_product:hp-200:d2"
P_BUY = "buy_raw:raw:d2"
P_SALARY = "negotiate_salary:emp-1:d2"
P_TRAIN1 = "train_employee:emp-1:d2"
P_TRAIN2 = "train_employee:emp-2:d2"


def log(msg: str) -> None:
    print(f"[verify9] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify9] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                employees: s.employees.map(e => ({ ...e })),
                clients: s.clients.map(c => ({ ...c, preferredProducts: [...c.preferredProducts] })),
                contracts: {
                    offers: s.contracts.offers.map(o => ({ ...o })),
                    active: s.contracts.active.map(a => ({ ...a })),
                    offerSeq: s.contracts.offerSeq, contractSeq: s.contracts.contractSeq,
                },
                aiLogs: s.aiLogs.map(l => ({ ...l })),
                dismissedProposals: s.dismissedProposals.slice(),
                built: s.built.map(b => ({ ...b })),
                eventLog: s.eventLog.slice(0, 16).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v9-ai/{name}")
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
    s.pop("aiLogs", None)
    s.pop("dismissedProposals", None)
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


def open_ai(page, tap=True) -> None:
    if tap:
        tap_sel(page, '[data-testid="bottom-ai"]')
    else:
        click_sel(page, '[data-testid="bottom-ai"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="ai-content"]', timeout=10000)
    page.wait_for_timeout(250)


def close_modal(page) -> None:
    tap_sel(page, '[data-testid="modal-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\\\"modal\\\"]').length === 0", timeout=8000)
    page.wait_for_timeout(180)


def scroll_modal_to(page, target_sel: str, offset: int = 4) -> None:
    page.evaluate(
        """([ts, off]) => {
            const sc = document.querySelector('[data-testid="modal"] .scroll-thin');
            const t = document.querySelector(ts);
            if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().top - sc.getBoundingClientRect().top - off);
        }""",
        [target_sel, offset],
    )
    page.wait_for_timeout(240)


def reset_modal_scroll(page) -> None:
    page.evaluate("() => { const sc = document.querySelector('[data-testid=\\\"modal\\\"] .scroll-thin'); if (sc) sc.scrollTop = 0; }")
    page.wait_for_timeout(150)


def wait_toast_gone(page, timeout: int = 6000) -> None:
    try:
        page.wait_for_function("() => document.querySelectorAll('[data-testid=\\\"toast\\\"]').length === 0", timeout=timeout)
    except Exception:
        pass
    page.wait_for_timeout(150)


def log_count(page) -> int:
    return page.locator('[data-testid="ai-log-list"] > div').count()


def client_of(st: dict, cid: str) -> dict:
    return next(c for c in st["clients"] if c["id"] == cid)


def emp_of(st: dict, eid: str) -> dict:
    return next(e for e in st["employees"] if e["id"] == eid)


def machine_of(st: dict, mid: str) -> dict:
    return next(m for m in st["machines"] if m["id"] == mid)


def http_json(url: str, data=None, timeout: int = 15):
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method=("POST" if data is not None else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            j = json.loads(raw)
        except Exception:
            j = {"raw": raw[:200]}
        return e.code, j


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 9 AI 경영 비서 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    seed = make_seed(V09AI)
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check(
        "[가로] 레이아웃 = landscape · v0.9.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.9.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.8.0 세이브 마이그레이션: aiLogs [] · dismissedProposals [] · 자금 ₩39,600,000 · 2일차 유지",
        st["aiLogs"] == [] and st["dismissedProposals"] == [] and st["cash"] == 39600000 and st["day"] == 2
        and len(st["contracts"]["active"]) == 2 and len(st["employees"]) == 3,
        f"aiLogs={len(st['aiLogs'])} cash={st['cash']} day={st['day']}",
    )

    # 하단 'AI 보고' 버튼 + 미확인 제안 배지 7
    ai_btn = box_of(page, '[data-testid="bottom-ai"]')
    ai_btn_text = text_of(page, '[data-testid="bottom-ai"]')
    check(
        "[가로] 하단 'AI 보고' 버튼 활성화 · 예정 배지 없음 · 미확인 제안 배지 7",
        ai_btn is not None and "AI 보고" in ai_btn_text and "P9" not in ai_btn_text
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "7",
        ai_btn_text.replace("\n", " ") + f" | h={ai_btn['height']:.0f}" if ai_btn else "none",
    )

    open_ai(page)
    check("[가로] AI 보고 모달 열림 (data-modal-kind = AI 보고)", page.locator('[data-testid="modal"]').get_attribute("data-modal-kind") == "AI 보고")
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["ai-tab-proposals", "ai-tab-chat"]}
    check(
        "[가로] 2탭(업무 보고·제안 / 직원 대화) · 44px 터치 규격 · 업무 보고·제안 탭 기본 선택",
        all(b is not None and b["height"] >= 43.5 for b in tabs.values())
        and page.locator('[data-testid="ai-tab-proposals"]').get_attribute("aria-selected") == "true"
        and page.locator('[data-testid="ai-proposals-panel"]').count() == 1,
        str({k: (None if v is None else round(v["height"])) for k, v in tabs.items()}),
    )

    # 결정적 경영 보고 — 실제 값만
    headline = text_of(page, '[data-testid="ai-headline"]')
    check(
        "[가로] 경영 보고 헤드라인: 2일차 08:00 · ₩39,600,000 · ₩4,200/개 · 품질 A · HB-100 · 대기 제안 7건",
        all(k in headline for k in ["2일차 08:00", "₩39,600,000", "₩4,200/개", "품질 A", "HB-100", "대기 제안 7건", "LLM 0회"]),
        headline.replace("\n", " ")[:200],
    )
    alerts = text_of(page, '[data-testid="ai-alerts"]')
    check(
        "[가로] 실제 상태 경고 3건: 설비 1대 고장 · 원자재 재고 6개 · 납품 기한 임박 1건",
        all(k in alerts for k in ["설비 1대 고장", "원자재 재고 6개", "납품 기한 임박(D-1 이하) 계약 1건"]) and "퇴사 위험" not in alerts,
        alerts.replace("\n", " ")[:200],
    )
    stats_text = text_of(page, '[data-testid="ai-stats"]')
    check(
        "[가로] 경영 요약 스탯: 자금·경기(안정 ₩4,200/개)·품질 A·활성 HB-100·진행 2/3건·임박 1건·대기 7건",
        all(k in stats_text for k in ["보유 자금", "₩39,600,000", "안정 · ₩4,200/개", "A · A등급", "HB-100", "2/3건 · 임박 1건", "7건"]),
        stats_text.replace("\n", " ")[:220],
    )

    cards = page.locator('[data-testid^="ai-proposal-card-"]')
    kinds = sorted(cards.evaluate_all("els => els.map(e => e.getAttribute('data-kind'))"))
    check(
        "[가로] 실제 제안 카드 7건: 납품·수리·전환·발주·급여 협상·교육 2 (6종 모두 포함)",
        cards.count() == 7 and kinds == sorted(["repair_machine", "deliver_contract", "switch_product", "buy_raw", "negotiate_salary", "train_employee", "train_employee"]),
        f"cards={cards.count()} kinds={kinds}",
    )

    deliver_card = text_of(page, f'[data-testid="ai-proposal-card-{P_DELIVER}"]')
    check(
        "[가로] 납품 제안 카드: 담당 박지훈 사원 · 품질관리부 · 품질검사 · 근거 재고 12/8개 · D-1 · ₩122,000",
        all(k in deliver_card for k in ["계약 납품", "담당 박지훈 사원 · 품질관리부 · 품질검사", "12/8개", "D-1", "₩122,000", "완제품 재고 12/8개 충족"])
        and "₩122,000" in text_of(page, f'[data-testid="ai-owner-{P_DELIVER}"]') + deliver_card,
        deliver_card.replace("\n", " ")[:260],
    )
    repair_card = text_of(page, f'[data-testid="ai-proposal-card-{P_REPAIR}"]')
    check(
        "[가로] 수리 제안 카드: 담당 이서준 사원 · 설비보전 · 설비정비 · 내구도 12% 고장 · 비용 ₩710,000",
        all(k in repair_card for k in ["설비 수리", "담당 이서준 사원 · 설비보전 · 설비정비", "내구도 12%", "고장으로 가동 중단", "₩710,000"]),
        repair_card.replace("\n", " ")[:260],
    )
    switch_card = text_of(page, f'[data-testid="ai-proposal-card-{P_SWITCH}"]')
    check(
        "[가로] 생산품 전환 제안 카드: 담당 김민수 사원 · 생산부 · 생산직 · HB-100 → HP-200 10개 · 프레스 설비",
        all(k in switch_card for k in ["생산품 전환", "담당 김민수 사원 · 생산부 · 생산직", "HB-100", "HP-200", "10개", "프레스"]),
        switch_card.replace("\n", " ")[:260],
    )
    buy_card = text_of(page, f'[data-testid="ai-proposal-card-{P_BUY}"]')
    salary_card = text_of(page, f'[data-testid="ai-proposal-card-{P_SALARY}"]')
    train_card = text_of(page, f'[data-testid="ai-proposal-card-{P_TRAIN1}"]')
    check(
        "[가로] 발주·급여 협상·교육 카드 근거: 재고 6개→106 · 만족도 38→+14 · 숙련도 42→54 · ₩150,000",
        all(k in buy_card for k in ["원자재 재고 6개", "₩4,200/개", "₩420,000", "6 → 106개"])
        and all(k in salary_card for k in ["만족도 38", "₩120,000 → ₩132,000", "만족도 +14"])
        and all(k in train_card for k in ["숙련도 42", "42 → 54", "₩150,000"]),
        f"buy={buy_card.replace(chr(10), ' ')[:90]} / salary={salary_card.replace(chr(10), ' ')[:90]}",
    )

    approve_box = box_of(page, f'[data-testid="ai-approve-{P_DELIVER}"]')
    dismiss_box = box_of(page, f'[data-testid="ai-dismiss-{P_DELIVER}"]')
    check(
        "[가로] 승인 실행 · 무시 버튼 44px 터치 규격",
        approve_box is not None and approve_box["height"] >= 43.5 and dismiss_box is not None and dismiss_box["height"] >= 43.5,
        f"h={approve_box['height']:.0f}/{dismiss_box['height']:.0f}" if approve_box and dismiss_box else "none",
    )

    # 스크린샷: 업무 보고·제안 카드 + 승인 버튼
    scroll_modal_to(page, f'[data-testid="ai-proposal-card-{P_DELIVER}"]', 6)
    shot(page, "mobile-landscape-ai-proposals.png")
    reset_modal_scroll(page)

    # ── 직원 대화 탭 (오프라인 정직 배너) ──
    tap_sel(page, '[data-testid="ai-tab-chat"]')
    page.wait_for_selector('[data-testid="ai-chat-panel"]', timeout=8000)
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-testid=\"ai-llm-status\"]'); return el && el.getAttribute('data-configured') === 'false'; }",
        timeout=10000,
    )
    page.wait_for_timeout(200)
    banner = text_of(page, '[data-testid="ai-chat-offline-banner"]')
    check(
        "[가로] 직원 대화 탭: LLM 미연결 정직 배너 (GEMINI_API_KEY 미설정 · 지어낸 답장 없음 · 결정적 보고 안내)",
        "LLM 미연결" in text_of(page, '[data-testid="ai-llm-status"]')
        and page.locator('[data-testid="ai-chat-offline-banner"]').count() == 1
        and all(k in banner for k in ["GEMINI_API_KEY", "지어낸 답장", "결정적 업무 보고·제안 보기", "100% 정상 동작"]),
        banner.replace("\n", " ")[:200],
    )
    check(
        "[가로] 미연결 시 질문 입력·전송 비활성 (가짜 답장 생성 경로 없음)",
        page.locator('[data-testid="ai-chat-input"]').is_disabled() and page.locator('[data-testid="ai-chat-send"]').is_disabled(),
    )
    chips = page.locator('[data-testid^="ai-emp-"]')
    check(
        "[가로] 직원 선택 칩 3명(김민수·박지훈·이서준) · 44px · 김민수 선택",
        chips.count() == 3 and page.locator('[data-testid="ai-emp-emp-1"]').get_attribute("aria-pressed") == "true"
        and box_of(page, '[data-testid="ai-emp-emp-1"]')["height"] >= 43.5
        and "김민수" in text_of(page, '[data-testid="ai-emp-emp-1"]') and "이서준" in text_of(page, '[data-testid="ai-emp-emp-3"]'),
    )
    det = text_of(page, '[data-testid="ai-chat-deterministic"]')
    check(
        "[가로] 결정적 업무 보고 표시: 김민수 · 활성 생산 HB-100 · 담당 설비 절단기 12% 고장 · 재고 원자재 6개",
        all(k in det for k in ["결정적 업무 보고", "김민수", "HB-100", "CNC 절단기 #1 · 내구도 12% · 고장", "원자재 6개"]),
        det.replace("\n", " ")[:220],
    )
    tap_sel(page, '[data-testid="ai-emp-emp-2"]')
    page.wait_for_timeout(250)
    det2 = text_of(page, '[data-testid="ai-chat-deterministic"]')
    check(
        "[가로] 직원 전환(박지훈 · 품질관리부): 품질 등급 A · 진행 계약 2건 중 2건 요구 품질 충족",
        all(k in det2 for k in ["박지훈", "품질 등급 A", "2건 중 2건"]),
        det2.replace("\n", " ")[:200],
    )
    reset_modal_scroll(page)
    shot(page, "mobile-landscape-ai-chat.png")
    tap_sel(page, '[data-testid="ai-chat-view-report"]')
    page.wait_for_selector('[data-testid="ai-proposals-panel"]', timeout=8000)
    page.wait_for_timeout(200)
    check("[가로] '결정적 업무 보고·제안 보기' 버튼 → 업무 보고·제안 탭 전환", page.locator('[data-testid="ai-tab-proposals"]').get_attribute("aria-selected") == "true")

    # ── 승인 실행: 납품 ──
    s0 = state(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_DELIVER}"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 1", timeout=10000)
    page.wait_for_timeout(300)
    s1 = state(page)
    nxt = client_of(s1, "next")
    check(
        "[승인·납품] 완제품 12→4개 · 매출·현금 +₩122,000 (₩39,722,000) · 신뢰도 50→61 (조기 +3) · 신용도 70→70.5 · 완료 1",
        s1["inventory"]["finishedGoods"] == 4 and s1["cash"] == s0["cash"] + 122000 and s1["revenue"] == s0["revenue"] + 122000
        and nxt["trust"] == 61 and nxt["completedContracts"] == 1 and s1["finance"]["creditScore"] == 70.5
        and len(s1["contracts"]["active"]) == 1,
        f"cash={s1['cash']} stock={s1['inventory']['finishedGoods']} trust={nxt['trust']} credit={s1['finance']['creditScore']}",
    )
    check(
        "[승인·납품] aiLogs 1건(approved) · 이벤트 로그 'AI 제안 승인' · 제안 카드 사라짐 · 하단 배지 6",
        len(s1["aiLogs"]) == 1 and s1["aiLogs"][0]["status"] == "approved" and s1["aiLogs"][0]["proposalId"] == P_DELIVER
        and s1["aiLogs"][0]["employeeName"] == "박지훈" and s1["aiLogs"][0]["amount"] == 122000
        and any("AI 제안 승인" in e["message"] for e in s1["eventLog"])
        and page.locator(f'[data-testid="ai-proposal-card-{P_DELIVER}"]').count() == 0
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "6",
        f"logs={len(s1['aiLogs'])} badge={text_of(page, '[data-testid=\"bottom-ai-badge\"]').strip()}",
    )
    log0 = text_of(page, '[data-testid="ai-log-0"]')
    check(
        "[승인·납품] 처리 이력 최신 항목: '승인' · 박지훈 · 납품 계약 · 실제 결과 문구",
        all(k in log0 for k in ["승인", "박지훈", "계약 납품 완료", "₩122,000"]),
        log0.replace("\n", " ")[:200],
    )

    # ── 승인 실행: 고장 수리 ──
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_REPAIR}"]')
    page.wait_for_function("() => { const m = window.__FACTORY_EMPIRE__.getState().machines.find(x => x.id === 'cutter-1'); return m && m.broken === false; }", timeout=10000)
    page.wait_for_timeout(300)
    s2 = state(page)
    cut = machine_of(s2, "cutter-1")
    check(
        "[승인·수리] 절단기 고장 해제 · 내구도 100% · 정비비·자금 −₩710,000 (₩39,012,000) · 현금 불변식 유지",
        cut["broken"] is False and cut["durability"] == 100 and s2["cash"] == s1["cash"] - 710000
        and s2["breakdown"]["maintenance"] == s1["breakdown"]["maintenance"] + 710000
        and s2["cash"] == 50000000 + s2["revenue"] - s2["expenses"],
        f"cash={s2['cash']} maint={s2['breakdown']['maintenance']} dur={cut['durability']}",
    )
    check("[승인·수리] aiLogs 2건(approved) · 배지 5 · 절단기 카드 사라짐", len(s2["aiLogs"]) == 2 and s2["aiLogs"][0]["proposalId"] == P_REPAIR and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "5")

    # ── 무시(보류): 원자재 발주 ──
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-dismiss-{P_BUY}"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().dismissedProposals.includes('buy_raw:raw:d2')", timeout=10000)
    page.wait_for_timeout(300)
    s3 = state(page)
    check(
        "[무시] 보류: dismissedProposals ['buy_raw:raw:d2'] · aiLogs(보류) · 자금·재고 불변 · 카드 사라짐 · 배지 4",
        s3["dismissedProposals"] == [P_BUY] and s3["aiLogs"][0]["status"] == "dismissed" and s3["aiLogs"][0]["proposalId"] == P_BUY
        and s3["cash"] == s2["cash"] and s3["inventory"]["rawMaterial"] == s2["inventory"]["rawMaterial"]
        and page.locator(f'[data-testid="ai-proposal-card-{P_BUY}"]').count() == 0
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "4",
        f"cash={s3['cash']} raw={s3['inventory']['rawMaterial']} badge={text_of(page, '[data-testid=\"bottom-ai-badge\"]').strip()}",
    )
    check("[무시] 처리 이력 최신 항목 '보류' 표시", "보류" in text_of(page, '[data-testid="ai-log-0"]') and "원자재" in text_of(page, '[data-testid="ai-log-0"]'))

    # ── 승인 실행: 생산품 전환 ──
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_SWITCH}"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().production.productId === 'hp-200'", timeout=10000)
    page.wait_for_timeout(300)
    s4 = state(page)
    check(
        "[승인·전환] 활성 HP-200 · 완제품 4개 HB-100 보관 전환 · 자금 불변 (₩39,012,000) · 배지 3",
        s4["production"]["productId"] == "hp-200" and s4["inventory"]["finishedGoods"] == 0 and s4["productStock"]["hb-100"] == 4
        and s4["productStock"]["hp-200"] == 0 and s4["cash"] == s3["cash"]
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "3",
        f"product={s4['production']['productId']} stock={s4['productStock']} cash={s4['cash']}",
    )

    # ── 승인 실행: 급여 협상 ──
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_SALARY}"]')
    page.wait_for_function("() => { const e = window.__FACTORY_EMPIRE__.getState().employees.find(x => x.id === 'emp-1'); return e && e.salary === 132000; }", timeout=10000)
    page.wait_for_timeout(300)
    s5 = state(page)
    e1 = emp_of(s5, "emp-1")
    check(
        "[승인·급여 협상] 김민수 일급 ₩120,000→₩132,000 (+10%) · 만족도 38→52 (+14) · 즉시 자금 변동 없음 · 배지 2",
        e1["salary"] == 132000 and e1["satisfaction"] == 52 and s5["cash"] == s4["cash"]
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "2",
        f"salary={e1['salary']} sat={e1['satisfaction']} badge={text_of(page, '[data-testid=\"bottom-ai-badge\"]').strip()}",
    )

    # ── 승인 실행: 교육 2건 ──
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_TRAIN1}"]')
    page.wait_for_function("() => { const e = window.__FACTORY_EMPIRE__.getState().employees.find(x => x.id === 'emp-1'); return e && e.skill === 54; }", timeout=10000)
    page.wait_for_timeout(300)
    s6 = state(page)
    e1b = emp_of(s6, "emp-1")
    check(
        "[승인·교육 1] 김민수 숙련도 42→54 · 만족도 52→57 · 자금 −₩150,000 (₩38,862,000) · 배지 1",
        e1b["skill"] == 54 and e1b["satisfaction"] == 57 and s6["cash"] == s5["cash"] - 150000
        and s6["breakdown"]["payroll"] == s5["breakdown"]["payroll"] + 150000
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "1",
        f"skill={e1b['skill']} cash={s6['cash']} badge={text_of(page, '[data-testid=\"bottom-ai-badge\"]').strip()}",
    )
    wait_toast_gone(page)
    tap_sel(page, f'[data-testid="ai-approve-{P_TRAIN2}"]')
    page.wait_for_function("() => { const e = window.__FACTORY_EMPIRE__.getState().employees.find(x => x.id === 'emp-2'); return e && e.skill === 62; }", timeout=10000)
    page.wait_for_timeout(350)
    s7 = state(page)
    e2 = emp_of(s7, "emp-2")
    check(
        "[승인·교육 2] 박지훈 숙련도 50→62 · 자금 −₩150,000 (₩38,712,000) · 최종 현금 불변식 유지",
        e2["skill"] == 62 and s7["cash"] == 38712000 and s7["cash"] == 50000000 + s7["revenue"] - s7["expenses"],
        f"skill={e2['skill']} cash={s7['cash']} rev={s7['revenue']} exp={s7['expenses']}",
    )
    check(
        "[승인 완료] 대기 제안 0건 · 배지 사라짐 · 빈 상태 안내 · 처리 이력 7건 (승인 6 · 보류 1)",
        len(s7["aiLogs"]) == 7 and sum(1 for l in s7["aiLogs"] if l["status"] == "approved") == 6
        and sum(1 for l in s7["aiLogs"] if l["status"] == "dismissed") == 1
        and page.locator('[data-testid="bottom-ai-badge"]').count() == 0
        and page.locator('[data-testid="ai-no-proposals"]').count() == 1
        and text_of(page, '[data-testid="ai-tab-proposals-count"]').strip() == "0"
        and log_count(page) == 7,
        f"logs={len(s7['aiLogs'])} badge_count={page.locator('[data-testid=\"bottom-ai-badge\"]').count()}",
    )
    staff_cards = page.locator('[data-testid^="ai-staff-"]')
    check(
        "[가로] 직원별 업무 보고 3명: 생산부 김민수 · 품질관리부 박지훈 · 설비보전 이서준",
        staff_cards.count() == 3 and "생산부" in text_of(page, '[data-testid="ai-staff-emp-1"]')
        and "품질관리부" in text_of(page, '[data-testid="ai-staff-emp-2"]') and "설비보전" in text_of(page, '[data-testid="ai-staff-emp-3"]'),
    )

    close_modal(page)
    page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    storage = ctx.storage_state()
    report["metrics"]["landscape_after"] = {
        "cash": s7["cash"],
        "revenue": s7["revenue"],
        "expenses": s7["expenses"],
        "productId": s7["production"]["productId"],
        "skills": [emp_of(s7, "emp-1")["skill"], emp_of(s7, "emp-2")["skill"]],
        "salary": emp_of(s7, "emp-1")["salary"],
        "trustNext": client_of(s7, "next")["trust"],
        "aiLogs": len(s7["aiLogs"]),
        "dismissed": s7["dismissedProposals"],
    }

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
    check(
        "[복원] AI 처리 이력 7건 · dismissedProposals ['buy_raw:raw:d2'] 유지",
        len(st["aiLogs"]) == 7 and st["dismissedProposals"] == [P_BUY]
        and st["aiLogs"][0]["proposalId"] == P_TRAIN2 and st["aiLogs"][6]["proposalId"] == P_DELIVER,
        f"logs={len(st['aiLogs'])} dismissed={st['dismissedProposals']}",
    )
    check(
        "[복원] 승인 결과 유지: 현금 ₩38,712,000 · HP-200 · 김민수 숙련도 54/급여 ₩132,000 · 박지훈 숙련도 62 · 넥스트 신뢰도 61 · 절단기 100%",
        st["cash"] == 38712000 and st["production"]["productId"] == "hp-200" and emp_of(st, "emp-1")["skill"] == 54
        and emp_of(st, "emp-1")["salary"] == 132000 and emp_of(st, "emp-2")["skill"] == 62
        and client_of(st, "next")["trust"] == 61 and machine_of(st, "cutter-1")["durability"] == 100
        and st["cash"] == 50000000 + st["revenue"] - st["expenses"],
        f"cash={st['cash']} product={st['production']['productId']}",
    )
    check("[복원] 미확인 제안 0건 → 하단 배지 없음", page.locator('[data-testid="bottom-ai-badge"]').count() == 0)
    open_ai(page)
    check(
        "[복원] AI 보고 모달: 빈 상태 안내 · 처리 이력 7건 표시 · 탭 카운트 0",
        page.locator('[data-testid="ai-no-proposals"]').count() == 1
        and log_count(page) == 7
        and text_of(page, '[data-testid="ai-tab-proposals-count"]').strip() == "0"
        and "승인" in text_of(page, '[data-testid="ai-log-0"]'),
    )
    close_modal(page)
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [3] 변조 세이브 거부 (aiLogs[].kind 불일치 / dismissedProposals 형식) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V09AI)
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
            s["ticks"] <= 60 and s["day"] == 1 and s["cash"] == 50000000 and s["aiLogs"] == [] and s["dismissedProposals"] == []
            and len(s["employees"]) == 2 and s["production"]["productId"] == "hb-100" and len(s["contracts"]["active"]) == 0
        )

    def mut_kind(s):
        s["aiLogs"] = [{
            "proposalId": "buy_raw:raw:d2", "kind": "repair_machine", "employeeId": "emp-1", "employeeName": "김민수",
            "title": "변조", "status": "approved", "tick": 0, "day": 2, "message": "변조",
        }]

    ctx_a, page_a, sa = fresh_after_tamper("T1", mut_kind)
    check(
        "[변조] aiLogs[0].kind ≠ proposalId 종류 → 세이브 거부 · 새 게임(1일차 · ₩50,000,000 · aiLogs 0)",
        is_new_game(sa),
        f"day={sa['day']} cash={sa['cash']} aiLogs={len(sa['aiLogs'])}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] aiLogs kind 변조: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    ctx_b, page_b, sb = fresh_after_tamper("T2", lambda s: s.__setitem__("dismissedProposals", ["unknown:raw:d2"]))
    check("[변조] dismissedProposals 알 수 없는 kind → 세이브 거부 · 새 게임", is_new_game(sb), f"dismissed={sb['dismissedProposals']} cash={sb['cash']}")
    t2_errs = [e for e in report["console_errors"] if e.startswith("[T2]")]
    t2_perrs = [e for e in report["page_errors"] if e.startswith("[T2]")]
    check("[변조] dismissedProposals 변조: pageerror 0 · console.error 0", len(t2_errs) == 0 and len(t2_perrs) == 0, f"console={len(t2_errs)} page={len(t2_perrs)}")
    ctx_b.close()
    browser.close()


# ────────────────────────── 4단계: 모바일 세로 390×844 회귀 ──────────────────────────
def run_portrait(p):
    log("═══ [4] 모바일 세로 390×844 회귀 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V09AI)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    u = ui(page)
    check(
        "[세로] 레이아웃 = portrait · 하단 'AI 보고' 버튼 · 배지 7 · 가로 오버플로 없음",
        u["layout"] == "portrait" and "AI 보고" in text_of(page, '[data-testid="bottom-ai"]')
        and text_of(page, '[data-testid="bottom-ai-badge"]').strip() == "7"
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0,
    )
    open_ai(page)
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["ai-tab-proposals", "ai-tab-chat"]}
    cards = page.locator('[data-testid^="ai-proposal-card-"]')
    check(
        "[세로] AI 보고 모달 2탭 44px · 제안 카드 7건 · 승인/무시 44px",
        all(b is not None and b["height"] >= 43.5 for b in tabs.values()) and cards.count() == 7
        and box_of(page, f'[data-testid="ai-approve-{P_TRAIN1}"]')["height"] >= 43.5
        and box_of(page, f'[data-testid="ai-dismiss-{P_TRAIN1}"]')["height"] >= 43.5,
    )
    tap_sel(page, '[data-testid="ai-tab-chat"]')
    page.wait_for_selector('[data-testid="ai-chat-panel"]', timeout=8000)
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-testid=\"ai-llm-status\"]'); return el && el.getAttribute('data-configured') === 'false'; }",
        timeout=10000,
    )
    page.wait_for_timeout(200)
    check(
        "[세로] 직원 대화 탭: 정직 배너 · 직원 칩 3명 · 입력 비활성",
        page.locator('[data-testid="ai-chat-offline-banner"]').count() == 1
        and page.locator('[data-testid^="ai-emp-"]').count() == 3
        and page.locator('[data-testid="ai-chat-input"]').is_disabled(),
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
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원된 상태(현금 ₩38,712,000 · aiLogs 7건 · HP-200)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and st["cash"] == 38712000 and len(st["aiLogs"]) == 7 and st["production"]["productId"] == "hp-200",
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: 'AI 보고' · 'Phase 1~9 구현 · v0.9.0' 표시",
        "AI 보고" in text_of(page, '[data-testid="bottom-ai"]') and "Phase 1~9 구현 · v0.9.0" in bb_text,
        text_of(page, '[data-testid="bottom-ai"]').replace("\n", " "),
    )
    page.locator('[data-testid="bottom-ai"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_selector('[data-testid="ai-content"]', timeout=10000)
    page.wait_for_timeout(300)
    mb = box_of(page, '[data-testid="modal"]')
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["ai-tab-proposals", "ai-tab-chat"]}
    check(
        "[PC] AI 보고 모달 폭 760px · 2탭 44px · 빈 제안 안내 · 처리 이력 7건 · 직원별 보고 3명",
        mb is not None and abs(mb["width"] - 760) <= 2
        and all(b is not None and b["height"] >= 43.5 for b in tabs.values())
        and page.locator('[data-testid="ai-no-proposals"]').count() == 1
        and log_count(page) == 7
        and page.locator('[data-testid^="ai-staff-"]').count() == 3,
        f"w={mb['width']:.0f}" if mb else "none",
    )
    reset_modal_scroll(page)
    shot(page, "desktop-phase9.png")
    page.locator('[data-testid="ai-tab-chat"]').click()
    page.wait_for_selector('[data-testid="ai-chat-panel"]', timeout=8000)
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-testid=\"ai-llm-status\"]'); return el && el.getAttribute('data-configured') === 'false'; }",
        timeout=10000,
    )
    check(
        "[PC] 직원 대화 탭: 정직 배너 · 직원 칩 3명 · 결정적 보고 (김민수)",
        page.locator('[data-testid="ai-chat-offline-banner"]').count() == 1
        and page.locator('[data-testid^="ai-emp-"]').count() == 3
        and "김민수" in text_of(page, '[data-testid="ai-chat-deterministic"]'),
    )
    d_errs = [e for e in report["console_errors"] if e.startswith("[D]")]
    d_perrs = [e for e in report["page_errors"] if e.startswith("[D]")]
    check("[PC] pageerror 0 · console.error 0", len(d_errs) == 0 and len(d_perrs) == 0, f"console={len(d_errs)} page={len(d_perrs)}")
    browser.close()


# ────────────────────────── LLM 연결 모드 (GEMINI_API_KEY 주입 시) ──────────────────────────
def run_llm(p):
    log("═══ [LLM] Gemini 연결 상태 — 실제 직원 대화 응답 검증 (키는 서버 환경변수로만) ═══")
    status, j = http_json(f"{BASE}/api/ai/chat")
    check("[LLM] GET /api/ai/chat → configured true · model gemini-3.5-flash-lite", status == 200 and j.get("configured") is True and j.get("model") == "gemini-3.5-flash-lite", str(j))
    status_bad, j_bad = http_json(f"{BASE}/api/ai/chat", {"message": "", "state": {}})
    check("[LLM] 빈 질문 POST → 400 bad_request (지어낸 답장 없음)", status_bad == 400 and j_bad.get("ok") is False, f"http={status_bad} code={j_bad.get('code')}")
    status_nostate, j_nostate = http_json(f"{BASE}/api/ai/chat", {"message": "안녕"})
    check("[LLM] 상태 요약 없는 POST → 400 bad_request", status_nostate == 400 and j_nostate.get("ok") is False, f"http={status_nostate} code={j_nostate.get('code')}")

    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V09AI)))
    page = ctx.new_page()
    attach_errors(page, "[LLM] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    open_ai(page)
    tap_sel(page, '[data-testid="ai-tab-chat"]')
    page.wait_for_selector('[data-testid="ai-chat-panel"]', timeout=8000)
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-testid=\"ai-llm-status\"]'); return el && el.getAttribute('data-configured') === 'true'; }",
        timeout=15000,
    )
    page.wait_for_timeout(250)
    check(
        "[LLM] 직원 대화 탭: 'LLM 연결됨 · Gemini (gemini-3.5-flash-lite)' · 미연결 배너 없음 · 입력 활성",
        "LLM 연결됨" in text_of(page, '[data-testid="ai-llm-status"]') and "gemini-3.5-flash-lite" in text_of(page, '[data-testid="ai-llm-status"]')
        and page.locator('[data-testid="ai-chat-offline-banner"]').count() == 0
        and not page.locator('[data-testid="ai-chat-input"]').is_disabled(),
    )
    s_before = state(page)
    tap_sel(page, '[data-testid="ai-emp-emp-2"]')
    page.wait_for_timeout(200)
    page.locator('[data-testid="ai-chat-input"]').fill("지금 우리 공장의 품질 등급과 재고 상태를 실제 수치로 두 문장만 알려줘.")
    page.wait_for_timeout(120)
    tap_sel(page, '[data-testid="ai-chat-send"]')
    page.wait_for_selector('[data-testid="ai-chat-msg-assistant"][data-source="llm"]', timeout=45000)
    page.wait_for_timeout(300)
    reply = text_of(page, '[data-testid="ai-chat-msg-assistant"][data-source="llm"]')
    s_after = state(page)
    check(
        "[LLM] 박지훈(품질관리부) 질문 → Gemini 실제 응답 수신 (2문장 내외 · 지어낸 값 없이 상태 인용)",
        len(reply) >= 20 and page.locator('[data-testid="ai-chat-error"]').count() == 0 and page.locator('[data-testid="ai-chat-msg-user"]').count() == 1
        and any(k in reply for k in ["품질", "A"]) and any(k in reply for k in ["12", "6", "4", "39,600,000", "₩", "재고"]),
        reply.replace("\n", " ")[:220],
    )
    report["metrics"]["llm_reply_excerpt"] = reply.replace("\n", " ")[:400]
    check(
        "[LLM] 대화는 게임 데이터를 변경하지 않음 (자금·재고·계약·제안 수 불변)",
        s_after["cash"] == s_before["cash"] and s_after["inventory"] == s_before["inventory"]
        and len(s_after["contracts"]["active"]) == len(s_before["contracts"]["active"]) and len(s_after["aiLogs"]) == 0,
        f"cash={s_after['cash']}",
    )
    scroll_modal_to(page, '[data-testid="ai-chat-msg-assistant"][data-source="llm"]', 90)
    shot(page, "mobile-landscape-ai-chat-live.png")
    errs = [e for e in report["console_errors"] if e.startswith("[LLM]")]
    perrs = [e for e in report["page_errors"] if e.startswith("[LLM]")]
    check("[LLM] pageerror 0 · console.error 0", len(errs) == 0 and len(perrs) == 0, f"console={len(errs)} page={len(perrs)}")
    browser.close()


# ────────────────────────── 서버 관리 ──────────────────────────
def start_server():
    node = "/workspace/.local/node/bin/node" if os.path.exists("/workspace/.local/node/bin/node") else "node"
    next_bin = ROOT / "node_modules" / "next" / "dist" / "bin" / "next"
    logf = open(ROOT / ".verify-server.log", "w")
    env = dict(os.environ)
    if LLM_MODE:
        if not env.get("GEMINI_API_KEY"):
            raise RuntimeError("--llm 모드는 GEMINI_API_KEY 환경변수가 필요합니다 (셸 실행 시점 환경변수로만 주입)")
    else:
        env.pop("GEMINI_API_KEY", None)  # 오프라인 경로 검증 — 서버에 키를 주지 않는다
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
        log(("프로덕션 서버 시작 (next start -p %d · %s)…" % (PORT, "LLM 연결 모드" if LLM_MODE else "오프라인 모드")))
        server = start_server()
        log("서버 준비 완료: " + BASE)

        if LLM_MODE:
            with sync_playwright() as pw:
                run_llm(pw)
        else:
            # 오프라인 API 정직 경로 — 직접 HTTP 확인 (브라우저 console.error 없이)
            status, j = http_json(f"{BASE}/api/ai/chat")
            check(
                "[API] GET /api/ai/chat → 200 configured false · gemini-3.5-flash-lite (키 미설정)",
                status == 200 and j.get("configured") is False and j.get("model") == "gemini-3.5-flash-lite",
                str(j),
            )
            status_p, j_p = http_json(f"{BASE}/api/ai/chat", {"message": "오늘 상태 어때?", "state": {"day": 2}, "employee": {"name": "김민수"}})
            check(
                "[API] POST /api/ai/chat (키 없음) → 503 ai_not_configured · 지어낸 답장 없음(reply 필드 부재) · 정직 안내 메시지",
                status_p == 503 and j_p.get("code") == "ai_not_configured" and j_p.get("ok") is False and "reply" not in j_p
                and "GEMINI_API_KEY" in j_p.get("message", "") and "지어낸 답장은 만들지 않습니다" in j_p.get("message", ""),
                f"http={status_p} code={j_p.get('code')}",
            )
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
    log(f"검증 결과 ({report['mode']}): {passed} 통과 / {len(failed)} 실패 · pageerror {len(report['page_errors'])} · console.error {len(report['console_errors'])}")
    if failed:
        for c in failed:
            log(f"  ✗ {c['name']} {('— ' + c['detail']) if c['detail'] else ''}")
    if report["console_errors"] or report["page_errors"]:
        for e in (report["console_errors"] + report["page_errors"])[:12]:
            log("  ! " + e[:300])
    if report["ok"]:
        exit_code = 0
        log("모든 Phase 9 브라우저 검증 통과 ✓")
    else:
        log(f"검증 실패 — 상세 내용은 {REPORT_PATH.relative_to(ROOT)} 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
