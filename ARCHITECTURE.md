# FACTORY EMPIRE — 아키텍처 문서

> 현실형 3D 제조 공장 경영 시뮬레이션. **Phase 1~3 구현 완료** (v0.3.0).
> 이 문서는 1단계(기술 검토) 산출물이며, 4단계 이후 확장의 기준점 역할을 한다.

---

## 1. 기술 스택과 선정 이유

| 영역 | 선택 | 선정 이유 |
|---|---|---|
| 프레임워크 | **Next.js 16 (App Router) + React 19 + TypeScript(strict)** | 파일 기반 라우팅·정적 프리렌더·프로덕션 빌드가 간단하고, React 19와 호환되는 최신 App Router 구조. UI(React)와 3D(Three.js 명령형)를 역할 분리해 관리하기 쉽다. |
| 3D 엔진 | **Three.js 0.188 직접 사용 (`three` + `@types/three`)** | React 19에서 R3F 생태계의 버전 호환 리스크를 피하고, 렌더 루프·카메라 리그·충돌·픽킹을 직접 제어해 SwiftShader(소프트웨어 WebGL) 환경과 모바일 터치까지 검증하기가 단순하다. |
| 스타일 | **Tailwind CSS v4 + 소량의 커스텀 CSS(`globals.css`)** | 산업용 HUD(상단·좌측·상세·하단 패널, 모바일 드로어/시트)를 빠르게 반응형으로 구성. 디자인 토큰은 CSS 변수로 통일. |
| 텍스처 | **절차적 PBR 텍스처(CanvasTexture)** | 외부 이미지 에셋 없이 콘크리트·에폭시 안전 통로(녹색/노랑)·위해 해칭·철골 골판지 벽·아스팔트·골판지 박스·금속 패널·셔터·고해상도 한국어 간판을 코드로 생성. 번들 크기 0, 해상도/문구 자유, 오프라인 동작. |
| 시뮬레이션 | **순수 TypeScript 결정적 틱 엔진 (`src/lib/sim/`)** | 프레임률·배속과 무관하게 **동일한 총 게임 시간 → 동일한 상태**가 보장되는 고정 틱(1틱 = 0.25 게임 분, 정수 카운터) 구조. React·Three.js·DOM에 의존하지 않아 Node에서 단위 테스트로 완전 검증 가능. |
| 저장 | **StorageAdapter 경계 + SaveManager (localStorage 3슬롯 + 자동 저장 + JSON 내보내기/불러오기)** | 서버 없이 즉시 동작하고 새로고침 후에도 유지된다. `StorageAdapter` 인터페이스 뒤에 있으므로 추후 IndexedDB/서버 DB로 교체 가능. 스키마 버전·검증·정규화 내장. |
| 사운드 | **Web Audio 합성 (외부 음원 없음)** | 기계 가동 험(52Hz/104Hz → 저역통과) + UI 효과음. 첫 사용자 제스처 이후에만 `AudioContext`를 생성해 자동재생 정책을 준수하고, 소리를 끄면 컨텍스트 자체를 만들지 않는다. |
| 테스트 | **tsx 단위 테스트 + Playwright(Python, SwiftShader WebGL)** | 시뮬레이션 코어/충돌 수학/저장 왕복은 단위 테스트(148건), 실제 3D·UI·터치·저장 복원은 실제 브라우저 검증(97건)으로 이원화. |

### 비밀값 원칙
- 이 프로젝트는 **어떤 API 키·비밀값도 사용하지 않는다.** `.env.local`·키 파일을 만들지 않으며 `.gitignore`가 모든 `.env*`를 차단한다.
- AI 경영 비서(Phase 9)는 서버 측 환경 변수로 키를 주입하는 별도 설계로 붙인다. (클라이언트 번들·로그·커밋에 키를 남기지 않는다.)

---

## 2. 디렉토리 구조

```
factory-empire/
├─ ARCHITECTURE.md / README.md
├─ next.config.ts · tsconfig.json · postcss.config.mjs · package.json
├─ scripts/
│  ├─ sim-core-test.ts          # 시뮬레이션 코어 단위 테스트 (npx tsx)
│  └─ verify_phase1_3.py        # Playwright 실제 브라우저 검증 (PC+모바일+사운드)
├─ screenshots/v1-3/            # 검증 스크린샷 6종 + verify-report.json
└─ src/
   ├─ app/
   │  ├─ layout.tsx · page.tsx · globals.css
   ├─ components/
   │  ├─ GameShell.tsx          # React ↔ 시뮬레이션 루프 ↔ SceneManager ↔ UI 오케스트레이션
   │  └─ ui/
   │     ├─ TopBar.tsx          # 날짜·시간·배속(정지/1x/4x/10x)·자금·매출·순이익
   │     ├─ CameraSwitcher.tsx  # 1인칭/3인칭/관리 전환
   │     ├─ LeftMenu.tsx        # 좌측 레일(건설·기계·생산·직원·연구) + 카테고리 패널/모바일 드로어
   │     ├─ DetailPanel.tsx     # 시설 상세 패널(PC 우측 / 모바일 하단 시트)
   │     ├─ BottomBar.tsx       # 기업 관리·재무·거래처·물류·통계·설정
   │     ├─ Modals.tsx          # 6개 모달(기업/재무/거래처/물류/통계/설정+저장 슬롯)
   │     ├─ Joystick.tsx        # 모바일 가상 조이스틱 + 달리기 토글
   │     └─ Icons.tsx           # 인라인 SVG 아이콘
   ├─ game/                     # Three.js 씬 (명령형, DOM 비의존 로직은 sim에 위임)
   │  ├─ SceneManager.ts        # 렌더러·조명(낮/노을/밤)·카메라 3종·입력·픽킹·선택 하이라이트
   │  ├─ factory.ts             # 공장 건물 내부(바닥·벽·지붕·트러스·기계·구역·사무실·휴게실·셔터)
   │  ├─ exterior.ts            # 도로·상하차 도크·트럭·주차장·차량·담장·가로등·수목·구릉·하늘·별
   │  ├─ player.ts              # 작업복·안전모 관절형 캐릭터 + 절차적 걷기/달리기 애니메이션
   │  ├─ textures.ts            # 절차적 CanvasTexture(재질·간판·도로 표지·빛)
   │  ├─ materials.ts           # 공용 PBR 머티리얼 세트
   │  └─ sound.ts               # Web Audio 사운드 매니저
   └─ lib/
      ├─ sim/                   # ★ 순수 시뮬레이션 코어 (React/Three 비의존)
      │  ├─ types.ts            # 상태·시설·이벤트 타입 (JSON 직렬화 가능)
      │  ├─ constants.ts        # 경제 상수·기계 정의·14단계 로드맵·공장 배치·시설 카탈로그·메뉴 정의
      │  ├─ initialState.ts     # 「한빛정밀 제1공장」 초기 상태
      │  ├─ engine.ts           # 결정적 틱 엔진 (advance / advanceTicks / cloneState / 불변식 헬퍼)
      │  ├─ actions.ts          # 시설 조작 액션 (셔터 개폐, 기계 가동/정지)
      │  ├─ selectors.ts        # 시계·재무·기계 상태·시설 상세(실시간+스펙) 계산
      │  ├─ daylight.ts         # 게임 시각 → 낮/노을/밤 조명 파라미터 (순수 함수)
      │  ├─ collision.ts        # 원-AABB 스윕 이동, Ray-AABB, 3인칭 붐, 오빗 카메라 수학
      │  ├─ world.ts            # 배치 상수 → 플레이어 충돌체·카메라 박스·보행 가능 판정
      │  └─ index.ts
      └─ save/
         ├─ storage.ts          # StorageAdapter (localStorage / 메모리)
         └─ saveManager.ts      # 슬롯 3개·자동 저장·JSON 내보내기/불러오기·검증·정규화
```

---

## 3. 데이터 흐름 (단방향)

```
[사용자 입력] ──▶ GameShell(React) ──▶ commit(updater) ──▶ stateRef.current (FactoryEmpireState)
                    │                                              │
                    │  rAF 루프: dtReal × speed × 1.0게임분/초        │
                    └──────────── advance(state, gameMinutes) ─────┘  (결정적 틱 엔진)
                                   │ 0.12초마다 setSnap(스냅샷) → React UI 갱신 (약 8Hz)
                                   ▼
           SceneManager(Three.js rAF, 매 프레임) ── getState() 참조 읽기
             ├─ updatePlayer(state, dt)   : 키보드/조이스틱/자동이동 + AABB 스윕 충돌
             ├─ updateCamera(state, dt)   : 1인칭 / 3인칭(붐 충돌 보정) / 관리(오빗·컷어웨이)
             ├─ getDaylight(tickOfDay/4)  : 태양·하늘·안개·실내등·가로등·별
             ├─ factory.update(state, dt) : 셔터 개폐, 절단기 갠트리·스파크, 조립 로봇암, 컨베이어, 비컨
             └─ exterior.update(daylight) : 하늘 셰이더·별·가로등 발광
         클릭/탭 raycast(픽커블 루트 userData.selectableId) ──▶ onSelect(id) ──▶ React selectedId
         바닥 클릭 raycast ──▶ 이동 목표(moveTarget) + 바닥 링 마커
```

핵심 원칙:
- **시뮬레이션 상태의 단일 소유자는 `GameShell.stateRef`.** React는 `snap` 스냅샷으로 렌더, Three.js는 `getState()` 참조로 읽는다.
- 3D 씬은 시뮬레이션 상태를 **바꾸지 않는다.** 선택·이동 목표 콜백만 React로 올려보낸다.
- 카메라/선택/그림자/FOV 등 설정은 `state.settings`에 저장되어 슬롯·자동 저장과 함께 복원된다.

---

## 4. 데이터 일관성 원칙

1. **결정적 고정 틱**: `1틱 = 0.25 게임 분`. 기계 사이클(절단 8틱=2분, 조립 12틱=3분)은 정수 틱 카운터로만 진행한다. `advance(state, gameMinutes)`는 `clock.carry`에 이월분을 쌓아 틱 수를 정수로 소화하므로, 같은 총 게임 시간을 1x/4x/10x/불규칙 프레임 중 어떤 분할로 진행해도 **최종 상태가 완전히 동일**하다(단위 테스트로 검증).
2. **경제 불변식** (단위 테스트 + 검증에서 확인):
   - `현금 = 초기자금 + 누적매출 − 누적비용`
   - `누적비용 = 원자재비 + 가공비 + 조립비 + 관리·전기료 + 임대료`
   - `누적매출 = 출하량 × ₩15,000`, 출하량은 5개 배치 단위
   - 수지: `초기자재 + 입고×100 − 절단생산 = 현재 자재`, `초기 반제품 + 절단 − 조립 = 반제품`, `초기 완제품 + 조립 − 출하 = 완제품`
3. **단일 계산 원천**: 기계 상태 라벨·시설 상세·재무 요약은 `selectors.ts`가 상태에서 계산한다. 3D 비컨 색과 UI 배지가 같은 `getMachineStatus`를 사용해 서로 어긋나지 않는다.
4. **이벤트 로그**: 최신순 최대 40건, 재무 이벤트는 부호 있는 금액(수입 +, 지출 −)을 보존.
5. **저장 검증(`validateStateObject`)**: schema/version, 모든 수치 유한성, 재고 음수 금지, 배속·카메라·그림자 enum, 틱 범위, 기계 진행 범위, 이벤트 로그 형식 검사. 설정 값은 범위로 정규화(FOV 45~75, 감도 0.5~2). 손상·변조·상위 버전 파일은 한국어 오류 메시지로 거부.
6. **버전 관리**: 상태 `version: 1` / 저장 파일 `format: "factory-empire-save", version: 1`. 스키마가 바뀌면 마이그레이션을 추가한다.
7. **모든 수치 유한성**: `isStateFinite(state)`로 저장 전 확인. 모든 계산은 유한한 정수/실수 범위에서 닫힌다.

---

## 5. 성능 원칙

- **지오메트리·머티리얼·텍스처 공유**: `materials.ts`의 공용 세트와 `textures.ts`의 캐시(키 = 문구+옵션). 반복 박스(자재 상자·완제품 박스·펜스 기둥·수목·차량 바퀴)는 `InstancedMesh`로 드로우콜을 합친다(전체 약 600 드로우콜 · 약 1.9만 삼각형 · 18개 셰이더 프로그램, 씬 전체 기준).
- **라이트 예산**: Hemisphere + Directional(그림자 1개) + PointLight 3개(실내 2 + 가로등 1). 야드·도로 조명은 발광 재질 + 가산 혼합 빛 웅덩이 평면으로 대체.
- **해상도**: `pixelRatio = min(devicePixelRatio, 1.5)`, `antialias: true`, ACESFilmic 톤매핑, SRGB 출력.
- **그림자 품질 3단계**: 낮음 512 / 보통 1024 / 높음 2048 (설정에서 즉시 적용, 렌더 타깃 재생성).
- **관리 카메라 컷어웨이**: 지붕·트러스·천장 조명·남벽·셔터를 숨겨 오빗 조감 시 내부 전체를 본다. 컷어웨이로 숨은 메시는 선택 하이라이트 바운딩 계산에서도 제외.
- **저비용 셰이더 사용**: 선택 하이라이트/마커/이동 링은 기존에 이미 컴파일된 표준 재질 계열의 `clone()`을 사용해 새 셰이더 프로그램을 만들지 않는다(GL Line 미사용 — 소프트웨어 WebGL에서 안전·빠름).
- **저프레임 대응**: 시뮬레이션 `dt` 클램프 0.25초(이동은 스윕 충돌, 자동 이동은 남은 거리만큼 정확히 스텝) → 4fps 저사양 기기에서도 게임 시간·이동이 실시간에 가깝게 유지.
- **React 갱신 주기 분리**: 시뮬레이션 루프는 매 프레임 진행하되 UI 스냅샷은 0.12초마다. 3D는 React 렌더와 무관하게 자체 rAF에서 매 프레임 갱신.

---

## 6. 14단계 로드맵

| 단계 | 제목 | 상태 | 주요 모듈 / 비고 |
|---|---|---|---|
| 1 | 프로젝트 구조 및 기술 검토 | ✅ 완료 | 이 문서, 스택, 디렉토리, 저장·엔진 골격 |
| 2 | 현실형 3D 공장 & 플레이어 이동 | ✅ 완료 | `factory.ts`, `exterior.ts`, `player.ts`, `collision.ts`, `world.ts`, WASD·Shift·클릭 이동·조이스틱 |
| 3 | 카메라 3종 & 현대 산업용 UI | ✅ 완료 | `SceneManager.ts` 카메라 3종, `components/ui/*`, 저장 슬롯·JSON, 설정(그림자·소리·FOV·감도) |
| 4 | 건설 · 부지 확장 | ⏳ 예정 | `constants.FACTORY_LAYOUT` 확장, 배치 편집기, 건설 모달 → 현재는 건설 메뉴에서 시설 조회만 가능(Phase 4 배지) |
| 5 | 기계 설비 투자 · 업그레이드 | ⏳ 예정 | `MACHINE_DEFS` 확장, 구매/배치 UI, 사이클·정밀도 업그레이드 |
| 6 | 생산 라인 · 제품 · 품질 | ⏳ 예정 | 다품종 제품 정의, 공정 밸런스, 불량률·품질 등급 |
| 7 | 직원 채용 · 교육 · 근태 | ⏳ 예정 | 직원 엔티티, 급여·숙련도, 교대 |
| 8 | 연구개발 · 기술 트리 | ⏳ 예정 | 연구 포인트, 기술 해금 |
| 9 | AI 경영 비서 | ⏳ 예정 | 서버 경유 AI 조언(키는 서버 환경 변수로만 주입) |
| 10 | 거래처 · 계약 · 수주 | ⏳ 예정 | 거래처·납기·신뢰도·단가 협상 (현재는 기본 판로 1곳 자동 정산) |
| 11 | 물류 · 창고 · 운송 | ⏳ 예정 | 창고 확장, 배차·운송비, 안전재고 정책 |
| 12 | 재무 · 회계 · 대출 · 투자 | ⏳ 예정 | 손익계산서·현금흐름표·대출 |
| 13 | 시장 · 경쟁 · 이벤트 | ⏳ 예정 | 원자재 시세, 경쟁사, 돌발 이벤트 |
| 14 | 다중 공장 · 기업 그룹 · 승급 | ⏳ 예정 | 2호 공장, 지주회사, 최종 목표 |

### 가짜 버튼 금지 원칙
- 아직 구현되지 않은 기능(Phase 4~14)은 **눌러도 아무 일도 없는 버튼으로 만들지 않는다.**
  - 좌측 메뉴의 각 카테고리는 3단계에서 실제로 쓸 수 있는 내용(현재 시설 목록·기계 2대 실시간 상태·제품/생산 흐름·현재 인원·기술 트리 미리보기)을 보여주고, 이후 기능은 `Phase N 예정` 배지와 자물쇠 아이콘의 **비활성 목록**으로 안내한다.
  - 하단 메뉴의 거래처·물류 모달은 현재의 실제 데이터(기본 판로 정산, 재고·도크 상태)와 `Phase 10/11 예정` 안내 배너를 함께 보여준다.
  - 설정 모달의 모든 항목(카메라 3종·FOV·감도·자동 저장·3슬롯 저장/불러오기/삭제·JSON 내보내기/불러오기·그림자 품질·소리·새 게임)은 실제 동작한다.
- 새 게임 초기화·슬롯 삭제는 2단계 확인(한 번 더 누르기)으로 실수를 막는다.

---

## 7. 입력 · 카메라 사양

- **PC**: `WASD`/방향키 이동, `Shift` 달리기, 좌클릭 드래그 회전, 휠 줌, 우클릭(관리) 팬, 바닥 좌클릭 자동 이동, 시설 좌클릭 선택, `Esc` 닫기.
- **모바일**: 좌하단 가상 조이스틱(터치 드래그), 달리기 토글 버튼, 한 손가락 드래그 회전, 두 손가락 핀치 줌·(관리) 팬, 탭 선택.
- **카메라 3종**
  1. `1인칭` — 눈높이 1.66m, 드래그 시점 회전(피치 ±), 캐릭터 숨김, 조준점 표시, FOV +6°.
  2. `3인칭` — 캐릭터 뒤 오빗(기본 5.4m, 줌 2.1~12m, 피치 3°~56°), `computeThirdPersonBoom`으로 벽·기계·트럭 등 3D 박스와의 붐 충돌 보정(닿으면 즉시 당기고 벗어나면 부드럽게 복귀), 실내에서는 카메라 높이 5.7m 제한.
  3. `관리` — 공장 전체 오빗 조감(거리 12~95m, 피치 19°~84°, 타깃 팬 범위 제한), 컷어웨이(지붕·트러스·남벽 숨김).

---

## 8. 검증 전략

| 구분 | 스크립트 | 검증 내용 |
|---|---|---|
| 시뮬레이션 코어 | `npx tsx scripts/sim-core-test.ts` (npm run test:sim) | 초기 데이터 일관성 · 배속(정지/1x/4x/10x/불규칙 프레임) 결정성 · 3일 장기 운영 불변식 · 원-AABB 스윕/슬라이드/틈/셔터 · Ray-AABB/붐/오빗 수학 · 낮/노을/밤 모델 · 슬롯/자동 저장/JSON 왕복과 변조 거부 (148개 단언) |
| 실제 브라우저 | `python3 scripts/verify_phase1_3.py` (npm run verify) | 프로덕션 서버를 직접 띄워 PC 1280×800 / 모바일 390×844(터치 CDP) / 사운드 단계를 검증. 카메라 3종, 이동·달리기·충돌, 배속 4단계, 메뉴 5종·모달 6종·설정, 3D 클릭 픽킹 4종, 슬롯 저장→브라우저 재시작 복원→불러오기, 조이스틱·달리기 토글·드로어·시트, pageerror/console.error 0, 스크린샷 6종 저장 후 서버 종료 확인 (97개 단언) |

검증 환경 참고: 헤드리스 컨테이너의 SwiftShader는 (a) `AudioContext`가 생기거나 (b) 같은 브라우저 프로세스에서 페이지를 다시 불러오면 프레임률이 25→2fps로 떨어진다(실기기 무관). 따라서 검증 스크립트는 소리 끔 설정의 자동 저장을 시드해 검증 중 오디오를 만들지 않고, 단계마다 새 브라우저 프로세스를 띄워 localStorage를 `storage_state`로 전달하며, 사운드는 마지막 별도 단계에서 검증한다.

---

## 9. 설정 · 저장 파일 스키마(요약)

```
FactoryEmpireState (schema: "factory-empire-state", version: 1)
├─ company  { name, factoryName, tier, foundedDate, cash, totalRevenue, totalExpenses,
│             expenseBreakdown: { material, processing, assembly, utilities, rent } }
├─ clock    { day(1~), tickOfDay(0~5759), elapsedTicks, carry(<0.25), speed: 0|1|4|10 }
├─ machines [{ id, facilityId, kind: cutter|assembler, name, enabled, progressTicks, cycleTicks, unitsDone, runtimeTicks }]
├─ inventory{ rawMaterial, cutParts, finishedGoods }
├─ production{ productId, unitsProduced, unitsShipped, batchesShipped, deliveriesReceived, lastBatchRevenue }
├─ facilities{ shutterOpen }
├─ eventLog [ { id, tick, type, message, amount? } ]   # 최신순, 최대 40
├─ nextEventId
└─ settings { cameraMode: first|third|manage, autosave, shadows: low|medium|high, sound, lookSensitivity, fov }

SaveFile (format: "factory-empire-save", version: 1)
└─ { format, version, savedAt(ms), state }
키: factory-empire:v1:slot1 | slot2 | slot3 | autosave
```
