#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 8 (거래처 · 수주 계약 · 납품 · 신뢰도) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.7.0 세이브 마이그레이션 (거래처 5곳 · 수주 제안 풀 5건 · 진행 계약 0 · penalty 0)
     - 하단 '거래처' 버튼 활성화 (P10 예정 배지 없음) → 거래처 모달 3탭(수주 제안 / 진행 계약 / 거래처 목록) 44px
     - 수주 제안 탭: 5건 카드 (거래처·제품·수량·요구 품질·기한 D-N·계약 금액·위약금 20%) · 계약 수락
     - 최대 동시 3건 제한 (4번째 수락 버튼 비활성 + 안내)
     - 진행 계약 탭: 3건 카드 · D-day 배지 · 재고/품질 표시 · 납품하기·계약 취소 44px
     - 재고 부족 납품 시도 → 거부 토스트 · 상태 불변
     - 10x 생산으로 HB-100 8개 확보(계약 수량 유보 → 자동 출하 보류) → 납품 실행
       → 매출 +₩127,000 · 현금 +₩127,000 · 신뢰도 50→61 (+8+조기+3) · 신용도 70→70.5 · 완료 1
     - 거래처 목록 탭: 5곳 + 신뢰도 바/장기 거래처 여부 · 완료 계약 반영
     - 재무 요약 '계약 위약금' · 통계 Phase 8 지표(완료 계약/평균 신뢰도/위약금/임박)
     - 저장 → 새 브라우저 프로세스 복원 (진행 계약 2건 · 신뢰도 61 · 완료 1 · 신용도 70.5)
  2) D-0 임박·장기 거래처·기한 초과 정산 (v0.8.0 due 픽스처, 844×390):
     - 화면 경고 배지 'contract-due-alert' + 하단 거래처 점 표시 · 탭하면 진행 계약 탭
     - 장기 거래처(신뢰도 80+) 제안 금액 +8% (₩300,000 → ₩324,000) 자동 적용
     - 자정 경과(4일차) → 위약금 ₩24,000 차감 · 신뢰도 −12(50→38) · 신용도 −1.5(70.1→68.6) · 실패 1
     - 재무 요약 위약금 행 · 현금 불변식 일치 · 통계 위약금/임박 0 · 경고 배지 해제
  3) 변조 세이브 거부: contracts.offers[].penalty / clients[].trust / active[].dueDay → 새 게임
  4) 모바일 세로 390×844 회귀: 거래처 모달 3탭 · 수락 · 진행 계약 44px
  5) PC 1280×800 회귀: 거래처 모달 760px · 3탭 · 복원된 진행 계약 2건 · 스크린샷 desktop-phase8.png
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료 · pageerror / console.error 0
  · 스크린샷 screenshots/v8-clients/ 저장

실행: python3 scripts/verify_phase8.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v8-clients"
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

V07 = json.loads((ROOT / "scripts" / "fixtures" / "v0.7.0-state.json").read_text(encoding="utf-8"))
V08 = json.loads((ROOT / "scripts" / "fixtures" / "v0.8.0-state.json").read_text(encoding="utf-8"))
V08D = json.loads((ROOT / "scripts" / "fixtures" / "v0.8.0-due-state.json").read_text(encoding="utf-8"))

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
    print(f"[verify8] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify8] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                clients: s.clients.map(c => ({ ...c, preferredProducts: [...c.preferredProducts] })),
                contracts: {
                    offers: s.contracts.offers.map(o => ({ ...o })),
                    active: s.contracts.active.map(a => ({ ...a })),
                    offerSeq: s.contracts.offerSeq, contractSeq: s.contracts.contractSeq,
                },
                built: s.built.map(b => ({ ...b })),
                eventLog: s.eventLog.slice(0, 14).map(e => ({ ...e })),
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
            log(f"스크린샷 저장: screenshots/v8-clients/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def make_seed(fixture: dict, *, speed: int = 0, camera: str = "manage", day=None, tick_of_day=None, cash=None) -> dict:
    s = copy.deepcopy(fixture)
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


def open_contacts(page) -> None:
    tap_sel(page, '[data-testid="bottom-contacts"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)


def open_finance(page) -> None:
    tap_sel(page, '[data-testid="bottom-finance"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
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


def client_of(st: dict, cid: str) -> dict:
    return next(c for c in st["clients"] if c["id"] == cid)


# ────────────────────────── 1단계: 모바일 가로 844×390 (메인 흐름) ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 8 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    seed = make_seed(V07)
    ctx.add_init_script(seed_init_script(seed))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    check(
        "[가로] 레이아웃 = landscape · v0.8.0 핸들",
        u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.8.0",
        f"layout={u['layout']}",
    )
    check(
        "[가로] v0.7.0 세이브 마이그레이션: 거래처 5곳 (신뢰도 50 · 장기 false · 완료/실패 0) · penalty 0",
        len(st["clients"]) == 5
        and [c["name"] for c in st["clients"]] == ["대한오토모티브", "세진정밀", "한강로보틱스", "넥스트모빌리티", "동양산업기계"]
        and all(c["trust"] == 50 and c["isLongTerm"] is False and c["completedContracts"] == 0 and c["failedContracts"] == 0 for c in st["clients"])
        and st["breakdown"].get("penalty") == 0,
        f"clients={len(st['clients'])} penalty={st['breakdown'].get('penalty')}",
    )
    check(
        "[가로] 마이그레이션: 수주 제안 풀 5건(offer-1~5) · 진행 계약 0 · offerSeq 6 · 기존 자금 ₩43,400,000 유지",
        len(st["contracts"]["offers"]) == 5
        and [o["id"] for o in st["contracts"]["offers"]] == ["offer-1", "offer-2", "offer-3", "offer-4", "offer-5"]
        and st["contracts"]["active"] == []
        and st["contracts"]["offerSeq"] == 6
        and st["cash"] == 43400000,
        f"offers={[o['id'] for o in st['contracts']['offers']]} cash={st['cash']}",
    )

    # 하단 거래처 버튼: 활성화 (P10 배지 없음 · 임박 점 없음)
    bc_box = box_of(page, '[data-testid="bottom-contacts"]')
    bc_text = text_of(page, '[data-testid="bottom-contacts"]')
    check(
        "[가로] 하단 '거래처' 버튼 활성화: 'P10' 예정 배지 없음 · 임박 점 없음 (임박 계약 0)",
        bc_box is not None and "거래처" in bc_text and "P10" not in bc_text
        and page.locator('[data-testid="bottom-contacts-dot"]').count() == 0
        and page.locator('[data-testid="contract-due-alert"]').count() == 0,
        bc_text.replace("\n", " "),
    )

    # ── 거래처 모달: 3탭 ──
    open_contacts(page)
    check("[가로] 거래처 모달 열림 (data-modal-kind = 거래처)", page.locator('[data-testid="modal"]').get_attribute("data-modal-kind") == "거래처")
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["contacts-tab-offers", "contacts-tab-active", "contacts-tab-clients"]}
    check(
        "[가로] 거래처 모달 3탭(수주 제안 / 진행 계약 / 거래처 목록) 존재 · 44px 터치 규격",
        all(b is not None and b["height"] >= 43.5 for b in tabs.values())
        and page.locator('[data-testid="contacts-tab-offers"]').get_attribute("aria-selected") == "true",
        str({k: (None if v is None else round(v["height"])) for k, v in tabs.items()}),
    )
    contacts_text = page.locator('[data-testid="contacts-content"]').inner_text()
    check(
        "[가로] 수주 제안 탭 기본 표시 · 'Phase 10 예정' 잠금 배너 없음 (완전 활성화)",
        page.locator('[data-testid="contacts-tab-panel-offers"]').count() == 1
        and page.locator('[data-testid^="offer-card-"]').count() == 5
        and "Phase 10" not in contacts_text and "예정" not in contacts_text and page.locator('[data-testid="planned-banner"]').count() == 0,
    )
    check(
        "[가로] 거래처 요약: 진행 0/3건 · 완료 0건 · 평균 신뢰도 50.0/100 · 누적 위약금 ₩0",
        text_of(page, '[data-testid="contacts-active-count"]').strip() == "0 / 3건"
        and text_of(page, '[data-testid="contacts-completed-count"]').strip() == "0건"
        and text_of(page, '[data-testid="contacts-avg-trust"]').strip() == "50.0 / 100"
        and text_of(page, '[data-testid="contacts-penalty"]').strip() == "₩0",
        f"{text_of(page, '[data-testid=\"contacts-active-count\"]')} / {text_of(page, '[data-testid=\"contacts-avg-trust\"]')}",
    )
    o1 = text_of(page, '[data-testid="offer-card-offer-1"]')
    o2 = text_of(page, '[data-testid="offer-card-offer-2"]')
    o3 = text_of(page, '[data-testid="offer-card-offer-3"]')
    check(
        "[가로] 제안 카드 offer-1: 세진정밀 · HP-200 10개 · 요구 품질 A · D-2 · ₩360,000 · 위약금 ₩72,000 · 요구 A 충족 ✓",
        all(k in o1 for k in ["세진정밀", "HP-200", "10개", "요구 품질", "A", "D-2", "₩360,000", "위약금 ₩72,000", "요구 A 충족", "완제품 재고 0/10개"]),
        o1.replace("\n", " ")[:220],
    )
    check(
        "[가로] 제안 카드 offer-2: 넥스트모빌리티 · HB-100 8개 · 요구 B · D-5 · ₩127,000 · 위약금 ₩25,000",
        all(k in o2 for k in ["넥스트모빌리티", "HB-100", "8개", "B", "D-5", "₩127,000", "위약금 ₩25,000", "요구 B 충족"]),
        o2.replace("\n", " ")[:220],
    )
    check(
        "[가로] 제안 카드 offer-3: 대한오토모티브 · HB-100 20개 · 요구 A · D-5 · ₩300,000 · 위약금 ₩60,000",
        all(k in o3 for k in ["대한오토모티브", "HB-100", "20개", "D-5", "₩300,000", "위약금 ₩60,000"]),
        o3.replace("\n", " ")[:220],
    )
    acc_box = box_of(page, '[data-testid="offer-accept-offer-2"]')
    check(
        "[가로] 계약 수락 버튼 44px · 활성 (진행 0/3)",
        acc_box is not None and acc_box["height"] >= 43.5 and not page.locator('[data-testid="offer-accept-offer-2"]').is_disabled(),
        f"h={acc_box['height']:.0f}" if acc_box else "none",
    )
    scroll_modal_to(page, '[data-testid="offer-card-offer-1"]', 6)
    shot(page, "mobile-landscape-clients-offers.png")
    reset_modal_scroll(page)

    # ── 계약 수락 (offer-2) ──
    s0 = state(page)
    tap_sel(page, '[data-testid="offer-accept-offer-2"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 1", timeout=10000)
    page.wait_for_timeout(300)
    s1 = state(page)
    a1 = s1["contracts"]["active"][0] if s1["contracts"]["active"] else {}
    check(
        "[가로] 계약 수락 (offer-2): contract-1 · 넥스트모빌리티 HB-100 8개 · 요구 B · 계약금 ₩127,000 · 위약금 ₩25,000 · 기한 6일차",
        a1.get("id") == "contract-1" and a1.get("offerId") == "offer-2" and a1.get("clientId") == "next"
        and a1.get("productId") == "hb-100" and a1.get("quantity") == 8 and a1.get("requiredQuality") == "B"
        and a1.get("amount") == 127000 and a1.get("penalty") == 25000 and a1.get("acceptedDay") == 1 and a1.get("dueDay") == 6,
        str(a1),
    )
    check(
        "[가로] 수락 후: 제안 풀에서 offer-2 제거 · 3~5건 자동 보충 · 자금/매출 변동 없음 · 이벤트 로그 '수주 계약 체결'",
        3 <= len(s1["contracts"]["offers"]) <= 5 and all(o["id"] != "offer-2" for o in s1["contracts"]["offers"])
        and s1["cash"] == s0["cash"] and s1["revenue"] == s0["revenue"]
        and any("수주 계약 체결" in e["message"] for e in s1["eventLog"]),
        f"offers={[o['id'] for o in s1['contracts']['offers']]}",
    )
    check("[가로] 수락 후 요약 카드: 진행 1 / 3건", text_of(page, '[data-testid="contacts-active-count"]').strip() == "1 / 3건")

    # ── 2·3건 추가 수락 → 최대 3건 제한 ──
    tap_sel(page, '[data-testid="offer-accept-offer-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 2", timeout=10000)
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="offer-accept-offer-3"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 3", timeout=10000)
    page.wait_for_timeout(300)
    s3 = state(page)
    check(
        "[가로] 계약 3건 동시 진행: contract-1(넥스트 HB-100 8) · contract-2(세진 HP-200 10) · contract-3(대한 HB-100 20) · 제안 풀 3~5건 유지",
        [a["id"] for a in s3["contracts"]["active"]] == ["contract-1", "contract-2", "contract-3"]
        and s3["contracts"]["active"][1]["amount"] == 360000 and s3["contracts"]["active"][1]["dueDay"] == 3
        and s3["contracts"]["active"][2]["amount"] == 300000 and s3["contracts"]["active"][2]["dueDay"] == 6
        and 3 <= len(s3["contracts"]["offers"]) <= 5,
        f"active={[(a['id'], a['clientId'], a['productId'], a['quantity']) for a in s3['contracts']['active']]}",
    )
    enabled_accepts = page.locator('[data-testid^="offer-accept-"]:not([disabled])').count()
    total_accepts = page.locator('[data-testid^="offer-accept-"]').count()
    check(
        "[가로] 최대 3건 제한 UI: 4번째 제안 수락 버튼 모두 비활성 + '최대 3건' 안내",
        total_accepts >= 3 and enabled_accepts == 0
        and page.locator('[data-testid="contacts-full-notice"]').count() == 1
        and "최대 3건" in text_of(page, '[data-testid="contacts-full-notice"]')
        and "최대 3건 진행 중" in text_of(page, '[data-testid^="offer-accept-"]'),
        f"enabled={enabled_accepts}/{total_accepts}",
    )
    check("[가로] 수락 후 요약 카드: 진행 3 / 3건", text_of(page, '[data-testid="contacts-active-count"]').strip() == "3 / 3건")

    # ── 진행 계약 탭 ──
    tap_sel(page, '[data-testid="contacts-tab-active"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-active"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[가로] 진행 계약 탭: 계약 카드 3건 · D-day 배지 (D-5 / D-2 / D-5)",
        page.locator('[data-testid^="contract-card-"]').count() == 3
        and "D-5" in text_of(page, '[data-testid="contract-due-contract-1"]')
        and "D-2" in text_of(page, '[data-testid="contract-due-contract-2"]')
        and "D-5" in text_of(page, '[data-testid="contract-due-contract-3"]'),
        f"{text_of(page, '[data-testid=\"contract-due-contract-1\"]')} / {text_of(page, '[data-testid=\"contract-due-contract-2\"]')}",
    )
    d_box = box_of(page, '[data-testid="contract-deliver-contract-1"]')
    c_box = box_of(page, '[data-testid="contract-cancel-contract-1"]')
    check(
        "[가로] 납품하기 · 계약 취소 버튼 44px 터치 규격",
        d_box is not None and d_box["height"] >= 43.5 and c_box is not None and c_box["height"] >= 43.5,
        f"h={d_box['height']:.0f}/{c_box['height']:.0f}" if d_box and c_box else "none",
    )
    card1 = text_of(page, '[data-testid="contract-card-contract-1"]')
    check(
        "[가로] 계약 카드 contract-1: 넥스트모빌리티 HB-100 8개 · 요구 품질 B · ₩127,000 · 위약금 ₩25,000 · 재고 3/8개 재고 부족 · 품질 A/B 충족",
        all(k in card1 for k in ["넥스트모빌리티", "HB-100", "8개", "요구 품질", "B", "₩127,000", "위약금 ₩25,000", "재고 3/8개", "재고 부족", "품질 A/B 충족"]),
        card1.replace("\n", " ")[:260],
    )
    wait_toast_gone(page)
    scroll_modal_to(page, '[data-testid="contract-card-contract-1"]', 6)
    shot(page, "mobile-landscape-clients-active.png")
    reset_modal_scroll(page)

    # ── 재고 부족 상태에서 납품 시도 → 거부 ──
    tap_sel(page, '[data-testid="contract-deliver-contract-1"]')
    page.wait_for_function("() => { const t = document.querySelector('[data-testid=\\\"toast\\\"]'); return t && t.innerText.includes('재고 부족'); }", timeout=8000)
    page.wait_for_timeout(200)
    s_deny = state(page)
    check(
        "[가로] 재고 부족(3/8개) 납품 시도 → 거부 토스트 · 계약 3건 유지 · 매출/신뢰도 변동 없음",
        "재고 부족" in text_of(page, '[data-testid="toast"]')
        and len(s_deny["contracts"]["active"]) == 3 and s_deny["revenue"] == s3["revenue"]
        and client_of(s_deny, "next")["trust"] == 50 and s_deny["finance"]["creditScore"] == 70,
        text_of(page, '[data-testid="toast"]'),
    )

    # ── 10x 생산으로 HB-100 8개 확보 (계약 수량 유보 → 자동 출하 보류) ──
    close_modal(page)
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().inventory.finishedGoods >= 8", timeout=90000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(300)
    s_stock = state(page)
    check(
        "[가로] 10x 생산: HB-100 완제품 8개 이상 확보 · 계약 유보로 자동 배치 출하 보류 (매출 0 유지)",
        s_stock["inventory"]["finishedGoods"] >= 8 and s_stock["revenue"] == 0 and s_stock["day"] == 1 and s_stock["production"]["batchesShipped"] == 0,
        f"finished={s_stock['inventory']['finishedGoods']} rev={s_stock['revenue']} shipped={s_stock['production']['batchesShipped']}",
    )
    open_contacts(page)
    check(
        "[가로] 거래처 모달 재오픈: 마지막 탭(진행 계약) 유지",
        page.locator('[data-testid="contacts-tab-panel-active"]').count() == 1
        and page.locator('[data-testid="contacts-tab-active"]').get_attribute("aria-selected") == "true",
    )
    check(
        "[가로] 재고 확보 후 계약 카드: '납품 가능' 표시 (8/8개 이상)",
        "납품 가능" in text_of(page, '[data-testid="contract-stock-contract-1"]') and "재고 부족" not in text_of(page, '[data-testid="contract-stock-contract-1"]'),
        text_of(page, '[data-testid="contract-stock-contract-1"]'),
    )

    # ── 납품 실행 ──
    s_pre_del = state(page)
    tap_sel(page, '[data-testid="contract-deliver-contract-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 2", timeout=10000)
    page.wait_for_timeout(350)
    s_del = state(page)
    next_c = client_of(s_del, "next")
    check(
        "[가로] 납품 실행 (contract-1): 계약 완료 · 매출 +₩127,000 · 현금 +₩127,000 · 재고 −8개",
        len(s_del["contracts"]["active"]) == 2
        and [a["id"] for a in s_del["contracts"]["active"]] == ["contract-2", "contract-3"]
        and s_del["revenue"] == s_pre_del["revenue"] + 127000
        and s_del["cash"] == s_pre_del["cash"] + 127000
        and s_del["inventory"]["finishedGoods"] == s_pre_del["inventory"]["finishedGoods"] - 8,
        f"rev {s_pre_del['revenue']}→{s_del['revenue']} cash {s_pre_del['cash']}→{s_del['cash']} finished {s_pre_del['inventory']['finishedGoods']}→{s_del['inventory']['finishedGoods']}",
    )
    check(
        "[가로] 품질 충족 + 조기 납품: 넥스트모빌리티 신뢰도 50 → 61 (+8+3) · 완료 1건 · 기업 신용도 70 → 70.5 (+0.5) · 위약금 0",
        next_c["trust"] == 61 and next_c["completedContracts"] == 1 and next_c["failedContracts"] == 0 and next_c["isLongTerm"] is False
        and s_del["finance"]["creditScore"] == 70.5 and s_del["breakdown"].get("penalty") == 0,
        f"trust={next_c['trust']} credit={s_del['finance']['creditScore']}",
    )
    check(
        "[가로] 납품 후 현금 불변식: 현금 = 초기 + 매출 − 비용 + 대출 실행 − 원금 상환",
        s_del["cash"] == 50000000 + s_del["revenue"] - s_del["expenses"] + s_del["finance"]["totalBorrowed"] - s_del["finance"]["totalRepaid"],
        f"cash={s_del['cash']} rev={s_del['revenue']} exp={s_del['expenses']}",
    )
    check(
        "[가로] 납품 완료 이벤트 로그: '계약 납품 완료' · +₩127,000 · '조기 납품'",
        any("계약 납품 완료" in e["message"] and e.get("amount") == 127000 and "조기 납품" in e["message"] for e in s_del["eventLog"][:4]),
        s_del["eventLog"][0]["message"][:80],
    )
    check(
        "[가로] 납품 후 요약: 진행 2 / 3건 · 완료 1건 · 평균 신뢰도 52.2 / 100",
        text_of(page, '[data-testid="contacts-active-count"]').strip() == "2 / 3건"
        and text_of(page, '[data-testid="contacts-completed-count"]').strip() == "1건"
        and text_of(page, '[data-testid="contacts-avg-trust"]').strip() == "52.2 / 100",
        f"{text_of(page, '[data-testid=\"contacts-active-count\"]')} / {text_of(page, '[data-testid=\"contacts-completed-count\"]')} / {text_of(page, '[data-testid=\"contacts-avg-trust\"]')}",
    )

    # ── 거래처 목록 탭 ──
    tap_sel(page, '[data-testid="contacts-tab-clients"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-clients"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[가로] 거래처 목록 탭: 거래처 5곳 카드 (대한오토모티브·세진정밀·한강로보틱스·넥스트모빌리티·동양산업기계)",
        page.locator('[data-testid^="client-card-"]').count() == 5
        and all(f'[data-testid="client-card-{cid}"]' == f'[data-testid="client-card-{cid}"]' and page.locator(f'[data-testid="client-card-{cid}"]').count() == 1 for cid in ["daehan", "sejin", "hangang", "next", "dongyang"])
        and all(n in text_of(page, '[data-testid="contacts-tab-panel-clients"]') for n in ["대한오토모티브", "세진정밀", "한강로보틱스", "넥스트모빌리티", "동양산업기계"]),
    )
    next_card = text_of(page, '[data-testid="client-card-next"]')
    daehan_card = text_of(page, '[data-testid="client-card-daehan"]')
    check(
        "[가로] 거래처 카드: 신뢰도·장기 여부·완료/실패 반영 — 넥스트모빌리티 61.0/100·완료 1건 / 대한오토모티브 50.0/100·장기까지 30 남음",
        text_of(page, '[data-testid="client-trust-next"]').strip() == "61.0 / 100"
        and "완료 1건" in next_card and "실패 0건" in next_card
        and text_of(page, '[data-testid="client-trust-daehan"]').strip() == "50.0 / 100"
        and "장기 거래처까지 신뢰도 30 남음" in daehan_card
        and "장기 거래처 · 단가 +8%" not in daehan_card
        and page.locator('[data-testid^="client-longterm-"]').count() == 0,
        next_card.replace("\n", " ")[:160],
    )
    check(
        "[가로] 거래처 카드: 선호 제품·요구 품질 표시 (한강로보틱스 HE-300 · 요구 품질 S)",
        "HE-300" in text_of(page, '[data-testid="client-card-hangang"]') and "요구 품질 S" in text_of(page, '[data-testid="client-card-hangang"]')
        and "장기 거래처까지 신뢰도 30 남음" in text_of(page, '[data-testid="client-card-hangang"]'),
    )
    wait_toast_gone(page)
    scroll_modal_to(page, '[data-testid="client-card-daehan"]', 6)
    shot(page, "mobile-landscape-clients-list.png")
    reset_modal_scroll(page)
    close_modal(page)

    # ── 재무 요약 · 통계 반영 ──
    page.wait_for_timeout(500)
    open_finance(page)
    fin_text = page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
    check(
        "[가로] 재무 요약: '계약 위약금' 항목 반영 · 현금 불변식 일치 표시",
        "계약 위약금" in fin_text and "위약금 ₩0" in fin_text and "일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
        text_of(page, '[data-testid="cash-flow-balanced"]'),
    )
    close_modal(page)
    tap_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    stats_text = page.locator('[data-testid="stats-phase8"]').inner_text()
    check(
        "[가로] 통계 Phase 8 지표: 완료 계약 1건/실패 0건 · 평균 거래처 신뢰도 52.2/100 · 누적 위약금 ₩0 · 임박 0건",
        page.locator('[data-testid="stats-phase8"]').count() == 1
        and "1건 / 0건" in text_of(page, '[data-testid="stats-contracts"]')
        and text_of(page, '[data-testid="stats-avg-trust"]').strip() == "52.2 / 100"
        and text_of(page, '[data-testid="stats-penalty"]').strip() == "₩0"
        and text_of(page, '[data-testid="stats-due-soon"]').strip() == "0건"
        and all(k in stats_text for k in ["완료 계약", "평균 거래처 신뢰도", "계약 위약금", "납품 임박"]),
        stats_text.replace("\n", " ")[:200],
    )
    close_modal(page)

    page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    storage = ctx.storage_state()
    report["metrics"]["landscape_after"] = {
        "cash": s_del["cash"], "revenue": s_del["revenue"],
        "active": [a["id"] for a in s_del["contracts"]["active"]],
        "nextTrust": next_c["trust"], "credit": s_del["finance"]["creditScore"],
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
    next_c = client_of(st, "next")
    check(
        "[복원] 진행 계약 유지: contract-2(세진 HP-200 10 · D-2) · contract-3(대한 HB-100 20) 2건 · 수주 풀 3~5건",
        [a["id"] for a in st["contracts"]["active"]] == ["contract-2", "contract-3"]
        and st["contracts"]["active"][0]["amount"] == 360000 and st["contracts"]["active"][1]["amount"] == 300000
        and 3 <= len(st["contracts"]["offers"]) <= 5,
        f"active={[a['id'] for a in st['contracts']['active']]}",
    )
    check(
        "[복원] 거래처 신뢰도·완료 계약 유지: 넥스트모빌리티 61.0 · 완료 1건 · 나머지 4곳 50.0",
        next_c["trust"] == 61 and next_c["completedContracts"] == 1
        and all(c["trust"] == 50 and c["completedContracts"] == 0 for c in st["clients"] if c["id"] != "next"),
        f"trust={next_c['trust']} completed={next_c['completedContracts']}",
    )
    check(
        "[복원] 납품 매출·현금·신용도 유지: 매출 ₩127,000 · 신용도 70.5 · 위약금 0",
        st["revenue"] == 127000 and st["finance"]["creditScore"] == 70.5 and st["breakdown"].get("penalty") == 0
        and st["cash"] == 50000000 + st["revenue"] - st["expenses"],
        f"rev={st['revenue']} cash={st['cash']} credit={st['finance']['creditScore']}",
    )
    open_contacts(page)
    check(
        "[복원] 거래처 모달: 수주 제안 탭 기본 · 요약 진행 2/3건 · 완료 1건 · 평균 신뢰도 52.2/100 · 4번째 수락 버튼 다시 활성",
        page.locator('[data-testid="contacts-tab-panel-offers"]').count() == 1
        and text_of(page, '[data-testid="contacts-active-count"]').strip() == "2 / 3건"
        and text_of(page, '[data-testid="contacts-completed-count"]').strip() == "1건"
        and text_of(page, '[data-testid="contacts-avg-trust"]').strip() == "52.2 / 100"
        and page.locator('[data-testid^="offer-accept-"]:not([disabled])').count() >= 1
        and page.locator('[data-testid="contacts-full-notice"]').count() == 0,
        f"{text_of(page, '[data-testid=\"contacts-active-count\"]')} / {text_of(page, '[data-testid=\"contacts-avg-trust\"]')}",
    )
    tap_sel(page, '[data-testid="contacts-tab-active"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-active"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[복원] 진행 계약 탭: 2건 카드 · 납품하기 버튼 44px · contract-2 재고 부족(0/10개)",
        page.locator('[data-testid^="contract-card-"]').count() == 2
        and box_of(page, '[data-testid="contract-deliver-contract-2"]')["height"] >= 43.5
        and "재고 부족" in text_of(page, '[data-testid="contract-stock-contract-2"]'),
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: D-0 임박 · 장기 거래처 · 기한 초과 정산 ──────────────────────────
def run_due(p):
    log("═══ [3] D-0 임박 경고 · 장기 거래처 +8% · 기한 초과 위약금 정산 검증 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(V08D))
    page = ctx.new_page()
    attach_errors(page, "[DUE] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)
    st0 = state(page)
    check(
        "[임박] 3일차 23:59:45 · 계약 contract-1 (넥스트 HB-100 8개 · D-0 · 계약금 ₩122,000 · 위약금 ₩24,000) · 대한오토모티브 장기 거래처(80)",
        st0["day"] == 3 and st0["contracts"]["active"][0]["id"] == "contract-1" and st0["contracts"]["active"][0]["dueDay"] == 3
        and st0["contracts"]["active"][0]["penalty"] == 24000 and client_of(st0, "daehan")["isLongTerm"] is True,
        f"day={st0['day']} active={st0['contracts']['active'][0] if st0['contracts']['active'] else None}",
    )
    alert_box = box_of(page, '[data-testid="contract-due-alert"]')
    check(
        "[임박] 화면 경고 배지 표시: '⏰ 납품 임박 1건 · D-0 — 거래처' · 하단 거래처 점 표시",
        alert_box is not None and "납품 임박 1건" in text_of(page, '[data-testid="contract-due-alert"]')
        and "D-0" in text_of(page, '[data-testid="contract-due-alert"]')
        and page.locator('[data-testid="bottom-contacts-dot"]').count() == 1,
        text_of(page, '[data-testid="contract-due-alert"]'),
    )
    tap_sel(page, '[data-testid="contract-due-alert"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-active"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[임박] 경고 배지 탭 → 거래처 모달 진행 계약 탭 자동 선택 · 'D-0 오늘 마감' 배지 · 납품/취소 44px",
        page.locator('[data-testid="contacts-tab-active"]').get_attribute("aria-selected") == "true"
        and "D-0 오늘 마감" in text_of(page, '[data-testid="contract-due-contract-1"]')
        and box_of(page, '[data-testid="contract-deliver-contract-1"]')["height"] >= 43.5
        and box_of(page, '[data-testid="contract-cancel-contract-1"]')["height"] >= 43.5,
        text_of(page, '[data-testid="contract-due-contract-1"]'),
    )
    # 수주 제안 탭: 장기 거래처 +8% 자동 적용
    tap_sel(page, '[data-testid="contacts-tab-offers"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-offers"]', timeout=8000)
    page.wait_for_timeout(250)
    o3 = text_of(page, '[data-testid="offer-card-offer-3"]')
    o1 = text_of(page, '[data-testid="offer-card-offer-1"]')
    check(
        "[임박] 장기 거래처(대한오토모티브 80) 제안 금액 +8%: offer-3 ₩300,000 → ₩324,000 · '장기 거래처 +8%' 배지",
        "₩324,000" in o3 and "장기 거래처 +8%" in o3 and page.locator('[data-testid="offer-longterm-offer-3"]').count() == 1
        and "₩360,000" in o1 and page.locator('[data-testid="offer-longterm-offer-1"]').count() == 0,
        o3.replace("\n", " ")[:220],
    )
    close_modal(page)

    # 자정 경과 → 기한 초과 위약금 정산
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day === 4", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(400)
    st1 = state(page)
    next_c = client_of(st1, "next")
    check(
        "[임박] 4일차 자정 기한 초과 정산: 계약 만료 · 위약금 ₩24,000 차감 (expenseBreakdown.penalty) · 실패 1건",
        st1["day"] == 4 and st1["contracts"]["active"] == []
        and st1["breakdown"].get("penalty") == 24000 and next_c["failedContracts"] == 1 and next_c["completedContracts"] == 0,
        f"day={st1['day']} penalty={st1['breakdown'].get('penalty')} failed={next_c['failedContracts']}",
    )
    check(
        "[임박] 기한 초과: 신뢰도 50 → 38 (−12) · 신용도 70 → 68.6 (야간 회복 +0.1 후 −1.5) · 로그 '계약 기한 초과'",
        next_c["trust"] == 38 and st1["finance"]["creditScore"] == 68.6
        and any("계약 기한 초과" in e["message"] and e.get("amount") == -24000 for e in st1["eventLog"][:6]),
        f"trust={next_c['trust']} credit={st1['finance']['creditScore']}",
    )
    check(
        "[임박] 위약금 차감 후 현금 불변식: 현금 = 초기 + 매출 − 비용 (+대출 −상환)",
        st1["cash"] == 50000000 + st1["revenue"] - st1["expenses"] + st1["finance"]["totalBorrowed"] - st1["finance"]["totalRepaid"],
        f"cash={st1['cash']} rev={st1['revenue']} exp={st1['expenses']}",
    )
    check(
        "[임박] 정산 후 경고 배지·거래처 점 해제 (임박 계약 0)",
        page.locator('[data-testid="contract-due-alert"]').count() == 0 and page.locator('[data-testid="bottom-contacts-dot"]').count() == 0,
    )
    open_contacts(page)
    check(
        "[임박] 거래처 요약: 누적 위약금 ₩24,000 · 진행 0/3건 · 완료 0건",
        text_of(page, '[data-testid="contacts-penalty"]').strip() == "₩24,000"
        and text_of(page, '[data-testid="contacts-active-count"]').strip() == "0 / 3건"
        and text_of(page, '[data-testid="contacts-completed-count"]').strip() == "0건",
        f"{text_of(page, '[data-testid=\"contacts-penalty\"]')}",
    )
    tap_sel(page, '[data-testid="contacts-tab-clients"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-clients"]', timeout=8000)
    page.wait_for_timeout(250)
    next_card = text_of(page, '[data-testid="client-card-next"]')
    check(
        "[임박] 거래처 목록: 넥스트모빌리티 신뢰도 38.0/100 · 실패 1건 · 대한오토모티브 장기 거래처 배지",
        text_of(page, '[data-testid="client-trust-next"]').strip() == "38.0 / 100"
        and "실패 1건" in next_card and "완료 0건" in next_card
        and page.locator('[data-testid="client-longterm-daehan"]').count() == 1
        and text_of(page, '[data-testid="client-trust-daehan"]').strip() == "80.0 / 100",
        next_card.replace("\n", " ")[:160],
    )
    close_modal(page)

    open_finance(page)
    fin_text = page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
    check(
        "[임박] 재무 요약: 손익표 '계약 위약금' 행 · '위약금 ₩24,000' · 현금 불변식 일치",
        "계약 위약금" in fin_text and "위약금 ₩24,000" in fin_text and "일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
        text_of(page, '[data-testid="cash-flow-balanced"]'),
    )
    close_modal(page)
    tap_sel(page, '[data-testid="bottom-stats"]')
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[임박] 통계 Phase 8: 완료 0건/실패 1건 · 누적 위약금 ₩24,000 · 평균 신뢰도 53.6/100 (대한 80 · 넥스트 38 · 나머지 50) · 납품 임박 0건",
        text_of(page, '[data-testid="stats-contracts"]').strip() == "0건 / 1건"
        and text_of(page, '[data-testid="stats-penalty"]').strip() == "₩24,000"
        and text_of(page, '[data-testid="stats-avg-trust"]').strip() == "53.6 / 100"
        and text_of(page, '[data-testid="stats-due-soon"]').strip() == "0건",
        f"{text_of(page, '[data-testid=\"stats-contracts\"]')} / {text_of(page, '[data-testid=\"stats-avg-trust\"]')} / {text_of(page, '[data-testid=\"stats-penalty\"]')}",
    )
    close_modal(page)

    due_errs = [e for e in report["console_errors"] if e.startswith("[DUE]")]
    due_perrs = [e for e in report["page_errors"] if e.startswith("[DUE]")]
    check("[임박] pageerror 0 · console.error 0", len(due_errs) == 0 and len(due_perrs) == 0, f"console={len(due_errs)} page={len(due_perrs)}")
    browser.close()


# ────────────────────────── 4단계: 변조 세이브 거부 ──────────────────────────
def run_tamper(p):
    log("═══ [4] 변조 세이브 거부 (contracts.offers[].penalty / clients[].trust / active[].dueDay) ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)

    def fresh_after_tamper(tag: str, mutate):
        st = copy.deepcopy(V08)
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
            and len(s["clients"]) == 5 and all(c["trust"] == 50 for c in s["clients"])
            and len(s["contracts"]["offers"]) == 5 and s["contracts"]["active"] == []
            and s["breakdown"].get("penalty") == 0
        )

    ctx_a, page_a, sa = fresh_after_tamper("T1", lambda s: s["contracts"]["offers"][0].__setitem__("penalty", 1))
    check(
        "[변조] contracts.offers[0].penalty = 1 (위약금 20% 불일치) → 세이브 거부 · 새 게임(1일차 · 자금 ₩50,000,000 · 거래처 5곳 · 제안 5건)",
        is_new_game(sa),
        f"ticks={sa['ticks']} cash={sa['cash']} penalty={sa['contracts']['offers'][0].get('penalty') if sa['contracts']['offers'] else None}",
    )
    t1_errs = [e for e in report["console_errors"] if e.startswith("[T1]")]
    t1_perrs = [e for e in report["page_errors"] if e.startswith("[T1]")]
    check("[변조] penalty 변조: pageerror 0 · console.error 0", len(t1_errs) == 0 and len(t1_perrs) == 0, f"console={len(t1_errs)} page={len(t1_perrs)}")
    ctx_a.close()

    ctx_b, page_b, sb = fresh_after_tamper("T2", lambda s: s["clients"][0].__setitem__("trust", 150))
    check(
        "[변조] clients[0].trust = 150 → 세이브 거부 · 새 게임(신뢰도 50)",
        is_new_game(sb) and sb["clients"][0]["trust"] == 50,
        f"trust={sb['clients'][0]['trust']} cash={sb['cash']}",
    )
    ctx_b.close()

    def mut_due(s):
        s["contracts"]["active"][0]["dueDay"] = 1

    st_due = copy.deepcopy(V08D)
    st_due["contracts"]["active"][0]["dueDay"] = 1
    ctx_d = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx_d.set_default_timeout(60000)
    ctx_d.add_init_script(seed_init_script(st_due))
    page_d = ctx_d.new_page()
    attach_errors(page_d, "[T4] ")
    page_d.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page_d)
    wait_frames(page_d, 2)
    sd = state(page_d)
    check(
        "[변조] 진행 계약 dueDay = 1 (이미 기한 초과 — 자정 정산 필요) → 세이브 거부 · 새 게임(계약 0 · 자금 ₩50,000,000)",
        is_new_game(sd),
        f"ticks={sd['ticks']} cash={sd['cash']} active={len(sd['contracts']['active'])}",
    )
    t4_errs = [e for e in report["console_errors"] if e.startswith("[T4]")]
    t4_perrs = [e for e in report["page_errors"] if e.startswith("[T4]")]
    check("[변조] dueDay 변조: pageerror 0 · console.error 0", len(t4_errs) == 0 and len(t4_perrs) == 0, f"console={len(t4_errs)} page={len(t4_perrs)}")
    ctx_d.close()
    browser.close()


# ────────────────────────── 5단계: 모바일 세로 390×844 ──────────────────────────
def run_portrait(p):
    log("═══ [5] 모바일 세로 390×844 회귀 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale="ko-KR")
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(make_seed(V07)))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    st = state(page)
    check(
        "[세로] 레이아웃 = portrait · v0.7.0 마이그레이션 (거래처 5곳 · 제안 5건)",
        u["layout"] == "portrait" and len(st["clients"]) == 5 and len(st["contracts"]["offers"]) == 5,
    )
    tap_sel(page, '[data-testid="portrait-hint-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\\\"portrait-hint\\\"]').length === 0", timeout=8000)
    open_contacts(page)
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["contacts-tab-offers", "contacts-tab-active", "contacts-tab-clients"]}
    check(
        "[세로] 거래처 모달 3탭 · 44px · 수주 제안 5건 카드",
        all(b is not None and b["height"] >= 43.5 for b in tabs.values()) and page.locator('[data-testid^="offer-card-"]').count() == 5,
        str({k: (None if v is None else round(v["height"])) for k, v in tabs.items()}),
    )
    tap_sel(page, '[data-testid="offer-accept-offer-2"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().contracts.active.length === 1", timeout=10000)
    page.wait_for_timeout(250)
    s1 = state(page)
    check(
        "[세로] 계약 수락 동작: contract-1 · ₩127,000 · 진행 1/3건",
        len(s1["contracts"]["active"]) == 1 and s1["contracts"]["active"][0]["amount"] == 127000
        and text_of(page, '[data-testid="contacts-active-count"]').strip() == "1 / 3건",
    )
    tap_sel(page, '[data-testid="contacts-tab-active"]')
    page.wait_for_selector('[data-testid="contacts-tab-panel-active"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[세로] 진행 계약 탭: 1건 카드 · 납품하기/계약 취소 44px",
        page.locator('[data-testid^="contract-card-"]').count() == 1
        and box_of(page, '[data-testid="contract-deliver-contract-1"]')["height"] >= 43.5
        and box_of(page, '[data-testid="contract-cancel-contract-1"]')["height"] >= 43.5,
    )
    p_errs = [e for e in report["console_errors"] if e.startswith("[P]")]
    p_perrs = [e for e in report["page_errors"] if e.startswith("[P]")]
    check("[세로] pageerror 0 · console.error 0", len(p_errs) == 0 and len(p_perrs) == 0, f"console={len(p_errs)} page={len(p_perrs)}")
    browser.close()


# ────────────────────────── 6단계: PC 1280×800 회귀 ──────────────────────────
def run_desktop(p, storage):
    log("═══ [6] PC 1280×800 회귀 검증 ═══")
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
        "[PC] 레이아웃 = desktop · 좌측 레일 표시 · 가로 오버플로 없음 · 복원된 상태(진행 2건 · 신뢰도 61 · 매출 ₩127,000)",
        u["layout"] == "desktop" and page.locator('[data-testid="left-rail"]').is_visible()
        and page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        and len(st["contracts"]["active"]) == 2 and client_of(st, "next")["trust"] == 61 and st["revenue"] == 127000,
    )
    bb_text = text_of(page, '[data-testid="bottom-bar"]')
    check(
        "[PC] 하단 바: '거래처' P10 배지 없음 · 'Phase 1~8 구현 · v0.8.0' 표시",
        "P10" not in text_of(page, '[data-testid="bottom-contacts"]') and "Phase 1~8 구현 · v0.8.0" in bb_text,
        text_of(page, '[data-testid="bottom-contacts"]').replace("\n", " "),
    )
    page.locator('[data-testid="bottom-contacts"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(300)
    mb = box_of(page, '[data-testid="modal"]')
    tabs = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["contacts-tab-offers", "contacts-tab-active", "contacts-tab-clients"]}
    check(
        "[PC] 거래처 모달 폭 760px · 3탭 44px · 수주 제안 탭 (진행 2/3건 · 완료 1건)",
        mb is not None and abs(mb["width"] - 760) <= 2
        and all(b is not None and b["height"] >= 43.5 for b in tabs.values())
        and page.locator('[data-testid="contacts-tab-panel-offers"]').count() == 1
        and text_of(page, '[data-testid="contacts-active-count"]').strip() == "2 / 3건"
        and text_of(page, '[data-testid="contacts-completed-count"]').strip() == "1건",
        f"w={mb['width']:.0f}" if mb else "none",
    )
    shot(page, "desktop-phase8.png")
    page.locator('[data-testid="contacts-tab-active"]').click()
    page.wait_for_selector('[data-testid="contacts-tab-panel-active"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[PC] 진행 계약 탭: 2건 카드 (contract-2 세진 HP-200 10개 · contract-3 대한 HB-100 20개) · 납품하기/계약 취소 버튼",
        page.locator('[data-testid^="contract-card-"]').count() == 2
        and page.locator('[data-testid="contract-deliver-contract-2"]').count() == 1
        and page.locator('[data-testid="contract-deliver-contract-3"]').count() == 1
        and page.locator('[data-testid="contract-cancel-contract-2"]').count() == 1,
    )
    page.locator('[data-testid="contacts-tab-clients"]').click()
    page.wait_for_selector('[data-testid="contacts-tab-panel-clients"]', timeout=8000)
    page.wait_for_timeout(250)
    check(
        "[PC] 거래처 목록 탭: 5곳 카드 · 넥스트모빌리티 61.0/100 · 완료 1건",
        page.locator('[data-testid^="client-card-"]').count() == 5
        and text_of(page, '[data-testid="client-trust-next"]').strip() == "61.0 / 100"
        and "완료 1건" in text_of(page, '[data-testid="client-card-next"]'),
    )
    page.locator('[data-testid="modal-close"]').click()
    page.wait_for_timeout(250)

    # 재무 요약 위약금 항목 · 통계 Phase 8 회귀
    page.locator('[data-testid="bottom-finance"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 재무 요약: '계약 위약금' 항목 · 현금 불변식 일치 · 현금 흐름표",
        "계약 위약금" in page.locator('[data-testid="finance-tab-panel-summary"]').inner_text()
        and "일치" in text_of(page, '[data-testid="cash-flow-balanced"]'),
    )
    page.locator('[data-testid="modal-close"]').click()
    page.wait_for_timeout(200)
    page.locator('[data-testid="bottom-stats"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    check(
        "[PC] 통계 모달 Phase 8 지표: 완료 계약 1건/실패 0건 · 평균 신뢰도 52.2/100 · 위약금 ₩0 · 임박 0건",
        page.locator('[data-testid="stats-phase8"]').count() == 1
        and text_of(page, '[data-testid="stats-contracts"]').strip() == "1건 / 0건"
        and text_of(page, '[data-testid="stats-avg-trust"]').strip() == "52.2 / 100"
        and text_of(page, '[data-testid="stats-penalty"]').strip() == "₩0"
        and text_of(page, '[data-testid="stats-due-soon"]').strip() == "0건",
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
            run_due(pw)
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
        log("모든 Phase 8 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v8-clients/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
