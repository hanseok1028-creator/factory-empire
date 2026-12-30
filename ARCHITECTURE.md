# FACTORY EMPIRE — 아키텍처 문서

> 현실형 3D 제조 공장 경영 시뮬레이션. **v1.0.0 — Phase 1~14 전 단계 완성 (최종 단계 14/14).**
> **모바일 최우선(mobile-first) · 가로 화면(Landscape) 기본** — PC(1280×800)와 세로(390×844)는 반응형으로 함께 지원한다.
> 이 문서는 1단계(기술 검토) 산출물에서 출발했으며, 14단계 최종 확장(v1.0.0)까지의 기준점 역할을 한다.

---

## 0. 모바일 최우선 원칙 (Phase 4에서 방향 전환 · 기존 계획보다 우선)

1. **가로 화면(Landscape, 예: 844×390)이 기본 최적화 대상이다.**
   - 레이아웃 모드는 뷰포트로 결정한다: `width ≥ 768 && height ≥ 520` → `desktop`, 그 외 가로 → `landscape`, 세로 → `portrait` (`GameShell.computeLayout`).
   - 가로 모바일에서는 3D 뷰를 최대한 넓게 확보한다:
     - **상단 바**: 슬림 1줄(34px) — 로고·날짜/시간·배속·자금/매출/순이익.
     - **카메라 토글**: 상단 바 바로 아래 중앙의 슬림 pill.
     - **좌측 접이식 메뉴**: 40px 터치 영역의 `메뉴` 버튼 → 좌측 드로어(폭 ≤ 300px, `85vw` 이하).
     - **우측 슬림 상세 시트**: 폭 248px, 상단 바 아래~하단 바 위에 고정(3D 뷰 가림 최소).
     - **하단 바**: 38px 슬림 1줄 + `env(safe-area-inset-bottom)` 여백.
     - **가상 조이스틱**: 좌하단 100px, 하단 바 위(`env(safe-area-inset-*)` 반영).
   - 모든 모바일 UI 가장자리는 `env(safe-area-inset-top/left/right/bottom)`을 사용하고, `layout.tsx`의 viewport에 `viewportFit: "cover"`를 설정한다.
2. **세로 화면(390×844)도 정상 플레이 가능**하며, 강제 회전 대신 가볍고 비강제적인 **"가로 화면을 권장합니다" 칩**(닫기 가능)만 표시한다.
3. **PC(1280×800) 반응형 유지**: 좌측 레일 + PC 카테고리 패널 + 우측 상세 패널 + 58px 하단 바 + 상단 56px 바.
4. **터치 우선 입력**
   - 가상 조이스틱은 **포인터 ID를 분리**해 한 손가락(조이스틱=이동)과 다른 손가락(캔버스 드래그=카메라 회전)을 **동시에** 조작할 수 있다.
   - 한 손가락 드래그로 카메라 회전, 두 손가락 **핀치 줌**은 1인칭(FOV) / 3인칭(추적 거리) / 관리(오빗 거리) 모두 동작한다.
   - **탭과 드래그 구분**: 짧은 탭(이동 < 10px, < 650ms)만 시설 선택·바닥 이동, 드래그는 카메라 회전. 배치 모드에서는 탭·드래그 모두 고스트 이동으로만 처리한다.
   - 주요 터치 버튼은 40~44px 이상의 히트 영역을 가진다.
5. **모바일 GPU · 발열 · 배터리**
   - `pixelRatio` 상한은 기본 `Math.min(devicePixelRatio, 1.5)`.
   - 설정의 **그래픽 프리셋**이 해상도 스케일·그림자·프레임 상한을 함께 제어한다:
     | 프리셋 | pixelRatio 상한 | 그림자 | 프레임 상한 |
     |---|---|---|---|
     | 절전(saver) | 1.0× | 끔 | 30fps |
     | 균형(balanced, 기본) | 1.5× | 1024 | 60fps |
     | 고품질(quality) | 2.0× | 2048 | 60fps |
   - `document.hidden`(백그라운드 탭) 진입 시 **3D 렌더 루프를 즉시 중지**하고 시뮬레이션 루프도 멈추며, `visibilitychange`·`pagehide`·`beforeunload`에서 **자동 저장을 즉시 실행**한다. 복귀 시 프레임 루프를 재개하고 스냅샷을 최신화한다.
6. **모바일 브라우저 안정 저장**
   - localStorage 쓰기 실패·용량 초과 시 예외로 앱이 죽지 않는다. `SaveManager.saveAutosave`는 실패하면 기존 자동 저장을 지우고 1회 재시도 후 `null`을 반환하며, `getStatus()`에 `lastSavedAt / lastError / failCount`를 남긴다.
   - 자동 저장은 8초 주기 + 화면 이탈 시 강제 실행이며, 0.8초 스로틀을 둔다.
   - 새로고침·탭 복귀 시 자동 저장에서 확실히 복원한다(스키마 검증·마이그레이션 통과 후).

---

## 1. 기술 스택과 선정 이유

| 영역 | 선택 | 선정 이유 |
|---|---|---|
| 프레임워크 | **Next.js 16 (App Router) + React 19 + TypeScript(strict)** | 파일 기반 라우팅·정적 프리렌더·프로덕션 빌드가 간단하고, React 19와 호환되는 최신 App Router 구조. UI(React)와 3D(Three.js 명령형)를 역할 분리해 관리하기 쉽다. |
| 3D 엔진 | **Three.js 0.188 직접 사용 (`three` + `@types/three`)** | React 19에서 R3F 생태계의 버전 호환 리스크를 피하고, 렌더 루프·카메라 리그·충돌·픽킹을 직접 제어해 SwiftShader(소프트웨어 WebGL) 환경과 모바일 터치까지 검증하기가 단순하다. |
| 스타일 | **Tailwind CSS v4 + 소량의 커스텀 CSS(`globals.css`)** | 산업용 HUD(상단·좌측·상세·하단 패널, 모바일 드로어/시트)를 빠르게 반응형으로 구성. 안전영역은 `env(safe-area-inset-*)` 인라인/유틸리티로 처리. |
| 텍스처 | **절차적 PBR 텍스처(CanvasTexture)** | 외부 이미지 에셋 없이 콘크리트·에폭시 안전 통로(녹색/노랑)·위해 해칭·철골 골판지 벽·아스팔트·골판지 박스·금속 패널·셔터·고해상도 한국어 간판을 코드로 생성. 번들 크기 0, 해상도/문구 자유, 오프라인 동작. |
| 시뮬레이션 | **순수 TypeScript 결정적 틱 엔진 (`src/lib/sim/`)** | 프레임률·배속과 무관하게 **동일한 총 게임 시간 → 동일한 상태**가 보장되는 고정 틱(1틱 = 0.25 게임 분, 정수 카운터) 구조. React·Three.js·DOM에 의존하지 않아 Node에서 단위 테스트로 완전 검증 가능. |
| 저장 | **StorageAdapter 경계 + SaveManager (localStorage 3슬롯 + 자동 저장 + JSON 내보내기/불러오기)** | 서버 없이 즉시 동작하고 새로고침 후에도 유지된다. 실패/용량 초과 안전 처리와 상태 추적 내장. `StorageAdapter` 인터페이스 뒤에 있으므로 추후 IndexedDB/서버 DB로 교체 가능. 스키마 버전·검증·마이그레이션 내장. |
| 사운드 | **Web Audio 합성 (외부 음원 없음)** | 기계 가동 험(52Hz/104Hz → 저역통과) + UI 효과음. 첫 사용자 제스처 이후에만 `AudioContext`를 생성해 자동재생 정책을 준수하고, 소리를 끄면 컨텍스트 자체를 만들지 않는다. |
| 테스트 | **tsx 단위 테스트 + Playwright(Python, SwiftShader WebGL)** | 시뮬레이션 코어·충돌 수학·건설/확장/저장은 단위 테스트(252건), 실제 3D·UI·터치·복원은 실제 브라우저 검증(Phase 4: 95건)으로 이원화. |

### 비밀값 원칙
- 핵심 게임(Phase 1~9 결정적 보고·제안 승인 실행)은 **어떤 API 키·비밀값도 필요 없다.** `.env.local`·키 파일을 만들지 않으며 `.gitignore`가 모든 `.env*`를 차단한다.
- AI 경영 비서의 **선택형 LLM 대화**(`/api/ai/chat`)만 서버 측 환경변수 `GEMINI_API_KEY`를 읽는다. 키는 파일·로그·응답·커밋에 남기지 않으며, 키가 없으면 가짜 답장 대신 `503 ai_not_configured`와 UI 정직 안내 배너를 보여준다.

---

## 2. 디렉토리 구조

```
factory-empire/
├─ ARCHITECTURE.md / README.md
├─ next.config.ts · tsconfig.json · postcss.config.mjs · package.json
├─ scripts/
│  ├─ sim-core-test.ts          # 시뮬레이션 코어 + Phase 4~14 단위 테스트 (npx tsx, 1,290개 단언)
│  ├─ verify_phase1_3.py        # (이전 단계) PC+모바일+사운드 브라우저 검증
│  ├─ verify_phase4_mobile.py   # Phase 4 모바일 우선·터치 배치·부지 확장 Playwright 검증 (95개 단언)
│  ├─ verify_phase5.py          # Phase 5 생산라인·품질·기계 업그레이드/고장/정비 검증 (91개 단언)
│  ├─ verify_phase6.py          # Phase 6 직원 채용·교육·승진·배치·급여·3D 작업자 검증 (66개 단언)
│  ├─ verify_phase7.py          # Phase 7 다품종·품질 등급·시세/경기·대출/신용도·법인세·파산 경고 검증 (80개 단언)
│  ├─ verify_phase8.py          # Phase 8 거래처·수주·납품·신뢰도 검증 (74개 단언)
│  ├─ verify_phase9.py          # Phase 9 AI 보고·제안 승인 실행·직원 대화 검증 (오프라인 55개 · --llm 선택 8개 단언)
│  ├─ verify_phase10.py · verify_phase11.py · verify_phase12.py · verify_phase13.py
│  ├─ verify_phase14.py         # ★ Phase 14 최종 검증 (기업 관리 모달 · 승급 바 · 제2·3공장 설립/업그레이드/토글 · 자정 지점 수익 · 엔딩 배너 · 마이그레이션·변조 거부 · 세로·PC 회귀)
│  └─ fixtures/                 # v0.6.0~v0.13.0 세이브 픽스처 + v0.9.0-ai-state.json(AI 제안 7건 시나리오)
├─ screenshots/
│  ├─ v1-3/ · v4-mobile/        # Phase 1~4 검증 스크린샷
│  ├─ v5-production/            # Phase 5 스크린샷 + verify-report.json
│  ├─ v6-employees/             # Phase 6 스크린샷 4종 + verify-report.json
│  ├─ v7-economy/               # Phase 7 스크린샷 6종 + verify-report.json
│  ├─ v8-clients/               # Phase 8 스크린샷 4종 + verify-report.json
│  ├─ v9-ai/ · v10-research/ · v11-logistics/ · v12-accounting/ · v13-market/   # 단계별 스크린샷 + verify-report.json
│  └─ v14-final/               # ★ v1.0.0 최종 스크린샷 (mobile-landscape-group-empire · mobile-landscape-final-hud · desktop-final-v1) + verify-report.json
└─ src/
   ├─ app/
   │  ├─ layout.tsx · page.tsx · globals.css
   │  └─ api/ai/chat/route.ts   # (Phase 9) 선택형 Gemini 직원 대화 API — GEMINI_API_KEY 서버 환경변수 있을 때만, 없으면 503 ai_not_configured
   ├─ components/
   │  ├─ GameShell.tsx          # React ↔ 시뮬레이션 루프 ↔ SceneManager ↔ UI 오케스트레이션, 레이아웃 모드, 배치 모드
   │  └─ ui/
   │     ├─ TopBar.tsx          # 날짜·시간·배속·자금·매출·순이익 (데스크톱/가로 슬림 1줄/세로 2줄)
   │     ├─ CameraSwitcher.tsx  # 1인칭/3인칭/관리 전환 (레이아웃별 위치)
   │     ├─ LeftMenu.tsx        # 좌측 레일 + 카테고리 패널/모바일 드로어 + 건설(Phase 4) UI
   │     ├─ DetailPanel.tsx     # 시설 상세(PC 우측 / 가로 우측 슬림 시트 / 세로 하단 시트) + 철거(50% 환급)
│     ├─ EmployeeDetail.tsx  # (Phase 6) 직원 상세 시트 — 능력치·교육·승진·급여 협상·배치·해고 44px
   │     ├─ BuildBar.tsx        # 터치 배치 컨트롤 바 (90° 회전 · 취소 · 이 위치에 설치 · 유효성/사유)
   │     ├─ BottomBar.tsx       # 기업 관리·재무·거래처·AI 보고(미확인 제안 배지)·물류·통계·설정
   │     ├─ AiBriefingPanel.tsx # (Phase 9) AI 보고 모달 2탭 — 업무 보고·제안(승인 실행/무시 44px) · 직원 대화(LLM 정직 배너/결정적 보고)
   │     ├─ Modals.tsx          # 7개 모달 (설정: 카메라·저장·그래픽 프리셋·소리)
   │     ├─ Joystick.tsx        # 포인터 ID 분리 가상 조이스틱 + 달리기 토글
   │     └─ Icons.tsx           # 인라인 SVG 아이콘
   ├─ game/                     # Three.js 씬 (명령형, DOM 비의존 로직은 sim에 위임)
   │  ├─ SceneManager.ts        # 렌더러·조명·카메라 3종·입력(멀티터치/핀치)·픽킹·고스트 프리뷰·그래픽 프리셋·백그라운드 일시중지
   │  ├─ factory.ts             # 동적 건물 셸(확장 시 재구축) + 기본 설비 + Phase 4 설치물 3D 모델
   │  ├─ exterior.ts            # 도로·상하차 도크·트럭·주차장·차량·담장·가로등·수목·구릉·하늘·별
   │  ├─ player.ts              # 작업복·안전모 관절형 캐릭터 + 절차적 걷기/달리기 애니메이션
│  ├─ workers.ts             # (Phase 6) 3D 작업자 NPC — 부서별 안전모 색·기계 앞 작업·휴게실 이동·클릭 선택
   │  ├─ textures.ts            # 절차적 CanvasTexture
   │  ├─ materials.ts           # 공용 PBR 머티리얼 세트
   │  └─ sound.ts               # Web Audio 사운드 매니저
   └─ lib/
      ├─ sim/                   # ★ 순수 시뮬레이션 코어 (React/Three 비의존)
      │  ├─ types.ts            # 상태·시설·설치물·확장·이벤트 타입 (JSON 직렬화 가능)
      │  ├─ constants.ts        # 경제 상수·기계 정의·로드맵·배치·시설 카탈로그·PLACEABLES·EXPANSIONS·그래픽 프리셋
      │  ├─ layout.ts           # (Phase 4) 건물·부지 경계 계산 (확장 반영)
      │  ├─ initialState.ts     # 「한빛정밀 제1공장」 초기 상태
      │  ├─ engine.ts           # 결정적 틱 엔진 (advance / advanceTicks / cloneState / 불변식 헬퍼)
      │  ├─ actions.ts          # 시설 조작 액션 (셔터 개폐, 기계 가동/정지)
      │  ├─ construction.ts     # (Phase 4) 배치 검증·설치·철거·부지 확장·동적 FacilityDef
      │  ├─ employees.ts       # (Phase 6) 직원 데이터·성장·채용/교육/승진/배치/급여/해고·기계 인력 효과·일일 급여 (순수 함수)
      │  ├─ economy.ts         # (Phase 7) 제품 카탈로그·품질 등급·시장/경기 사이클·대출/신용도/이자·법인세·초기값 (순수 함수)
      │  ├─ clients.ts         # (Phase 8) 거래처 5곳·결정적 수주 제안·계약 수락/납품/취소·기한 초과 정산 (순수 함수)
      │  ├─ aiBriefing.ts      # (Phase 9) 결정적 AI 보고·제안 엔진(6종) · 승인 실행/보류 · LLM 상태 요약 (순수 함수, LLM 0회)
      │  ├─ research.ts        # (Phase 10) 3트랙 9기술 카탈로그·RP 자정 적립·연구 진행/취소·효과 수정자 (순수 함수)
      │  ├─ logistics.ts       # (Phase 11) 통합 창고 Lv1~4·안전재고 자동 발주·트럭 배차/운송비·급행·운송 이력 (순수 함수)
      │  ├─ accounting.ts      # (Phase 12) 일별 재무 스냅샷·재무 비율·대차대조표/EV·투자 상품 3종 (순수 함수)
      │  ├─ market.ts          # (Phase 13) 경쟁기업 3곳·점유율 100.0% 랭킹·돌발 이벤트 6종 (순수 함수 · EV는 호출자가 전달)
      │  ├─ marketActions.ts   # (Phase 13) 위기 대응 조치(비축·긴급 절감·보류) 실행
      │  ├─ group.ts          # (Phase 14) 기업 등급 5단계 자동 승급·제2·3공장 설립/자동화 Lv1~3/가동 토글·자정 지점 수익·엔딩 (순수 함수)
      │  ├─ stateUtils.ts      # 상태 깊은 복제(cloneState)·이벤트 로그(appendLog) — engine↔economy 순환 참조 방지
      │  ├─ selectors.ts        # 시계·재무·기계 상태·시설 상세(실시간+스펙, 설치물 포함)
      │  ├─ daylight.ts         # 게임 시각 → 낮/노을/밤 조명 파라미터
      │  ├─ collision.ts        # 원-AABB 스윕 이동, Ray-AABB, 3인칭 붐, 오빗 카메라 수학
      │  ├─ world.ts            # 확장·설치물 반영 충돌체·카메라 박스·보행 가능 판정
      │  └─ index.ts
      └─ save/
         ├─ storage.ts          # StorageAdapter (localStorage / 메모리·용량제한 테스트 어댑터)
         └─ saveManager.ts      # 슬롯 3개·자동 저장(실패 안전)·JSON 내보내기/불러오기·검증·마이그레이션
```

---

## 3. 데이터 흐름 (단방향)

```
[사용자 입력(터치/마우스/키보드)] ──▶ GameShell(React) ──▶ commit(updater) ──▶ stateRef.current (FactoryEmpireState)
                    │                                              │
                    │  rAF 루프: dtReal × speed × 1.0게임분/초        │
                    └──────────── advance(state, gameMinutes) ─────┘  (결정적 틱 엔진, 백그라운드 탭에서는 중지)
                                   │ 0.12초마다 setSnap(스냅샷) → React UI 갱신 (약 8Hz)
                                   ▼
           SceneManager(Three.js rAF, 프리셋 프레임 상한) ── getState() 참조 읽기
             ├─ updatePlayer(state, dt)   : 키보드/조이스틱/자동이동 + AABB 스윕 충돌(확장·설치물 반영)
             ├─ updateCamera(state, dt)   : 1인칭 / 3인칭(붐 충돌 보정) / 관리(오빗·컷어웨이)
             ├─ syncExpansion(state)      : 확장 상태가 바뀌면 건물 셸(바닥·벽·지붕·트러스·조명·기둥) 재구축 + 실내등 재배치
             ├─ getDaylight(tickOfDay/4)  : 태양·하늘·안개·실내등·가로등·별
             ├─ factory.update(state, dt) : 셔터, 절단기·조립기 애니메이션, 설치물 3D 모델 동기화·비컨
             └─ exterior.update(daylight) : 하늘 셰이더·별·가로등 발광
         클릭/탭 raycast(pickables: 기본 시설 + 설치물 userData.selectableId) ──▶ onSelect(id) ──▶ React selectedId
         바닥 클릭 raycast ──▶ 이동 목표 (배치 모드에서는 고스트 위치 = 0.25m 스냅) ──▶ onGhostChange(ghost)
         BuildBar [이 위치에 설치] ──▶ placeStructure(state, kind, x, z, rot) ──▶ commit
```

핵심 원칙:
- **시뮬레이션 상태의 단일 소유자는 `GameShell.stateRef`.** React는 `snap` 스냅샷으로 렌더, Three.js는 `getState()` 참조로 읽는다.
- 3D 씬은 시뮬레이션 상태를 **바꾸지 않는다.** 선택·이동 목표·고스트 콜백만 React로 올려보낸다. 설치·철거·확장은 반드시 `construction.ts`의 순수 함수로 계산해 `commit`한다.
- 카메라/선택/그래픽 프리셋 등 설정은 `state.settings`에 저장되어 슬롯·자동 저장과 함께 복원된다.

---

## 4. 데이터 일관성 원칙

1. **결정적 고정 틱**: `1틱 = 0.25 게임 분`. 기계 사이클(절단 8틱=2분, 조립 12틱=3분, 프레스 10틱, CNC 6틱, 포장기 9틱)은 정수 틱 카운터로만 진행한다. 같은 총 게임 시간을 어떤 분할로 진행해도 최종 상태가 완전히 동일하다.
2. **경제 불변식** (단위 테스트 + 검증에서 확인):
   - `현금 = 초기자금 + 누적매출 − 누적비용`
   - `누적비용 = 원자재비 + 가공비 + 조립비 + 관리·전기료 + 임대료 + 시설·기계 투자(capital)`
   - `누적매출 = 출하량 × ₩15,000`, 출하량은 5개 배치 단위
   - 수지: `초기자재 + 입고×100 − 절단계 생산 = 현재 자재`, `초기 반제품 + 절단계 − 조립계 = 반제품`, `초기 완제품 + 조립계 − 출하 = 완제품` (절단계 = cutter/press/cnc, 조립계 = assembler/packager)
   - 설치 시 `capital`·`totalExpenses` 증가 + 현금 차감, 철거 시 구매가의 50%를 `capital`·`totalExpenses`에서 차감하며 현금 증가 → 불변식 유지.
3. **Phase 4 건설 규칙 (`construction.ts`)**:
   - `validatePlacement`: 건물 내부 경계(외벽 안쪽 0.35m 여유)·기존 설비/파티션/파렛트/기둥/셔터 앞/안전 보행 통로/이미 설치한 시설과의 AABB 충돌(0.12m 여유) 검사, 90° 회전 시 점유 크기 치환.
   - `placeStructure`: 검증 → 자금 확인 → 차감 → `built` 등록(+기계면 `machines`에 상태 추가, 시설 id 연결) → 이벤트 로그. 기계 이름은 같은 종류의 다음 번호(`CNC 절단기 #2` 등).
   - `demolishStructure`: 기본 지급 기계는 철거 불가. 설치물만 50% 환급 후 `built`·`machines`에서 제거.
   - `purchaseExpansion`: 동쪽 ₩12,000,000 (가로 24→32m, maxX 12→20) / 북쪽 ₩15,000,000 (세로 16→22m, minZ −8→−14). 부지(lot) 경계·충돌체·카메라 박스·3D 셸·조명이 즉시 확장된다.
4. **단일 계산 원천**: 기계 상태 라벨·시설 상세·재무 요약은 `selectors.ts`가 상태에서 계산한다. 3D 비컨 색과 UI 배지가 같은 `getMachineStatus`를 사용한다. 설치물의 상세는 `getFacilityDef(state, id)`가 동적으로 생성한다.
5. **이벤트 로그**: 최신순 최대 40건, 재무 이벤트는 부호 있는 금액(수입 +, 지출 −)을 보존.
6. **저장 검증(`validateStateObject`)**: schema/version, 모든 수치 유한성, 재고 음수 금지, 배속·카메라·그림자·그래픽 프리셋 enum, 기계 종류, `built`(id 유일·kind·rot 0~3·유한 좌표·구매가), `expansion` 불리언, 틱 범위, 사이클 진행 범위, 이벤트 로그 형식 검사. 설정 값은 범위로 정규화(FOV 45~75, 감도 0.5~2). 손상·변조·상위 버전 파일은 한국어 오류 메시지로 거부.
7. **버전 관리·마이그레이션**: 상태 `version: 1` / 저장 파일 `format: "factory-empire-save", version: 1`.
   - **v0.3.0 세이브 호환**: `built` 없음 → `[]`, `expansion` 없음 → `{ east:false, north:false }`, `settings.graphics` 없음 → `"balanced"`, `expenseBreakdown.capital` 없음 → `0`으로 채워 기존 데이터를 그대로 보존하며 마이그레이션한다(단위 테스트 + 브라우저 DPR 단계에서 검증).
8. **모든 수치 유한성**: `isStateFinite(state)`로 저장 전 확인(설치물 좌표·회전·구매가 포함).

---

## 5. 성능 원칙

- **지오메트리·머티리얼·텍스처 공유**: `materials.ts`의 공용 세트와 `textures.ts`의 캐시. 반복 박스는 `InstancedMesh`로 드로우콜을 합친다.
- **라이트 예산**: Hemisphere + Directional(그림자 1개) + PointLight(실내 2 + 가로등 1 + 증축 구역 확장 시에만 켜지는 2개). 야드 조명은 발광 재질 + 가산 빛 웅덩이 평면.
- **그래픽 프리셋**: 절전(1.0×/그림자 끔/30fps) · 균형(1.5×/1024/60fps, 기본) · 고품질(2.0×/2048/60fps). `SceneManager.applyGraphics`가 `renderer.setPixelRatio`·`sun.castShadow`·`shadow.mapSize`·프레임 상한을 즉시 적용한다. 그림자 토글 시 머티리얼 재컴파일을 예약한다.
- **프레임 상한**: tick에서 `now - lastRenderTime < 1000/maxFps`이면 렌더를 건너뛴다(절전 30fps).
- **백그라운드 일시중지**: `document.hidden` → rAF 취소, 복귀 시 `lastTime` 리셋 후 재개. 시뮬레이션 루프도 hidden 동안 진행을 멈춘다.
- **관리 카메라 컷어웨이**: 지붕·트러스·천장 조명·남벽·셔터를 숨겨 내부 전체를 본다. 확장 후 재구축된 셸에도 컷어웨이 상태를 즉시 반영.
- **동적 건물 셸**: 확장 시에만 `factory.setExpansion`이 셸 그룹을 재구축(이전 지오메트리 dispose). 평상시 프레임에는 비용 0.
- **저비용 셰이더**: 선택 하이라이트/마커/이동 링/건설 고스트는 기존 표준 재질의 `clone()`을 사용.
- **저프레임 대응**: 시뮬레이션 `dt` 클램프 0.25초(이동은 스윕 충돌) → 저사양 기기에서도 게임 시간·이동 유지.
- **React 갱신 주기 분리**: 시뮬레이션 루프는 매 프레임 진행하되 UI 스냅샷은 0.12초마다.

---

## 6. 14단계 로드맵

| 단계 | 제목 | 상태 | 주요 모듈 / 비고 |
|---|---|---|---|
| 1 | 프로젝트 구조 및 기술 검토 | ✅ 완료 | 이 문서, 스택, 디렉토리, 저장·엔진 골격 |
| 2 | 현실형 3D 공장 & 플레이어 이동 | ✅ 완료 | `factory.ts`, `exterior.ts`, `player.ts`, `collision.ts`, `world.ts`, WASD·Shift·클릭 이동·조이스틱 |
| 3 | 카메라 3종 & 현대 산업용 UI | ✅ 완료 | `SceneManager.ts` 카메라 3종, `components/ui/*`, 저장 슬롯·JSON, 설정 |
| 4 | 건설 · 부지 확장 | ✅ 완료 | 모바일 우선 가로 UI, 멀티터치 조이스틱·핀치, 그래픽 프리셋, `construction.ts` 터치 배치(고스트·회전·설치·가동/중지·철거 50% 환급), 동·북 증축 실시간 3D 확장, v0.3.0 마이그레이션 |
| 5 | 기계 설비 투자 · 업그레이드 | ✅ 완료 | 내구도·고장·정비·Lv1~3 업그레이드, 생산라인·재고·품질(불량률), 전력·유지보수 (`machines.ts`) |
| 6 | 직원 채용 · 교육 · 승진 · 3D 작업자 | ✅ 완료 | 개별 직원·성장, 채용·교육·승진·부서/기계 배치·급여 협상·교대·해고, 기계별 인력 효과, 일일 급여 정산, 3D 작업자 NPC (`employees.ts`, `workers.ts`, `EmployeeDetail.tsx`) |
| 7 | 제품 판매 · 품질 등급 · 경제 심화 | ✅ 완료 | 다품종 3종 전환, 품질 등급(S/A/B) 단가, 원자재 시세·경기 사이클, 은행 대출·신용도·이자, 주간 법인세, 현금 흐름표, 파산 위험 경고 (`economy.ts`, `Modals.tsx`) |
| 8 | 거래처 · 계약 · 수주 | ✅ 완료 | 거래처 5곳, 결정적 수주 제안 풀(3~5건), 최대 3건 진행 계약, 수동 납품(재고 유보), 신뢰도·장기 거래처 +8%, 기한 초과 위약금·신용도, 거래처 모달 3탭, 임박 경고 배지 (`clients.ts`) |
| 9 | AI 경영 비서 | ✅ 완료 | 실제 상태 기반 결정적 업무 보고·제안 카드 6종(수리·발주·교육·급여 협상·납품·생산품 전환) 승인 실행·보류, 선택형 Gemini 직원 대화(미연결 시 503 정직 안내), AI 보고 모달 2탭 (`aiBriefing.ts`, `AiBriefingPanel.tsx`) |
| 10 | 연구개발 · 기술 트리 | ✅ 완료 | 자동화·소재·품질·공정·경영 3트랙 9기술, 자정 RP 적립(기본+숙련+가동 설비), 연구비/게임 시간 진행, 완료 시 속도·마모·고장·불량률·단가·품질 기준·관리비·계약·위약금·전력비·신용도 실제 반영, 취소 50% 환급 (`research.ts`, `LeftMenu.tsx`) |
| 11 | 물류 · 창고 · 운송 | ✅ 완료 | 통합 창고 Lv1~4(300→1,600개), 안전재고(20~200) 자동 발주, 5톤 트럭 1~4대 배차·운송비·급행 옵션(×1.45), 최근 12건 운송 이력, 물류 모달 2탭 (`logistics.ts`) |
| 12 | 재무 · 회계 · 대출 · 투자 | ✅ 완료 | 일별 재무 스냅샷 30일, 재무 비율(순이익률·부채비율·ROE/ROA), 대차대조표·기업가치(EV), 기업 투자 상품 3종(MMF·채권형·산업 인덱스 펀드), SVG 일별 추이 그래프 (`accounting.ts`) |
| 13 | 시장 · 경쟁 · 이벤트 | ✅ 완료 | 경쟁기업 3곳(대성정밀·서진테크·미래산업) 시장 점유율 랭킹(합계 100.0% · 자정 결정적 재계산), 돌발 이벤트 6종(긍정 3·위기 3 · 1~2일 지속), 위기 대응 조치(비축 할인 구매·긴급 절감·대응 보류), HUD 경고 칩, 시장·경기 탭 (`market.ts`, `marketActions.ts`) |
| 14 | 다중 공장 · 기업 그룹 · 승급 | ✅ 완료 (v1.0.0) | 기업 등급 5단계 자동 승급(스타트업 공방 → 글로벌 제조 제국 엔딩 · 보너스), 제2공장 안산 자동화(₩3,500만)·제3공장 평택 스마트(₩8,000만 · 제2공장 후 해금) 설립, 자동화 Lv1~3 업그레이드, 가동/일시중지 토글, 자정 지점 수익 자동 반영, 지점 공장 장부가 고정자산 반영, 엔딩 배너 · 기업 관리 모달 고도화 · 14/14 로드맵 완료 (`group.ts`, `GROUP_TIERS`, `PLANT_DEFS`, `Modals.tsx`, `GameShell.tsx`) |

### 가짜 버튼 금지 원칙
- 구현되지 않은 기능은 **눌러도 아무 일도 없는 버튼으로 만들지 않는다.** Phase 1~14 전 단계 완료(v1.0.0) 시점에 모든 메뉴·모달·버튼이 실제 데이터로 동작한다.
  - 좌측 `건설`(Phase 4)·`기계`(Phase 5)·`생산`(Phase 7)·`직원`(Phase 6)·`연구`(Phase 10)는 모두 실제로 동작하는 조작만 제공한다.
  - 하단 `기업 관리`(Phase 3·14)·`재무`(Phase 7·12·13)·`거래처`(Phase 8)·`AI 보고`(Phase 9)·`물류`(Phase 11)·`통계`·`설정`은 모두 동작하는 모달이다.
  - 설정 모달의 모든 항목(카메라 3종·FOV·감도·자동 저장·3슬롯 저장/불러오기/삭제·JSON 내보내기/불러오기·그래픽 프리셋 3종·소리·새 게임)은 실제 동작한다.
- 새 게임 초기화·슬롯 삭제는 2단계 확인(한 번 더 누르기)으로 실수를 막는다.

---

## 7. 입력 · 카메라 사양

- **PC**: `WASD`/방향키 이동, `Shift` 달리기, 좌클릭 드래그 회전, 휠 줌, 우클릭(관리) 팬, 바닥 좌클릭 자동 이동, 시설 좌클릭 선택, `Esc` 닫기(배치 모드 → 모달 → 메뉴 → 선택 순).
- **모바일 터치**:
  - 좌하단 가상 조이스틱(포인터 ID 분리, 터치 드래그) + 달리기 토글 버튼.
  - 한 손가락 캔버스 드래그 회전, 두 손가락 핀치 줌(1인칭 FOV −14~+6°, 3인칭 거리 2.1~12m, 관리 거리 12~95m)·(관리) 팬.
  - 짧은 탭만 선택·이동, 드래그는 회전.
  - **배치 모드**: 탭·드래그로 고스트 이동(0.25m 스냅) → `90° 회전` → `이 위치에 설치` / `취소`. 배치 모드에서는 카메라 회전 대신 고스트 이동, 조이스틱은 숨김. 배치 모드 진입 시 관리(조감) 카메라로 자동 전환.
- **카메라 3종**
  1. `1인칭` — 눈높이 1.66m, 드래그 시점 회전(피치 ±), 캐릭터 숨김, 조준점, FOV +6°(핀치로 보정).
  2. `3인칭` — 캐릭터 뒤 오빗(기본 5.4m, 줌 2.1~12m, 피치 3°~56°), `computeThirdPersonBoom`으로 확장 외벽·설치물 포함 3D 박스와의 붐 충돌 보정. 실내에서는 카메라 높이 5.7m 제한.
  3. `관리` — 공장 전체 오빗 조감(거리 12~95m, 피치 19°~84°, 타깃 팬 확장 범위 −16..22 / −15..20), 컷어웨이(지붕·트러스·남벽·천장 조명 숨김).

---

## 8. 검증 전략

| 구분 | 스크립트 | 검증 내용 |
|---|---|---|
| 시뮬레이션 코어 | `npx tsx scripts/sim-core-test.ts` (npm run test:sim) | 초기 데이터 · 배속 결정성 · 3일 장기 운영 불변식 · 원-AABB/붐/오빗 수학 · 낮/노을/밤 · 슬롯/자동 저장/JSON·변조 거부 (Phase 1~3 회귀) + **Phase 4: 설치 단가·배치 검증(경계/충돌/통로/회전)·설치(자금·충돌체·기계 상태·생산 수지)·철거 50% 환급·부지 확장(동/북, 3D 경계·충돌·카메라 박스)·저장 왕복·v0.3.0 마이그레이션·그래픽 프리셋·저장소 용량 초과 안전 처리** (252개 단언) |
| 실제 브라우저 (Phase 4) | `python3 scripts/verify_phase4_mobile.py` (npm run verify:phase4) | 프로덕션 서버를 직접 띄워 **모바일 가로 844×390(1순위)**: 슬림 상단/하단 바·안전 배치, 조이스틱 단독·캔버스 드래그 단독·**멀티터치 동시 조작(이동+회전, 포인터 ID 분리)**, 핀치 줌 3모드, 드로어 건설 패널, **터치 배치(고스트→빨강/초록→드래그→회전→설치→자금 차감→3D 클릭 상세→가동/중지→철거 환급)**, **부지 확장(3D 셸 32×22m 실시간 확장) 후 증축 구역 CNC 설치**, 그래픽 프리셋(절전 30fps·그림자 끔 / 균형 / 고품질), 백그라운드 렌더 일시중지+즉시 저장, pagehide 저장 → **새 브라우저 프로세스로 새로고침 복원** → **모바일 세로 390×844**(가로 권장 칩·닫기·정상 플레이) → **PC 1280×800 반응형** → **DPR 3에서 프리셋별 pixelRatio 상한(1.0/1.5/2.0) + v0.3.0 세이브 브라우저 마이그레이션**. pageerror/console.error 0, 스크린샷 6종 `screenshots/v4-mobile/` 저장 후 서버 종료 확인 (95개 단언) |
| 실제 브라우저 (이전) | `python3 scripts/verify_phase1_3.py` | Phase 1~3 시점의 검증 스크립트(당시 UI 기준, 참고 보관) |

검증 환경 참고: 헤드리스 컨테이너의 SwiftShader는 (a) `AudioContext`가 생기거나 (b) 같은 브라우저 프로세스에서 페이지를 다시 불러오면 프레임률이 급격히 떨어진다. 따라서 검증 스크립트는 소리 끔 자동 저장을 시드하고, 단계마다 새 브라우저 프로세스를 띄워 localStorage를 `storage_state`로 전달한다. 터치·멀티터치는 Chrome DevTools Protocol `Input.dispatchTouchEvent`로 실제 접점을 주입해 검증한다.

스크린샷(`screenshots/v4-mobile/`):
- `mobile-landscape-overview.png` (844×390 가로 관리 뷰)
- `mobile-landscape-build-ghost.png` (844×390 터치 배치 모드 고스트 프리뷰)
- `mobile-landscape-expanded.png` (844×390 부지 확장 + 새 CNC 설치 완료)
- `mobile-landscape-thirdperson.png` (844×390 3인칭 + 조이스틱)
- `mobile-portrait-hint.png` (390×844 세로 + 가로 권장 칩)
- `desktop-responsive.png` (1280×800 PC 반응형 유지)

---

## 9. 설정 · 저장 파일 스키마(요약)

```
FactoryEmpireState (schema: "factory-empire-state", version: 1)
├─ company  { name, factoryName, tier, foundedDate, cash, totalRevenue, totalExpenses,
│             expenseBreakdown: { material, processing, assembly, utilities, rent, capital } }
├─ clock    { day(1~), tickOfDay(0~5759), elapsedTicks, carry(<0.25), speed: 0|1|4|10 }
├─ machines [{ id, facilityId, kind: cutter|assembler|press|cnc|packager, name, enabled,
│              progressTicks, cycleTicks, unitsDone, runtimeTicks }]
├─ inventory{ rawMaterial, cutParts, finishedGoods }
├─ production{ productId, unitsProduced, unitsShipped, batchesShipped, deliveriesReceived, lastBatchRevenue }
├─ facilities{ shutterOpen }
├─ eventLog [ { id, tick, type, message, amount? } ]   # 최신순, 최대 40
├─ nextEventId
├─ settings { cameraMode: first|third|manage, graphics: saver|balanced|quality,
│             autosave, shadows: low|medium|high, sound, lookSensitivity, fov }
├─ built    [{ id: "built-N", kind: PlaceableKind, x, z, rot: 0|1|2|3, enabled,
│              installedDay, purchasePrice, machineId? }]        # Phase 4 (없으면 [])
└─ expansion{ east, north }                                      # Phase 4 (없으면 false/false)

SaveFile (format: "factory-empire-save", version: 1)
└─ { format, version, savedAt(ms), state }
키: factory-empire:v1:slot1 | slot2 | slot3 | autosave
```

### Phase 4 설치 항목 (`PLACEABLES`)
| 분류 | 항목 | 단가 | 점유(m) | 역할 |
|---|---|---|---|---|
| 기계 | 절단기 추가 | ₩4,500,000 | 3.0×2.0 | 1공정 · 8틱(2.0분) |
| 기계 | 프레스 | ₩3,800,000 | 2.2×2.0 | 1공정 · 10틱(2.5분) |
| 기계 | CNC 가공기 | ₩6,500,000 | 2.6×2.2 | 1공정 · 6틱(1.5분) |
| 기계 | 조립기 추가 | ₩5,200,000 | 3.0×2.0 | 2공정 · 12틱(3.0분) |
| 기계 | 포장기 | ₩2,800,000 | 2.4×1.8 | 2공정 · 9틱(2.25분) |
| 시설 | 원자재 보관 랙 | ₩1,200,000 | 2.4×0.9 | 보관 랙 |
| 시설 | 작업대 | ₩600,000 | 2.4×0.85 | 수작업대 |
| 시설 | 휴게 자판기 | ₩800,000 | 0.95×0.7 | 휴게 비품 |

- 철거 환급률: 구매가의 **50%**.
- 부지 확장: **동쪽 ₩12,000,000 (가로 24→32m)** · **북쪽 ₩15,000,000 (세로 16→22m)** — 동시 확장 시 32×22m(704㎡).

## 10. Phase 5 — 생산라인 · 재고 · 기계 업그레이드/고장/정비

### 데이터 모델 추가 필드 (저장 스키마 version 1 유지 · v0.4.0 세이브는 기본값으로 마이그레이션)
- `MachineState`: `durability: number`(0~100) · `broken: boolean` · `level: 1|2|3` · `powerKw: number`(Lv1 정격) · `baseCycleTicks: number`
- `InventoryState.autoOrder: boolean` (기본 true) — 원자재 자동 발주 토글
- `ProductionState`: `defects` · `inspected` · `manualOrders` · `powerKwh` · `powerKwTicks`
- `CompanyState.expenseBreakdown`: `power`(설비 전력비) · `maintenance`(정비·수리비 + 일일 유지보수비)

### 규칙 (`src/lib/sim/machines.ts` — 순수 함수)
| 항목 | 공식 / 값 |
|---|---|
| 마모 | 가동 1틱당 `0.0025`%p (400틱 = 100게임분 → 1%p) |
| 고장 확률/틱 | 내구도 ≥ 60% → 0 · 미만 → `0.006 × ((60 − 내구도)/60)² × LvFactor(1 / 0.8 / 0.6)` · `hash01(elapsedTicks, 기계인덱스, 1)` 결정적 난수 비교 |
| 품질 검사 | 2공정(조립·포장) 완료 시 `불량률 = 기본(0.018~0.035) × LvFactor(1 / 0.75 / 0.5) × (1 + (100 − 내구도)/50)` · `hash01(elapsedTicks, 기계인덱스, 2)` < 불량률 → 불량(폐기, `defects++`) |
| 업그레이드 | Lv1→2: 구매가×35% · Lv2→3: ×55% (투자비 `capital`) · 사이클 `round(기준 × 0.82 / 0.68)` · 전력 `× 0.9 / 0.8` · 유지보수 `× 1.15 / 1.3` |
| 수리·정비 | `구매가 × 12% × LvFactor(1 / 1.2 / 1.45) × max(0.08, 결손률) × (고장 시 1.5)` · 최소 ₩50,000 · 정비비(`maintenance`) · 내구도 100% · 고장 해제 |
| 전력비 | 가동 중 기계의 유효 kW를 틱마다 누적 → 매시 정각 `kWh = kW·틱 ÷ 240` × ₩150 (관리·기본 전기료 ₩4,000/h 는 `utilities` 로 별도) |
| 유지보수비 | 자정에 기계별 일일 유지보수비 합산 (`cutter 30,000 · press 26,000 · cnc 45,000 · assembler 24,000 · packager 18,000` × LvFactor) |
| 수동 발주 | 50개 / 100개 · 개당 ₩4,500 · `buyRawMaterial` (자금 부족 시 거부) |

### 3D · UI
- 상태 비컨: 초록 가동 / 노랑 일시정지·대기(자재 부족·적재 초과·정지) / 빨강 고장(점멸). `FactoryBuild.getBeacons()` 로 디버그 노출.
- 가동 애니메이션: 프레스 램 상하, CNC·절단기 헤드 X 왕복, 조립 암 회전, 포장 헤드 X 왕복 (가동률에 비례해 이징).
- 우측 상세 시트(가로 248px): 하단 고정 2×2 그리드 — `수리/정비` · `업그레이드 LvN` · `가동/중지` · `철거` (설치 기계. 기본 기계는 철거 없이 3버튼) 모두 높이 44px 터치 규격. 원자재 입고 존 상세에는 `50개/100개 수동 발주` + `자동 발주 토글`.
- 좌측 `생산` 드로어: 생산 흐름(품질 검사·불량품 수·불량률), 원자재 발주(50/100·자동 발주 토글), 설비 지표(가동률·현재/누적 전력·유지보수비).
- 확장 구역 나무 겹침 수정: `exterior.setExpansion(east, north)` 가 건물 경계(+수관 반경+0.45m)와 겹치는 나무를 가장 가까운 바깥 방향(동·서·북)으로 이동하고 다른 나무와의 겹침을 피해 밀어낸다. `SceneDebug.trees` 로 배치 확인.

### 검증
- 단위 테스트 `scripts/sim-core-test.ts` 섹션 7 (82개 단언): 내구도 감소·고장 결정성·수리·업그레이드 Lv1→3·불량률/품질 검사·원자재 부족 정지·수동/자동 발주·전력/유지보수비·지표 셀렉터·상세 데이터·v0.4.0 마이그레이션·변조 거부.
- 브라우저 검증 `scripts/verify_phase5.py` (91개 단언): 모바일 가로 844×390 최우선(마이그레이션·내구도 감소·생산 패널·수동 발주·업그레이드·확장 후 내부 나무 0그루·통계/재무·저장) + 고장/수리 시나리오(빨간 비컨·경고 UI·수리 후 초록 비컨) + 새 프로세스 복원 + 세로 390×844 + PC 1280×800.

## 11. Phase 6 — 직원(인사) · 3D 작업자 NPC

### 데이터 모델 추가 필드 (저장 스키마 version 1 유지 · v0.5.0 세이브는 기본값으로 마이그레이션)
- `EmployeeState`: `id('emp-N') · name · age · role(production|quality|maintenance|office) · rank(사원|대리|과장|팀장) · department(production|quality|maintenance|office) · salary · payType(daily|monthly) · experience(개월) · skill(0~100) · efficiency(0.7~1.4) · personality(성실|활발|신중|까다로움|낙천적) · satisfaction(0~100) · fatigue(0~100) · shift(day|night|rest) · assignedMachineId(string|null) · status(working|resting|idle|resign_risk) · onBreak · dangerHours · hiredDay`
- `ApplicantState`: `id('app-N') · name · age · role · rank · department · payType · expectedSalary · signingBonus · skill · experience · personality`
- `FactoryEmpireState`: `employees: EmployeeState[]` · `applicants: ApplicantState[]` · `applicantSeq: number`
- `CompanyState.expenseBreakdown.payroll`: 인건비 (일일 급여 정산 + 채용 계약금 + 교육비 + 퇴직금)
- 초기값: 직원 2명(김민수 생산직 사원 일급 ₩120,000 · 박지훈 품질검사 사원 일급 ₩135,000 → 일 ₩255,000) · 지원자 풀 4명(`generateApplicant(seq)` 결정적 시드) · `applicantSeq = 4`
- v0.5.0 세이브(직원 필드 없음): 초기 직원 2명 · 지원자 풀 4명 · applicantSeq 4 · payroll 0 으로 보강. 직원/지원자 필드가 있으면 타입·범위·중복 id·존재하지 않는 기계 배정까지 검증해 변조를 거부(`validateStateObject`).

### 규칙 (`src/lib/sim/employees.ts` — 순수 함수, `EMPLOYEE_ECONOMY`)
| 항목 | 공식 / 값 |
|---|---|
| 효율 | `clamp(0.7, 1.4, skillF(0.78+0.42·skill/100) × rankF(1/1.06/1.12/1.18) × satF(0.86+0.14·만족/100) × fatF(1−0.22·피로/100) × 성격F(성실1.04·활발1.02·신중1.0·까다로움0.94·낙천적0.98))` |
| 채용 | 지원자 `signingBonus` 차감(`payroll`) · 직원 등록(만족 70·피로 5·미배정) · 지원자 제거 후 `applicantSeq+1` 로 결정적 충원 |
| 교육 | ₩150,000(`payroll`) · 숙련 +12(상한 100) · 만족 +5 |
| 승진 | 사원→대리(숙련 55·경력 12개월, 급여 ×1.15) / 대리→과장(72·30, ×1.18) / 과장→팀장(86·60, ×1.22) · 만족 +8 · 효율↑ |
| 급여 협상 | 급여 +10%(1,000원 단위) · 만족 +14 |
| 부서 이동 | 부서와 직무(role) 동시 변경 · 만족 −3 |
| 교대 | 주간 08–20시 / 야간 20–08시 / 휴식 · 근무 시간 외에는 휴식중 |
| 해고 | 퇴직금 = 일 급여 × 10일 차감(`payroll`) · 직원 제거 (배정 기계 해제) |
| 피로 | 근무(배정) +7.5/h · 대기 +3/h · 휴식 −9/h · 근무 시간 중 85 이상 → `onBreak`(휴게실) · 50 이하 회복 시 복귀 |
| 만족도 | 근무(피로<60) +0.15/h · 휴식 +0.5/h · 피로>85 −1.2/h · 희망 일급 미만 −0.35/h |
| 퇴사 위험 | 피로 ≥ 99.5 또는 만족도 < 20 이 매시 정각 누적(`dangerHours`) · 4시간 → 경고 로그 · 10시간 → 자발 퇴사(직원 제거) · 위험 해소 시 −1/h |
| 기계 인력 효과 | 배정·근무 중 직원이 있을 때만: 속도 `clamp(0.8,1.3, 1+(평균효율−0.85)×0.6)` · 불량률 배율 `clamp(0.6,1.25, 1.15−평균숙련×0.0055)` · 마모 배율 `clamp(0.75,1.25, 1.22−평균숙련×0.0045)` · 없으면 모두 1.0(기존 동작 유지) |
| 생산 속도 적용 | 매 틱 `hash01(elapsedTicks, 기계인덱스, 7)` 로 0/1/2틱 진행(정수 `progressTicks` 유지) |
| 일일 급여 | 자정 정산: Σ(일급제 salary + 월급제 salary/30) → `payroll` 차감 · 로그 `직원 급여 N명 일일 정산` |

### 3D · UI
- `src/game/workers.ts`: 직원 수만큼 관절형 작업자 리그 생성(어깨·팔꿈치·고관절·무릎). 부서별 안전모 색 — 생산 `#f6c71c`(노랑) · 품질 `#2f7fe0`(파랑) · 설비보전 `#f08a24`(주황) · 인사·사무 `#eef2f5`(흰색). 배정 기계 앞(작업 애니메이션), 미배정은 입고/출하 존·작업대, 휴식은 휴게실 좌석(문 경유 이동). `userData.selectableId = 'emp-N'` → 레이캐스트 선택 → 우측 직원 상세 시트. `SceneDebug.workers` 로 상태·위치 확인.
- 좌측 `직원` 패널(모바일 드로어 300px / PC 336px): 재직 요약(인원·일 급여·평균 숙련/만족/피로·부서별 인원·위험 경고) · 직원 목록(상태·승진가능·배치 기계) · 채용 지원자 풀(44px `채용`) · 기계 배치 현황.
- `EmployeeDetail.tsx`: 능력치 바(숙련도·만족도·피로도·효율) · 실시간 현황(성격·나이·부서·경력·급여·담당 기계·교대) · 승진 조건 · 교대(주간/야간/휴식) · 배치 패널(기계·부서) · 하단 5버튼(교육·승진→직급·급여 협상·배치·해고) 모두 44px 터치 규격.

### 검증
- 단위 테스트 `scripts/sim-core-test.ts` 섹션 8 (102개 단언): 초기 직원·지원자 결정성·v0.5.0 마이그레이션·저장 왕복 일치·변조 거부 17종·채용·교육·승진·기계 배치(속도·불량·마모·피로도)·부서/교대·피로/휴게실/만족도·일일 급여 정산·현금 불변식·퇴사 위험/경고/자발 퇴사·급여 협상·해고·상세 뷰·철거 시 배정 해제.
- 브라우저 검증 `scripts/verify_phase6.py` (66개 단언): 모바일 가로 844×390 최우선(마이그레이션·3D 작업자 색상·직원 패널·채용·상세 시트 5버튼 44px·교육 2회→승진→급여 협상→배치→3D 이동·기계 상세 인력 효과·피로 상승·3D 작업자 클릭·해고·저장) + 새 프로세스 복원 + 자정 급여 정산 + 변조 세이브 거부 + 세로 390×844 + PC 1280×800.

---

## 12. Phase 7 — 제품 판매 · 품질 등급 · 경제 심화

### 상태 (`FactoryEmpireState`에 추가)
- `economy: EconomyState`: `cycle`(stable/boom/recession) · `cycleStartDay`·`cycleEndDay`(3일/5일 주기) · `materialPrice`(₩3,800~₩5,400) · `demandMultiplier`(×0.90~×1.15) · `qualityGrade`(S/A/B) · `qWindowInspected`·`qWindowDefects`(품질 판정 구간 100개) · `nextTaxDay`·`taxLastRevenue`·`taxLastExpense`·`lastTaxAmount`·`taxSettlements`(주간 법인세) · `bankruptcyWarned`
- `finance: FinanceState`: `creditScore`(0~100, 기본 70) · `loanBalance` · `totalBorrowed` · `totalRepaid` · `loanCount`
- `productStock: Record<ProductId, number>`: 비활성 제품의 보관 완제품 재고(활성 제품 재고는 `inventory.finishedGoods`, `productStock[활성]`은 항상 0)
- `company.expenseBreakdown.interest`·`tax` 추가
- `production.productId` ∈ `hb-100 | hp-200 | he-300`

### 규칙 (`src/lib/sim/economy.ts` — 순수 함수)
| 항목 | 공식 / 값 |
|---|---|
| 제품 카탈로그 | `HB-100 정밀 브래킷` ₩15,000 · 자재 1 · 가공 ₩1,500 · 조립 ₩3,000 · 배치 5 (기본) / `HP-200 유압 하우징` ₩34,000 · 자재 2 · 가공 ₩3,600 · 조립 ₩6,400 · 배치 4 (프레스 또는 CNC 가공기 설치 필요) / `HE-300 정밀 모듈` ₩62,000 · 자재 3 · 가공 ₩6,200 · 조립 ₩11,300 · 배치 3 (자동 포장기 설치 필요) |
| 생산품 전환 | `switchProduct`: 해금 조건 확인 후 `productStock[이전] ← inventory.finishedGoods`, `inventory.finishedGoods ← productStock[새 제품]` 교체, `production.productId` 변경, 로그 |
| 원자재 투입 | 1공정 1회 = 활성 제품 `rawPerUnit` 소비 + `processingCost` 부과. `evaluateMachine` 자재 부족 판정도 `rawMaterial < rawPerUnit` |
| 적용 출하 단가 | `round(기준 단가 × economy.demandMultiplier × QUALITY_GRADE_MULTIPLIER[grade])` (S 1.12 / A 1.00 / B 0.92) · 배치 매출 = 배치 수 × 적용 단가 |
| 품질 등급 | 검사 100개 구간마다 `evaluateQualityGrade(불량, 검사, 품질검사 직원 평균 숙련도)` — 보정 불량률 = 불량률 × (1 − 숙련도/100 × 0.5) ≤ 2.0% → S, ≤ 4.5% → A, 초과 → B. 등급 변경 시 로그 |
| 시장·경기 | 결정적 시드(`hash01`): 사이클 0 = 안정 3일(1일차 기준값 ₩4,500 · ×1.00), 이후 3일/5일 주기로 안정 40% · 호황 30%(시세 ×1.10 · 수요 ×1.10) · 침체 30%(시세 ×0.90 · 수요 ×0.94) + 일별 ±2% 지터, 범위 클램프. 자정마다 `applyMarketDay` |
| 시세 반영 | 자동 발주(100개)·수동 발주(50/100개)·입고 존 상세 모두 `economy.materialPrice`로 결제 |
| 신용도·이자 | 연이율 = 8.5 − 신용도/100 × 4.0 (4.5%~8.5%, 0.1% 단위) · 일일 이자 = `round(잔액 × 연이율 ÷ 365)` → 자정 `expenseBreakdown.interest` 자동 납부 |
| 대출 | ₩1,000만(신용도 20+) / ₩2,500만(40+) / ₩5,000만(60+) · 총 한도 ₩8,000만 · 실행 시 신용도 −0.2/₩100만 · 원금 상환 시 신용도 +0.5/₩100만 · 정상 이자 납부 +0.2/일 · 자금 마이너스(연체) −2.5/일 · 무대출 정상 운영 +0.1/일 |
| 법인세 | 8일차부터 7일마다 자정(8·15·22…일차): 과세표준 = 주간 매출 − 주간 비용(세금 제외), 흑자분 × 10% → `expenseBreakdown.tax`. 결손이면 0원. 정산 후 `taxLastRevenue`·`taxLastExpense` 기준점 갱신 |
| 현금 불변식 | `현금 = 초기 자금 + 누적 매출 − 누적 비용 + 누적 대출 실행 − 누적 원금 상환` (`getFinanceSummary.cashBalanced`) |
| 파산 위험 | `자금 ≤ −₩5,000,000` → UI 경고 배지(탭하면 재무 대출·신용 탭) + 재무 요약 경고 배너 + 자정 1회 경고 로그. 강제 게임오버 없음, 자금 회복 시 해제 |

### UI
- `재무` 모달 3탭(`요약` / `대출·신용` / `시장·경기`) — 탭·버튼 모두 44px. 요약: 지표 4종 · 현금 흐름·손익표(영업/재무 2열) · 개당 수익성 · 최근 이벤트 · 비용 구성. 대출·신용: 신용도 바 · 연이율 · 잔액 · 일일 이자 · 대출 3종 · 부분/전액 상환 · 누적 요약. 시장·경기: 사이클 · 시세/수요 바 · 품질 등급 구간 · 제품별 적용 단가표 · 세금 정산.
- 좌측 `생산` 패널: 활성 생산품 카드(적용 단가·변동 원가·마진) · 생산품 전환 3종 카드(단가·마진·자재/배치/재고, 해금 사유) · 오늘 시장·품질 등급 스트립 · 원자재 발주는 오늘 시세로 표시.
- `GameShell`: 파산 위험 배지(`bankruptcy-alert`), 대출·상환/제품 전환 핸들러, 재무 탭 상태.

### 세이브 (스키마 v1 유지, v0.6.0 → v0.7.0 마이그레이션)
- `economy` 없음 → 현재 일차의 결정적 시장값 + 품질 A + 다음 세금일 + 과세 기준점(기존 누적 매출·비용 이월). `finance` 없음 → 신용도 70 · 대출 0. `productStock` 없음 → 3종 0. `interest`·`tax` 없음 → 0.
- 존재하면 범위·형식을 엄격히 검증(시세/수요 범위, 사이클 길이 2~4일 차, 품질 구간, 신용도 0~100, `loanBalance === totalBorrowed − totalRepaid`, 제품 재고, 알 수 없는 제품 id, 활성 제품 재고 불일치 등)해 변조를 거부.

### 검증
- 단위 테스트 섹션 9(135개 단언): 제품 3종·해금·전환(재고 교체)·제품별 생산/투입량/매출/원가·품질 등급 판정과 단가 보너스·시장/경기 결정성과 범위·시세 반영 발주·대출/상환/신용도/이자·법인세 정산·현금 불변식·파산 경고·마이그레이션·변조 거부 28종·결정성.
- 브라우저 검증 `scripts/verify_phase7.py`(80개 단언): 가로 844×390(마이그레이션·생산품 전환·재무 3탭·대출 실행→부분→전액 상환·저장/복원) + 자정 시장 갱신 + 이자·법인세 + 파산 경고 + 변조 거부 4종 + 세로 390×844 + PC 1280×800.

---

## 13. Phase 8 — 거래처 · 수주 계약 · 납품 · 신뢰도

### 상태 (`FactoryEmpireState`에 추가)
- `clients: ClientState[]` (고유 5곳): `id` · `name` · `industry` · `scale`(소/중/대) · `preferredProducts` · `requiredQuality`(B/A/S) · `trust`(0~100, 기본 50) · `isLongTerm`(신뢰도 80 이상) · `completedContracts` · `failedContracts`
- `contracts: ContractsState`: `offers: ContractOffer[]`(3~5건) · `active: ActiveContract[]`(최대 3건) · `offerSeq` · `contractSeq`
  - `ContractOffer`: `id`(offer-N) · `clientId` · `productId` · `quantity` · `requiredQuality` · `deadlineDays`(2~5) · `baseAmount` · `penalty`(기준 금액 × 20%, 1,000원 단위)
  - `ActiveContract`: `id`(contract-N) · `offerId` · `clientId` · `productId` · `quantity` · `requiredQuality` · `amount`(수락 시 확정, 장기 거래처 +8% 포함) · `penalty` · `acceptedDay` · `dueDay`
- `company.expenseBreakdown.penalty` 추가 (기한 초과 위약금)

### 규칙 (`src/lib/sim/clients.ts` — 순수 함수)
| 항목 | 공식 / 값 |
|---|---|
| 거래처 5곳 | 대한오토모티브(자동차 부품·대·HB-100/HP-200·A) · 세진정밀(정밀 가공·중·HP-200/HE-300·A) · 한강로보틱스(로봇·자동화·중·HE-300·S) · 넥스트모빌리티(전기차·모빌리티·소·HB-100/HE-300·B) · 동양산업기계(산업기계·대·3종·B) |
| 수주 제안 생성 | `generateOffer(seq)`: `hash01(seq, 41..46, 845..850)`로 거래처·선호 제품·수량(소 4~10 / 중 8~18 / 대 12~28)·기한 2~5일·단가 배율 1.00~1.08(2% 단위) 결정 → `baseAmount = round(qty × 기준 단가 × 배율 / 1000) × 1000`, `penalty = round(baseAmount × 0.2 / 1000) × 1000` |
| 제안 풀 | `ensureOfferPoolState`: 목표 3~5건(`getOfferPoolTarget(offerSeq)`)까지 `offerSeq` 순서대로 생성. 수락·납품·취소·자정마다 보충 |
| 계약 수락 | `acceptOffer`: 최대 3건 · 중복 제안 거부 · `dueDay = day + deadlineDays` · `amount = applyLongTermBonus(baseAmount, client.isLongTerm)` · 풀에서 제거 후 보충 |
| 완제품 재고 | `getProductFinishedStock`: 활성 제품은 `inventory.finishedGoods`, 비활성 제품은 `productStock[id]`. 납품 시 해당 재고에서 차감 |
| 재고 유보 | 진행 계약이 요구하는 수량 합계(`getReservedQuantity`)는 자동 배치 출하에서 유보 — `finishedGoods ≥ 유보 + batchSize`일 때만 잉여 배치 자동 출하 (계약이 없으면 기존과 동일) |
| 납품 (품질 충족) | `meetsRequiredQuality(현재 등급, 요구 등급)` → 계약 금액 전액 `totalRevenue`·현금 입금 · 신뢰도 +8 (+조기 납품 `day < dueDay` +3) · 기업 신용도 +0.5 · 완료 +1 · 로그 |
| 납품 (품질 미달) | 계약 금액 × 0.85(−15%) 입금 · 신뢰도 −6 · 신용도 변동 없음 · 완료 +1 |
| 기한 초과 | 자정(`day > dueDay`): `expenseBreakdown.penalty`·총비용 증가·현금 차감 · 신뢰도 −12 · 신용도 −1.5 · 실패 +1 · 로그(amount −penalty) |
| 장기 거래처 | `trust ≥ 80` → `isLongTerm` (신뢰도 변동 시마다 동기화). `getOfferAmount = applyLongTermBonus(baseAmount, isLongTerm)`(+8%) — 기존 제안에도 즉시 반영 |
| 취소 | `cancelContract`: 위약금·신뢰도 변동 없이 진행 계약 제거 |
| 현금 불변식 | `현금 = 초기 + 매출 − 비용 + 대출 실행 − 원금 상환` 유지 (납품 매출·위약금 모두 반영) |

### UI
- 하단 `거래처` 버튼 활성화(예정 배지 제거) → `거래처` 모달 3탭(`수주 제안` / `진행 계약` / `거래처 목록`), 탭·수락·납품하기·계약 취소 모두 44px.
- `수주 제안`: 요약 4지표(진행/완료/평균 신뢰도/누적 위약금) + 제안 카드(거래처·제품·수량·요구 품질·기한·금액·위약금·현재 재고·품질 충족 여부·장기 +8% 배지). 최대 3건이면 수락 버튼 비활성 + 안내.
- `진행 계약`: D-day 배지(D-1 이하는 빨강) · 재고/품질 상태 · 납품 시 입금·신뢰도 변동 미리보기 · `납품하기`(재고 부족 시 거부 토스트) · `계약 취소`(2단계 확인).
- `거래처 목록`: 5곳 카드(산업·규모·요구 품질·선호 제품·완료/실패·신뢰도 바·장기 거래처 배지·장기까지 남은 신뢰도).
- 화면 경고 배지 `contract-due-alert`(D-1 이하, 탭하면 진행 계약 탭) + 하단 `거래처` 버튼 점(`bottom-contacts-dot`) + 거래처 탭 점.
- 재무 요약 손익표에 `계약 위약금` 행 · 개당 수익성 카드에 위약금 표시. 통계에 Phase 8 지표(완료 계약/실패 · 평균 거래처 신뢰도 · 계약 위약금 · 납품 임박).

### 세이브 (스키마 v1 유지, v0.7.0 → v0.8.0 마이그레이션)
- `clients` 없음 → 카탈로그 5곳(신뢰도 50·장기 false·완료/실패 0). `contracts` 없음 → 결정적 제안 풀 3~5건·진행 0. `penalty` 없음 → 0.
- 존재하면 거래처 5곳 고유 id·이름·산업·규모·선호 제품·요구 품질 일치, 신뢰도 0~100, `isLongTerm === (trust ≥ 80)`, 제안 3~5건(고유 id·`offerSeq` 미만 번호·수량/기한 범위·`penalty === calcPenalty(baseAmount)`), 진행 계약 ≤3건(기한 2~5일·`dueDay ≥ 오늘` 등)을 엄격히 검증해 변조를 거부.

### 검증
- 단위 테스트 섹션 10: 거래처 5곳·제안 결정성/범위/보충·수락/중복/최대 3건·납품 정상(조기/기한 당일)/품질 미달/재고 부족/보관 재고·계약 수량 유보·기한 초과 위약금(단위 + 엔진 자정)·장기 거래처 +8%/자동 전환/클램프·취소·요약/임박·v0.7.0 마이그레이션·변조 거부 51종·결정성.
- 브라우저 검증 `scripts/verify_phase8.py` (74개 단언): 모바일 가로 844×390 최우선(마이그레이션 → 모달 3탭 → 수락 3건·최대 3건 제한 → 재고 부족 거부 → 10x 생산 유보 → 납품 → 신뢰도·신용도·매출·현금 불변식 → 거래처 목록 → 재무·통계 반영) + 새 브라우저 복원 + D-0 임박 경고·장기 거래처 +8%·자정 기한 초과 정산 + 변조 거부 3종 + 세로 390×844 + PC 1280×800. 스크린샷 `screenshots/v8-clients/`.
- 픽스처: `scripts/fixtures/v0.8.0-state.json`(새 게임 기본) · `v0.8.0-due-state.json`(D-0 임박 계약 + 장기 거래처).


---

## 12. Phase 9 — AI 경영 비서 (결정적 보고·제안 승인 실행 · 선택형 LLM 직원 대화)

### 원칙
- **실제 상태만**: 모든 보고·제안 문장은 현재 `FactoryEmpireState`의 실제 값(자금·재고·시세·내구도/고장·만족도/피로/퇴사 위험·계약 D-day/재고·품질 등급·경기 사이클)에 1:1 근거한다. 없는 수치·사건을 지어내지 않는다.
- **결정적(LLM 0회) 기본**: `src/lib/sim/aiBriefing.ts`의 순수 함수만으로 보고·제안 생성과 승인 실행이 100% 동작한다. 같은 상태 → 항상 같은 보고·제안(정렬: `priority` 오름차순 → `id` 오름차순).
- **실행 가능한 제안만**: 자금이 부족하거나 해금 설비가 없는 등 실제로 실행할 수 없는 제안은 아예 만들지 않는다.

### 데이터 모델 (스키마 v1 유지)
- 상태에 `aiLogs: AiLogEntry[]`(최대 60건, 최신이 앞) · `dismissedProposals: string[]`(최대 200건) 추가. `cloneState`·`isStateFinite`·초기 상태·저장 검증·마이그레이션에 반영.
- 제안 id = `${kind}:${targetId}:d${day}` (예: `repair_machine:cutter-1:d2`). 승인·보류한 id 는 `aiLogs`/`dismissedProposals` 로 다시 생성되지 않는다(같은 날 중복 방지). 다음 날 문제가 남아 있으면 새 id(`d3`)로 다시 제안.
- v0.8.0 세이브(`aiLogs`·`dismissedProposals` 없음) → 빈 배열 기본값. 존재하면 항목별 형식·범위·`proposalId ↔ kind` 일치·중복·상한을 엄격 검증해 변조를 거부.

### 제안 6종과 승인 실행 (실제 시뮬레이션 함수 호출)
| 종류 | 생성 조건 | 승인 실행 | 담당 직원(우선 부서) |
|---|---|---|---|
| `repair_machine` | `broken` 또는 `durability < 45` · 자금 ≥ 수리비 | `repairMachine` (내구도 100%·고장 해제·정비비 차감) | 설비보전 |
| `deliver_contract` | 진행 계약의 완제품 재고 ≥ 수량 | `deliverContract` (재고 차감·계약금 입금·신뢰도/신용도) | 품질관리부 |
| `switch_product` | 진행 계약이 다른 제품 요구 · 해금됨 · 보관 재고 부족 | `switchProduct` (활성 생산품 전환·재고 교체) | 생산부 |
| `buy_raw` | `rawMaterial ≤ 20` · 자금 ≥ 100 × 오늘 시세 | `buyRawMaterial(100)` (재고 +100·자재비 차감) | 생산부 |
| `negotiate_salary` | 만족도 < 50 또는 퇴사 위험/위험 누적 | `negotiateSalary` (급여 +10%·만족도 +14) | 인사·사무 → 해당 직원 |
| `train_employee` | 숙련도 < 55 (낮은 순 최대 2명) · 자금 ≥ ₩150,000 | `trainEmployee` (숙련도 +12·만족도 +5·교육비 차감) | 인사·사무 → 해당 직원 |

- 승인 결과는 `aiLogs`(approved, 처리 메시지·비용·금액)와 이벤트 로그(`AI 제안 승인 — …`)에 기록되고, 보류는 `dismissedProposals`·`aiLogs`(dismissed)에 기록된다. 게임 상태(자금·재고)는 실행 함수가 바꾸는 만큼만 변한다(현금 불변식 유지).
- 직원별 역할 맞춤 보고: 생산부(활성 생산·담당 설비·재고·가동), 품질관리부(품질 등급·검사 구간·계약 품질), 설비보전(설비 상태·유지보수비·정비비), 인사·사무(인원·평균 역량·채용 계약금). 재직 직원이 없으면 "경영자 직접" 보고(없는 직원을 지어내지 않음).

### 선택형 LLM 대화 `/api/ai/chat`
- `GET` → `{ ok, configured, provider: "gemini", model: "gemini-3.5-flash-lite" }`.
- `POST { message, employee, state, history }` → 서버 환경변수 `GEMINI_API_KEY` 가 있을 때만 Gemini REST(`v1beta/models/gemini-3.5-flash-lite:generateContent`, `x-goog-api-key` 헤더) 호출. 시스템 프롬프트에 직원 성격/직급/부서/경력/숙련도/만족도/피로도와 `buildAiStateSummary(state)` JSON(실제 상태만)을 주입하고, 없는 수치 지어내기 금지·게임 데이터 조작 금지(승인은 플레이어 버튼으로만) 명시.
- 키가 없으면 `503 { ok:false, code:"ai_not_configured", message }` — 가짜 답장 필드 없음. 상류 오류·시간 초과(25초)·빈 응답도 502로 정직하게 실패하며 답장을 지어내지 않는다. 입력 검증(빈 질문·상태 요약 없음 400, 요약 24KB 초과 413).
- UI `직원 대화` 탭: 연결 상태 배지, 미연결 시 정직 안내 배너(입력·전송 비활성, '결정적 업무 보고·제안 보기' 버튼), 직원 선택 칩(44px), 결정적 업무 보고 말풍선, 대화 내역, 질문 입력·전송(44px). 대화는 게임 데이터를 변경하지 않는다.

### UI (모바일 가로 844×390 최우선)
- 하단 바에 `AI 보고` 버튼(7번째) + 미확인 제안 수 배지(`bottom-ai-badge`, 0건이면 숨김) — 가로·세로·PC 공통.
- AI 보고 모달 2탭(44px): `업무 보고·제안`(헤드라인·경영 요약 스탯 6·실제 상태 경고·제안 카드(담당 직원·부서·근거·실행 효과, `승인 실행`/`무시` 44px)·직원별 보고·처리 이력) / `직원 대화`.
- 스크린샷 `screenshots/v9-ai/`: `mobile-landscape-ai-proposals.png` · `mobile-landscape-ai-chat.png` · `mobile-landscape-ai-chat-live.png`(선택 --llm) · `desktop-phase9.png`.

### 검증
- 단위 테스트 섹션 11 (전체 767개 단언 중 Phase 9 추가 72개): 초기 제안(교육 2건)·결정성·근거 값·시나리오 6종 제안(담당 직원·비용·근거)·승인 실행 6종(자금/재고/수리/교육/납품/전환 + 현금 불변식)·중복/보류/다음 날 재제안·자금 부족·경영 보고/역할 4종 보고/직원 0명·LLM 상태 요약·v0.8.0 마이그레이션·저장 라운드트립·변조 20종·결정적 240틱.
- 브라우저 검증 `scripts/verify_phase9.py` 오프라인 55개 단언(모바일 가로 우선 → 승인 7건 전체 흐름 → 새 브라우저 복원 → 변조 거부 → 세로 → PC, pageerror·console.error 0, 포트 3100 종료) · `--llm` 8개 단언(실제 Gemini 응답·상태 인용·게임 상태 불변).
- 픽스처: `scripts/fixtures/v0.9.0-ai-state.json`(2일차 08:00 · 절단기 고장 12% · 조립기 100% · 프레스 설치 · 자금 ₩39,600,000 · 원자재 6 · 완제품 12 · 원자재 시세 ₩4,200 · 계약 2건(HB-100 8개 D-1 · HP-200 10개 D-3) · 직원 3명(김민수 만족도 38 · 박지훈 · 설비보전 이서준)) — 제안 7건.

---

## 13. Phase 10 — 연구개발 · 기술 트리 (3트랙 9기술 · RP 자정 적립 · 실제 효과 반영)

### 모듈 · 데이터 모델 (스키마 v1 유지)
- `src/lib/sim/research.ts` — 순수 결정적 모듈(React/Three 비의존): 카탈로그 `TECH_DEFS`(3트랙×9기술) · `getResearchModifiers(state)` · `getDailyResearchRp(state)` · `accrueResearchDay(s)` · `tickResearch(s)` · `getTechStartBlock` · `startResearch` / `cancelResearch` / `applyResearchOp`.
- 상태에 `research: { rp, unlockedTechs: string[], activeResearch: { techId, remainingHours, totalHours } | null }` 추가(초기 RP 20). `company.expenseBreakdown.research`(연구개발비) 신설. `cloneState`·`isStateFinite`·초기 상태·저장 검증·마이그레이션 반영.
- 현금·원장 불변식 유지: 연구 시작 시 `expenseBreakdown.research += costCash`, `totalExpenses += costCash`, `cash -= costCash`, `rp -= costRp`. 취소 시 환급액(연구비 50%)만큼 `cash += refund` · `expenseBreakdown.research -= refund` · `totalExpenses -= refund` (RP 미환급). RP 적립은 현금·원장과 완전히 분리.

### RP 자정 적립 (`getDailyResearchRp`)
- 매일 자정(일차 증가 직후) `baseDailyRp 10 + 품질·생산 직원 평균 숙련도 ÷ 10(반올림, 최대 +10) + 가동 중(enabled & 미고장) 설비 × 2(최대 +10)` RP 누적 + 이벤트 로그. 자정 블록 맨 앞(시장 갱신 직후)에서 기록해 다른 자정 정산 로그 순서를 바꾸지 않는다.

### 기술 카탈로그 (3트랙 × 9노드 · 선행 체인)
| 트랙 | 티어 1 (RP 20 · 6h) | 티어 2 (RP 40 · 10h) | 티어 3 (RP 70 · 16h) |
|---|---|---|---|
| 자동화 | `auto-feeder` 자동 공급 장치 — 생산 속도 +12% (₩800,000) | `predictive-maint` 예지 보전 센서 — 마모율 −25% (₩1,500,000) | `smart-factory` 스마트 팩토리 관제 — 속도 +20% · 고장 확률 −35% (₩3,200,000) |
| 소재·품질 | `alloy-opt` 합금 가공 최적화 — 출하 단가 +6% (₩900,000) | `vision-qc` 비전 품질검사 — 불량률 −35% (₩1,700,000) | `nano-coating` 정밀 나노 코팅 — 출하 단가 +12% · S/A 기준 +25% 완화 (₩3,500,000) |
| 공정·경영 | `lean-ops` 린 생산 관리 — 관리·전기료 −20% (₩700,000) | `erp-sync` ERP 공정 동기화 — 계약 금액 +8% · 위약금 −25% (₩1,400,000) | `eco-power` 친환경 자가발전 — 유지보수/전력비 −35% · 자정 신용도 +0.2 (₩3,000,000) |

- 한 번에 1개 기술만(`activeResearch`). 시작 조건: 선행 기술 완료 · `rp ≥ costRp` · `cash ≥ costCash` · 진행 중 연구 없음 · 미완료 기술. 게임 틱마다 `remainingHours -= 1/240`(1틱=0.25분) → 0 이면 `unlockedTechs` 추가 · `activeResearch = null` · 이벤트 로그(`연구 완료 — …`) · UI 토스트(GameShell 루프가 완료 기술 수 증가 감지).
- 취소: 연구비 50% 환급 · RP 미환급.

### 실제 효과 연결 (`getResearchModifiers`)
- `engine.ts` 틱: 생산 속도 `wf.speedFactor × speedMult`(직원과 같은 결정적 hash01 0/1/2틱 진행), 마모 `wearPerTick × wf.wearMultiplier × wearMult`, 고장 확률 `getFailureChance × failureMult`, 불량률 `… × defectMult`, 시간당 관리·전기료 `× utilitiesMult`, 전력비 `× powerCostMult`, 자정 유지보수비 `× maintenanceMult`(100원 단위).
- `economy.ts`: `getEffectiveUnitPrice` = `기준가 × 수요 × 품질등급 × priceMult` · `getProductMargin`/`getUnitMargin` 동일 · `evaluateQualityGrade(defects, inspected, skill, thresholdRelax)`로 S/A 기준 완화(nano-coating +25%: S 2.0→2.5% · A 4.5→5.625%) · `tickFinanceDay` 자정 신용도 +0.2 추가.
- `clients.ts`: `getOfferAmount`·`acceptOffer` 계약 금액 `× (1 + contractBonus)`(장기 거래처 +8% 뒤에 순차 적용) · `tickContractsDay` 기한 초과 위약금 `× (1 − penaltyReduction)`.
- `selectors.ts`: 기계 상세·설계 불량률·일 유지보수비·시간당 전력비 표시에 같은 배율, `getFinanceSummary.rows`에 `research: 연구개발비 (기술 연구)` 행.
- `aiBriefing.ts`: 경영 보고 스탯에 `연구 · 기술`(RP·완료 n/9·진행 중 연구), `buildAiStateSummary.research`(rp·unlockedCount/unlockedTechs·totalTechs·researchExpense·active) 추가.

### UI (모바일 가로 844×390 최우선)
- 좌측 `연구` 메뉴 활성화(Phase 10, 예정 배지 제거) → `ResearchContent`: 요약(RP·완료 n/9·자정 적립 +N RP·연구개발비·진행 중 요약) + 3트랙 섹션 + 기술 카드(티어·효과 라벨·연구비·RP·게임 시간·선행 관계·상태 배지 완료/연구 중/선행 잠금·시작 불가 사유) + `연구 시작` / `취소 (50% 환급 ₩…)` 44px 버튼 + 진행 바·남은 시간.
- `data-testid`: `research-panel` · `research-rp` · `research-unlocked-count` · `research-daily-rp` · `research-expense` · `research-track-{automation|materials|process}` · `tech-card-{id}`(data-state done/active/locked/available) · `tech-start-{id}` · `tech-block-{id}` · `tech-progress-{id}` · `tech-progress-label-{id}` · `tech-cancel-{id}` · `tech-done-{id}` · `tech-requires-{id}`.
- 재무 요약에 `연구개발비 · 기술 (Phase 10)` 행 · 통계에 `stats-phase10` 4지표(완료 기술·RP·연구개발비·기술 효과 배율) · 기업 관리 로드맵 `Phase 1~10 구현 완료` · 하단 바 `Phase 1~10 구현 · v0.10.0`.

### 세이브 (스키마 v1 유지, v0.9.0 → v0.10.0 마이그레이션)
- v0.9.0 세이브(`research` · `expenseBreakdown.research` 없음) → `research: { rp: 20, unlockedTechs: [], activeResearch: null }` · `expenseBreakdown.research: 0` 기본값 보강.
- 존재하면: `rp` 0 이상 정수(≤ `RESEARCH.maxRp`) · `unlockedTechs` 배열(고유·유효 id·최대 9·모든 선행 기술 폐쇄) · `activeResearch` null 또는 `{ techId(유효·미완료·선행 폐쇄), remainingHours ∈ (0, totalHours], totalHours === 기술.durationHours }` · `expenseBreakdown.research ≥ 0` 을 엄격 검증해 변조를 거부.

### 검증
- 단위 테스트 섹션 12 (전체 861개 단언 중 Phase 10 추가 94개): 9기술 카탈로그·선행 체인·효과 수치, 초기 상태·로드맵, 수정자(단일/전체), RP 자정 적립(기본+숙련+설비·상한·현금 불변), 시작 조건 거부(선행·RP·자금·중복·진행 중), 시작/진행/완료(1440틱)/취소 50% 환급, 9기술 실제 효과(속도·마모·고장·불량·단가·S기준·관리비·계약·위약금·유지보수/전력·신용도), v0.9.0 마이그레이션·저장 라운드트립, 변조 거부 24종, AI 보고/상태 요약, 결정적 480틱.
- 브라우저 검증 `scripts/verify_phase10.py` (48개 단언): 모바일 가로 844×390 최우선(v0.9.0 마이그레이션 → 연구 드로어 3트랙 9카드 → 합금 가공 최적화 시작(자금·RP 차감) → 10x 배속 6게임시간 완료 → 출하 단가 +6% 반영 → 저장·새로고침·새 브라우저 복원) + 진행 중 바·완료 배지 스크린샷·취소 50% 환급 + 변조 거부 3종 + 세로 390×844 + PC 1280×800(재무·통계·로드맵). pageerror·console.error 0, 포트 3100 종료 확인.
- 픽스처: `scripts/fixtures/v0.9.0-state.json`(2일차 08:00 · 정상 가동 기계 3대 · 자금 ₩39,600,000 · RP 필드 없음 — v0.9.0 세이브 마이그레이션용).
- 스크린샷 `screenshots/v10-research/`: `mobile-landscape-research-tree.png` · `mobile-landscape-research-active.png` · `desktop-phase10.png`.

---

## Phase 11 — 물류 · 창고 · 운송 (`src/lib/sim/logistics.ts`)

### 엔진 (순수 결정적 모듈)
- **통합 창고**: `WAREHOUSE_LEVELS` Lv1 300 → Lv2 600(₩2,000,000) → Lv3 1,000(₩4,500,000) → Lv4 1,600개(₩8,000,000). `getWarehouseUsage(state)` = 원자재 + 반제품 + 완제품 + Σ productStock(보관 제품) / `getWarehouseCapacity`. 한도를 넘는 수동 발주는 거부, 자동 발주는 남은 공간만큼 부분 입고하고 공간이 없으면 보류 + `⚠ 창고 만재` 경고(직전 로그가 같으면 중복 생략). 기존 공정별 정원(원자재 150 · 반제품 60 · 완제품 60) 합 270 < Lv1 300이라 기존 세이브는 안전하게 동작한다.
- **안전재고**: `logistics.safetyStock` 20~200(기본 40 · 10개 단위). `processAutoOrder(state)`가 엔진 틱마다 `autoOrder && rawMaterial < safetyStock` 이면 `getAutoOrderQty`(배송 단위 100개 배수)로 발주하고, 원자재비(material) + 운송비(logistics)를 차감하고 운송 이력을 남긴다.
- **트럭 · 운송비**: 5톤 트럭 1대(최대 4대 · 대당 ₩3,500,000 · 1회 적재 60개 · 자정 대당 ₩6,000 일일 유지비). `getTransportQuote(state, kind, qty, expressOverride?)` = `ceil(qty ÷ (60 × 트럭 수))` 배차 × 1회 기본료 + 개당 취급료 × (급행 1.45). 유형 4종: `raw_order`(원자재 발주 · ₩3,000+40/개) · `raw_delivery`(원자재 입고 · 동일) · `batch_shipment`(제품 출하 · ₩1,200+60/개) · `contract_delivery`(계약 납품 · ₩2,500+80/개).
- **운송 옵션**: 일반(15게임분 = 60틱) / 급행(운송비 ×1.45 · 5게임분 = 20틱 · 정상 계약 납품 신뢰도 +1).
- **운송 이력**: `dispatchTransport`가 `expenseBreakdown.logistics`에 운송비를 기록하고 `shipmentLogs`(최신이 앞 · 최대 12건 — kind·typeLabel·label·qty·departTick·arriveTick·cost·express·completed)를 남긴다. `tickLogistics`가 매 틱 도착 시각을 지난 이력을 완료(true)로 갱신, `getInTransitCount`가 운송 중(배차 슬롯) 건수.
- **연결 지점**: `engine.ts` 자정 `tickLogisticsDay`(트럭 유지비 — 법인세 정산 전에 부과) · 틱 `tickLogistics` · 자동 발주 `processAutoOrder` · 배치 출하 `dispatchTransport("batch_shipment")` · `actions.ts` 수동 발주 · `clients.ts` `deliverContract`(운송비 + 급행 신뢰도 +1).
- **조작**: `applyLogisticsOp` — `upgrade-warehouse` · `buy-truck` · `set-safety-stock` · `set-express`. 창고 확장·트럭 구매는 `expenseBreakdown.capital`(투자비)로 기록.

### UI (모바일 가로 844×390 최우선)
- 하단 `물류` 메뉴 활성화(Phase 11, `plannedPhase` 제거 → P11 배지 없음) → `LogisticsContent` 2탭(`창고·재고` / `배차·운송`, 각 44px).
  - 창고·재고 탭: 사용률(%)·창고 등급·원자재(안전재고)·완제품 요약, 사용량 바, 창고 확장 버튼(44px), 안전재고 −10/+10 44px 버튼 + 슬라이더(20~200 · step 10).
  - 배차·운송 탭: 보유 트럭·물류·운송비 누적·운송 옵션·예상 운송비 요약, 트럭 추가 구매 44px 버튼, 일반/급행 운송 전환 버튼(44px), 최근 운송 이력 12건(출발 시각·품목·수량·유형·운송비·완료 여부).
- 재무 요약 `물류·운송비 (창고·트럭)` 행 · `물류·창고 (Phase 11)` KV · 통계 `stats-phase11` 4지표 · 기업 관리 로드맵 `Phase 1~11 구현 완료` · 하단 바 `Phase 1~11 구현 · v0.11.0`.
- `data-testid`: `logistics-content` · `logistics-tab-warehouse|fleet` · `logistics-tab-panel-warehouse|fleet` · `logistics-usage-pct` · `logistics-warehouse-level` · `logistics-raw` · `logistics-finished` · `logistics-upgrade-warehouse` · `logistics-safety-value|-dec|-inc|-range` · `logistics-truck-count` · `logistics-expense` · `logistics-mode` · `logistics-quote-raw` · `logistics-buy-truck` · `logistics-mode-standard|express` · `shipment-list` · `shipment-row-{i}` · `shipment-status-{i}` · `shipment-empty` · `stats-logistics-cost` · `stats-warehouse-usage` · `stats-truck-count` · `stats-safety-stock`.

### 세이브 (스키마 v1 유지, v0.10.0 → v0.11.0 마이그레이션)
- v0.10.0 세이브(`logistics` · `expenseBreakdown.logistics` 없음) → `logistics: { warehouseLevel: 1, safetyStock: 40, truckCount: 1, expressMode: false, shipmentLogs: [] }` · `expenseBreakdown.logistics: 0` 기본값 보강.
- 존재하면: `warehouseLevel` 1~4 정수 · `safetyStock` 20~200 정수 · `truckCount` 1~4 정수 · `expressMode` boolean · `shipmentLogs` ≤ 12건(각 항목: 유효 kind · typeLabel 일치 · label 1~60자 · qty 1~100,000 정수 · departTick ≥ 0 · arriveTick ≥ departTick & 소요 ≤ 60틱 · cost ≥ 0 · express/completed boolean) · `expenseBreakdown.logistics ≥ 0` 을 엄격 검증해 변조를 거부.

### 검증
- 단위 테스트 섹션 13 (전체 942개 단언 중 Phase 11 추가 81개): 창고·안전재고·트럭·급행 상수, 초기 상태·로드맵·메뉴, 창고 확장 Lv1→4(투자비·최대·자금 부족), 안전재고 설정·클램프, 자동 발주량·발주 실행·운송 이력 완료, 창고 만재 보류·부분 입고·수동 발주 제한·확장 후 발주, 트럭 구매 최대 4대·효율(배차 횟수), 급행 견적·전환·계약 신뢰도 +1, 자정 트럭 유지비, 배치 출하 운송비·이력 12건 상한·최신순, 물류 요약·AI 보고·상태 요약, v0.10.0 마이그레이션·저장/JSON 왕복, 변조 거부 28종, 결정적 480틱.
- 브라우저 검증 `scripts/verify_phase11.py` (49개 단언): 모바일 가로 844×390 최우선(v0.10.0 마이그레이션 → P11 배지 없음 → 2탭 → 창고 확장·안전재고 → 트럭 구매·급행 전환 → 10x 배속 실제 운송 이력 → 저장·새로고침·새 브라우저 복원) + 변조 거부 3종 + 세로 390×844 + PC 1280×800(재무·통계·로드맵). pageerror·console.error 0, 포트 3100 종료 확인.
- 픽스처: `scripts/fixtures/v0.10.0-state.json`(2일차 08:00 · 정상 가동 기계 3대 · 자금 ₩39,600,000 · research 포함 · logistics 필드 없음 — v0.10.0 세이브 마이그레이션용).
- 스크린샷 `screenshots/v11-logistics/`: `mobile-landscape-logistics-warehouse.png` · `mobile-landscape-logistics-fleet.png` · `desktop-phase11.png`.

---

## Phase 12 — 재무 · 회계 · 투자 (`src/lib/sim/accounting.ts`)

- **일별 재무 스냅샷 30일**(`accounting.dailySnapshots`): 자정 정산 직후 `{ day(마감 일차), revenue·expenses(일 증분), netProfit, cash, loanBalance, enterpriseValue }` 기록. `getLatestDailyProfit` = 최신 스냅샷 순이익.
- **재무 비율**(`getFinancialRatios`): 순이익률 · 부채비율 · ROE · ROA (자본잠식이면 null).
- **대차대조표 · 기업가치**(`getValuation`): 유동자산(현금 + 재고 시가 + 투자 상품) + 고정자산(설비 장부가 + 창고 + 트럭 + 부지 + **Phase 14 지점 공장**) = 자산 합계 − 부채(대출) = 순자산. `EV = 순자산 + 최근 일이익 × 10 + (평균 거래처 신뢰도 − 50) × ₩200,000`.
- **투자 상품 3종**(`investDeposit` / `withdrawDeposit` / `applyAccountingOp`): 수시 입출금 MMF(연 3.2%) · 안정 채권형(연 5.4% · 7일 만기) · 산업 인덱스 펀드(경기 연동 일일 평가손익). 가입 단위 ₩1,000,000 / ₩5,000,000 · 최대 12건. 자정 이자·평가손익 누적, 만기 채권 자동 상환.
- **현금 불변식**: `cash = INITIAL_CASH + totalRevenue − totalExpenses + totalBorrowed − totalRepaid − (totalInvested − totalWithdrawn)`.
- UI: 재무 모달 4탭(요약 / 대출·신용 / 시장·경기 / 투자·자산) · 대차대조표 · SVG 일별 추이 그래프 · 통계 `stats-phase12` · AI 보고 연동.
- 세이브: v0.11.0 → `accounting` 기본값 보강, 변조 거부.

## Phase 13 — 시장 · 경쟁 · 돌발 이벤트 (`src/lib/sim/market.ts`, `marketActions.ts`)

- **경쟁기업 3곳**: 대성정밀(가격 공세형) · 서진테크(고품질 프리미엄형) · 미래산업(기술 혁신형). 한빛정밀 점수 = 20 + √(EV/100만)×12 + 품질 등급 보너스(S +30/A 0/B −22) + 완료 계약×2.5 + 완료 기술×4, 경쟁사는 일차별 복리 성장. `distributeShares` 최대잉여법으로 0.1% 단위 배분 → **합계 정확히 100.0%** (`marketShareUnitsSum` = 1000).
- **돌발 시장 이벤트 6종**: 긍정 — 특수 수주 붐(수요 ×1.18) · 정부 제조 보조금(₩1,500,000 즉시 입금 · totalRevenue 계상) · 원자재 수입 관세 인하(시세 ×0.85) / 위기 — 원자재 공급난(시세 ×1.20) · 전력 피크 요금(비용 ×1.25) · 경쟁사 덤핑 공세(수요 ×0.88 · 대성정밀 가격 −8). 3일차부터 결정적 시드로 발생·1~2일 지속·최소 2일 휴식·이력 10건.
- **위기 대응 조치**(`respondMarketEvent` / `applyMarketOp`): 원자재 비축 할인 구매(100개 · 유효 시세 85%) · 긴급 절감 모드(₩150,000 · 전력·관리·유지비 ×0.80) · 대응 보류. 이벤트 배율은 실제 시세·수요·비용 계산에 반영.
- UI: 재무 → 시장·경기 탭(랭킹 · 이벤트 배너 · 대응 버튼 44px · 이력) · HUD 경고 칩 `market-event-alert` · 통계 `stats-phase13` · AI 보고 경고/스탯.
- 세이브: v0.12.0 → `market` 기본값 보강 + 현재 일차 기준 점유율 재계산, 변조 거부.

## Phase 14 — 다중 공장 · 기업 그룹 · 승급 (`src/lib/sim/group.ts`, v1.0.0 최종)

### 데이터 모델 (스키마 version 1 유지 · `state.group`)
```
group: {
  tier: 1 | 2 | 3 | 4 | 5,
  plants: { id: "plant-2" | "plant-3", name, active, level: 1|2|3, establishedDay }[],   // 설립된 지점 공장만 (제2공장 → 제3공장 순)
  totalPlantRevenue: number,   // 누적 지점 공장 수익 (원 · totalRevenue 에도 계상)
  endingAchieved: boolean      // tier === 5 와 항상 일치
}
```
- `ValuationDetails.plantValue` 추가 — 대차대조표 고정자산 = 설비 + 창고 + 트럭 + 부지 + **지점 공장 장부가**(설립비 + 업그레이드 투자 누적).
- `EventType` 에 `"group"` 추가 (설립·업그레이드·가동 토글·자정 지점 수익·승급·엔딩 로그).

### 규칙 (`GROUP_TIERS` · `PLANT_DEFS` · `getGroupSummary` · `checkTierUpgrade` · `accruePlantRevenue` · `applyGroupOp`)
| 등급 | 이름 | EV | 점유율 | 완료 계약 | 완료 기술 | 공장 | 승급 보너스 |
|---|---|---|---|---|---|---|---|
| 1 | 스타트업 공방 | — | — | — | — | 제1공장 | — |
| 2 | 중소 정밀 제조사 | ≥ ₩80,000,000 | — | — | — | 1곳 | ₩2,000,000 |
| 3 | 강소 제조 기업 | ≥ ₩150,000,000 | ≥ 28% | ≥ 2건 | ≥ 1개 | 1곳 | ₩5,000,000 |
| 4 | 중견 산업 그룹 | ≥ ₩300,000,000 | — | ≥ 3건 | ≥ 2개 | 2곳(제2공장) | ₩12,000,000 |
| 5 | 글로벌 제조 제국 (엔딩) | ≥ ₩600,000,000 | ≥ 38% | ≥ 5건 | ≥ 3개 | 3곳(제3공장) | ₩30,000,000 |

| 공장 | 설립비 | Lv1 일일 순매출 | 업그레이드 (Lv1→2 / Lv2→3) | 레벨 배율 | 해금 |
|---|---|---|---|---|---|
| 제1공장 한빛정밀 제1공장 | — (현재 3D 공장 · 항상 가동) | 직접 생산·판매 | — | — | 기본 |
| 제2공장 안산 자동화 제2공장 | ₩35,000,000 | ₩2,400,000 | ₩12,000,000 / ₩22,000,000 | ×1.0 / ×1.4 / ×1.9 | 기본 |
| 제3공장 평택 스마트 제3공장 | ₩80,000,000 | ₩6,000,000 | ₩28,000,000 / ₩50,000,000 | ×1.0 / ×1.4 / ×1.9 | 제2공장 설립 후 |

- **설립·업그레이드 재원**: `expenseBreakdown.capital` 차감 + 지점 공장 장부가(고정자산) 증가 → 순자산·EV 보존.
- **자정 순서**: `applyMarketDay` → **`accruePlantRevenue`**(가동 지점 순매출을 현금·totalRevenue·totalPlantRevenue 에 입금 + 로그) → 임대료·유지비·급여·이자·세금·계약·시장 이벤트 → … → `tickAccountingDay`(일별 스냅샷) → **`tickGroupDay`**(최신 EV 기준 자동 승급 체크 · 보너스 지급 · EV 재계산으로 연속 승급 가능 · 5단계 도달 시 엔딩). 설립·업그레이드 조작 직후에도 즉시 승급 체크.
- **엔딩**: `endingAchieved = true` · 엔딩 로그 · HUD 축하 배너(`ending-banner` · 닫기/기업 관리 버튼 44px) · 기업 관리 엔딩 카드. 강제 종료 없음 — 이후에도 계속 플레이.
- **UI (모바일 가로 844×390 최우선 · 모든 버튼 44px)**: `기업 관리` 모달 — 기업 등급 배지(`group-tier-badge`) · 그룹 지표(`group-stats`) · 승급 진행 바 5단계(`group-tier-bar` · `tier-step-N`) · 다음 등급 조건 체크리스트(`tier-req-{key}` + 진행률 바) · 다중 공장 카드(`plant-card-plant-1..3` · `plant-establish|upgrade|toggle-plant-N` · `plant-status|level|daily-rev|book-plant-N`) · 14/14 로드맵(`roadmap-phase-N`). 버전 `1.0.0` (`package.json` · `window.__FACTORY_EMPIRE__.version` · 하단 바 `Phase 1~14 완성 · v1.0.0` · 설정 푸터).
- **연동**: 대차대조표 `balance-plants` · 통계 `stats-phase14`(stats-group-tier|plants|daily|ending) · AI 보고 스탯 카드 `기업 그룹` + 헤드라인 + LLM 상태 요약 `group`.

### 세이브 (스키마 v1 유지, v0.13.0 → v0.14.0(=v1.0.0) 마이그레이션)
- v0.13.0 세이브에 `group` 이 없으면 `{ tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false }` 기본값 보강 (다음 자정에 자동 승급 체크).
- 존재하면 엄격 검증: `tier` 정수 1~5 · `plants` 배열 ≤ 2곳(각 `id` plant-2|plant-3 · 이름 일치 · `active` boolean · `level` 1~3 정수 · `establishedDay` 1..현재 일차 정수 · id 중복 불가 · 제2공장 → 제3공장 순서 · 제3공장은 제2공장 설립 후에만) · `totalPlantRevenue` 정수 0~1조 · `endingAchieved` boolean 및 `tier === 5` 와 일치 · `tier ≥ 4` → 제2공장 필수 · `tier === 5` → 제3공장 필수. 위반 시 변조 거부.

### 검증 (v1.0.0)
- `npm run test:sim` — **1,290개 단언 전부 통과** (기존 1,200 회귀 + Phase 14 90개: 카탈로그 상수·초기 상태·설립/업그레이드/토글·자정 지점 수익(가동/일시중지/2곳 합산)·승급 5단계 조건 게이트와 실행·연속 승급(1→5)·설립 즉시 승급·대차대조표 합산·v0.13.0 마이그레이션·저장/JSON 왕복·변조 거부 38종·AI 보고/LLM 요약·결정적 2일 시뮬레이션).
- `python3 scripts/verify_phase14.py` — Playwright(SwiftShader WebGL) 실제 브라우저: 모바일 가로 844×390 최우선(마이그레이션 → 기업 관리 모달 14/14·승급 바·제2공장 설립 → Lv2 업그레이드 → 가동 토글 → 10x 배속 자정 지점 수익 반영·승급 토스트 → 저장·새로고침·새 브라우저 복원 → HUD 스크린샷) + 엔딩 상태(배너·엔딩 카드·통계·대차대조표) + 변조 세이브 거부 + 세로 390×844 회귀 + PC 1280×800 회귀. pageerror·console.error 0, 프로덕션 서버(포트 3100) 종료 확인.
- 스크린샷 `screenshots/v14-final/`: `mobile-landscape-group-empire.png` · `mobile-landscape-final-hud.png` · `desktop-final-v1.png` (+ `verify-report.json`).
- 픽스처 `scripts/fixtures/v0.13.0-state.json`(group 없음 — v0.13.0 세이브 마이그레이션용).
