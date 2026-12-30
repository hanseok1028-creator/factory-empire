#!/usr/bin/env python3
"""
FACTORY EMPIRE — Phase 6 (직원 채용·교육·승진·배치·급여·해고 + 3D 작업자 NPC) 실제 브라우저 검증
Playwright + Chromium SwiftShader WebGL

  1) 모바일 가로 844×390 (1순위):
     - v0.5.0 세이브 마이그레이션 (초기 직원 2명 · 지원자 풀 4명 · applicantSeq · payroll 0)
     - 3D 작업자 NPC 2명 (생산 노랑 #f6c71c · 품질 파랑 #2f7fe0) · 대기 위치
     - 좌측 드로어 직원 패널: 요약·부서·직원 목록·지원자 풀 4명·기계 배치 현황
     - 채용(계약금 차감·지원자 자동 충원 app-5) · 44px 터치 규격
     - 직원 목록 탭 → 우측 상세 시트 (능력치·만족도·피로도·담당 기계·교육/승진/배치/급여/해고 44px)
     - 교육(자금 차감·숙련 +12·만족 +5) → 승진 조건 충족 → 승진(대리·급여 ×1.15) → 급여 협상(+10%)
     - 기계 배치 → 3D 작업자가 해당 기계로 이동·작업 애니메이션 · 기계 상세에 담당 작업자·인력 효과 반영
     - 가동 중 피로도 상승 · 3D 작업자 클릭 → 직원 상세 시트 · 해고(퇴직금 정산)
     - pagehide 저장 → 새 브라우저 프로세스 복원 (승진·배치·지원자 풀·직원 수)
  2) 자정 급여 정산 (별도 컨텍스트): 00시 정산 시 expenseBreakdown.payroll += 2명 일 급여 합계 ₩255,000 · 현금 불변식
  3) 변조 세이브 거부: employees.skill = 150 세이브 → 거부되어 새 게임(초기 상태)으로 시작
  4) 모바일 세로 390×844 회귀: 직원 패널 → 직원 상세 하단 시트 → 교육 동작
  5) PC 1280×800 회귀: 좌측 레일 직원 패널 → 우측 상세 334px → 부서 배치 · 통계 모달 Phase 6 지표
  · 프로덕션 서버(next start, 3100) 직접 시작 후 반드시 종료
  · pageerror / console.error 0, 스크린샷 screenshots/v6-employees/ 저장

실행: python3 scripts/verify_phase6.py  (먼저 npm run build 필요)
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
SHOTS = ROOT / "screenshots" / "v6-employees"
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

HAT = {"production": "#f6c71c", "quality": "#2f7fe0", "maintenance": "#f08a24", "office": "#eef2f5"}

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
    print(f"[verify6] {msg}", flush=True)
    report["steps"].append(msg)


def check(name: str, cond: bool, detail: str = "") -> bool:
    ok = bool(cond)
    report["checks"].append({"name": name, "pass": ok, "detail": detail})
    print(f"[verify6] {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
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
                machines: s.machines.map(m => ({ ...m })),
                employees: s.employees.map(e => ({ ...e })),
                applicants: s.applicants.map(a => ({ ...a })),
                applicantSeq: s.applicantSeq,
                production: { ...s.production },
                eventLog: s.eventLog.slice(0, 10).map(e => ({ ...e })),
            };
        }"""
    )


def workers(page):
    return page.evaluate("() => (window.__FACTORY_EMPIRE__.getScene().workers || []).map(w => ({ ...w }))")


def worker_by_id(page, emp_id: str):
    for w in workers(page):
        if w["id"] == emp_id:
            return w
    return None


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
            log(f"스크린샷 저장: screenshots/v6-employees/{name}")
            return
        except Exception as e:
            last_err = e
            log(f"스크린샷 재시도 {attempt + 1}/{retries}: {name} ({str(e)[:70]})")
            page.wait_for_timeout(900)
    raise RuntimeError(f"스크린샷 실패: {name} — {last_err}")


def base_state_phase5(sound: bool = False, speed: int = 0, camera: str = "manage", tick_of_day: int = 8 * 240) -> dict:
    """v0.5.0 형식 세이브 상태 (employees/applicants/applicantSeq/payroll 없음 → 마이그레이션 대상)"""
    machines = [
        {
            "id": "cutter-1", "facilityId": "machine-cutter-1", "kind": "cutter", "name": "CNC 절단기 #1",
            "enabled": True, "progressTicks": 0, "cycleTicks": 8, "baseCycleTicks": 8, "unitsDone": 0, "runtimeTicks": 0,
            "durability": 100, "broken": False, "level": 1, "powerKw": 15,
        },
        {
            "id": "assembler-1", "facilityId": "machine-assembler-1", "kind": "assembler", "name": "자동 조립기 #1",
            "enabled": True, "progressTicks": 0, "cycleTicks": 12, "baseCycleTicks": 12, "unitsDone": 0, "runtimeTicks": 0,
            "durability": 100, "broken": False, "level": 1, "powerKw": 9,
        },
    ]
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
            "expenseBreakdown": {
                "material": 0, "processing": 0, "assembly": 0, "utilities": 0, "rent": 0,
                "capital": 0, "power": 0, "maintenance": 0,
            },
        },
        "clock": {"day": 1, "tickOfDay": tick_of_day, "elapsedTicks": 0, "carry": 0, "speed": speed},
        "machines": machines,
        "inventory": {"rawMaterial": 120, "cutParts": 12, "finishedGoods": 3, "autoOrder": True},
        "production": {
            "productId": "hb-100", "unitsProduced": 0, "unitsShipped": 0, "batchesShipped": 0,
            "deliveriesReceived": 0, "lastBatchRevenue": 0,
            "defects": 0, "inspected": 0, "manualOrders": 0, "powerKwh": 0, "powerKwTicks": 0,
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
    return st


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


def box_of(page, selector: str):
    return page.locator(selector).first.bounding_box()


def wait_settled(page, selector: str, timeout: int = 10000) -> None:
    try:
        page.wait_for_function(
            "(sel) => { const el = document.querySelector(sel); if (!el) return false; const t = getComputedStyle(el).transform; return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; }",
            arg=selector,
            timeout=timeout,
        )
    except Exception:
        pass


def open_staff_drawer(page) -> None:
    if page.locator('[data-testid="category-drawer"]').count() == 0:
        tap_sel(page, '[data-testid="mobile-menu-button"]')
        page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-staff"]')
    page.wait_for_timeout(300)


# ────────────────────────── 1단계: 모바일 가로 844×390 ──────────────────────────
def run_landscape(p):
    log("═══ [1] 모바일 가로 844×390 (1순위) — Phase 6 검증 시작 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(base_state_phase5(sound=False, speed=0, camera="manage")))
    page = ctx.new_page()
    attach_errors(page, "[L] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 3)

    u = ui(page)
    st = state(page)
    sc = scene(page)
    check("[가로] 레이아웃 = landscape · v0.6.0 핸들", u["layout"] == "landscape" and page.evaluate("() => window.__FACTORY_EMPIRE__.version") == "0.6.0")
    check(
        "[가로] v0.5.0 세이브 마이그레이션: 초기 직원 2명 (생산직 김민수 · 품질검사 박지훈) · 기계 미배정 · 일급",
        len(st["employees"]) == 2
        and st["employees"][0]["id"] == "emp-1" and st["employees"][0]["name"] == "김민수"
        and st["employees"][0]["role"] == "production" and st["employees"][0]["department"] == "production"
        and st["employees"][0]["salary"] == 120000 and st["employees"][0]["payType"] == "daily"
        and st["employees"][0]["assignedMachineId"] is None
        and st["employees"][1]["role"] == "quality" and st["employees"][1]["salary"] == 135000,
        str([(e["id"], e["name"], e["role"], e["salary"]) for e in st["employees"]]),
    )
    check(
        "[가로] 마이그레이션: 지원자 풀 4명 (app-1~4) · applicantSeq 4 · payroll 0 · 효율 0.7~1.4",
        len(st["applicants"]) == 4 and [a["id"] for a in st["applicants"]] == ["app-1", "app-2", "app-3", "app-4"]
        and st["applicantSeq"] == 4 and st["breakdown"].get("payroll") == 0
        and all(0.7 <= e["efficiency"] <= 1.4 for e in st["employees"]),
    )
    ws = sc.get("workers", [])
    w1 = next((w for w in ws if w["id"] == "emp-1"), None)
    w2 = next((w for w in ws if w["id"] == "emp-2"), None)
    check(
        "[가로] 3D 작업자 NPC 2명 생성 · 안전모 색상 구분 (생산 노랑 #f6c71c · 품질 파랑 #2f7fe0)",
        len(ws) == 2 and w1 is not None and w2 is not None and w1["hat"] == "#f6c71c" and w1["hatLabel"] == "노랑" and w2["hat"] == "#2f7fe0" and w2["hatLabel"] == "파랑",
        str([(w["id"], w["hat"], w["status"]) for w in ws]),
    )
    check(
        "[가로] 초기 작업자 상태: 08시 근무시간 · 미배정 → 대기 (입고/출하 존)",
        w1 is not None and w2 is not None and w1["status"] == "idle" and w2["status"] == "idle" and not w1["moving"],
        str((w1, w2)),
    )

    # ── 좌측 드로어 → 직원 패널 ──
    open_staff_drawer(page)
    panel = page.locator('[data-testid="category-panel"]')
    ptext = panel.inner_text()
    check(
        "[가로] 직원 패널: 재직 2명 · 일 급여 ₩255,000 · 부서 요약(생산부/품질관리부/설비보전/인사·사무)",
        page.locator('[data-testid="staff-summary"]').count() == 1
        and "재직 직원 2명" in ptext and "₩255,000" in ptext and "생산부 1명" in ptext and "품질관리부 1명" in ptext and "설비보전 0명" in ptext and "인사·사무 0명" in ptext,
    )
    check(
        "[가로] 직원 목록 2명 · 지원자 풀 4명 · 기계 배치 현황 표시",
        page.locator('[data-testid="employee-item-emp-1"]').count() == 1
        and page.locator('[data-testid="employee-item-emp-2"]').count() == 1
        and page.locator('[data-testid="applicant-pool"] [data-testid^="applicant-item-"]').count() == 4
        and "미배정" in page.locator('[data-testid="assignment-cutter-1"]').inner_text()
        and "CNC 절단기 #1" in page.locator('[data-testid="assignment-cutter-1"]').inner_text(),
    )
    check("[가로] 직원 패널에 'Phase 7 예정' 잠금 안내 없음 (실제 동작)", "Phase 7 예정" not in ptext and "아직 구현되지 않은 기능" not in ptext)
    hire_box = box_of(page, '[data-testid="hire-applicant-app-1"]')
    check("[가로] 채용 버튼 44px 터치 규격", hire_box is not None and hire_box["height"] >= 43.5, f"h={hire_box['height']:.0f}" if hire_box else "none")
    # 스크린샷: 직원 목록(하단) + 지원자 풀 첫 카드(채용 버튼)가 함께 보이도록 스크롤
    page.evaluate(
        """() => { const sc = document.querySelector('[data-testid="category-panel"] .scroll-thin');
            const t = document.querySelector('[data-testid="applicant-item-app-1"]');
            if (sc && t) sc.scrollTop += Math.ceil(t.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom + 14); }"""
    )
    page.wait_for_timeout(250)
    shot(page, "mobile-landscape-employees-panel.png")
    page.evaluate(
        """() => { const sc = document.querySelector('[data-testid="category-panel"] .scroll-thin'); if (sc) sc.scrollTop = 0; }"""
    )
    page.wait_for_timeout(150)

    # ── 채용 (지원자 풀에서 실제 채용) ──
    app0 = next(a for a in st["applicants"] if a["id"] == "app-1")
    s_before_hire = state(page)
    tap_sel(page, '[data-testid="hire-applicant-app-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees.length === 3", timeout=10000)
    page.wait_for_timeout(250)
    s_hire = state(page)
    new_emp = s_hire["employees"][2]
    check(
        "[가로] 채용: 직원 2→3명 · 계약금만큼 자금 차감 · 인건비(payroll) 반영",
        s_hire["cash"] == s_before_hire["cash"] - app0["signingBonus"]
        and s_hire["breakdown"]["payroll"] == app0["signingBonus"]
        and s_hire["expenses"] == app0["signingBonus"],
        f"cash {s_before_hire['cash']}→{s_hire['cash']} bonus={app0['signingBonus']}",
    )
    check(
        "[가로] 채용 직원: 지원자 정보 이전 (이름·직무·직급·급여·숙련도) · 만족도 70 · 피로 5 · 미배정",
        new_emp["id"] == "emp-3" and new_emp["name"] == app0["name"] and new_emp["role"] == app0["role"]
        and new_emp["rank"] == app0["rank"] and new_emp["salary"] == app0["expectedSalary"]
        and new_emp["payType"] == app0["payType"] and new_emp["skill"] == app0["skill"]
        and new_emp["satisfaction"] == 70 and new_emp["fatigue"] == 5 and new_emp["assignedMachineId"] is None,
        str(new_emp),
    )
    check(
        "[가로] 채용 후 지원자 풀 4명 유지 · 새 지원자 app-5 자동 충원 · app-1 제외",
        len(s_hire["applicants"]) == 4 and all(a["id"] != "app-1" for a in s_hire["applicants"]) and any(a["id"] == "app-5" for a in s_hire["applicants"]) and s_hire["applicantSeq"] == 5,
        str([a["id"] for a in s_hire["applicants"]]),
    )
    check("[가로] 채용 이벤트 로그 기록", any("채용 완료" in e["message"] for e in s_hire["eventLog"]), s_hire["eventLog"][0]["message"] if s_hire["eventLog"] else "")
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().workers.length === 3", timeout=10000)
    w3 = worker_by_id(page, "emp-3")
    check(
        "[가로] 채용 직원 3D 작업자 NPC 추가 (안전모 색상 = 직무 색)",
        w3 is not None and w3["hat"] == HAT.get(new_emp["role"]),
        str(w3),
    )

    # ── 직원 목록 탭 → 우측 상세 시트 ──
    page.wait_for_timeout(3000)  # 토스트 사라짐
    tap_sel(page, '[data-testid="employee-item-emp-1"]')
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=10000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(250)
    check(
        "[가로] 직원 탭 → 드로어 닫힘 · 우측 직원 상세 시트 표시",
        page.locator('[data-testid="category-drawer"]').count() == 0 and page.locator('[data-testid="employee-sheet"]').is_visible() and ui(page)["selectedEmployeeId"] == "emp-1",
    )
    etext = page.locator('[data-testid="employee-sheet"]').inner_text()
    check(
        "[가로] 직원 상세: 이름·직무/직급·숙련도·만족도·피로도·효율·성격·급여·담당 기계·교대",
        page.locator('[data-testid="emp-name"]').inner_text().strip() == "김민수"
        and all(k in etext for k in ["생산직 · 사원", "숙련도", "만족도", "피로도", "업무 능력", "성격", "일급 ₩120,000", "담당 기계", "미배정", "교대", "주간", "대리"]),
        "",
    )
    btns = {}
    for tid in ["emp-train-btn", "emp-promote-btn", "emp-raise-btn", "emp-assign-btn", "emp-fire-btn"]:
        loc = page.locator(f'[data-testid="{tid}"]')
        btns[tid] = loc.bounding_box() if loc.count() > 0 else None
    check(
        "[가로] 직원 상세 5버튼(교육·승진·급여 협상·배치·해고) 존재 · 44px 터치 규격",
        all(b is not None and b["height"] >= 43.5 for b in btns.values()),
        str({k: (None if v is None else round(v["height"])) for k, v in btns.items()}),
    )
    check(
        "[가로] 승진 버튼 초기 비활성 (숙련 42 < 55) · 교육비 ₩150,000 표시",
        page.locator('[data-testid="emp-promote-btn"]').is_disabled() and "₩150,000" in page.locator('[data-testid="emp-train-btn"]').inner_text() and "조건 미충족" in etext,
    )
    shot(page, "mobile-landscape-employee-detail.png")

    # ── 교육 1차: 숙련 42→54, 만족 72→77, 자금 −150,000 ──
    s_t0 = state(page)
    tap_sel(page, '[data-testid="emp-train-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].skill === 54", timeout=10000)
    page.wait_for_timeout(250)
    s_t1 = state(page)
    e1 = s_t1["employees"][0]
    check(
        "[가로] 1차 교육: 숙련도 42→54 · 만족도 72→77 · 자금 ₩150,000 차감 · 인건비 기록 · 효율 상승",
        e1["skill"] == 54 and e1["satisfaction"] == 77 and s_t1["cash"] == s_t0["cash"] - 150000
        and s_t1["breakdown"]["payroll"] == s_t0["breakdown"]["payroll"] + 150000 and e1["efficiency"] > s_t0["employees"][0]["efficiency"],
        f"skill={e1['skill']} sat={e1['satisfaction']} eff {s_t0['employees'][0]['efficiency']}→{e1['efficiency']}",
    )
    check("[가로] 1차 교육 후(숙련 54 < 55) 승진 버튼 여전히 비활성", page.locator('[data-testid="emp-promote-btn"]').is_disabled())

    # ── 교육 2차 → 승진 조건 충족 → 승진 ──
    tap_sel(page, '[data-testid="emp-train-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].skill === 66", timeout=10000)
    page.wait_for_timeout(250)
    s_t2 = state(page)
    e2 = s_t2["employees"][0]
    check(
        "[가로] 2차 교육: 숙련도 66 · 만족도 82 · 승진 버튼 활성 (숙련 66≥55 · 경력 18≥12개월)",
        e2["skill"] == 66 and e2["satisfaction"] == 82 and not page.locator('[data-testid="emp-promote-btn"]').is_disabled() and "승진 가능" in page.locator('[data-testid="emp-promote-condition"]').inner_text(),
    )
    tap_sel(page, '[data-testid="emp-promote-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].rank === '대리'", timeout=10000)
    page.wait_for_timeout(250)
    s_p = state(page)
    ep = s_p["employees"][0]
    check(
        "[가로] 승진: 사원→대리 · 급여 ₩120,000→₩138,000(×1.15) · 만족도 82→90 · 효율 상승",
        ep["rank"] == "대리" and ep["salary"] == 138000 and ep["satisfaction"] == 90 and ep["efficiency"] > e2["efficiency"],
        f"rank={ep['rank']} salary={ep['salary']} eff {e2['efficiency']}→{ep['efficiency']}",
    )
    etext2 = page.locator('[data-testid="employee-sheet"]').inner_text()
    check("[가로] 승진 후 상세: 직급 '대리' · 다음 조건 '과장' 표시", "생산직 · 대리" in etext2 and "과장" in etext2)

    # ── 급여 협상 (+10%) ──
    tap_sel(page, '[data-testid="emp-raise-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].salary === 152000", timeout=10000)
    page.wait_for_timeout(250)
    s_r = state(page)
    er = s_r["employees"][0]
    check(
        "[가로] 급여 협상: 일급 ₩138,000→₩152,000(+10%) · 만족도 90→100(상한) · 즉시 자금 차감 없음",
        er["salary"] == 152000 and er["satisfaction"] == 100 and s_r["cash"] == s_p["cash"] and any("급여 협상" in e["message"] for e in s_r["eventLog"]),
        f"salary={er['salary']} sat={er['satisfaction']}",
    )

    # ── 배치: 기계 선택 패널 → CNC 절단기 #1 ──
    tap_sel(page, '[data-testid="emp-assign-btn"]')
    page.wait_for_selector('[data-testid="emp-assign-panel"]', timeout=8000)
    page.wait_for_timeout(200)
    ab_m = box_of(page, '[data-testid="assign-machine-cutter-1"]')
    ab_d = box_of(page, '[data-testid="assign-dept-production"]')
    check(
        "[가로] 배치 패널: 기계(절단기/조립기/해제) · 부서(4개) 버튼 44px",
        ab_m is not None and ab_m["height"] >= 43.5 and ab_d is not None and ab_d["height"] >= 43.5
        and page.locator('[data-testid="assign-machine-assembler-1"]').count() == 1
        and page.locator('[data-testid="assign-machine-none"]').count() == 1
        and page.locator('[data-testid^="assign-dept-"]').count() == 4,
    )
    tap_sel(page, '[data-testid="assign-machine-cutter-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].assignedMachineId === 'cutter-1'", timeout=10000)
    page.wait_for_timeout(250)
    s_a = state(page)
    check(
        "[가로] 기계 배치: emp-1 → cutter-1 · 상태 근무중 · 이벤트 로그",
        s_a["employees"][0]["assignedMachineId"] == "cutter-1" and s_a["employees"][0]["status"] == "working" and any("배치" in e["message"] for e in s_a["eventLog"]),
        f"status={s_a['employees'][0]['status']}",
    )
    # 3D 작업자가 기계 앞으로 이동 → 작업 애니메이션
    page.wait_for_function(
        "() => { const w = (window.__FACTORY_EMPIRE__.getScene().workers || []).find(x => x.id === 'emp-1'); return w && w.working === true; }",
        timeout=30000,
    )
    wa = worker_by_id(page, "emp-1")
    check(
        "[가로] 3D 작업자 emp-1 → 절단기 앞으로 이동 후 작업 애니메이션 (x≈-3.7, z≈-2.68)",
        wa is not None and abs(wa["x"] - (-3.7)) < 1.2 and abs(wa["z"] - (-2.68)) < 0.5 and wa["working"] is True,
        str(wa),
    )

    # ── 기계 상세에 담당 작업자·인력 효과 반영 ──
    tap_sel(page, '[data-testid="employee-close"]')
    page.wait_for_timeout(200)
    open_staff_drawer(page)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-machine"]')
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="machine-item-cutter-1"]')
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(250)
    dtext = page.locator('[data-testid="detail-panel"]').inner_text()
    import re

    m_speed = re.search(r"속도 ×(\d\.\d+)", dtext)
    m_def = re.search(r"불량 ×(\d\.\d+)", dtext)
    m_wear = re.search(r"마모 ×(\d\.\d+)", dtext)
    check(
        "[가로] 절단기 상세: 담당 작업자 '김민수' · 인력 효과 (속도>1 · 불량<1 · 마모<1) 표시",
        "담당 작업자" in dtext and "김민수" in dtext and "인력 효과" in dtext and m_speed is not None and float(m_speed.group(1)) > 1.0
        and m_def is not None and float(m_def.group(1)) < 1.0 and m_wear is not None and float(m_wear.group(1)) < 1.0,
        f"speed={m_speed.group(1) if m_speed else None} defect={m_def.group(1) if m_def else None} wear={m_wear.group(1) if m_wear else None}",
    )
    tap_sel(page, '[data-testid="detail-close"]')
    page.wait_for_timeout(200)

    # ── 가동 중 피로도 상승 (10x) ──
    fat_before = state(page)["employees"][0]["fatigue"]
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.elapsedTicks >= 400", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    s_run = state(page)
    check(
        "[가로] 400틱(100분) 가동: 배치 직원 피로도 상승 (시간당 +7.5) · 여전히 근무중",
        s_run["employees"][0]["fatigue"] > fat_before + 8 and s_run["employees"][0]["status"] == "working",
        f"fatigue {fat_before:.1f}→{s_run['employees'][0]['fatigue']:.1f} ticks={s_run['ticks']}",
    )
    check(
        "[가로] 가동 후 현금 불변식 유지 (현금 = 초기 + 매출 − 비용)",
        s_run["cash"] == 50000000 + s_run["revenue"] - s_run["expenses"],
        f"cash={s_run['cash']} rev={s_run['revenue']} exp={s_run['expenses']}",
    )

    # ── 3D 작업자 클릭 → 직원 상세 시트 ──
    page.wait_for_timeout(3200)  # 토스트 사라짐
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.18, 0.86, 17, 4.2, 3.4)")
    wait_frames(page, 3)
    page.wait_for_timeout(300)
    w2 = worker_by_id(page, "emp-2")
    pt = page.evaluate(
        "(w) => window.__FACTORY_EMPIRE__.projectPoint(w.x, 1.05, w.z)",
        w2,
    )
    check("[가로] 3D 작업자 emp-2(박지훈) 화면 투영 좌표 계산", pt is not None and pt["visible"] is True, str(pt))
    page.touchscreen.tap(pt["x"], pt["y"])
    try:
        page.wait_for_function("() => window.__FACTORY_EMPIRE__.getUi().selectedEmployeeId === 'emp-2'", timeout=5000)
    except Exception:
        # 체스트가 아닌 머리 위로 한 번 더 시도
        pt2 = page.evaluate("(w) => window.__FACTORY_EMPIRE__.projectPoint(w.x, 1.7, w.z)", w2)
        page.touchscreen.tap(pt2["x"], pt2["y"])
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getUi().selectedEmployeeId === 'emp-2'", timeout=8000)
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=8000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(200)
    check(
        "[가로] 3D 작업자 클릭/탭 → 우측 직원 상세 시트 (박지훈 · 품질검사)",
        page.locator('[data-testid="emp-name"]').inner_text().strip() == "박지훈"
        and "품질검사 · 사원" in page.locator('[data-testid="employee-sheet"]').inner_text()
        and page.locator('[data-testid="employee-sheet"]').get_attribute("data-employee-id") == "emp-2",
    )
    tap_sel(page, '[data-testid="employee-close"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getUi().selectedEmployeeId === null", timeout=8000)
    page.wait_for_timeout(200)

    # ── 품질검사 직원 박지훈 → 자동 조립기 #1 배치 (색상 대비 · 품질 인력 효과) ──
    open_staff_drawer(page)
    tap_sel(page, '[data-testid="employee-item-emp-2"]')
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=10000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(200)
    tap_sel(page, '[data-testid="emp-assign-btn"]')
    page.wait_for_selector('[data-testid="emp-assign-panel"]', timeout=8000)
    page.wait_for_timeout(150)
    tap_sel(page, '[data-testid="assign-machine-assembler-1"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[1].assignedMachineId === 'assembler-1'", timeout=10000)
    page.wait_for_timeout(200)
    s_q = state(page)
    check(
        "[가로] 품질검사 직원 박지훈 → 자동 조립기 #1 배치 · 상태 근무중",
        s_q["employees"][1]["assignedMachineId"] == "assembler-1" and s_q["employees"][1]["status"] == "working",
        f"assigned={s_q['employees'][1]['assignedMachineId']} status={s_q['employees'][1]['status']}",
    )
    tap_sel(page, '[data-testid="employee-close"]')
    page.wait_for_function(
        "() => { const w = (window.__FACTORY_EMPIRE__.getScene().workers || []).find(x => x.id === 'emp-2'); return w && w.working === true; }",
        timeout=30000,
    )
    wq = worker_by_id(page, "emp-2")
    check(
        "[가로] 3D 작업자 박지훈 → 조립기 앞으로 이동·작업 (파란 안전모 #2f7fe0)",
        wq is not None and abs(wq["x"] - 0.9) < 1.3 and abs(wq["z"] - (-2.68)) < 0.5 and wq["hat"] == "#2f7fe0" and wq["working"] is True,
        str(wq),
    )
    page.wait_for_timeout(200)
    tap_sel(page, '[data-testid="mobile-menu-button"]')
    page.wait_for_selector('[data-testid="category-drawer"]', timeout=10000)
    tap_sel(page, '[data-testid="category-drawer"] [data-testid="menu-machine"]')
    page.wait_for_timeout(250)
    tap_sel(page, '[data-testid="machine-item-assembler-1"]')
    page.wait_for_selector('[data-testid="detail-panel"]', timeout=10000)
    wait_settled(page, '[data-testid="detail-panel"]')
    page.wait_for_timeout(250)
    dtext_q = page.locator('[data-testid="detail-panel"]').inner_text()
    m_base_def = re.search(r"불량률[\s\S]{0,24}?([\d.]+)%\s*\(기본\s*([\d.]+)%\)", dtext_q)
    check(
        "[가로] 조립기 상세: 담당 작업자 '박지훈' · 품질 인력으로 불량률 감소 (기본 3.50% 미만)",
        "박지훈" in dtext_q and "인력 효과" in dtext_q and m_base_def is not None and float(m_base_def.group(1)) < 3.5 and abs(float(m_base_def.group(2)) - 3.5) < 0.01,
        m_base_def.group(0).replace("\n", " ") if m_base_def else dtext_q.replace("\n", " ")[:200],
    )
    tap_sel(page, '[data-testid="detail-close"]')
    page.wait_for_timeout(200)

    # ── 3D 작업자 스크린샷 (생산 라인: 김민수 절단기 작업 + 박지훈 조립기 작업 + 대기 작업자) ──
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.24, 0.66, 15.5, -1.3, -2.3)")
    wait_frames(page, 4)
    page.wait_for_timeout(400)
    ws_shot = workers(page)
    working_names = [w["name"] for w in ws_shot if w["working"]]
    check(
        "[가로] 3D 공장 내 작업자: 근무중 2명(김민수 절단기 · 박지훈 조립기) + 대기 1명 · 안전모 색상 구분",
        len(ws_shot) == 3 and set(working_names) == {"김민수", "박지훈"} and len({w["hat"] for w in ws_shot}) >= 2,
        str([(w["name"], w["hat"], w["status"], w["working"]) for w in ws_shot]),
    )
    shot(page, "mobile-landscape-3d-workers.png")

    # ── 해고: 채용한 emp-3 해고 (퇴직금 정산) ──
    page.wait_for_timeout(3200)
    open_staff_drawer(page)
    tap_sel(page, '[data-testid="employee-item-emp-3"]')
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=10000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(200)
    s_f0 = state(page)
    emp3 = next(e for e in s_f0["employees"] if e["id"] == "emp-3")
    daily3 = emp3["salary"] if emp3["payType"] == "daily" else round(emp3["salary"] / 30)
    severance = daily3 * 10
    fire_text = page.locator('[data-testid="emp-fire-btn"]').inner_text()
    check("[가로] 해고 버튼에 퇴직금 10일분 표시", f"₩{severance:,}" in fire_text, fire_text.replace("\n", " "))
    tap_sel(page, '[data-testid="emp-fire-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees.length === 2", timeout=10000)
    page.wait_for_timeout(250)
    s_f1 = state(page)
    check(
        "[가로] 해고: 직원 3→2명 · 퇴직금 차감 · 인건비 기록 · 로그",
        all(e["id"] != "emp-3" for e in s_f1["employees"])
        and s_f1["cash"] == s_f0["cash"] - severance
        and s_f1["breakdown"]["payroll"] == s_f0["breakdown"]["payroll"] + severance
        and any("해고" in e["message"] for e in s_f1["eventLog"]),
        f"cash {s_f0['cash']}→{s_f1['cash']} severance={severance}",
    )
    check("[가로] 해고 후 직원 상세 시트 닫힘 (선택 해제)", ui(page)["selectedEmployeeId"] is None and page.locator('[data-testid="employee-sheet"]').count() == 0)
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getScene().workers.length === 2", timeout=10000)
    check("[가로] 해고 직원 3D 작업자 제거 (2명 유지)", len(workers(page)) == 2 and all(w["id"] != "emp-3" for w in workers(page)))

    # ── pagehide 즉시 저장 ──
    page.wait_for_timeout(3200)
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
    ws = workers(page)
    e1 = st["employees"][0] if st["employees"] else {}
    check(
        "[복원] 승진·급여·교육 결과 유지: 김민수 대리 · 숙련 66 · 일급 ₩152,000 · 만족 100",
        e1.get("id") == "emp-1" and e1.get("rank") == "대리" and e1.get("skill") == 66 and e1.get("salary") == 152000 and e1.get("satisfaction") == 100,
        str({k: e1.get(k) for k in ("rank", "skill", "salary", "satisfaction")}),
    )
    check(
        "[복원] 기계 배치·피로도 유지: emp-1 → cutter-1 · 피로도 > 8",
        e1.get("assignedMachineId") == "cutter-1" and e1.get("fatigue", 0) > 8,
        f"assigned={e1.get('assignedMachineId')} fatigue={e1.get('fatigue')}",
    )
    check(
        "[복원] 직원 2명 (해고 반영) · 지원자 풀 4명(app-5 포함, app-1 제외) · applicantSeq 5",
        len(st["employees"]) == 2 and len(st["applicants"]) == 4 and any(a["id"] == "app-5" for a in st["applicants"])
        and all(a["id"] != "app-1" for a in st["applicants"]) and st["applicantSeq"] == 5,
        str([a["id"] for a in st["applicants"]]),
    )
    check(
        "[복원] 3D 작업자 2명 복원 · 누적 인건비(payroll) 유지",
        len(ws) == 2 and ws[0]["hat"] == "#f6c71c" and st["breakdown"]["payroll"] > 0,
        f"workers={len(ws)} payroll={st['breakdown']['payroll']}",
    )
    r_errs = [e for e in report["console_errors"] if e.startswith("[R]")]
    r_perrs = [e for e in report["page_errors"] if e.startswith("[R]")]
    check("[복원] pageerror 0 · console.error 0", len(r_errs) == 0 and len(r_perrs) == 0, f"console={len(r_errs)} page={len(r_perrs)}")
    browser.close()


# ────────────────────────── 3단계: 자정 급여 정산 + 변조 거부 ──────────────────────────
def run_payroll(p):
    log("═══ [3] 자정 일일 급여 정산 · 변조 세이브 거부 ═══")
    browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
    ctx = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx.set_default_timeout(60000)
    ctx.add_init_script(seed_init_script(base_state_phase5(sound=False, speed=0, camera="manage", tick_of_day=5750)))
    page = ctx.new_page()
    attach_errors(page, "[Y] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    st0 = state(page)
    check("[정산] 23:58:20 시작 · 마이그레이션 직원 2명 (일 급여 합계 ₩255,000) · payroll 0", len(st0["employees"]) == 2 and st0["breakdown"]["payroll"] == 0 and st0["day"] == 1 and st0["tickOfDay"] == 5750)
    tap_sel(page, '[data-testid="speed-10"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().clock.day === 2", timeout=40000)
    tap_sel(page, '[data-testid="speed-0"]')
    page.wait_for_timeout(250)
    st1 = state(page)
    expected = st0["employees"][0]["salary"] + st0["employees"][1]["salary"]
    eb = st1["breakdown"]
    check(
        "[정산] 자정 정산: expenseBreakdown.payroll += 직원 2명 일 급여 합계 ₩255,000",
        expected == 255000 and eb["payroll"] == 255000,
        f"payroll={eb['payroll']} expected={expected} day={st1['day']}",
    )
    check("[정산] 급여 정산 이벤트 로그 기록 (finance · −₩255,000)", any("일일 정산" in e["message"] for e in st1["eventLog"]), st1["eventLog"][0]["message"] if st1["eventLog"] else "")
    total = eb["material"] + eb["processing"] + eb["assembly"] + eb["utilities"] + eb["rent"] + eb["capital"] + eb["power"] + eb["maintenance"] + eb["payroll"]
    check(
        "[정산] 총비용 = 세부 비용 합계(인건비 포함) · 현금 불변식 유지",
        abs(st1["expenses"] - total) < 1e-6 and st1["cash"] == 50000000 + st1["revenue"] - st1["expenses"],
        f"expenses={st1['expenses']} sum={total} cash={st1['cash']} rev={st1['revenue']}",
    )
    y_errs = [e for e in report["console_errors"] if e.startswith("[Y]")]
    y_perrs = [e for e in report["page_errors"] if e.startswith("[Y]")]
    check("[정산] pageerror 0 · console.error 0", len(y_errs) == 0 and len(y_perrs) == 0, f"console={len(y_errs)} page={len(y_perrs)}")

    # ── 변조 세이브 거부: 정상 저장 JSON 을 꺼내 employees.skill = 150 으로 변조 → 새 컨텍스트에 심어 시작 ──
    page.evaluate("() => window.__FACTORY_EMPIRE__.flushSave()")
    saved_text = page.evaluate("() => window.localStorage.getItem('factory-empire:v1:autosave')")
    save_obj = json.loads(saved_text)
    save_obj["state"]["employees"][0]["skill"] = 150
    tampered_payload = json.dumps(json.dumps(save_obj, ensure_ascii=False))
    ctx2 = browser.new_context(
        viewport={"width": 844, "height": 390},
        device_scale_factor=1,
        is_mobile=True,
        has_touch=True,
        locale="ko-KR",
    )
    ctx2.set_default_timeout(60000)
    ctx2.add_init_script(
        "(() => { try { window.localStorage.setItem('factory-empire:v1:autosave', " + tampered_payload + "); } catch (e) {} })()"
    )
    page2 = ctx2.new_page()
    attach_errors(page2, "[T] ")
    page2.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page2)
    wait_frames(page2, 2)
    st_t = state(page2)
    check(
        "[변조] employees.skill = 150 세이브 거부 → 새 게임(1일차 08시대 · 초기 직원 2명 · 숙련 42)으로 시작",
        st_t["ticks"] <= 40 and st_t["day"] == 1 and 8 * 240 <= st_t["tickOfDay"] < 8 * 240 + 120 and len(st_t["employees"]) == 2
        and st_t["employees"][0]["skill"] == 42 and st_t["cash"] == 50000000 and st_t["applicantSeq"] == 4,
        f"ticks={st_t['ticks']} day={st_t['day']} tickOfDay={st_t['tickOfDay']} skill={st_t['employees'][0]['skill'] if st_t['employees'] else None}",
    )
    t_errs = [e for e in report["console_errors"] if e.startswith("[T]")]
    t_perrs = [e for e in report["page_errors"] if e.startswith("[T]")]
    check("[변조] pageerror 0 · console.error 0", len(t_errs) == 0 and len(t_perrs) == 0, f"console={len(t_errs)} page={len(t_perrs)}")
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
    ctx.add_init_script(seed_init_script(base_state_phase5(sound=False, speed=0, camera="manage")))
    page = ctx.new_page()
    attach_errors(page, "[P] ")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_ready(page)
    wait_frames(page, 2)
    u = ui(page)
    check("[세로] 레이아웃 = portrait · 직원 2명 마이그레이션", u["layout"] == "portrait" and len(state(page)["employees"]) == 2)
    tap_sel(page, '[data-testid="portrait-hint-close"]')
    page.wait_for_function("() => document.querySelectorAll('[data-testid=\"portrait-hint\"]').length === 0", timeout=8000)
    open_staff_drawer(page)
    check(
        "[세로] 직원 패널: 요약·직원 목록·지원자 풀·채용 버튼 표시",
        "재직 직원 2명" in page.locator('[data-testid="category-panel"]').inner_text()
        and page.locator('[data-testid="employee-item-emp-1"]').count() == 1
        and page.locator('[data-testid="hire-applicant-app-1"]').count() == 1,
    )
    tap_sel(page, '[data-testid="employee-item-emp-1"]')
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=10000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(250)
    sb = box_of(page, '[data-testid="employee-sheet"]')
    btns = {tid: box_of(page, f'[data-testid="{tid}"]') for tid in ["emp-train-btn", "emp-promote-btn", "emp-raise-btn", "emp-assign-btn", "emp-fire-btn"]}
    check(
        "[세로] 직원 상세 하단 시트: 5버튼 44px · 화면 안에 표시",
        sb is not None and sb["y"] + sb["height"] <= 845 and all(b is not None and b["height"] >= 43.5 and b["y"] + b["height"] <= 845 for b in btns.values()),
        str({k: (None if v is None else round(v["height"])) for k, v in btns.items()}),
    )
    s0 = state(page)
    tap_sel(page, '[data-testid="emp-train-btn"]')
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].skill === 54", timeout=10000)
    page.wait_for_timeout(250)
    s1 = state(page)
    check("[세로] 교육 동작: 숙련 42→54 · 자금 −₩150,000", s1["employees"][0]["skill"] == 54 and s1["cash"] == s0["cash"] - 150000)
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

    page.locator('[data-testid="menu-staff"]').click()
    page.wait_for_timeout(350)
    panel = page.locator('[data-testid="category-panel"]')
    check(
        "[PC] 좌측 직원 패널 열림: 직원 목록·지원자 풀·배치 현황",
        "직원 목록" in panel.inner_text() and "채용 지원자" in panel.inner_text() and "기계 배치 현황" in panel.inner_text()
        and page.locator('[data-testid="employee-item-emp-1"]').count() == 1,
    )
    page.locator('[data-testid="employee-item-emp-1"]').click()
    page.wait_for_selector('[data-testid="employee-sheet"]', timeout=10000)
    wait_settled(page, '[data-testid="employee-sheet"]')
    page.wait_for_timeout(300)
    d_b = box_of(page, '[data-testid="employee-sheet"]')
    check(
        "[PC] 우측 직원 상세 패널 334px · 5버튼 44px · 승진 대리 유지",
        d_b is not None and abs(d_b["width"] - 334) <= 2 and all(box_of(page, f'[data-testid="{tid}"]')["height"] >= 43.5 for tid in ["emp-train-btn", "emp-promote-btn", "emp-raise-btn", "emp-assign-btn", "emp-fire-btn"])
        and page.locator('[data-testid="emp-rank-chip"]').inner_text().strip() == "생산직 · 대리",
        f"w={d_b['width']:.0f}" if d_b else "none",
    )
    # PC: 배치 패널 → 부서 이동 (설비보전)
    page.locator('[data-testid="emp-assign-btn"]').click()
    page.wait_for_selector('[data-testid="emp-assign-panel"]', timeout=8000)
    page.wait_for_timeout(250)
    page.locator('[data-testid="assign-dept-maintenance"]').click()
    page.wait_for_function("() => window.__FACTORY_EMPIRE__.getState().employees[0].department === 'maintenance'", timeout=10000)
    page.wait_for_timeout(250)
    st_d = state(page)
    check(
        "[PC] 부서 배치: 생산부 → 설비보전 (직무 설비정비) · 이벤트 로그",
        st_d["employees"][0]["department"] == "maintenance" and st_d["employees"][0]["role"] == "maintenance" and any("부서 이동" in e["message"] for e in st_d["eventLog"]),
        f"dept={st_d['employees'][0]['department']} role={st_d['employees'][0]['role']}",
    )
    page.locator('[data-testid="emp-assign-btn"]').click()
    page.wait_for_timeout(250)
    page.evaluate("() => window.__FACTORY_EMPIRE__.debugSetManage(0.55, 0.92, 55, 4.0, -3.0)")
    wait_frames(page, 2)
    page.wait_for_timeout(300)
    shot(page, "desktop-phase6.png")

    # PC: 통계 모달 — Phase 6 지표
    page.locator('[data-testid="bottom-stats"]').click()
    page.wait_for_selector('[data-testid="modal"]', timeout=10000)
    page.wait_for_timeout(250)
    stext = page.locator('[data-testid="modal"]').inner_text()
    check(
        "[PC] 통계 모달 Phase 6 지표: 재직 직원 · 인건비 · 평균 숙련도/효율 · 만족도/피로도",
        page.locator('[data-testid="stats-phase6"]').count() == 1
        and all(k in stext for k in ["재직 직원", "인건비", "평균 숙련도", "평균 만족도"]),
    )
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
            run_payroll(pw)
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
        log("모든 Phase 6 브라우저 검증 통과 ✓")
    else:
        log("검증 실패 — 상세 내용은 screenshots/v6-employees/verify-report.json 참고")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
