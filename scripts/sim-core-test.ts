/**
 * FACTORY EMPIRE — 시뮬레이션 코어 단위 테스트 (Phase 1~3)
 * 실행: npx tsx scripts/sim-core-test.ts  (또는 npm run test:sim)
 *
 * 검증 범위
 *  1) 초기 기업 데이터 일관성
 *  2) 결정적 틱 엔진: 일시정지 / 1x / 4x / 10x / 불규칙 프레임에서 데이터 누락 없음
 *  3) 카메라 · AABB 충돌 수학
 *  4) 낮/노을/밤 조명 모델
 *  5) 저장 / 불러오기 / 슬롯 / JSON 내보내기·불러오기 왕복
 */
import {
  advance,
  advanceTicks,
  aabb2,
  CAMERA_MODES,
  clampOrbit,
  computeThirdPersonBoom,
  createInitialState,
  ECONOMY,
  evaluateMachine,
  FACILITIES,
  FACILITY_BY_ID,
  firstPersonLookDir,
  formatWon,
  gameMinutesFor,
  getCameraBoxes,
  getClockView,
  getDaylight,
  getFacilityDetail,
  getFinanceSummary,
  getMachineStatus,
  getNetProfit,
  getPlayerColliders,
  getThroughputPerHour,
  INITIAL_CASH,
  isInsideBuilding,
  isStateFinite,
  isWalkablePoint,
  lerpAngle,
  orbitCameraPosition,
  PLAYER_RADIUS,
  PLAYER_START,
  PRODUCT,
  rayAABBIntersect,
  resolveCircleMovement,
  ROADMAP,
  SHUTTER_COLLIDER,
  WORLD_BOUNDS,
  wrapAngle,
  yawForward,
  box3,
  type FactoryEmpireState,
  type Vec3,
} from "../src/lib/sim/index";
import {
  AUTOSAVE_KEY,
  MemoryStorageAdapter,
  SaveManager,
  SAVE_FORMAT,
  validateStateObject,
} from "../src/lib/save/index";

/* ────────────────────────── 미니 테스트 하네스 ────────────────────────── */
let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(cond: boolean, name: string, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    const msg = detail ? `${name} — ${detail}` : name;
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

function section(title: string): void {
  console.log(`\n[${title}]`);
}

/** carry(부동소수 잔차)를 제거한 비교용 직렬화 */
function canonical(s: FactoryEmpireState): string {
  const copy: FactoryEmpireState = {
    ...s,
    clock: { ...s.clock, carry: 0 },
    eventLog: s.eventLog.map((e) => ({ ...e, tick: 0 })),
  };
  return JSON.stringify(copy);
}

/* ────────────────────────── 1. 초기 데이터 일관성 ────────────────────────── */
section("1. 초기 기업 데이터 일관성");
{
  const s = createInitialState();
  check(s.schema === "factory-empire-state" && s.version === 1, "스키마·버전 = factory-empire-state v1");
  check(s.company.name === "한빛정밀", "회사명 = 한빛정밀");
  check(s.company.factoryName === "한빛정밀 제1공장", "공장명 = 한빛정밀 제1공장");
  check(s.company.tier === 1, "기업 단계 = 1 (소규모 공장)");
  check(s.company.cash === INITIAL_CASH && s.company.cash === 50_000_000, "초기 자금 = ₩50,000,000");
  check(s.company.totalRevenue === 0 && s.company.totalExpenses === 0, "초기 매출·비용 0");
  check(getNetProfit(s) === 0, "초기 순이익 0");
  check(formatWon(s.company.cash) === "₩50,000,000", "원화 포맷 = ₩50,000,000");
  check(s.machines.length === 2, "기본 기계 2대");
  const [cutter, assembler] = s.machines;
  check(cutter.kind === "cutter" && cutter.cycleTicks === 8 && cutter.cycleTicks / 4 === 2.0, "절단기 사이클 2.0분 (8틱)");
  check(assembler.kind === "assembler" && assembler.cycleTicks === 12 && assembler.cycleTicks / 4 === 3.0, "조립기 사이클 3.0분 (12틱)");
  check(cutter.enabled && assembler.enabled, "기본 기계 가동 상태");
  check(s.inventory.rawMaterial === ECONOMY.rawInitial && s.inventory.cutParts === ECONOMY.cutPartsInitial && s.inventory.finishedGoods === ECONOMY.finishedInitial, "초기 재고 (120 / 12 / 3)");
  check(s.production.productId === PRODUCT.id && PRODUCT.unitPrice === 15_000, "기본 생산품 HB-100 · 단가 ₩15,000");
  check(s.clock.day === 1 && s.clock.tickOfDay === 8 * 240 && s.clock.elapsedTicks === 0, "시작 시각 1일차 08:00");
  check(s.clock.speed === 1, "기본 배속 1x");
  check(s.facilities.shutterOpen === false, "셔터 기본 닫힘");
  const cv = getClockView(s);
  check(cv.dateLabel === "2026년 3월 2일 (월)" && cv.timeLabel === "08:00", "날짜/시간 라벨 = 2026년 3월 2일 (월) · 08:00");
  check(s.settings.cameraMode === "third" && s.settings.autosave === true && s.settings.shadows === "medium" && s.settings.sound === true, "기본 설정값");
  check(s.eventLog.length === 3 && s.eventLog[0].id === 3, "초기 이벤트 로그 3건 (최신순)");
  check(isStateFinite(s), "모든 수치 유한");
  check(FACILITIES.length === 10, "선택 가능한 시설 10곳");
  for (const id of [
    "machine-cutter-1",
    "machine-assembler-1",
    "zone-receiving",
    "zone-shipping",
    "room-office",
    "room-break",
    "workbench-1",
    "door-shutter",
    "zone-dock",
    "zone-parking",
  ]) {
    const def = FACILITY_BY_ID[id];
    const d = getFacilityDetail(s, id);
    check(
      !!def && def.name.length > 0 && def.description.length > 10 && def.specs.length >= 3 && !!d && d.runtime.length >= 3 && d.statusLabel.length > 0,
      `시설 상세 데이터 완비: ${id}`,
    );
  }
  const md = getFacilityDetail(s, "machine-cutter-1")!;
  check(md.action?.id === "toggle-machine" && md.statusLabel === "가동 중", "절단기 상세: 상태 '가동 중' + 가동 토글 액션");
  const sh = getFacilityDetail(s, "door-shutter")!;
  check(sh.action?.id === "toggle-shutter" && sh.statusLabel === "닫힘", "셔터 상세: 상태 '닫힘' + 열기 액션");
  check(ROADMAP.length === 14 && ROADMAP.filter((p) => p.status === "done").length === 3, "14단계 로드맵 · 1~3단계 완료 표기");
  check(CAMERA_MODES.length === 3, "카메라 모드 3종 정의");
  const mapStartId = s.machines[0].facilityId;
  check(FACILITIES.some((f) => f.id === mapStartId), "기계 ↔ 시설 카탈로그 연결");
}

/* ────────────────────────── 2. 시간 배속 · 결정적 진행 ────────────────────────── */
section("2. 시간 배속 진행 (일시정지 / 1x / 4x / 10x)");
{
  // 일시정지: 게임 분 0 → 아무 변화 없음
  const base = createInitialState();
  const paused = advance(base, 0);
  check(paused === base, "일시정지(0분) → 상태 객체 변화 없음");
  const pausedTicks = advanceTicks(base, 0);
  check(pausedTicks === base && base.clock.elapsedTicks === 0, "0틱 진행 → elapsedTicks 0 유지");
  check(gameMinutesFor(10, 0) === 0 && gameMinutesFor(10, 1) === 10 && gameMinutesFor(10, 4) === 40 && gameMinutesFor(10, 10) === 100, "실제 초 × 배속 → 게임 분 변환");

  // 같은 총 게임 시간(120분)을 서로 다른 프레임 분할로 진행 → 완전히 동일한 결과
  const totalGameMinutes = 120;
  const targetTicks = totalGameMinutes * 4; // 480틱

  function run(frames: number[], speed: number): FactoryEmpireState {
    let s = createInitialState();
    for (const realDt of frames) {
      s = advance(s, gameMinutesFor(realDt, speed));
    }
    return s;
  }

  const oneX = run(new Array(7200).fill(1 / 60), 1); // 1x · 120초 · 60fps
  const fourX = run(new Array(1800).fill(1 / 60), 4); // 4x · 30초
  const tenX = run(new Array(720).fill(1 / 60), 10); // 10x · 12초

  // 불규칙 프레임(16~50ms) 12초 @10x
  const irregular: number[] = [];
  {
    let sum = 0;
    let i = 0;
    const pattern = [0.016, 0.033, 0.021, 0.05, 0.017, 0.045, 0.012, 0.028];
    while (sum < 12 - 0.06) {
      const dt = pattern[i % pattern.length];
      irregular.push(dt);
      sum += dt;
      i++;
    }
    irregular.push(Math.max(0.001, 12 - sum));
  }
  const irregularRun = run(irregular, 10);

  check(oneX.clock.elapsedTicks === targetTicks, `1x 120초 → 480틱 (실제 ${oneX.clock.elapsedTicks})`);
  check(fourX.clock.elapsedTicks === targetTicks, `4x 30초 → 480틱 (실제 ${fourX.clock.elapsedTicks})`);
  check(tenX.clock.elapsedTicks === targetTicks, `10x 12초 → 480틱 (실제 ${tenX.clock.elapsedTicks})`);
  check(irregularRun.clock.elapsedTicks === targetTicks, `불규칙 프레임 10x → 480틱 (실제 ${irregularRun.clock.elapsedTicks})`);
  const ref = canonical(oneX);
  check(canonical(fourX) === ref, "4x 결과 = 1x 결과 (상태 전체 동일)");
  check(canonical(tenX) === ref, "10x 결과 = 1x 결과 (상태 전체 동일)");
  check(canonical(irregularRun) === ref, "불규칙 프레임 결과 = 1x 결과 (데이터 누락 없음)");

  // 120분 경과 후 경제·생산 불변식
  const s = oneX;
  const expectedProduced = 40; // 480틱 ÷ 12틱 = 40 (조립기 기준, 파이프라인 충분)
  const exp = s.company.expenseBreakdown;
  check(s.production.unitsProduced === expectedProduced, `120분 생산량 = 40개 (실제 ${s.production.unitsProduced})`);
  check(s.production.unitsShipped > 0 && s.production.unitsShipped % PRODUCT.batchSize === 0, `출하량 > 0, 배치(5개) 단위 (실제 ${s.production.unitsShipped})`);
  check(Math.abs(s.company.totalRevenue - s.production.unitsShipped * PRODUCT.unitPrice) < 1e-6, "매출 = 출하량 × 단가");
  const breakdownSum = exp.material + exp.processing + exp.assembly + exp.utilities + exp.rent;
  check(Math.abs(s.company.totalExpenses - breakdownSum) < 1e-6, "총비용 = 세부 비용 합계");
  check(exp.utilities === 8_000 && exp.rent === 0, "120분: 관리·전기료 2시간분 ₩8,000, 임대료는 자정 전 ₩0");
  check(exp.material === ECONOMY.deliverySize * PRODUCT.materialCost * s.production.deliveriesReceived, "원자재비 = 입고 횟수 × 100개 × ₩4,500");
  check(Math.abs(s.company.cash - (INITIAL_CASH + s.company.totalRevenue - s.company.totalExpenses)) < 1e-6, "현금 = 초기자금 + 매출 - 비용");
  check(s.inventory.rawMaterial >= 0 && s.inventory.cutParts >= 0 && s.inventory.finishedGoods >= 0, "재고 음수 없음");
  check(s.inventory.finishedGoods < PRODUCT.batchSize, "완제품은 배치 미만으로 자동 출하됨");
  check(
    ECONOMY.rawInitial + s.production.deliveriesReceived * ECONOMY.deliverySize - s.machines[0].unitsDone === s.inventory.rawMaterial,
    "자재 수지: 초기 + 입고 - 절단기 생산 = 현재 자재",
  );
  check(
    ECONOMY.cutPartsInitial + s.machines[0].unitsDone - s.machines[1].unitsDone === s.inventory.cutParts,
    "반제품 수지: 초기 + 절단 - 조립 = 현재 반제품",
  );
  check(
    ECONOMY.finishedInitial + s.machines[1].unitsDone - s.production.unitsShipped === s.inventory.finishedGoods,
    "완제품 수지: 초기 + 조립 - 출하 = 현재 완제품",
  );
  check(s.machines[0].unitsDone === 60 && s.machines[1].unitsDone === 40, `기계별 누적 생산 (절단 ${s.machines[0].unitsDone} / 조립 ${s.machines[1].unitsDone})`);
  check(s.clock.tickOfDay === 8 * 240 + 480, "시계: 10:00 (08:00 + 120분)");
  check(isStateFinite(s), "120분 후 모든 수치 유한");
  check(s.eventLog.length <= 40 && s.eventLog[0].type === "shipment" && s.eventLog[0].amount === 75_000, "이벤트 로그: 최신 출하 ₩75,000 · 상한 40건");
  const fin = getFinanceSummary(s);
  check(fin.profit === s.company.totalRevenue - s.company.totalExpenses && fin.rows.reduce((a, r) => a + r.amount, 0) === s.company.totalExpenses, "재무 요약 합계 일치");
  check(getThroughputPerHour(s) > 0 && Number.isFinite(getThroughputPerHour(s)), "시간당 생산량 계산 유효");

  // 장기 3일 운영: 임대료·자정 롤오버·자동 입고 지속
  const long = advanceTicks(createInitialState(), 3 * 5760);
  check(long.clock.day === 4 && long.clock.tickOfDay === 8 * 240, "3일 경과 → 4일차 08:00");
  check(long.company.expenseBreakdown.rent === ECONOMY.rentPerDay * 3, `임대료 3일분 = ${formatWon(ECONOMY.rentPerDay * 3)} (실제 ${formatWon(long.company.expenseBreakdown.rent)})`);
  check(long.production.batchesShipped > 0 && long.production.unitsShipped === long.production.batchesShipped * 5, "3일간 배치 출하 지속");
  check(long.company.cash > 0 && long.company.cash > INITIAL_CASH, `3일 후 현금 흑자 (${formatWon(long.company.cash)})`);
  check(long.company.cash === long.company.totalRevenue - long.company.totalExpenses + INITIAL_CASH, "3일 후 현금 불변식");
  check(long.inventory.rawMaterial > 0 && long.inventory.finishedGoods < 5, "3일 후에도 자동 발주로 라인 정상 가동");
  check(advanceTicks(createInitialState(), 5760).clock.day === 2, "정확히 하루(5760틱) → 2일차");

  // 기계 정지(enabled=false) → 진행 멈춤, 재개 시 이어서 진행
  const off: FactoryEmpireState = {
    ...createInitialState(),
    machines: createInitialState().machines.map((m, i) => (i === 0 ? { ...m, enabled: false } : m)),
  };
  const offAfter = advanceTicks(off, 240);
  check(offAfter.machines[0].unitsDone === 0 && offAfter.machines[0].runtimeTicks === 0, "절단기 정지 시 생산·가동시간 0");
  check(offAfter.machines[1].unitsDone > 0 && offAfter.machines[1].unitsDone <= ECONOMY.cutPartsInitial, "정지된 절단기와 무관하게 조립기는 초기 반제품만 소비");
  setTimeout(() => undefined, 0);
  const offStatus = getMachineStatus(offAfter, offAfter.machines[0]);
  check(offStatus.status === "off" && offStatus.label === "정지", "정지 기계 상태 라벨 = 정지");
  const resumed: FactoryEmpireState = {
    ...offAfter,
    machines: offAfter.machines.map((m, i) => (i === 0 ? { ...m, enabled: true } : m)),
  };
  check(evaluateMachine(resumed, resumed.machines[0]).canRun === true, "재개 시 절단기 다시 가동 가능");
}

/* ────────────────────────── 3. 카메라 · AABB 충돌 수학 ────────────────────────── */
section("3. 카메라 및 AABB 충돌 수학");
{
  // 3-1. 원형 이동 + AABB 슬라이드
  const wall = aabb2(2, -5, 3, 5);
  const open = resolveCircleMovement({ x: 0, z: 0 }, 0.3, 1, 1, []);
  check(approx(open.x, 1) && approx(open.z, 1) && !open.hitX && !open.hitZ, "장애물 없으면 자유 이동");
  const hit = resolveCircleMovement({ x: 1, z: 0 }, 0.3, 2, 0, [wall]);
  check(approx(hit.x, 1.7) && hit.hitX && approx(hit.z, 0), "벽 충돌: x = 2 - 0.3 = 1.7에서 정지");
  const slide = resolveCircleMovement({ x: 1, z: 0 }, 0.3, 2, 1, [wall]);
  check(approx(slide.x, 1.7) && approx(slide.z, 1) && slide.hitX && !slide.hitZ, "대각선 충돌: X 막히고 Z는 미끄러짐");
  const bounded = resolveCircleMovement({ x: 1.8, z: 0 }, 0.3, 1, 0, [], aabb2(-2, -2, 2, 2));
  check(approx(bounded.x, 1.7) && bounded.hitX, "월드 경계 클램프 (maxX - r)");

  // 좁은 틈(0.4m)은 통과 불가, 넓은 틈(1.6m)은 통과
  const narrow = resolveCircleMovement({ x: 0, z: 0 }, 0.32, 0, 3, [aabb2(-2, 1, -0.2, 2), aabb2(0.2, 1, 2, 2)]);
  check(approx(narrow.z, 0.68) && narrow.hitZ, "폭 0.4m 틈: 지름 0.64m 원 통과 불가 (z = 0.68 정지)");
  const wide = resolveCircleMovement({ x: 0, z: 0 }, 0.32, 0, 3, [aabb2(-2, 1, -0.8, 2), aabb2(0.8, 1, 2, 2)]);
  check(approx(wide.z, 3) && !wide.hitZ, "폭 1.6m 틈: 통과 가능");

  // 3-2. Ray-AABB
  const bx = box3(-2, 0, -5, 2, 2, -3);
  const t1 = rayAABBIntersect({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, bx);
  check(t1 !== null && approx(t1, 3), "Ray-AABB 정면 교차 거리 = 3");
  const t2 = rayAABBIntersect({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, bx, 0.5);
  check(t2 !== null && approx(t2, 2.5), "Ray-AABB padding 0.5 → 거리 2.5");
  const t3 = rayAABBIntersect({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, bx);
  check(t3 === null, "Ray-AABB 빗나가면 null");
  const t4 = rayAABBIntersect({ x: 0, y: 1, z: -4 }, { x: 0, y: 0, z: -1 }, bx);
  check(t4 === 0, "Ray 시작점이 내부면 0");
  const t5 = rayAABBIntersect({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, bx);
  check(t5 === null, "뒤쪽 방향 박스는 null");

  // 3-3. 3인칭 붐 충돌 보정
  const pivot: Vec3 = { x: 0, y: 1.5, z: 0 };
  const dir: Vec3 = { x: 0, y: 0, z: 1 };
  check(approx(computeThirdPersonBoom(pivot, dir, 5, []), 5), "장애물 없으면 원하는 거리 유지");
  const obstacle = box3(-5, 0, 3, 5, 3, 4);
  const boom1 = computeThirdPersonBoom(pivot, dir, 5, [obstacle], 0.25, 1.0, 0.12);
  check(approx(boom1, 3 - 0.25 - 0.12), `장애물 앞에서 붐 단축 (${boom1})`);
  const nearObstacle = box3(-5, 0, 0.5, 5, 3, 1);
  check(approx(computeThirdPersonBoom(pivot, dir, 5, [nearObstacle], 0.25, 1.0, 0.12), 1.0), "최소 거리(minDist=1.0) 보장");
  const two = [box3(-5, 0, 4, 5, 3, 5), obstacle];
  check(approx(computeThirdPersonBoom(pivot, dir, 6, two, 0.25, 1.0, 0.12), 2.63), "여러 장애물 중 가장 가까운 것을 선택");

  // 3-4. 오빗 카메라 수학
  const target: Vec3 = { x: 1, y: 2, z: 3 };
  const pos = orbitCameraPosition(target, 0.6, 0.5, 10);
  const dist = Math.hypot(pos.x - target.x, pos.y - target.y, pos.z - target.z);
  check(approx(dist, 10, 1e-9), "오빗 카메라 거리 = dist");
  check(approx(pos.y, 2 + Math.sin(0.5) * 10, 1e-9), "피치 > 0 → 카메라가 target 위에 위치");
  const horiz = Math.hypot(pos.x - target.x, pos.z - target.z);
  const yawBack = Math.atan2(-(pos.x - target.x), pos.z - target.z);
  check(approx(horiz, Math.cos(0.5) * 10, 1e-9) && approx(yawBack, 0.6, 1e-9), "수평 오프셋 = cos(pitch)·dist, 방위각 = yaw");
  const fp = firstPersonLookDir(0, 0);
  check(approx(fp.x, 0, 1e-9) && approx(fp.z, -1, 1e-9), "1인칭 yaw=0 → 북(-Z) 응시");
  const fpUp = firstPersonLookDir(0, Math.PI / 2);
  check(approx(fpUp.y, 1, 1e-9), "1인칭 pitch +90° → 위쪽 응시");
  const fwd = yawForward(Math.PI / 2);
  check(approx(fwd.x, 1, 1e-9) && approx(fwd.z, 0, 1e-9), "yawForward(+90°) = 동(+X)");
  check(approx(wrapAngle(Math.PI * 3), Math.PI, 1e-9) && approx(wrapAngle(-Math.PI * 3), Math.PI, 1e-9), "wrapAngle 정규화 (-π, π]");
  check(approx(lerpAngle(3.0, -3.0, 0.5), wrapAngle(3.0 + wrapAngle(-6.0) * 0.5), 1e-9), "lerpAngle 최단 경로 보간");
  const lim = { minPitch: 0.1, maxPitch: 1.4, minDist: 14, maxDist: 85, bounds: { minX: -14, maxX: 14, minZ: -6, maxZ: 18 } };
  const clamped = clampOrbit({ yaw: 7, pitch: 3, dist: 200, target: { x: 99, z: -99 } }, lim);
  check(clamped.pitch === 1.4 && clamped.dist === 85 && clamped.target.x === 14 && clamped.target.z === -6 && clamped.yaw <= Math.PI, "clampOrbit: 피치·거리·타깃·야우 범위 제한");

  // 3-5. 공장 충돌체 · 셔터 개폐
  const closed = createInitialState();
  const openSh = { ...closed, facilities: { shutterOpen: true } };
  check(getPlayerColliders(closed).length === getPlayerColliders(openSh).length + 1, "셔터 닫힘 시 충돌체 1개 추가");
  const throughClosed = resolveCircleMovement({ x: 5.5, z: 7.0 }, PLAYER_RADIUS, 0, 3, getPlayerColliders(closed), WORLD_BOUNDS);
  check(approx(throughClosed.z, 7.85 - PLAYER_RADIUS, 1e-6) && throughClosed.hitZ, "셔터 닫힘: 남벽 통과 불가");
  const throughOpen = resolveCircleMovement({ x: 4.3, z: 7.0 }, PLAYER_RADIUS, 0, 3, getPlayerColliders(openSh), WORLD_BOUNDS);
  check(approx(throughOpen.z, 10, 1e-6) && !throughOpen.hitZ, "셔터 열림: 열린 구간으로 야드 진출 가능");
  check(SHUTTER_COLLIDER.minX === 3.5 && SHUTTER_COLLIDER.maxX === 8.5, "셔터 충돌체 폭 5.0m (x 3.5~8.5)");
  check(isWalkablePoint(closed, PLAYER_START.x, PLAYER_START.z), "플레이어 시작 지점은 충돌체 밖 (보행 가능)");
  check(!isWalkablePoint(closed, -3.7, -4.3), "절단기 내부는 보행 불가");
  check(isInsideBuilding(PLAYER_START.x, PLAYER_START.z) && !isInsideBuilding(0, 14), "건물 내부 판정");
  const gateOut = resolveCircleMovement({ x: 0.6, z: 16.5 }, PLAYER_RADIUS, 0, 3, getPlayerColliders(closed), WORLD_BOUNDS);
  check(approx(gateOut.z, 19.5, 1e-6) && !gateOut.hitZ, "남측 정문 게이트(x -1.6~3.0)로 도로 출입 가능");
  const fenceBlock = resolveCircleMovement({ x: 11.0, z: 16.5 }, PLAYER_RADIUS, 0, 3, getPlayerColliders(closed), WORLD_BOUNDS);
  check(approx(fenceBlock.z, 17.85 - PLAYER_RADIUS, 1e-6) && fenceBlock.hitZ, "정문 외 담장은 통과 불가");
  check(getCameraBoxes(closed).length === getCameraBoxes(openSh).length + 1, "카메라 박스: 셔터 닫힘 시 1개 추가");
  check(getCameraBoxes(closed).length >= 15, "카메라 붐 충돌 박스 구성");
  // 시작 지점에서 기계로 걸어갈 수 있는지 (경로 상 장애물 확인: (-1,0.9) → (0.9,0.5))
  let walk = { x: PLAYER_START.x, z: PLAYER_START.z };
  for (let i = 0; i < 45; i++) {
    const r = resolveCircleMovement(walk, PLAYER_RADIUS, (0.9 - walk.x) * 0.1, (0.5 - walk.z) * 0.1, getPlayerColliders(closed), WORLD_BOUNDS);
    walk = { x: r.x, z: r.z };
  }
  check(Math.hypot(walk.x - 0.9, walk.z - 0.5) < 0.05, "시작 지점 → 조립기 앞까지 장애물 없이 이동 가능");
}

/* ────────────────────────── 4. 낮/노을/밤 조명 모델 ────────────────────────── */
section("4. 낮 / 노을 / 밤 조명 (게임 시간 연동)");
{
  const morning = getDaylight(8 * 60);
  const noon = getDaylight(12 * 60);
  const sunset = getDaylight(18 * 60 + 15);
  const evening = getDaylight(19 * 60 + 30);
  const night = getDaylight(0);
  check(morning.phase === "day" && morning.dayFactor > 0.9, "08:00 = 주간 (dayFactor > 0.9)");
  check(noon.phase === "day" && noon.sunDir.y > morning.sunDir.y, "12:00 = 한낮, 태양 고도가 아침보다 높음");
  check(sunset.goldenFactor > 0.7 && (sunset.phase === "sunset" || sunset.phase === "dusk"), `18:15 = 노을 (golden=${sunset.goldenFactor.toFixed(2)})`);
  check(evening.dayFactor < 0.35 && evening.streetLightOn === true, "19:30 = 가로등 점등");
  check(night.phase === "night" && night.dayFactor < 0.01 && night.starOpacity > 0.95, "00:00 = 야간 (별 가시)");
  check(night.interiorLightFactor > morning.interiorLightFactor && night.sunIntensity < morning.sunIntensity, "밤: 실내등 강화 · 태양광 약화");
  check(morning.sunDir.x > 0 && sunset.sunDir.x < 0, "태양 방향: 아침 동쪽(+X) → 저녁 서쪽(-X)");
  let allFinite = true;
  for (let m = 0; m < 1440; m += 15) {
    const d = getDaylight(m);
    if (![d.sunElevationDeg, d.dayFactor, d.goldenFactor, d.sunIntensity, d.hemiIntensity, d.interiorLightFactor, d.starOpacity].every(Number.isFinite)) {
      allFinite = false;
    }
    if (d.dayFactor < 0 || d.dayFactor > 1 || d.goldenFactor < 0 || d.goldenFactor > 1) allFinite = false;
  }
  check(allFinite, "하루 96개 표본: 모든 조명 수치 유한 · 0~1 범위");
}

/* ────────────────────────── 5. 저장 / 불러오기 / JSON 왕복 ────────────────────────── */
section("5. 저장 · 불러오기 · 슬롯 · JSON 내보내기 왕복");
{
  let clockNow = 1_700_000_000_000;
  const storage = new MemoryStorageAdapter();
  const mgr = new SaveManager(storage, () => (clockNow += 1000));
  const fresh = createInitialState();
  const played = advanceTicks(fresh, 613); // 약 153분 경과 (carry 포함)

  // 슬롯 저장 → 목록 → 불러오기
  const file = mgr.saveToSlot(1, played);
  check(file.format === SAVE_FORMAT && file.version === 1 && file.savedAt > 0, "슬롯 1 저장 파일 메타");
  const slots = mgr.listSlots();
  check(slots.length === 3 && slots[0].exists && !slots[1].exists && !slots[2].exists, "슬롯 목록: 1번만 존재");
  check(slots[0].summary?.day === played.clock.day && slots[0].summary?.cash === played.company.cash && slots[0].summary?.elapsedTicks === 613, "슬롯 요약 정보 일치");
  const loaded1 = mgr.loadFromSlot(1)!;
  check(loaded1 !== null && JSON.stringify(loaded1) === JSON.stringify(played), "슬롯 1 불러오기 = 저장 시점과 완전 동일");
  check(mgr.loadFromSlot(2) === null, "빈 슬롯 불러오기 = null");

  // 슬롯 독립성 · 삭제
  const played2 = advanceTicks(played, 240);
  mgr.saveToSlot(2, played2);
  check(mgr.loadFromSlot(1)!.clock.elapsedTicks === 613 && mgr.loadFromSlot(2)!.clock.elapsedTicks === 853, "슬롯 1·2 독립 저장");
  mgr.deleteSlot(1);
  check(!mgr.listSlots()[0].exists && mgr.loadFromSlot(1) === null && mgr.listSlots()[1].exists, "슬롯 1 삭제 후 2번 유지");
  let slotErr = false;
  try {
    mgr.saveToSlot(4, played);
  } catch {
    slotErr = true;
  }
  check(slotErr, "슬롯 번호 1~3 외에는 거부");

  // 자동 저장
  mgr.saveAutosave(played2);
  const auto = mgr.loadAutosave();
  check(auto !== null && JSON.stringify(auto) === JSON.stringify(played2), "자동 저장 → 불러오기 왕복 동일");
  check(mgr.hasAutosave() && storage.getItem(AUTOSAVE_KEY) !== null, "자동 저장 키 존재");
  mgr.clearAutosave();
  check(!mgr.hasAutosave() && mgr.loadAutosave() === null, "자동 저장 비우기");

  // JSON 내보내기 → 불러오기 왕복
  const exported = mgr.exportJSON(played2);
  const parsed = JSON.parse(exported);
  check(parsed.format === SAVE_FORMAT && parsed.version === 1 && typeof parsed.savedAt === "number" && parsed.state.schema === "factory-empire-state", "JSON 내보내기 구조 (format/version/savedAt/state)");
  const imported = mgr.importJSON(exported);
  check(JSON.stringify(imported) === JSON.stringify(played2), "JSON 내보내기 → 불러오기 왕복 동일");
  const formatted = JSON.stringify(imported, null, 2);
  check(formatted.includes('"schema": "factory-empire-state"') && !exported.includes("undefined"), "내보내기 JSON은 정상 포맷");

  // 왕복 후 이어서 진행해도 원본과 동일 (결정성 유지)
  const contA = advanceTicks(played2, 333);
  const contB = advanceTicks(imported, 333);
  check(JSON.stringify(contA) === JSON.stringify(contB), "불러온 상태에서 이어서 진행해도 원본과 동일");

  // 손상 · 변조 데이터 거부
  const badInputs: [string, string][] = [
    ["깨진 JSON", "{not json"],
    ["다른 형식", JSON.stringify({ format: "other", version: 1, savedAt: 1, state: {} })],
    ["루트 배열", "[]"],
  ];
  for (const [name, text] of badInputs) {
    let threw = false;
    try {
      mgr.importJSON(text);
    } catch (e) {
      threw = e instanceof Error && e.message.length > 5;
    }
    check(threw, `잘못된 입력 거부: ${name}`);
  }
  // 상태 변조: NaN/음수 재고/잘못된 배속/상위 버전
  const tamper = (mut: (o: Record<string, any>) => void, name: string) => {
    const obj = JSON.parse(exported);
    mut(obj.state);
    let threw = false;
    try {
      validateStateObject(obj.state);
    } catch {
      threw = true;
    }
    check(threw, `변조 데이터 거부: ${name}`);
  };
  tamper((o) => (o.company.cash = "돈"), "cash 문자열");
  tamper((o) => (o.inventory.rawMaterial = -5), "재고 음수");
  tamper((o) => (o.clock.speed = 7), "허용되지 않은 배속");
  tamper((o) => (o.clock.tickOfDay = 99999), "하루 범위 밖 시각");
  tamper((o) => (o.machines[0].progressTicks = 999), "사이클 범위 밖 진행");
  tamper((o) => (o.version = 99), "상위 스키마 버전");
  tamper((o) => (o.settings.cameraMode = "orbit"), "알 수 없는 카메라 모드");
  tamper((o) => (o.eventLog = "log"), "eventLog 형식");
  // 설정값 클램프
  const clampedObj = JSON.parse(exported);
  clampedObj.state.settings.fov = 500;
  clampedObj.state.settings.lookSensitivity = -3;
  const fixed = validateStateObject(clampedObj.state);
  check(fixed.settings.fov === 75 && fixed.settings.lookSensitivity === 0.5, "불러오기 시 설정값 범위 보정 (fov 45~75, 감도 0.5~2)");
  check(mgr.listSlots().length === 3 && storage.size() > 0, "저장소 어댑터 사용 확인");
}

/* ────────────────────────── 결과 ────────────────────────── */
console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
console.log(`시뮬레이션 코어 테스트 결과: ${passed} 통과 / ${failed} 실패`);
if (failed > 0) {
  console.log("실패 항목:");
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("모든 테스트 통과 ✓");
process.exit(0);
