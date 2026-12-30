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
  DEMOLISH_REFUND_RATE,
  EXPANSIONS,
  findInitialPlacement,
  getBuildingBounds,
  getFacilityDef,
  getGraphicsProfile,
  getLotBounds,
  getMachineStage,
  getWorldBounds,
  GRAPHICS_PROFILES,
  PLACEABLES,
  placeStructure,
  purchaseExpansion,
  demolishStructure,
  validatePlacement,
  getAllFacilityDefs,
  // Phase 5
  MACHINE_ECONOMY,
  repairMachine,
  upgradeMachine,
  buyRawMaterial,
  setAutoOrder,
  getEffectivePowerKw,
  getDefectRate,
  getBaseDefectRate,
  getFailureChance,
  getRepairCost,
  getUpgradeCost,
  getCycleTicksForLevel,
  getMaintenancePerDay,
  getMachineBasePowerKw,
  getUtilization,
  getObservedDefectRate,
  getAverageDesignDefectRate,
  getCurrentPowerKw,
  getDailyMaintenanceCost,
  getBrokenMachines,
  type FactoryEmpireState,
  type PlaceableKind,
  type Vec3,
} from "../src/lib/sim/index";
import { toggleMachine } from "../src/lib/sim/actions";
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
  check(ROADMAP.length === 14 && ROADMAP.filter((p) => p.status === "done").length === 5, "14단계 로드맵 · 1~5단계 완료 표기 (Phase 5 완료)");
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
  const breakdownSum = exp.material + exp.processing + exp.assembly + exp.utilities + exp.rent + exp.power + exp.maintenance;
  check(Math.abs(s.company.totalExpenses - breakdownSum) < 1e-6, "총비용 = 세부 비용 합계 (Phase 5 전력·유지보수 포함)");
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


/* ────────────────────────── 6. Phase 4 — 건설·배치·부지 확장 ────────────────────────── */
section("6. Phase 4 — 건설·배치·부지 확장·마이그레이션·프리셋");
{
  // 6-1. 설치 항목·부지 확장 카탈로그 단가 (브리프 고정값)
  check(PLACEABLES.cutter.price === 4_500_000, "절단기 추가 단가 ₩4,500,000");
  check(PLACEABLES.press.price === 3_800_000, "프레스 단가 ₩3,800,000");
  check(PLACEABLES.cnc.price === 6_500_000, "CNC 가공기 단가 ₩6,500,000");
  check(PLACEABLES.assembler.price === 5_200_000, "조립기 추가 단가 ₩5,200,000");
  check(PLACEABLES.packager.price === 2_800_000, "포장기 단가 ₩2,800,000");
  check(PLACEABLES.rack.price === 1_200_000, "원자재 보관 랙 단가 ₩1,200,000");
  check(PLACEABLES.workbench.price === 600_000, "작업대 단가 ₩600,000");
  check(PLACEABLES.vending.price === 800_000, "휴게 자판기 단가 ₩800,000");
  check(EXPANSIONS.east.cost === 12_000_000 && EXPANSIONS.east.before === 24 && EXPANSIONS.east.after === 32, "동쪽 확장 ₩12,000,000 · 가로 24m→32m");
  check(EXPANSIONS.north.cost === 15_000_000 && EXPANSIONS.north.before === 16 && EXPANSIONS.north.after === 22, "북쪽 확장 ₩15,000,000 · 세로 16m→22m");
  check(DEMOLISH_REFUND_RATE === 0.5, "철거 환급률 50%");
  check(getMachineStage("cutter") === "cut" && getMachineStage("press") === "cut" && getMachineStage("cnc") === "cut", "절단·프레스·CNC = 1공정(cut)");
  check(getMachineStage("assembler") === "assemble" && getMachineStage("packager") === "assemble", "조립·포장 = 2공정(assemble)");

  // 6-2. 배치 유효성 — 경계·기존 장애물·안전 통로·회전
  const s0 = createInitialState();
  check(s0.built.length === 0 && s0.expansion.east === false && s0.expansion.north === false && s0.company.expenseBreakdown.capital === 0, "초기 상태: 설치물 0 · 미확장 · 투자비 0");
  const good = validatePlacement(s0, "cutter", 6.0, -1.0, 0);
  check(good.ok && good.w === 3.0 && good.d === 2.0, "동측 빈 바닥 (6,-1) 절단기 배치 가능 · 점유 3.0×2.0");
  const onCutter = validatePlacement(s0, "press", -3.7, -4.3, 0);
  check(!onCutter.ok && !!onCutter.reason, `기존 절단기와 겹치면 불가 (${onCutter.reason})`);
  const outside = validatePlacement(s0, "cutter", 11.0, -1.0, 0);
  check(!outside.ok && (outside.reason ?? "").includes("범위"), "공장 바닥 범위 밖이면 불가");
  const onWalk = validatePlacement(s0, "workbench", -1.0, 2.35, 0);
  check(!onWalk.ok && (onWalk.reason ?? "").includes("통로"), "안전 보행 통로에는 배치 불가");
  const rot0 = validatePlacement(s0, "cutter", 6.0, -1.0, 0);
  const rot1 = validatePlacement(s0, "cutter", 6.0, -1.0, 1);
  check(rot1.ok && rot1.w === rot0.d && rot1.d === rot0.w, "90° 회전 시 점유 가로·세로가 바뀜 (3.0×2.0 → 2.0×3.0)");
  const rot3 = validatePlacement(s0, "cutter", 6.0, -1.0, 3);
  check(rot3.ok && rot3.w === 2.0 && rot3.d === 3.0, "270° 회전도 동일하게 치환");
  for (const k of Object.keys(PLACEABLES) as PlaceableKind[]) {
    const spot = findInitialPlacement(s0, k, 0);
    check(!!spot && validatePlacement(s0, k, spot!.x, spot!.z, 0).ok, `고스트 초기 위치 자동 탐색: ${k}`);
  }

  // 6-3. 설치 — 자금 차감·충돌체 등록·기계 상태 연결·상세 패널
  const placed = placeStructure(s0, "cutter", 6.0, -1.0, 0);
  check(placed.ok && placed.state !== s0, "절단기 추가 설치 성공");
  const s1 = placed.state;
  check(s1.company.cash === INITIAL_CASH - 4_500_000, `설치 시 자금 차감 (${formatWon(s1.company.cash)})`);
  check(s1.company.expenseBreakdown.capital === 4_500_000 && s1.company.totalExpenses === 4_500_000, "투자비(자본지출)로 기록");
  check(s1.built.length === 1 && s1.built[0].kind === "cutter" && s1.built[0].rot === 0 && s1.built[0].purchasePrice === 4_500_000, "built 배열에 설치물 등록");
  check(s1.machines.length === 3, "기계 상태 1대 추가 (총 3대)");
  const nm = s1.machines.find((m) => m.id === s1.built[0].machineId)!;
  check(!!nm && nm.kind === "cutter" && nm.cycleTicks === 8 && nm.facilityId === s1.built[0].id && nm.name === "CNC 절단기 #2", `추가 절단기 상태 연결 (${nm?.name})`);
  check(getPlayerColliders(s1).length === getPlayerColliders(s0).length + 1, "충돌체 자동 등록 (+1)");
  check(!isWalkablePoint(s1, 6.0, -1.0, 0.05) && isWalkablePoint(s0, 6.0, -1.0, 0.05), "새 절단기 내부는 보행 불가, 설치 전에는 보행 가능");
  check(getCameraBoxes(s1).length === getCameraBoxes(s0).length + 1, "3인칭 카메라 붐 충돌 박스에도 추가");
  const def1 = getFacilityDef(s1, s1.built[0].id);
  const detail1 = getFacilityDetail(s1, s1.built[0].id);
  check(!!def1 && def1.name === "CNC 절단기 #2" && def1.position.x === 6.0 && def1.position.z === -1.0, "설치물 동적 FacilityDef (이름·위치)");
  check(!!detail1 && detail1.action?.id === "toggle-machine" && detail1.action.targetId === nm.id, "상세 패널: 가동/중지 액션 연결");
  check(!!detail1 && detail1.demolish?.id === "demolish" && detail1.demolish.refund === 2_250_000, "상세 패널: 철거 50% 환급 ₩2,250,000");
  check(getAllFacilityDefs(s1).length === FACILITIES.length + 1, "선택 가능 시설 목록에 설치물 포함");
  const overlapBuilt = validatePlacement(s1, "press", 6.0, -1.0, 0);
  check(!overlapBuilt.ok && (overlapBuilt.reason ?? "").includes("이미 설치"), "이미 설치한 시설과 겹치면 불가");
  check(placeStructure(s1, "press", 6.0, -1.0, 0).ok === false, "겹치는 위치 설치 시도는 거부");

  // 가동/중지 토글 + 실제 생산
  const toggled = toggleMachine(s1, nm.id);
  check(toggled.machines.find((m) => m.id === nm.id)!.enabled === false, "추가 기계 가동 중지 토글");
  check(getMachineStatus(toggled, toggled.machines.find((m) => m.id === nm.id)!).status === "off", "중지된 추가 기계 상태 = 정지");
  const ran = advanceTicks(s1, 80);
  const ranNew = ran.machines.find((m) => m.id === nm.id)!;
  const totalCut = ran.machines.filter((m) => getMachineStage(m.kind) === "cut").reduce((n, m) => n + m.unitsDone, 0);
  check(ranNew.unitsDone === 10, `추가 절단기도 실제 생산 (80틱 = 10개, 실제 ${ranNew.unitsDone})`);
  check(ran.inventory.rawMaterial === ECONOMY.rawInitial + ran.production.deliveriesReceived * ECONOMY.deliverySize - totalCut, "자재 수지: 초기 + 입고 − 모든 절단계 생산 = 현재 자재");
  const totalAsm = ran.machines.filter((m) => getMachineStage(m.kind) === "assemble").reduce((n, m) => n + m.unitsDone, 0);
  check(ran.inventory.cutParts === ECONOMY.cutPartsInitial + totalCut - totalAsm, "반제품 수지: 초기 + 절단계 − 조립계 = 현재 반제품");
  check(Math.abs(ran.company.cash - (INITIAL_CASH + ran.company.totalRevenue - ran.company.totalExpenses)) < 1e-6, "설치 후에도 현금 불변식 (초기 + 매출 − 비용)");

  // 자금 부족·잘못된 위치 거부
  const poor: FactoryEmpireState = { ...s0, company: { ...s0.company, cash: 1000 } };
  const poorRes = placeStructure(poor, "cutter", 6.0, -1.0, 0);
  check(!poorRes.ok && (poorRes.reason ?? "").includes("자금"), "자금 부족 시 설치 거부");
  const badRes = placeStructure(s0, "cutter", -3.7, -4.3, 0);
  check(!badRes.ok && badRes.state === s0, "충돌 위치 설치 거부 시 상태 불변");

  // 6-4. 철거 — 50% 환급·충돌체/기계 제거
  const demo = demolishStructure(s1, s1.built[0].id);
  check(demo.ok && demo.state.built.length === 0 && demo.state.machines.length === 2, "철거: 설치물·기계 상태 제거");
  check(demo.state.company.cash === INITIAL_CASH - 4_500_000 + 2_250_000, `철거 환급 50% 반영 (${formatWon(demo.state.company.cash)})`);
  check(demo.state.company.expenseBreakdown.capital === 2_250_000 && demo.state.company.totalExpenses === 2_250_000, "환급만큼 투자비·총비용 차감");
  check(getPlayerColliders(demo.state).length === getPlayerColliders(s0).length, "철거 후 충돌체 원복");
  check(Math.abs(demo.state.company.cash - (INITIAL_CASH + demo.state.company.totalRevenue - demo.state.company.totalExpenses)) < 1e-6, "철거 후 현금 불변식 유지");
  check(demolishStructure(s1, "machine-cutter-1").ok === false, "기본 지급 기계는 철거 불가");
  check(demolishStructure(s1, "built-999").ok === false, "없는 설치물 철거 거부");

  // 시설(비기계) 설치 — 자판기
  const vend = placeStructure(s0, "vending", 10.5, 0.5, 1);
  check(vend.ok && vend.state.machines.length === 2 && vend.state.built.length === 1, "휴게 자판기 설치는 기계 상태를 추가하지 않음");
  const vdetail = getFacilityDetail(vend.state, vend.state.built[0].id);
  check(!!vdetail && vdetail.action === undefined && !!vdetail.demolish && vdetail.demolish.refund === 400_000, "자판기 상세: 가동 토글 없음 · 철거 환급 ₩400,000");

  // 6-5. 부지 확장 — 동쪽(가로 24→32) · 북쪽(세로 16→22)
  const b0 = getBuildingBounds(s0.expansion);
  check(b0.width === 24 && b0.depth === 16 && b0.area === 384, "기본 건물 24×16m (384㎡)");
  const noEastOnBase = validatePlacement(s0, "cutter", 16.0, -10.0, 0);
  check(!noEastOnBase.ok, "확장 전에는 동쪽·북쪽 외곽에 배치 불가");
  const east = purchaseExpansion(s0, "east");
  check(east.ok, "동쪽 구역 확장 구매 성공");
  const sE = east.state;
  check(sE.expansion.east && !sE.expansion.north && sE.company.cash === INITIAL_CASH - 12_000_000, "동쪽 확장: 자금 ₩12,000,000 차감");
  const bE = getBuildingBounds(sE.expansion);
  check(bE.width === 32 && bE.depth === 16 && bE.area === 512 && bE.maxX === 20 && bE.minX === -12, "동쪽 확장: 가로 32m · maxX 20 · 512㎡");
  check(getLotBounds(sE.expansion).maxX === 22.2 && getWorldBounds(sE.expansion).maxX === 22.2, "동쪽 확장: 부지 경계도 +8m 확장");
  check(!isWalkablePoint(sE, 20.0, 0, 0.32) && isWalkablePoint(sE, 15.0, 0, 0.32), "동쪽 확장: 새 외벽(x≈20) 막힘 · 증축 구역(x=15) 보행 가능");
  check(!isWalkablePoint(s0, 15.0, 0, 0.32), "확장 전에는 x=15(부지 밖) 보행 불가");
  const eastBox = getCameraBoxes(sE).find((b) => b.minX >= 19.8 && b.maxX <= 20.2)!;
  check(!!eastBox && eastBox.minX === 19.85, "동쪽 확장: 카메라 붐 충돌 박스도 새 동벽으로 이동");
  check(purchaseExpansion(sE, "east").ok === false, "이미 확장한 동쪽은 재구매 불가");
  const north = purchaseExpansion(sE, "north");
  check(north.ok, "북쪽 구역 확장 구매 성공");
  const sN = north.state;
  check(sN.expansion.east && sN.expansion.north && sN.company.cash === INITIAL_CASH - 12_000_000 - 15_000_000, "북쪽 확장: 자금 ₩15,000,000 차감");
  const bN = getBuildingBounds(sN.expansion);
  check(bN.width === 32 && bN.depth === 22 && bN.area === 704 && bN.minZ === -14, "동+북 확장: 32×22m · minZ −14 · 704㎡");
  check(getLotBounds(sN.expansion).minZ === -15.6, "북쪽 확장: 부지 경계 −6m 확장");
  check(!isWalkablePoint(sN, 0, -14.0, 0.32) && isWalkablePoint(sN, 0, -11.0, 0.32), "북쪽 확장: 새 북벽(z=−14) 막힘 · 증축 구역 보행 가능");
  const inNorth = validatePlacement(sN, "cnc", 16.5, -10.0, 0);
  check(inNorth.ok, "증축 구역(동+북)에 CNC 가공기 배치 가능");
  const placedExpanded = placeStructure(sN, "cnc", 16.5, -10.0, 0);
  check(placedExpanded.ok && placedExpanded.state.machines.some((m) => m.kind === "cnc" && m.cycleTicks === 6), "증축 구역에 CNC 가공기 설치 (사이클 6틱)");
  const poorExp = purchaseExpansion({ ...s0, company: { ...s0.company, cash: 1_000_000 } }, "east");
  check(!poorExp.ok && (poorExp.reason ?? "").includes("자금"), "자금 부족 시 부지 확장 거부");

  // 6-6. 저장·불러오기 왕복 (확장·설치물 유지)
  const store2 = new MemoryStorageAdapter();
  const mgr2 = new SaveManager(store2, () => 1_800_000_000_000);
  const savedState = placedExpanded.state;
  mgr2.saveToSlot(1, savedState);
  const loadedState = mgr2.loadFromSlot(1)!;
  check(!!loadedState && JSON.stringify(loadedState) === JSON.stringify(savedState), "확장·설치물 포함 저장 → 불러오기 완전 동일");
  check(loadedState.expansion.east && loadedState.expansion.north && loadedState.built.length === 1 && loadedState.built[0].kind === "cnc", "불러온 뒤에도 확장·설치물 유지");
  const auto2 = mgr2.saveAutosave(savedState);
  check(!!auto2 && JSON.stringify(mgr2.loadAutosave()) === JSON.stringify(savedState), "자동 저장 왕복에도 확장·설치물 유지");
  const importedExp = mgr2.importJSON(mgr2.exportJSON(savedState));
  check(JSON.stringify(importedExp) === JSON.stringify(savedState), "JSON 내보내기/불러오기 확장·설치물 유지");

  // 6-7. v0.3.0 세이브 마이그레이션 (확장 필드 기본값)
  const legacy = JSON.parse(JSON.stringify(s0)) as Record<string, any>;
  delete legacy.built;
  delete legacy.expansion;
  delete legacy.settings.graphics;
  delete legacy.company.expenseBreakdown.capital;
  legacy.clock.elapsedTicks = 123;
  legacy.company.cash = 49_000_000;
  let legacyOk = false;
  let migrated: FactoryEmpireState | null = null;
  try {
    migrated = validateStateObject(legacy);
    legacyOk = true;
  } catch (e) {
    legacyOk = false;
  }
  check(legacyOk && !!migrated, "v0.3.0 세이브(확장 필드 없음) 정상 마이그레이션");
  check(!!migrated && migrated.expansion.east === false && migrated.expansion.north === false && migrated.built.length === 0, "마이그레이션: expansion 미확장 · built 빈 배열");
  check(!!migrated && migrated.settings.graphics === "balanced" && migrated.company.expenseBreakdown.capital === 0, "마이그레이션: graphics=balanced · capital=0");
  check(!!migrated && migrated.company.cash === 49_000_000 && migrated.clock.elapsedTicks === 123 && migrated.machines.length === 2, "마이그레이션: 기존 데이터(자금·틱·기계) 보존");
  const legacyFile = JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy });
  const importedLegacy = mgr2.importJSON(legacyFile);
  check(importedLegacy.expansion.east === false && importedLegacy.built.length === 0 && importedLegacy.settings.graphics === "balanced", "v0.3.0 JSON 파일 불러오기도 마이그레이션");
  const migratedRun = advanceTicks(migrated!, 40);
  check(migratedRun.clock.elapsedTicks === 163 && isStateFinite(migratedRun), "마이그레이션된 세이브에서 진행 정상");

  // 변조 거부 — Phase 4 필드
  const tamperP4 = (mut: (o: Record<string, any>) => void, name: string) => {
    const obj = JSON.parse(JSON.stringify(savedState));
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 4 변조 거부: ${name}`);
  };
  tamperP4((o) => (o.expansion.east = "yes"), "expansion 문자열");
  tamperP4((o) => (o.built = "none"), "built 배열 아님");
  tamperP4((o) => (o.built[0].kind = "rocket"), "알 수 없는 설치 항목");
  tamperP4((o) => (o.built[0].rot = 7), "회전 범위 밖");
  tamperP4((o) => (o.built[0].x = "far"), "설치물 좌표 문자열");
  tamperP4((o) => (o.settings.graphics = "ultra"), "알 수 없는 그래픽 프리셋");
  tamperP4((o) => (o.machines.push({ ...o.machines[0], id: "m-x", kind: "teleporter" })), "알 수 없는 신규 기계 종류");

  // 6-8. 그래픽 프리셋 (모바일 GPU·발열·배터리)
  const ps = getGraphicsProfile("saver");
  const pb = getGraphicsProfile("balanced");
  const pq = getGraphicsProfile("quality");
  check(ps.pixelRatioCap === 1.0 && ps.shadows === false && ps.maxFps === 30, "절전 프리셋: 해상도 1.0x · 그림자 끔 · 30fps");
  check(pb.pixelRatioCap === 1.5 && pb.shadows === true && pb.shadowMapSize === 1024 && pb.maxFps === 60, "균형 프리셋: 해상도 1.5x · 그림자 1024 · 60fps");
  check(pq.pixelRatioCap === 2.0 && pq.shadows === true && pq.shadowMapSize === 2048 && pq.maxFps === 60, "고품질 프리셋: 해상도 2.0x · 그림자 2048 · 60fps");
  check(getGraphicsProfile(undefined).preset === "balanced" && GRAPHICS_PROFILES.balanced.preset === "balanced", "그래픽 프리셋 기본값 = 균형");
  check(s0.settings.graphics === "balanced", "새 게임 기본 그래픽 프리셋 = balanced (Math.min(dpr, 1.5) 상한)");

  // 6-9. 모바일 저장소 실패(용량 초과) 안전 처리
  const tiny = new MemoryStorageAdapter(100);
  const mgrTiny = new SaveManager(tiny, () => 1_800_000_000_001);
  let threwTiny = false;
  let tinyFile: unknown = null;
  try {
    tinyFile = mgrTiny.saveAutosave(s0);
  } catch {
    threwTiny = true;
  }
  check(!threwTiny && tinyFile === null, "자동 저장 용량 초과 시 예외 없이 null 반환");
  check(mgrTiny.getStatus().lastError !== null && mgrTiny.getStatus().failCount === 1, "저장 실패 상태(lastError·failCount) 기록");
  const normalStore = new MemoryStorageAdapter();
  const mgrOk = new SaveManager(normalStore, () => 1_800_000_000_002);
  const okFile = mgrOk.saveAutosave(s0);
  check(!!okFile && mgrOk.getStatus().lastError === null && mgrOk.getStatus().lastSavedAt === 1_800_000_000_002, "정상 저장소에서는 성공 상태 기록");
  let slotFailThrew = false;
  try {
    mgrTiny.saveToSlot(1, s0);
  } catch (e) {
    slotFailThrew = e instanceof Error && e.message.length > 3;
  }
  check(slotFailThrew, "수동 슬롯 저장 실패는 한국어 오류 메시지로 전달");
}

/* ────────────────────────── 7. Phase 5 — 설비 내구도·고장·정비·업그레이드·품질·발주 ────────────────────────── */
section("7. Phase 5 — 생산라인·재고·기계 업그레이드/고장/정비");
{
  const s0 = createInitialState();
  const baseM = s0.machines[0];

  // 7-1. 초기 기본값
  check(
    s0.machines.every((m) => m.durability === 100 && m.broken === false && m.level === 1 && m.powerKw > 0 && m.baseCycleTicks === m.cycleTicks),
    "기본 기계 2대: 내구도 100 · 고장 false · Lv 1 · 전력·기준 사이클 설정",
  );
  check(
    s0.inventory.autoOrder === true && s0.production.defects === 0 && s0.production.inspected === 0 && s0.production.powerKwh === 0 && s0.production.manualOrders === 0,
    "초기 재고: 자동 발주 ON · 불량/검사/전력/수동발주 누적 0",
  );
  check(s0.company.expenseBreakdown.power === 0 && s0.company.expenseBreakdown.maintenance === 0, "초기 전력비·정비비 0");
  check(baseM.powerKw === 15 && s0.machines[1].powerKw === 9, "기본 기계 정격 전력: 절단기 15kW · 조립기 9kW");

  // 7-2. 가동 시 내구도 감소 / 정지 시 무감소
  const run480 = advanceTicks(s0, 480);
  check(
    run480.machines[0].durability < 100 && approx(run480.machines[0].durability, 100 - 480 * MACHINE_ECONOMY.wearPerTick, 1e-6),
    `가동 480틱 → 절단기 내구도 1.2%p 감소 (실제 ${run480.machines[0].durability.toFixed(3)}%)`,
  );
  const idle480 = advanceTicks({ ...s0, machines: s0.machines.map((m) => ({ ...m, enabled: false })) }, 480);
  check(idle480.machines.every((m) => m.durability === 100), "정지한 기계는 내구도 감소 없음");
  check(run480.machines[0].durability >= 95 && run480.machines[0].broken === false, "내구도 95% 이상에서는 고장 없음");

  // 7-3. 업그레이드 Lv 1 → 2 → 3
  const cost1 = getUpgradeCost(baseM)!;
  const power1 = getEffectivePowerKw(baseM);
  const defect1 = getDefectRate(baseM);
  const up1 = upgradeMachine(s0, baseM.id);
  check(up1.ok && up1.state.machines[0].level === 2 && up1.state.company.cash === s0.company.cash - cost1, `업그레이드 Lv1→2: 자금 ${formatWon(cost1)} 차감`);
  check(up1.state.company.expenseBreakdown.capital === cost1 && up1.state.company.totalExpenses === cost1, "업그레이드 비용은 투자비(capital)로 기록");
  check(
    up1.state.machines[0].cycleTicks === getCycleTicksForLevel(baseM.baseCycleTicks, 2) && up1.state.machines[0].cycleTicks < baseM.cycleTicks,
    `Lv2 사이클 단축 (${baseM.cycleTicks} → ${up1.state.machines[0].cycleTicks}틱)`,
  );
  check(
    getDefectRate(up1.state.machines[0]) < defect1 && getEffectivePowerKw(up1.state.machines[0]) < power1,
    `Lv2: 불량률 감소 (${(defect1 * 100).toFixed(2)}% → ${(getDefectRate(up1.state.machines[0]) * 100).toFixed(2)}%) · 전력 효율 (${power1}→${getEffectivePowerKw(up1.state.machines[0])}kW)`,
  );
  check(getMaintenancePerDay(up1.state.machines[0]) > getMaintenancePerDay(baseM), "업그레이드 시 유지보수비 증가 반영");
  const up2 = upgradeMachine(up1.state, baseM.id);
  check(
    up2.ok && up2.state.machines[0].level === 3 && up2.state.machines[0].cycleTicks === getCycleTicksForLevel(baseM.baseCycleTicks, 3),
    `업그레이드 Lv2→3: 사이클 ${up2.state.machines[0].cycleTicks}틱 · 최대 레벨 도달`,
  );
  const up3 = upgradeMachine(up2.state, baseM.id);
  check(!up3.ok && up2.state.machines[0].level === 3 && getUpgradeCost(up2.state.machines[0]) === null, "Lv3(최대)에서는 업그레이드 불가");
  const midCycle = advanceTicks(s0, 7); // 절단기 progressTicks = 7 (cycle 8)
  const upMid = upgradeMachine(midCycle, "cutter-1");
  check(upMid.ok && upMid.state.machines[0].cycleTicks === 7 && upMid.state.machines[0].progressTicks < 7, "사이클 단축 시 진행 틱이 새 사이클 미만으로 보정");
  const fast240 = advanceTicks(up2.state, 240);
  const base240 = advanceTicks(s0, 240);
  check(fast240.machines[0].unitsDone > base240.machines[0].unitsDone, `Lv3 절단기 실제 생산 속도 향상 (${base240.machines[0].unitsDone} → ${fast240.machines[0].unitsDone}개/240틱)`);
  check(fast240.company.cash === INITIAL_CASH + fast240.company.totalRevenue - fast240.company.totalExpenses, "업그레이드 후 현금 불변식 유지");
  const poorUp = { ...s0, company: { ...s0.company, cash: 1000 } };
  check(!upgradeMachine(poorUp, "cutter-1").ok, "자금 부족 시 업그레이드 거부");

  // 7-4. 고장 — 저내구도에서 확률 상승 · 결정적 · 생산 중단
  check(getFailureChance({ ...baseM, durability: 80 }) === 0 && getFailureChance({ ...baseM, durability: 20 }) > 0, "내구도 60% 이상 고장 확률 0 · 미만은 상승");
  check(getFailureChance({ ...baseM, durability: 10 }) > getFailureChance({ ...baseM, durability: 40 }), "내구도가 낮을수록 고장 확률 증가");
  check(getFailureChance({ ...baseM, durability: 10, level: 3 }) < getFailureChance({ ...baseM, durability: 10, level: 1 }), "업그레이드 Lv3는 고장 확률 감소");
  const lowD: FactoryEmpireState = {
    ...s0,
    machines: s0.machines.map((m, i) => (i === 0 ? { ...m, durability: 4 } : m)),
  };
  const brokenState = advanceTicks(lowD, 1500);
  check(brokenState.machines[0].broken === true, "저내구도 절단기 가동 중 고장 발생 (1500틱 내)");
  check(canonical(brokenState) === canonical(advanceTicks(lowD, 1500)), "고장 판정은 결정적 (같은 틱 → 완전 동일 상태)");
  const afterBreak = advanceTicks(brokenState, 240);
  check(afterBreak.machines[0].unitsDone === brokenState.machines[0].unitsDone && afterBreak.machines[0].runtimeTicks === brokenState.machines[0].runtimeTicks, "고장 기계는 가공·가동시간 누적 중단");
  const bStat = getMachineStatus(brokenState, brokenState.machines[0]);
  check(bStat.status === "broken" && bStat.label === "고장" && bStat.tone === "bad", "고장 상태 라벨 = 고장 (bad)");
  check(evaluateMachine(brokenState, brokenState.machines[0]).canRun === false, "고장 기계 evaluateMachine canRun=false");
  check(getBrokenMachines(brokenState).length === 1 && getBrokenMachines(brokenState)[0].id === "cutter-1", "고장 기계 목록 조회");

  // 7-5. 수리/정비
  const repairCost = getRepairCost(brokenState.machines[0]);
  const repaired = repairMachine(brokenState, "cutter-1");
  check(repaired.ok && repaired.state.machines[0].durability === 100 && repaired.state.machines[0].broken === false, "수리 후 내구도 100% · 고장 해제");
  check(
    repaired.state.company.cash === brokenState.company.cash - repairCost &&
      repaired.state.company.expenseBreakdown.maintenance === brokenState.company.expenseBreakdown.maintenance + repairCost,
    `수리비 ${formatWon(repairCost)} 실제 차감 (정비비로 기록)`,
  );
  check(repaired.state.company.cash === INITIAL_CASH + repaired.state.company.totalRevenue - repaired.state.company.totalExpenses, "수리 후 현금 불변식 유지");
  const reRepair = repairMachine(repaired.state, "cutter-1");
  check(!reRepair.ok && reRepair.reason !== undefined, "내구도 100%·정상 기계는 수리 불가 (사유 반환)");
  const afterRepairRun = advanceTicks(repaired.state, 80);
  check(afterRepairRun.machines[0].unitsDone > repaired.state.machines[0].unitsDone && afterRepairRun.machines[0].runtimeTicks > repaired.state.machines[0].runtimeTicks, "수리 후 절단기 생산 재개");

  // 7-6. 불량률·품질 검사
  check(getDefectRate({ ...baseM, durability: 20 }) > getDefectRate(baseM), "내구도 낮을수록 불량률 상승");
  check(getDefectRate({ ...baseM, level: 3 }) < getDefectRate({ ...baseM, level: 1 }) && getBaseDefectRate("cutter") === MACHINE_ECONOMY.defectBase.cutter, "업그레이드 Lv3 불량률 < Lv1");
  const qcBase = createInitialState();
  const qc: FactoryEmpireState = {
    ...qcBase,
    machines: qcBase.machines.map((m) => (m.kind === "cutter" ? { ...m, enabled: false } : { ...m, durability: 65 })),
    inventory: { ...qcBase.inventory, cutParts: 60, autoOrder: false },
  };
  const qcRun = advanceTicks(qc, 720);
  check(qcRun.production.inspected === 60 && qcRun.production.defects > 0, `품질 검사 60회 중 불량 ${qcRun.production.defects}개 발생·추적`);
  check(qcRun.production.unitsProduced + qcRun.production.defects === qcRun.production.inspected, "양품 + 불량 = 품질 검사 수량");
  check(
    qcRun.inventory.finishedGoods === ECONOMY.finishedInitial + qcRun.production.unitsProduced - qcRun.production.unitsShipped,
    "완제품 수지: 초기 + 양품 - 출하 = 완제품 (불량품은 제외)",
  );
  check(approx(getObservedDefectRate(qcRun), qcRun.production.defects / 60) && getAverageDesignDefectRate(qcRun) > 0, "실측 불량률·설계 평균 불량률 지표 유효");
  check(qcRun.company.cash === INITIAL_CASH + qcRun.company.totalRevenue - qcRun.company.totalExpenses, "품질 검사(불량 폐기) 후에도 현금 불변식 유지");

  // 7-7. 원자재 부족 시 생산 정지
  const empty: FactoryEmpireState = { ...s0, inventory: { ...s0.inventory, rawMaterial: 0, autoOrder: false } };
  const emptyRun = advanceTicks(empty, 40);
  check(emptyRun.machines[0].unitsDone === 0 && emptyRun.machines[0].runtimeTicks === 0, "원자재 0 + 자동발주 꺼짐 → 절단기 생산 정지");
  check(emptyRun.inventory.rawMaterial === 0 && emptyRun.production.deliveriesReceived === 0, "자동발주 꺼짐: 재고 0 유지 (자동 입고 없음)");
  const starved = getMachineStatus(emptyRun, emptyRun.machines[0]);
  check(starved.status === "starved" && starved.label === "자재 부족", "절단기 상태 라벨 = 자재 부족");
  check(emptyRun.machines[1].unitsDone > 0, "원자재가 없어도 초기 반제품으로 조립기는 일부 가동");

  // 7-8. 수동 발주 50/100 · 자동 발주 토글
  const buy50 = buyRawMaterial(empty, 50);
  check(
    buy50.ok && buy50.state.inventory.rawMaterial === 50 && buy50.state.company.cash === empty.company.cash - 50 * PRODUCT.materialCost,
    `수동 발주 50개: 재고 +50 · ${formatWon(50 * PRODUCT.materialCost)} 차감`,
  );
  check(buy50.state.production.manualOrders === 1 && buy50.state.production.deliveriesReceived === 1 && buy50.state.company.expenseBreakdown.material === 50 * PRODUCT.materialCost, "수동 발주: 원자재비·수동 횟수 기록");
  const buy100 = buyRawMaterial(empty, 100);
  check(
    buy100.ok && buy100.state.inventory.rawMaterial === 100 && buy100.state.company.cash === empty.company.cash - 100 * PRODUCT.materialCost,
    `수동 발주 100개: 재고 +100 · ${formatWon(100 * PRODUCT.materialCost)} 차감`,
  );
  check(!buyRawMaterial({ ...empty, company: { ...empty.company, cash: 1000 } }, 50).ok, "자금 부족 시 수동 발주 거부");
  const buyRun = advanceTicks(buy50.state, 40);
  check(buyRun.machines[0].unitsDone > 0, "수동 발주 후 절단기 생산 재개");
  const autoOff = setAutoOrder(s0, false);
  check(autoOff.inventory.autoOrder === false, "자동 발주 토글 OFF");
  const lowAutoOff = { ...autoOff, inventory: { ...autoOff.inventory, rawMaterial: 5 } };
  const lowAutoOffRun = advanceTicks(lowAutoOff, 8);
  check(lowAutoOffRun.production.deliveriesReceived === 0 && lowAutoOffRun.inventory.rawMaterial <= 5, "자동 발주 OFF: 재고 20 이하에서도 자동 입고 없음");
  const lowAutoOn = advanceTicks({ ...s0, inventory: { ...s0.inventory, rawMaterial: 5 } }, 1);
  check(lowAutoOn.production.deliveriesReceived === 1 && lowAutoOn.inventory.rawMaterial === 105, "자동 발주 ON: 재고 20 이하 → 100개 입고");
  check(setAutoOrder(autoOff, true).inventory.autoOrder === true, "자동 발주 토글 ON 복귀");

  // 7-9. 전력·유지보수비 반영
  check(approx(getCurrentPowerKw(s0), 24, 1e-6), "현재 가동 전력 소비 = 절단 15 + 조립 9 = 24 kW");
  const oneHour = advanceTicks(s0, 240);
  check(oneHour.production.powerKwh > 0 && oneHour.production.powerKwh < 24, `1시간 전력 누적 ${oneHour.production.powerKwh.toFixed(1)} kWh (239틱 × 24kW)`);
  check(
    oneHour.company.expenseBreakdown.power === Math.round(oneHour.production.powerKwh * MACHINE_ECONOMY.electricityWonPerKwh) && oneHour.company.expenseBreakdown.power > 0,
    `전력비 실제 부과 ${formatWon(oneHour.company.expenseBreakdown.power)} (150원/kWh)`,
  );
  check(oneHour.company.expenseBreakdown.utilities === ECONOMY.utilitiesPerHour, "기본 관리·전기료는 별도 유지");
  const oneDay = advanceTicks(s0, 5760);
  const expectedMaint = getDailyMaintenanceCost(s0);
  check(expectedMaint === 54_000 && oneDay.company.expenseBreakdown.maintenance === expectedMaint, `자정 유지보수비 1일분 ${formatWon(expectedMaint)} 부과 (절단 30,000 + 조립 24,000)`);
  const eb = oneDay.company.expenseBreakdown;
  check(
    approx(oneDay.company.totalExpenses, eb.material + eb.processing + eb.assembly + eb.utilities + eb.rent + eb.capital + eb.power + eb.maintenance, 1e-6),
    "1일 후 총비용 = 세부 비용 합계 (전력·유지보수 포함)",
  );
  check(oneDay.company.cash === INITIAL_CASH + oneDay.company.totalRevenue - oneDay.company.totalExpenses && isStateFinite(oneDay), "1일 경과 후 현금 불변식·수치 유한");
  check(oneDay.production.powerKwh > oneHour.production.powerKwh, "전력 소비량 지속 누적");

  // 7-10. 지표 셀렉터
  check(getUtilization(s0) === 0, "경과 0틱 가동률 0");
  const util = getUtilization(run480);
  check(util > 0.95 && util <= 1, `480틱 연속 가동 시 가동률 ≈ 100% (실제 ${(util * 100).toFixed(1)}%)`);
  check(getObservedDefectRate(s0) === 0 && getObservedDefectRate(run480) === 0, "초기·480틱 시점 실측 불량률 0");

  // 7-11. 상세 패널 데이터
  const det = getFacilityDetail(s0, "machine-cutter-1")!;
  check(
    !!det.machineOps && det.machineOps.level === 1 && det.machineOps.repairDisabled === true && det.machineOps.upgradeCost === getUpgradeCost(s0.machines[0]),
    "절단기 상세: machineOps (Lv1 · 수리 비활성 · 업그레이드 비용)",
  );
  check(
    det.runtime.some((r) => r.label === "내구도") && det.runtime.some((r) => r.label === "불량률") && det.runtime.some((r) => r.label === "전력 소비") && det.runtime.some((r) => r.label === "업그레이드"),
    "상세 실시간 현황: 내구도·불량률·전력 소비·업그레이드 행 포함",
  );
  const bDet = getFacilityDetail(brokenState, "machine-cutter-1")!;
  check(
    bDet.statusLabel === "고장" && !!bDet.warning && bDet.machineOps?.repairDisabled === false && bDet.action?.disabled === true,
    "고장 상세: 경고 문구·수리 가능·가동 토글 비활성",
  );
  const rDet = getFacilityDetail(s0, "zone-receiving")!;
  check(
    !!rDet.procurement && rDet.procurement.buy50.cost === 225_000 && rDet.procurement.buy100.cost === 450_000 && rDet.procurement.autoOrder === true && rDet.procurement.unitPrice === PRODUCT.materialCost,
    "입고 존 상세: 수동 발주 50/100 가격(현재 단가) · 자동 발주 상태",
  );
  const uDet = getFacilityDetail(up2.state, "machine-cutter-1")!;
  check(uDet.machineOps?.level === 3 && uDet.machineOps?.upgradeCost === null && uDet.machineOps?.upgradeDisabled === true, "Lv3 상세: 업그레이드 비활성 · 최대 레벨");

  // 7-12. v0.4.0 세이브 마이그레이션
  const legacy5 = JSON.parse(JSON.stringify(s0)) as Record<string, any>;
  for (const m of legacy5.machines) {
    delete m.durability;
    delete m.broken;
    delete m.level;
    delete m.powerKw;
    delete m.baseCycleTicks;
  }
  delete legacy5.inventory.autoOrder;
  delete legacy5.production.defects;
  delete legacy5.production.inspected;
  delete legacy5.production.manualOrders;
  delete legacy5.production.powerKwh;
  delete legacy5.production.powerKwTicks;
  delete legacy5.company.expenseBreakdown.power;
  delete legacy5.company.expenseBreakdown.maintenance;
  let mig5: FactoryEmpireState | null = null;
  let mig5Ok = false;
  try {
    mig5 = validateStateObject(legacy5);
    mig5Ok = true;
  } catch {
    mig5Ok = false;
  }
  check(mig5Ok && !!mig5, "v0.4.0 세이브(Phase 5 필드 없음) 정상 마이그레이션");
  check(
    !!mig5 && mig5.machines.every((m) => m.durability === 100 && m.broken === false && m.level === 1 && m.powerKw === getMachineBasePowerKw(m.kind) && m.baseCycleTicks === m.cycleTicks),
    "마이그레이션: 기계 durability 100 · broken false · level 1 · powerKw·baseCycleTicks 보강",
  );
  check(!!mig5 && mig5.inventory.autoOrder === true && mig5.production.defects === 0 && mig5.production.inspected === 0 && mig5.production.powerKwh === 0 && mig5.production.manualOrders === 0, "마이그레이션: autoOrder=true · 품질/전력/수동발주 누적 0");
  check(!!mig5 && mig5.company.expenseBreakdown.power === 0 && mig5.company.expenseBreakdown.maintenance === 0, "마이그레이션: power·maintenance 비용 0");
  const mig5Run = advanceTicks(mig5!, 40);
  check(mig5Run.clock.elapsedTicks === 40 && isStateFinite(mig5Run) && mig5Run.machines[0].durability < 100, "마이그레이션된 상태에서 진행·내구도 감소 정상");
  const mig5Store = new MemoryStorageAdapter();
  const mgr5 = new SaveManager(mig5Store, () => 1_800_000_000_010);
  const rawTxt = JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy5 });
  const imported5 = mgr5.importJSON(rawTxt);
  check(imported5.machines[0].durability === 100 && imported5.machines[0].level === 1 && imported5.inventory.autoOrder === true, "v0.4.0 JSON 파일 불러오기도 마이그레이션");

  // 변조 거부 — Phase 5 필드
  const tamper5 = (mut: (o: Record<string, any>) => void, name: string) => {
    const obj = JSON.parse(JSON.stringify(s0));
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 5 변조 거부: ${name}`);
  };
  tamper5((o) => (o.machines[0].durability = 150), "durability 범위 밖");
  tamper5((o) => (o.machines[0].durability = "high"), "durability 문자열");
  tamper5((o) => (o.machines[0].level = 4), "level 범위 밖");
  tamper5((o) => (o.machines[0].broken = "yes"), "broken 문자열");
  tamper5((o) => (o.machines[0].powerKw = -5), "powerKw 음수");
  tamper5((o) => (o.inventory.autoOrder = "on"), "autoOrder 문자열");
  tamper5((o) => (o.production.defects = -1), "defects 음수");
  tamper5((o) => (o.company.expenseBreakdown.maintenance = -10), "maintenance 음수");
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
