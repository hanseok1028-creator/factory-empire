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
  TICKS_PER_DAY,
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
  getMachineOpsDetail,
  getPowerCostPerHour,
  LEFT_MENUS,
  getBrokenMachines,
  // Phase 6
  EMPLOYEE_ECONOMY,
  EMPLOYEE_ROLES,
  RANKS,
  PERSONALITIES,
  createInitialEmployees,
  createInitialApplicants,
  generateApplicant,
  computeEfficiency,
  getEmployeeDailyPay,
  getDailyPayrollTotal,
  getMachineWorkforce,
  getEffectiveDefectRate,
  getEmployeeDetail,
  getStaffSummary,
  getPromotionCheck,
  hireApplicant,
  trainEmployee,
  promoteEmployee,
  negotiateSalary,
  fireEmployee,
  assignEmployee,
  transferEmployee,
  setEmployeeShift,
  applyStaffOp,
  // Phase 7
  PRODUCTS,
  PRODUCT_BY_ID,
  getProduct,
  getActiveProduct,
  getProductUnlock,
  getEffectiveUnitPrice,
  getProductMargin,
  switchProduct,
  MARKET,
  CYCLE_META,
  cycleLengthFor,
  cycleTypeFor,
  getCycleAtDay,
  getMaterialPriceForDay,
  getDemandMultiplierForDay,
  getMarketForDay,
  getMarketSummary,
  QUALITY_GRADE_MULTIPLIER,
  QUALITY_GRADE_LABEL,
  QUALITY_WINDOW,
  evaluateQualityGrade,
  getQualityStaffSkill,
  getQualityDefectAdjustment,
  recordInspection,
  FINANCE,
  LOAN_TIERS,
  getInterestRate,
  getCreditLabel,
  getDailyInterest,
  isBankruptcyRisk,
  getLoanOffers,
  getRepayPlan,
  takeLoan,
  repayLoan,
  applyFinanceOp,
  getNextTaxDay,
  settleWeeklyTax,
  tickFinanceDay,
  createInitialEconomy,
  createInitialFinance,
  createInitialProductStock,
  // Phase 8
  CLIENT_DEFS,
  CLIENT_BY_ID,
  CLIENT_SCALE_LABEL,
  CONTRACTS,
  QUALITY_RANK,
  meetsRequiredQuality,
  calcPenalty,
  applyLongTermBonus,
  getOfferAmount,
  createInitialClients,
  generateOffer,
  getOfferPoolTarget,
  ensureOfferPoolState,
  createInitialContracts,
  getProductFinishedStock,
  acceptOffer,
  deliverContract,
  cancelContract,
  applyContractsOp,
  tickContractsDay,
  getContractDaysLeft,
  getDueSoonContracts,
  getContractsSummary,
  // Phase 9
  AI_BRIEFING,
  AI_PROPOSAL_KINDS,
  generateProposals,
  getPendingProposalCount,
  buildAiBriefing,
  buildAiStateSummary,
  approveProposal,
  dismissProposal,
  isValidProposalId,
  aiTimeLabel,
  // Phase 10
  RESEARCH,
  RESEARCH_TRACKS,
  TECH_DEFS,
  TECH_BY_ID,
  TECH_COUNT,
  createInitialResearch,
  getResearchModifiers,
  getRunningMachineCount,
  getResearchStaffSkill,
  getDailyResearchRp,
  accrueResearchDay,
  getResearchProgress,
  tickResearch,
  getTechStartBlock,
  startResearch,
  cancelResearch,
  applyResearchOp,
  applyContractBonus,
  applyPenaltyReduction,
  hash01,
  // Phase 11
  LOGISTICS,
  WAREHOUSE_LEVELS,
  TRANSPORT_RATES,
  createInitialLogistics,
  getWarehouseUsage,
  getWarehouseCapacity,
  getWarehouseUpgradeCost,
  getTransportQuote,
  getTransportCost,
  getDailyLogisticsCost,
  getInTransitCount,
  getAutoOrderQty,
  upgradeWarehouse,
  buyTruck,
  setSafetyStock,
  setExpressMode,
  applyLogisticsOp,
  getLogisticsSummary,
  tickLogistics,
  tickLogisticsDay,
  // Phase 12
  ACCOUNTING,
  INVESTMENT_PRODUCTS,
  INVESTMENT_PRODUCT_IDS,
  getInvestmentProduct,
  createInitialAccounting,
  getDepositCurrentValue,
  getDepositDailyInterest,
  getStockIndexDailyRate,
  getBondMaturityDay,
  getDepositMaturityLeft,
  getValuation,
  getFinancialRatios,
  getLatestDailyProfit,
  getWarehouseBookValue,
  investDeposit,
  withdrawDeposit,
  applyAccountingOp,
  tickAccountingDay,
  getAccountingSummary,
  // Phase 13
  MARKET_ENGINE,
  MARKET_EVENTS,
  MARKET_EVENT_IDS,
  MARKET_EVENT_BY_ID,
  MARKET_RESPONSES,
  MARKET_RESPONSE_IDS,
  COMPETITOR_DEFS,
  COMPETITOR_BY_ID,
  PLAYER_MARKET_ID,
  PLAYER_MARKET_NAME,
  createInitialMarket,
  isMarketEventId,
  isMarketResponse,
  getActiveMarketEventDef,
  getEventMaterialMult,
  getEventDemandMult,
  getMarketCostMult,
  getEffectiveMaterialPrice,
  getEffectiveDemandMultiplier,
  shouldSpawnMarketEvent,
  rollMarketEventId,
  rollMarketEventDuration,
  getCompetitorScore,
  getPlayerMarketScore,
  distributeShares,
  getCompetitorPriceIndex,
  getCompetitorQualityScore,
  recalcMarketShares,
  marketShareUnitsSum,
  spawnMarketEvent,
  tickMarketDay,
  getMarketRanking,
  getPlayerMarketRank,
  getStockpileQuote,
  getMarketEventView,
  respondMarketEvent,
  applyMarketOp,
  getActiveCrisisEvent,
  // Phase 14
  GROUP_TIERS,
  GROUP_TIER_BY_LEVEL,
  GROUP_ENGINE,
  PLANT_DEFS,
  PLANT_BY_ID,
  PLANT_IDS,
  PLANT_LEVELS,
  createInitialGroup,
  getGroupTierDef,
  getGroupTierName,
  isPlantId,
  isPlantLevel,
  getPlantLevelMult,
  getPlantDailyRevenue,
  getPlantUpgradeCost,
  getPlantBookValue,
  getPlantStateBookValue,
  getPlantsEstablishedCount,
  getActivePlantDailyRevenue,
  findPlant,
  getCompletedContractsTotal,
  getCompletedTechCount,
  evaluateTierRequirements,
  isTierEligible,
  checkTierUpgrade,
  accruePlantRevenue,
  tickGroupDay,
  establishPlant,
  upgradePlant,
  togglePlant,
  applyGroupOp,
  getGroupSummary,
  type GroupOp,
  type GroupTier,
  type PlantId,
  type PlantLevel,
  type PlantState,
  type GroupState,
  BOTTOM_MENUS,
  type FactoryEmpireState,
  type PlaceableKind,
  type ShipmentLogEntry,
  type DailySnapshot,
  type Deposit,
  type InvestmentProductId,
  type MarketEventId,
  type MarketEventResponse,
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
  check(ROADMAP.length === 14 && ROADMAP.filter((p) => p.status === "done").length === 14 && ROADMAP[7].phase === 8 && ROADMAP[7].title.includes("거래처") && ROADMAP[7].status === "done" && ROADMAP[8].phase === 9 && ROADMAP[8].title.includes("AI") && ROADMAP[8].status === "done" && ROADMAP[9].phase === 10 && ROADMAP[9].title.includes("연구") && ROADMAP[9].status === "done" && ROADMAP[10].phase === 11 && ROADMAP[10].title.includes("물류") && ROADMAP[10].status === "done" && ROADMAP[11].phase === 12 && ROADMAP[11].title.includes("재무") && ROADMAP[11].status === "done" && ROADMAP[12].phase === 13 && ROADMAP[12].title.includes("시장") && ROADMAP[12].status === "done" && ROADMAP[13].status === "done" && ROADMAP[13].title.includes("다중 공장"), "14단계 로드맵 · 1~14단계 전 단계 완료 표기 (Phase 14 다중 공장·기업 그룹·승급 완료)");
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
  const breakdownSum = exp.material + exp.processing + exp.assembly + exp.utilities + exp.rent + exp.power + exp.maintenance + exp.logistics;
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
  const buy50T = getTransportCost(empty, "raw_order", 50);
  check(
    buy50.ok && buy50.state.inventory.rawMaterial === 50 && buy50.state.company.cash === empty.company.cash - 50 * PRODUCT.materialCost - buy50T && buy50T === 5_000,
    `수동 발주 50개: 재고 +50 · ${formatWon(50 * PRODUCT.materialCost)} + 운송비 ${formatWon(buy50T)} 차감`,
  );
  check(buy50.state.production.manualOrders === 1 && buy50.state.production.deliveriesReceived === 1 && buy50.state.company.expenseBreakdown.material === 50 * PRODUCT.materialCost && buy50.state.company.expenseBreakdown.logistics === buy50T, "수동 발주: 원자재비·운송비·수동 횟수 기록");
  const buy100 = buyRawMaterial(empty, 100);
  const buy100T = getTransportCost(empty, "raw_order", 100);
  check(
    buy100.ok && buy100.state.inventory.rawMaterial === 100 && buy100.state.company.cash === empty.company.cash - 100 * PRODUCT.materialCost - buy100T && buy100T === 10_000,
    `수동 발주 100개: 재고 +100 · ${formatWon(100 * PRODUCT.materialCost)} + 운송비 ${formatWon(buy100T)} 차감`,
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
    approx(oneDay.company.totalExpenses, eb.material + eb.processing + eb.assembly + eb.utilities + eb.rent + eb.capital + eb.power + eb.maintenance + eb.payroll + eb.logistics, 1e-6),
    "1일 후 총비용 = 세부 비용 합계 (전력·유지보수·인건비·물류 포함)",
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

/* ────────────────────────── 8. Phase 6 — 직원(인사)·3D 작업자·급여 정산·마이그레이션 ────────────────────────── */
section("8. Phase 6 — 직원 채용·교육·승진·배치·기계 효과·급여 정산·퇴사·마이그레이션");
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

  // 8-1. 초기 직원 2명 · 지원자 풀 4명
  check(
    s0.employees.length === 2 && s0.employees[0].id === "emp-1" && s0.employees[0].role === "production" && s0.employees[0].department === "production" && s0.employees[0].rank === "사원" && s0.employees[0].salary === 120_000 && s0.employees[0].payType === "daily",
    "초기 직원 1: 생산직·생산부·사원·일급 ₩120,000",
  );
  check(
    s0.employees[1].id === "emp-2" && s0.employees[1].role === "quality" && s0.employees[1].department === "quality" && s0.employees[1].salary === 135_000,
    "초기 직원 2: 품질검사·품질관리부·일급 ₩135,000",
  );
  check(
    s0.employees.every((e) => e.efficiency >= 0.7 && e.efficiency <= 1.4 && e.assignedMachineId === null && e.skill >= 0 && e.skill <= 100 && e.satisfaction >= 0 && e.satisfaction <= 100 && e.fatigue >= 0 && e.fatigue <= 100),
    "초기 직원 능력치 범위: 효율 0.7~1.4 · 숙련/만족/피로 0~100 · 기계 미배정",
  );
  check(getDailyPayrollTotal(s0) === 255_000 && s0.company.expenseBreakdown.payroll === 0, "초기 일 급여 합계 ₩255,000 · 초기 인건비 누적 0");
  check(
    s0.applicants.length === 4 && s0.applicants.map((a) => a.id).join(",") === "app-1,app-2,app-3,app-4" && s0.applicantSeq === 4,
    "초기 지원자 풀 4명 (app-1~app-4) · applicantSeq 4",
  );
  check(
    JSON.stringify(generateApplicant(2)) === JSON.stringify(s0.applicants[1]) && JSON.stringify(generateApplicant(77)) === JSON.stringify(generateApplicant(77)),
    "지원자 결정적 시드 생성 (같은 seq → 항상 동일)",
  );
  const sum0 = getStaffSummary(s0);
  check(
    sum0.count === 2 && sum0.byDepartment.production === 1 && sum0.byDepartment.quality === 1 && Math.abs(sum0.avgSkill - 46) < 1e-6 && Math.abs(sum0.avgSatisfaction - 71) < 1e-6,
    "직원 요약: 2명 · 생산부 1 · 품질관리부 1 · 평균 숙련 46 · 평균 만족 71",
  );

  // 8-2. v0.5.0 세이브 마이그레이션
  const legacy6 = clone(s0) as Record<string, any>;
  delete legacy6.employees;
  delete legacy6.applicants;
  delete legacy6.applicantSeq;
  delete legacy6.company.expenseBreakdown.payroll;
  let mig6: FactoryEmpireState | null = null;
  let mig6Ok = false;
  try {
    mig6 = validateStateObject(legacy6);
    mig6Ok = true;
  } catch {
    mig6Ok = false;
  }
  check(mig6Ok && !!mig6, "v0.5.0 세이브(직원 필드 없음) 정상 마이그레이션");
  check(
    !!mig6 && mig6.employees.length === 2 && mig6.employees[0].id === "emp-1" && mig6.applicants.length === 4 && mig6.applicantSeq === 4 && mig6.company.expenseBreakdown.payroll === 0,
    "마이그레이션: 초기 직원 2명 · 지원자 풀 4명 · applicantSeq 4 · payroll 0 보강",
  );
  const mig6Run = advanceTicks(mig6!, 40);
  check(mig6Run.clock.elapsedTicks === 40 && isStateFinite(mig6Run), "마이그레이션된 상태에서 진행 정상 · 수치 유한");
  const mig6Store = new MemoryStorageAdapter();
  const mgr6 = new SaveManager(mig6Store, () => 1_800_000_000_020);
  const legacy6Txt = JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy6 });
  const imported6 = mgr6.importJSON(legacy6Txt);
  check(imported6.employees.length === 2 && imported6.applicants.length === 4 && imported6.company.expenseBreakdown.payroll === 0, "v0.5.0 JSON 파일 불러오기도 마이그레이션");

  // 저장 → 불러오기 JSON 완전 일치 (직원·지원자 포함)
  const storeRt = new MemoryStorageAdapter();
  const mgrRt = new SaveManager(storeRt, () => 1_800_000_000_021);
  mgrRt.saveToSlot(1, s0);
  const loadedRt = mgrRt.loadFromSlot(1)!;
  check(JSON.stringify(loadedRt) === JSON.stringify(s0), "직원·지원자 포함 저장 → 불러오기 JSON 완전 동일");

  // 8-3. 변조 거부 — Phase 6 필드
  const tamper6 = (mut: (o: Record<string, any>) => void, name: string) => {
    const obj = clone(s0) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 6 변조 거부: ${name}`);
  };
  tamper6((o) => (o.employees = "none"), "employees 형식");
  tamper6((o) => (o.employees[0].skill = 150), "skill 범위 밖");
  tamper6((o) => (o.employees[0].satisfaction = -5), "satisfaction 음수");
  tamper6((o) => (o.employees[0].fatigue = 200), "fatigue 범위 밖");
  tamper6((o) => (o.employees[0].salary = -1), "salary 음수");
  tamper6((o) => (o.employees[0].efficiency = 3), "efficiency 범위 밖");
  tamper6((o) => (o.employees[0].role = "chef"), "role 값");
  tamper6((o) => (o.employees[0].rank = "회장"), "rank 값");
  tamper6((o) => (o.employees[0].personality = "무술"), "personality 값");
  tamper6((o) => (o.employees[0].shift = "night2"), "shift 값");
  tamper6((o) => (o.employees[0].assignedMachineId = "no-such-machine"), "존재하지 않는 기계 배정");
  tamper6((o) => (o.employees[1].id = o.employees[0].id), "employee id 중복");
  tamper6((o) => (o.applicants[0].expectedSalary = -10), "applicant expectedSalary 음수");
  tamper6((o) => (o.applicants[1].id = o.applicants[0].id), "applicant id 중복");
  tamper6((o) => (o.applicants = "pool"), "applicants 형식");
  tamper6((o) => (o.applicantSeq = -1), "applicantSeq 음수");
  tamper6((o) => (o.company.expenseBreakdown.payroll = -100), "payroll 음수");

  // 8-4. 채용 — 지원자 풀에서 실제 채용 (계약금 차감 · 지원자 자동 충원)
  const app0 = s0.applicants[0];
  const hired = hireApplicant(s0, app0.id);
  check(hired.ok && hired.state.employees.length === 3 && hired.cost === app0.signingBonus, "채용: 직원 3명 · 계약금 = 지원자 signingBonus");
  const newEmp = hired.state.employees[2];
  check(
    newEmp.id === "emp-3" && newEmp.name === app0.name && newEmp.salary === app0.expectedSalary && newEmp.payType === app0.payType && newEmp.skill === app0.skill && newEmp.rank === app0.rank && newEmp.satisfaction === 70 && newEmp.fatigue === 5 && newEmp.assignedMachineId === null,
    "채용 직원: 지원자 정보 이전 · 만족도 70 · 피로 5 · 미배정",
  );
  check(
    hired.state.company.cash === s0.company.cash - app0.signingBonus && hired.state.company.expenseBreakdown.payroll === app0.signingBonus && hired.state.company.totalExpenses === app0.signingBonus,
    "채용 계약금: 자금 차감 · 인건비(payroll) 기록",
  );
  check(
    hired.state.applicants.length === 4 && !hired.state.applicants.some((a) => a.id === app0.id) && hired.state.applicants.some((a) => a.id === "app-5") && hired.state.applicantSeq === 5,
    "채용 후 지원자 풀: 4명 유지 · 새 지원자 app-5 결정적 충원",
  );
  check(Boolean(hired.state.eventLog[0]?.message.includes("채용 완료")), "채용 이벤트 로그 기록");
  check(!hireApplicant(s0, "app-999").ok, "없는 지원자 채용 거부");
  check(!hireApplicant({ ...s0, company: { ...s0.company, cash: 1000 } }, app0.id).ok, "자금 부족 시 채용 거부");

  // 8-5. 교육 — 실제 자금 차감 · 숙련도 +12 · 만족도 +5
  const tr1 = trainEmployee(s0, "emp-1");
  check(
    tr1.ok && tr1.cost === EMPLOYEE_ECONOMY.trainingCost && tr1.state.company.cash === s0.company.cash - 150_000 && tr1.state.company.expenseBreakdown.payroll === 150_000,
    "교육: ₩150,000 자금 차감 · 인건비 기록",
  );
  check(
    tr1.state.employees[0].skill === 54 && tr1.state.employees[0].satisfaction === 77 && tr1.state.employees[0].efficiency > s0.employees[0].efficiency,
    "교육 효과: 숙련도 42→54 · 만족도 72→77 · 효율 상승",
  );
  check(!trainEmployee({ ...s0, company: { ...s0.company, cash: 1000 } }, "emp-1").ok, "자금 부족 시 교육 거부");
  const maxed = { ...s0, employees: s0.employees.map((e, i) => (i === 0 ? { ...e, skill: 100 } : e)) };
  check(!trainEmployee(maxed, "emp-1").ok, "숙련도 100(최대) 교육 거부");

  // 8-6. 승진 — 조건 미충족 거부 → 조건 충족 시 직급↑·급여↑·효율↑
  check(!promoteEmployee(s0, "emp-1").ok, "승진 조건 미충족(숙련 42 < 55) 거부");
  const tr2 = trainEmployee(tr1.state, "emp-1");
  check(tr2.ok && tr2.state.employees[0].skill === 66 && tr2.state.employees[0].satisfaction === 82, "2차 교육: 숙련도 66 · 만족도 82");
  const chkReady = getPromotionCheck(tr2.state.employees[0]);
  check(chkReady.ready && chkReady.nextRank === "대리" && chkReady.skillNeed === 55 && chkReady.expNeed === 12, "승진 조건 충족: 숙련 66≥55 · 경력 18≥12개월");
  const beforePromoEff = tr2.state.employees[0].efficiency;
  const promo = promoteEmployee(tr2.state, "emp-1");
  check(
    promo.ok && promo.state.employees[0].rank === "대리" && promo.state.employees[0].salary === 138_000 && promo.state.employees[0].satisfaction === 90 && promo.state.employees[0].efficiency > beforePromoEff,
    "승진: 사원→대리 · 급여 ₩120,000→₩138,000(×1.15) · 만족도 90 · 효율 상승",
  );
  const chkNext = getPromotionCheck(promo.state.employees[0]);
  check(!chkNext.ready && chkNext.nextRank === "과장" && chkNext.skillNeed === 72 && chkNext.expNeed === 30, "승진 후 다음 조건: 과장 · 숙련 72 · 경력 30개월");
  const topRank = getPromotionCheck({ rank: "팀장", skill: 100, experience: 200 });
  check(!topRank.ready && topRank.nextRank === null, "팀장은 최고 직급 — 승진 불가");
  check(!promoteEmployee({ ...s0, employees: s0.employees.map((e, i) => (i === 0 ? { ...e, rank: "팀장" as const, skill: 100, experience: 200 } : e)) }, "emp-1").ok, "팀장 승진 시도 거부");

  // 8-7. 기계 배치 → 실제 생산 속도·불량률·마모 반영
  const baseWf = getMachineWorkforce(s0, "cutter-1");
  check(baseWf.count === 0 && baseWf.speedFactor === 1 && baseWf.defectMultiplier === 1 && baseWf.wearMultiplier === 1, "미배정 기계: 인력 효과 없음 (모두 1.0)");
  const asg = assignEmployee(s0, "emp-1", "cutter-1");
  check(asg.ok && asg.state.employees[0].assignedMachineId === "cutter-1" && asg.state.employees[0].status === "working", "배치: emp-1 → CNC 절단기 #1 · 상태 근무중(08시)");
  const wfC = getMachineWorkforce(asg.state, "cutter-1");
  check(wfC.count === 1 && wfC.names[0] === "김민수", "배치 기계 인력: 1명(김민수)");
  check(
    approx(wfC.speedFactor, 1 + (s0.employees[0].efficiency - 0.85) * 0.6, 1e-3) && wfC.speedFactor > 1 && approx(wfC.defectMultiplier, 1.15 - 42 * 0.0055, 1e-3) && wfC.defectMultiplier < 1 && approx(wfC.wearMultiplier, 1.22 - 42 * 0.0045, 1e-3) && wfC.wearMultiplier < 1.05,
    `인력 계수: 속도 ×${wfC.speedFactor} · 불량 ×${wfC.defectMultiplier} · 마모 ×${wfC.wearMultiplier}`,
  );
  const base480 = advanceTicks(s0, 480);
  const work480 = advanceTicks(asg.state, 480);
  check(
    work480.machines[0].unitsDone > base480.machines[0].unitsDone,
    `숙련 직원 배치 → 절단기 생산 속도 향상 (${base480.machines[0].unitsDone} → ${work480.machines[0].unitsDone}개/480틱)`,
  );
  check(
    work480.machines[0].durability < base480.machines[0].durability && approx(100 - work480.machines[0].durability, 480 * MACHINE_ECONOMY.wearPerTick * wfC.wearMultiplier, 0.01),
    `배치 → 내구도 마모 감소율 반영 (${(100 - base480.machines[0].durability).toFixed(3)} → ${(100 - work480.machines[0].durability).toFixed(3)}%p)`,
  );
  check(
    work480.company.cash === INITIAL_CASH + work480.company.totalRevenue - work480.company.totalExpenses,
    "배치 가동 480틱 후에도 현금 불변식 유지",
  );
  const asgQ = assignEmployee(s0, "emp-2", "assembler-1");
  const baseDef = getDefectRate(s0.machines[1]);
  const effDef = getEffectiveDefectRate(asgQ.state, s0.machines[1]);
  check(approx(effDef, baseDef * (1.15 - 50 * 0.0055), 1e-6) && effDef < baseDef, `품질 직원 배치 → 조립기 불량률 ${(baseDef * 100).toFixed(2)}% → ${(effDef * 100).toFixed(2)}%`);
  const asmDet = getFacilityDetail(asgQ.state, "machine-assembler-1")!;
  check(
    !!asmDet.machineOps && asmDet.machineOps.workforce.count === 1 && asmDet.machineOps.workforce.names[0] === "박지훈" && approx(asmDet.machineOps.defectRate, effDef, 1e-6) && asmDet.runtime.some((r) => r.label === "담당 작업자") && asmDet.runtime.some((r) => r.label === "인력 효과"),
    "조립기 상세: 담당 작업자·인력 효과·실효 불량률 반영",
  );
  const tiredState: FactoryEmpireState = { ...asg.state, employees: asg.state.employees.map((e) => (e.id === "emp-1" ? { ...e, fatigue: 92 } : e)) };
  const wfTired = getMachineWorkforce(tiredState, "cutter-1");
  check(
    wfTired.count === 1 && wfTired.avgEfficiency < wfC.avgEfficiency && wfTired.speedFactor < wfC.speedFactor,
    `피로도 92 → 효율·속도 하락 (×${wfC.speedFactor} → ×${wfTired.speedFactor})`,
  );
  const hiSkill: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-1" ? { ...e, skill: 90, assignedMachineId: "cutter-1", status: "working" as const } : e)) };
  const loSkill: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-1" ? { ...e, skill: 20, assignedMachineId: "cutter-1", status: "working" as const } : e)) };
  const wfHi = getMachineWorkforce(hiSkill, "cutter-1");
  const wfLo = getMachineWorkforce(loSkill, "cutter-1");
  check(
    wfHi.speedFactor > wfLo.speedFactor && wfHi.defectMultiplier < wfLo.defectMultiplier && wfHi.wearMultiplier < wfLo.wearMultiplier,
    `고숙련(90) vs 저숙련(20): 속도 ${wfHi.speedFactor}>${wfLo.speedFactor} · 불량 ${wfHi.defectMultiplier}<${wfLo.defectMultiplier} · 마모 ${wfHi.wearMultiplier}<${wfLo.wearMultiplier}`,
  );
  const un = assignEmployee(asg.state, "emp-1", null);
  check(un.ok && un.state.employees[0].assignedMachineId === null && un.state.employees[0].status === "idle" && getMachineWorkforce(un.state, "cutter-1").count === 0, "배정 해제 → 대기 · 인력 효과 해제");
  check(!assignEmployee(s0, "emp-1", "no-such-machine").ok, "없는 기계 배치 거부");
  check(computeEfficiency({ skill: 100, rank: "팀장", satisfaction: 100, fatigue: 0, personality: "성실" }) === EMPLOYEE_ECONOMY.efficiencyMax && computeEfficiency({ skill: 0, rank: "사원", satisfaction: 0, fatigue: 100, personality: "까다로움" }) === EMPLOYEE_ECONOMY.efficiencyMin, "효율 경계 0.7 ~ 1.4 클램프");

  // 8-8. 부서 이동 · 교대
  const dept = transferEmployee(s0, "emp-1", "maintenance");
  check(dept.ok && dept.state.employees[0].department === "maintenance" && dept.state.employees[0].role === "maintenance", "부서 이동: 생산부 → 설비보전 (직무도 설비정비로 변경)");
  check(!transferEmployee(s0, "emp-1", "production").ok, "같은 부서 이동 거부");
  const shiftNight = setEmployeeShift(s0, "emp-2", "night");
  check(shiftNight.ok && shiftNight.state.employees[1].shift === "night" && shiftNight.state.employees[1].status === "resting", "교대 변경: emp-2 야간 → 08시 현재 휴식중");
  const at22: FactoryEmpireState = { ...shiftNight.state, clock: { ...shiftNight.state.clock, tickOfDay: 21 * 240 } };
  const after22 = advanceTicks(at22, 240);
  check(after22.clock.tickOfDay === 22 * 240 && after22.employees[1].status === "idle" && after22.employees[0].status === "resting", "22시: 야간 직원 근무 시간(대기) · 주간 직원 휴식중");
  const shiftRest = setEmployeeShift(s0, "emp-2", "rest");
  check(shiftRest.ok && shiftRest.state.employees[1].status === "resting", "교대 휴식 → 휴식중");

  // 8-9. 피로도 · 휴게실 휴식 · 만족도
  const work4h = advanceTicks(s0, 4 * 240);
  check(
    approx(work4h.employees[0].fatigue, 8 + 4 * EMPLOYEE_ECONOMY.fatiguePerHourIdle, 1e-6) && work4h.employees[0].fatigue > s0.employees[0].fatigue,
    `대기 4시간 → 피로도 ${s0.employees[0].fatigue} → ${work4h.employees[0].fatigue.toFixed(1)}`,
  );
  const asg4h = advanceTicks(asg.state, 4 * 240);
  check(
    approx(asg4h.employees[0].fatigue, 8 + 4 * EMPLOYEE_ECONOMY.fatiguePerHourWork, 1e-6),
    `기계 배치 근무 4시간 → 피로도 ${asg4h.employees[0].fatigue.toFixed(1)} (시간당 +7.5)`,
  );
  const nearBreak: FactoryEmpireState = { ...asg.state, employees: asg.state.employees.map((e) => (e.id === "emp-1" ? { ...e, fatigue: 84.5 } : e)) };
  const afterBreak1 = advanceTicks(nearBreak, 240);
  check(afterBreak1.employees[0].onBreak === true && afterBreak1.employees[0].status === "resting" && afterBreak1.employees[0].fatigue > 85, `피로 85 이상 → 휴게실 휴식 (${afterBreak1.employees[0].fatigue.toFixed(1)}% · ${afterBreak1.employees[0].status})`);
  const rec1 = advanceTicks(afterBreak1, 240);
  check(rec1.employees[0].fatigue < afterBreak1.employees[0].fatigue, `휴게실 휴식 중 피로도 감소 (${afterBreak1.employees[0].fatigue.toFixed(1)} → ${rec1.employees[0].fatigue.toFixed(1)})`);
  check(rec1.employees[0].status === "resting" && getMachineWorkforce(rec1, "cutter-1").count === 0, "휴식 중에는 기계 인력 효과 없음");
  const lowFat: FactoryEmpireState = { ...afterBreak1, employees: afterBreak1.employees.map((e) => (e.id === "emp-1" ? { ...e, fatigue: 50.5 } : e)) };
  const backToWork = advanceTicks(lowFat, 240);
  check(backToWork.employees[0].onBreak === false && backToWork.employees[0].status === "working", "피로 50 이하 회복 → 현장 복귀(근무중)");
  check(afterBreak1.eventLog.some((e) => e.message.includes("휴게실")), "휴게실 이동 이벤트 로그 기록");
  const satUp = advanceTicks(s0, 4 * 240);
  check(satUp.employees[0].satisfaction > s0.employees[0].satisfaction, "근무 4시간 동안 만족도 소폭 상승 (정상 급여)");
  const underpaid: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-1" ? { ...e, salary: 80_000 } : e)) };
  const underRun = advanceTicks(underpaid, 8 * 240);
  check(underRun.employees[0].satisfaction < underpaid.employees[0].satisfaction, "저임금(희망 일급 미만) → 만족도 하락");

  // 8-10. 일일 급여 정산 · 현금 불변식
  const day1 = advanceTicks(s0, 5760);
  const ebD = day1.company.expenseBreakdown;
  check(day1.clock.day === 2 && ebD.payroll === 255_000, `자정 일일 급여 정산: 2명 합계 ₩255,000 (실제 ₩${ebD.payroll.toLocaleString()})`);
  check(
    approx(day1.company.totalExpenses, ebD.material + ebD.processing + ebD.assembly + ebD.utilities + ebD.rent + ebD.capital + ebD.power + ebD.maintenance + ebD.payroll + ebD.logistics, 1e-6) &&
      day1.company.cash === INITIAL_CASH + day1.company.totalRevenue - day1.company.totalExpenses,
    "1일 정산 후 총비용 = 세부 합계(인건비 포함) · 현금 불변식",
  );
  const atMidnight = advanceTicks(s0, 3841);
  check(atMidnight.clock.day === 2 && atMidnight.eventLog.some((e) => e.message.includes("일일 정산")), "급여 정산 이벤트 로그 기록 (자정 직후)");
  check(day1.employees.length === 2 && day1.employees.every((e) => e.dangerHours === 0), "1일 경과 — 자발 퇴사 없음 · 위험 누적 0");
  const monthlyState: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-2" ? { ...e, payType: "monthly", salary: 3_000_000 } : e)) };
  check(getEmployeeDailyPay(monthlyState.employees[1]) === 100_000 && getDailyPayrollTotal(monthlyState) === 220_000, "월급제 일 정산 = 월급 ÷ 30 (₩3,000,000 → ₩100,000/일)");
  const monthlyDay = advanceTicks(monthlyState, 5760);
  check(monthlyDay.company.expenseBreakdown.payroll === 220_000, "월급제 포함 자정 정산 ₩220,000");
  const day3 = advanceTicks(s0, 3 * 5760);
  check(day3.clock.day === 4 && day3.company.expenseBreakdown.payroll === 255_000 * 3 && day3.company.cash === INITIAL_CASH + day3.company.totalRevenue - day3.company.totalExpenses, `3일 정산 누적 인건비 ₩${(255_000 * 3).toLocaleString()} · 현금 불변식`);

  // 8-11. 퇴사 위험 — 만족도 20 미만 지속 → 경고 → 자발 퇴사
  const lowSat: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-1" ? { ...e, satisfaction: 15 } : e)) };
  const warnAt3 = advanceTicks(lowSat, 3 * 240);
  check(warnAt3.employees.length === 2 && warnAt3.employees[0].dangerHours === 3 && warnAt3.employees[0].status === "resign_risk", "만족도 15 · 3시간 → 퇴사 위험 누적 3 · 상태 퇴사위험");
  check(!lowSat.eventLog.concat(warnAt3.eventLog).some((e) => e.message.includes("퇴사 위험 경고")), "3시간(경고 전)에는 경고 로그 없음");
  const warnAt4 = advanceTicks(lowSat, 4 * 240);
  check(
    warnAt4.employees.length === 2 && warnAt4.employees[0].dangerHours === 4 && warnAt4.eventLog.some((e) => e.message.includes("퇴사 위험 경고")),
    "4시간 지속 → 퇴사 위험 경고 로그",
  );
  const quitAt10 = advanceTicks(lowSat, 10 * 240);
  check(quitAt10.employees.length === 1 && !quitAt10.employees.some((e) => e.id === "emp-1") && quitAt10.eventLog.some((e) => e.message.includes("자발적 퇴사")), "10시간 지속 → 자발 퇴사 (직원 제외 · 로그)");
  const rescue = negotiateSalary(warnAt4, "emp-1");
  const afterRescue = advanceTicks(rescue.state, 240);
  check(afterRescue.employees[0].dangerHours === 3 && afterRescue.employees[0].status !== "resign_risk" && afterRescue.employees[0].satisfaction > warnAt4.employees[0].satisfaction, "급여 협상으로 만족도 회복 → 위험 누적 감소 · 위험 상태 해소");
  // 피로도 100 지속 → 경고 → 자발 퇴사
  const burnt: FactoryEmpireState = { ...s0, employees: s0.employees.map((e) => (e.id === "emp-1" ? { ...e, fatigue: 100 } : e)) };
  const burnt4 = advanceTicks(burnt, 4 * 240);
  check(burnt4.employees[0].fatigue === 100 && burnt4.employees[0].dangerHours === 4 && burnt4.employees[0].status === "resign_risk" && burnt4.eventLog.some((e) => e.message.includes("퇴사 위험 경고")), "피로도 100 지속 4시간 → 경고 · 상태 퇴사위험");
  const burnt10 = advanceTicks(burnt, 10 * 240);
  check(burnt10.employees.length === 1 && burnt10.eventLog.some((e) => e.message.includes("자발적 퇴사")) && burnt10.eventLog.some((e) => e.message.includes("피로도 100 지속")), "피로도 100 지속 10시간 → 자발 퇴사");

  // 8-12. 급여 협상 · 해고 · 디스패처
  const raise = negotiateSalary(s0, "emp-1");
  check(
    raise.ok && raise.state.employees[0].salary === 132_000 && raise.state.employees[0].satisfaction === 86 && raise.state.company.cash === s0.company.cash,
    "급여 협상: 일급 ₩120,000→₩132,000(+10%) · 만족도 +14 · 즉시 자금 차감 없음",
  );
  const fire1 = fireEmployee(s0, "emp-1");
  check(
    fire1.ok && fire1.cost === 1_200_000 && fire1.state.employees.length === 1 && !fire1.state.employees.some((e) => e.id === "emp-1") && fire1.state.company.cash === s0.company.cash - 1_200_000 && fire1.state.company.expenseBreakdown.payroll === 1_200_000,
    "해고: 퇴직금 10일분 ₩1,200,000 차감 · 직원 제외 · 인건비 기록",
  );
  check(Boolean(fire1.state.eventLog[0]?.message.includes("해고")), "해고 이벤트 로그 기록");
  check(!fireEmployee({ ...s0, company: { ...s0.company, cash: 100 } }, "emp-1").ok, "자금 부족 시 해고 거부");
  check(!fireEmployee(s0, "emp-99").ok, "없는 직원 해고 거부");
  const disp = applyStaffOp(s0, { type: "assign-dept", employeeId: "emp-1", department: "office" });
  check(disp.ok && disp.state.employees[0].department === "office" && disp.state.employees[0].role === "office", "applyStaffOp 디스패처: assign-dept → 인사·사무(사무관리)");
  check(!applyStaffOp(s0, { type: "raise", employeeId: "emp-99" }).ok, "applyStaffOp: 없는 직원 조작 거부");

  // 8-13. 상세 뷰 · 요약
  const view = getEmployeeDetail(s0, "emp-1")!;
  check(
    !!view && view.dailyPay === 120_000 && view.expectedDailyPay === 118_000 && view.assignedMachineName === null && view.nextRank === "대리" && !view.promoteReady && view.trainCost === 150_000 && view.raiseTarget === 132_000 && view.fireSeverance === 1_200_000 && !view.trainDisabled && !view.fireDisabled,
    "직원 상세 뷰: 일급·희망 일급·승진 조건·교육비·협상 후 급여·퇴직금",
  );
  check(getEmployeeDetail(s0, "emp-99") === null, "없는 직원 상세 → null");
  const viewRisk = getEmployeeDetail(burnt4, "emp-1")!;
  check(!!viewRisk.warning && viewRisk.statusTone === "bad" && viewRisk.statusLabel === "퇴사위험", "위험 직원 상세: 경고 문구·퇴사위험 배지");
  const viewWorking = getEmployeeDetail(asg.state, "emp-1")!;
  check(viewWorking.assignedMachineName === "CNC 절단기 #1" && viewWorking.statusLabel === "근무중" && viewWorking.statusTone === "good", "배치 직원 상세: 담당 기계 · 근무중");
  // 8-14. 기계 철거 시 직원 배정 자동 해제 (저장 검증 통과)
  const placed = placeStructure(s0, "press", 6.0, -1.0, 0);
  const withPress = assignEmployee(placed.state, "emp-1", placed.machineId!);
  const demo = demolishStructure(withPress.state, placed.builtId!);
  check(demo.ok && demo.state.employees[0].assignedMachineId === null, "설치 기계 철거 → 배정 직원 자동 해제");
  let demoValid = true;
  try {
    validateStateObject(clone(demo.state));
  } catch {
    demoValid = false;
  }
  check(demoValid, "철거 후 세이브 검증 통과 (존재하지 않는 기계 배정 없음)");
}

/* ────────────────────────── 9. Phase 7 — 다품종·품질 등급·시장/경기·대출/신용도·법인세·마이그레이션 ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

  // 9-1. 초기 시장·품질·재무 기본값
  check(
    s0.economy.cycle === "stable" && s0.economy.materialPrice === 4_500 && s0.economy.demandMultiplier === 1 && s0.economy.qualityGrade === "A",
    "초기 시장: 1일차 안정(cycle 1~3일) · 원자재 ₩4,500 · 수요 ×1.00 · 품질 A",
  );
  check(
    s0.economy.cycleStartDay === 1 && s0.economy.cycleEndDay === 3 && s0.economy.nextTaxDay === 8 && s0.economy.qWindowInspected === 0 && s0.economy.bankruptcyWarned === false,
    "초기 경제 상태: 사이클 1~3일 · 첫 법인세 8일차 · 품질 구간 0 · 파산 경고 해제",
  );
  check(
    s0.finance.creditScore === 70 && s0.finance.loanBalance === 0 && s0.finance.totalBorrowed === 0 && s0.finance.totalRepaid === 0 && s0.finance.loanCount === 0,
    "초기 재무: 신용도 70 · 대출 0 · 누적 대출/상환 0",
  );
  check(s0.company.expenseBreakdown.interest === 0 && s0.company.expenseBreakdown.tax === 0, "초기 expenseBreakdown.interest·tax = 0");
  check(
    s0.productStock["hb-100"] === 0 && s0.productStock["hp-200"] === 0 && s0.productStock["he-300"] === 0,
    "초기 제품별 보관 재고 0 (hb-100 / hp-200 / he-300)",
  );
  check(getInterestRate(70) === 5.7 && getInterestRate(100) === 4.5 && getInterestRate(0) === 8.5 && getInterestRate(40) === 6.9, "신용도별 연이율: 100→4.5% · 70→5.7% · 40→6.9% · 0→8.5%");
  const mg0 = getProductMargin(s0);
  check(
    mg0.productId === "hb-100" && mg0.unitPrice === 15_000 && mg0.materialCost === 4_500 && mg0.processingCost === 1_500 && mg0.assemblyCost === 3_000 && mg0.unitCost === 9_000 && mg0.margin === 6_000 && approx(mg0.rate, 0.4),
    "HB-100 개당 마진: ₩15,000 − (자재 ₩4,500 + 가공 ₩1,500 + 조립 ₩3,000) = ₩6,000 (40%)",
  );

  // 9-2. 제품 카탈로그 3종
  check(
    PRODUCTS.length === 3 && PRODUCTS.map((p) => p.code).join(",") === "HB-100,HP-200,HE-300",
    "생산 가능 제품 3종: HB-100 · HP-200 유압 하우징 · HE-300 정밀 모듈",
  );
  check(
    PRODUCTS[0].unitPrice === 15_000 && PRODUCTS[1].unitPrice === 34_000 && PRODUCTS[2].unitPrice === 62_000 && PRODUCTS[0].batchSize === 5 && PRODUCTS[1].batchSize === 4 && PRODUCTS[2].batchSize === 3,
    "제품별 판매가(₩15,000 / ₩34,000 / ₩62,000) · 배치(5 / 4 / 3개)",
  );
  check(
    PRODUCTS[0].rawPerUnit === 1 && PRODUCTS[1].rawPerUnit === 2 && PRODUCTS[2].rawPerUnit === 3,
    "제품별 원자재 투입량: HB-100 1개 · HP-200 2개 · HE-300 3개",
  );
  const mgHp = getProductMargin(s0, "hp-200");
  const mgHe = getProductMargin(s0, "he-300");
  check(
    mgHp.unitCost === 19_000 && mgHp.margin === 15_000 && mgHe.unitCost === 31_000 && mgHe.margin === 31_000,
    "제품별 개별 마진: HP-200 원가 ₩19,000·마진 ₩15,000 / HE-300 원가 ₩31,000·마진 ₩31,000",
  );
  check(getProduct("zz-999") === undefined && getActiveProduct(s0).id === "hb-100", "미존재 제품 → undefined · 기본 활성 제품 HB-100");

  // 9-3. 제품 해금 조건 & 생산품 전환 (재고 교체)
  check(
    !getProductUnlock(s0, "hp-200").unlocked && getProductUnlock(s0, "hp-200").reason!.includes("프레스") && !getProductUnlock(s0, "he-300").unlocked && getProductUnlock(s0, "he-300").reason!.includes("포장기"),
    "해금 전: HP-200 '프레스 또는 CNC 가공기 설치 필요' · HE-300 '자동 포장기 설치 필요'",
  );
  check(!switchProduct(s0, "hp-200").ok && !switchProduct(s0, "he-300").ok, "설비 없는 상태에서 HP-200·HE-300 전환 거부");
  check(getProductUnlock(s0, "hb-100").unlocked === true && !switchProduct(s0, "hb-100").ok, "HB-100은 기본 해금 · 이미 생산 중이면 전환 거부");
  check(!switchProduct(s0, "nope" as never).ok, "없는 제품 id 전환 거부");

  const pressPos = findInitialPlacement(s0, "press")!;
  const placedPress = placeStructure(s0, "press", pressPos.x, pressPos.z, 0);
  check(placedPress.ok, `프레스 설치 (${pressPos.x}m, ${pressPos.z}m)`);
  const stPress = placedPress.state;
  check(getProductUnlock(stPress, "hp-200").unlocked === true && getProductUnlock(stPress, "he-300").unlocked === false, "프레스 설치 후: HP-200 해금 · HE-300은 여전히 잠김");
  const sw = switchProduct(stPress, "hp-200");
  check(
    sw.ok && sw.state.production.productId === "hp-200" && sw.state.productStock["hb-100"] === 3 && sw.state.inventory.finishedGoods === 0 && sw.state.productStock["hp-200"] === 0,
    "HB-100 → HP-200 전환: 완제품 3개는 hb-100 보관 재고로 이동 · 활성 재고 0",
  );
  check(sw.state.eventLog[0].message.includes("생산품 전환") && sw.state.eventLog[0].message.includes("HP-200"), "생산품 전환 이벤트 로그 기록");
  const swBack = switchProduct(sw.state, "hb-100");
  check(swBack.ok && swBack.state.production.productId === "hb-100" && swBack.state.inventory.finishedGoods === 3 && swBack.state.productStock["hb-100"] === 0, "HP-200 → HB-100 복귀: 보관 재고 3개 복원");

  const packPos = findInitialPlacement(stPress, "packager")!;
  const placedPack = placeStructure(stPress, "packager", packPos.x, packPos.z, 0);
  check(placedPack.ok && getProductUnlock(placedPack.state, "he-300").unlocked === true, `자동 포장기 설치 (${packPos.x}m, ${packPos.z}m) → HE-300 해금`);

  // 9-4. 제품별 생산: 원자재 투입량·배치·매출 (HP-200: 자재 2개/개 · 배치 4 · ₩34,000)
  const cutSum = (st: FactoryEmpireState) => st.machines.filter((m) => getMachineStage(m.kind) === "cut").reduce((n, m) => n + m.unitsDone, 0);
  const asmSum = (st: FactoryEmpireState) => st.machines.filter((m) => getMachineStage(m.kind) === "assemble").reduce((n, m) => n + m.unitsDone, 0);
  const hpBase: FactoryEmpireState = {
    ...switchProduct(placedPack.state, "hp-200").state,
    inventory: { ...sw.state.inventory, rawMaterial: 300, autoOrder: false, cutParts: 12, finishedGoods: 0 },
  };
  const hpRun = advanceTicks(hpBase, 480);
  check(
    cutSum(hpRun) > 0 && 300 - 2 * cutSum(hpRun) === hpRun.inventory.rawMaterial,
    `HP-200 생산: 1공정 ${cutSum(hpRun)}개 → 원자재 300 − 2×${cutSum(hpRun)} = ${hpRun.inventory.rawMaterial}개`,
  );
  check(
    hpRun.production.batchesShipped > 0 && hpRun.production.unitsShipped % 4 === 0 && hpRun.company.totalRevenue === hpRun.production.batchesShipped * 4 * 34_000,
    `HP-200 출하: ${hpRun.production.batchesShipped}배치 × 4개 × ₩34,000 = ₩${hpRun.company.totalRevenue.toLocaleString()}`,
  );
  check(
    hpRun.company.expenseBreakdown.processing === cutSum(hpRun) * PRODUCTS[1].processingCost && hpRun.company.expenseBreakdown.assembly === asmSum(hpRun) * PRODUCTS[1].assemblyCost,
    "HP-200 가공비·조립비: 제품별 단가(₩3,600 / ₩6,400)로 계산",
  );

  // HE-300: 자재 3개/개 · 배치 3 · ₩62,000
  const heBase: FactoryEmpireState = {
    ...switchProduct(placedPack.state, "he-300").state,
    inventory: { ...placedPack.state.inventory, rawMaterial: 400, autoOrder: false, cutParts: 12, finishedGoods: 0 },
  };
  const heRun = advanceTicks(heBase, 480);
  check(400 - 3 * cutSum(heRun) === heRun.inventory.rawMaterial && cutSum(heRun) > 0, `HE-300 생산: 1공정 ${cutSum(heRun)}개 → 원자재 3개씩 소모 (잔여 ${heRun.inventory.rawMaterial}개)`);
  check(
    heRun.production.batchesShipped > 0 && heRun.production.unitsShipped % 3 === 0 && heRun.company.totalRevenue === heRun.production.batchesShipped * 3 * 62_000,
    `HE-300 출하: ${heRun.production.batchesShipped}배치 × 3개 × ₩62,000 = ₩${heRun.company.totalRevenue.toLocaleString()}`,
  );
  check(
    heRun.company.expenseBreakdown.processing === cutSum(heRun) * PRODUCTS[2].processingCost && heRun.company.expenseBreakdown.assembly === asmSum(heRun) * PRODUCTS[2].assemblyCost,
    "HE-300 가공비·조립비: 제품별 단가(₩6,200 / ₩11,300)로 계산",
  );
  check(heRun.company.cash === INITIAL_CASH + heRun.company.totalRevenue - heRun.company.totalExpenses, "제품 전환·생산 후에도 현금 불변식 유지");

  // 9-5. 품질 등급 판정 (순수 함수 · 최근 불량률 + 품질검사 숙련도)
  check(
    evaluateQualityGrade(0, 100, 0) === "S" && evaluateQualityGrade(3, 100, 0) === "A" && evaluateQualityGrade(5, 100, 0) === "B" && evaluateQualityGrade(4, 100, 0) === "A",
    "품질 등급 판정(숙련도 0): 불량률 0%→S · 3%→A · 4%→A · 5%→B",
  );
  check(
    evaluateQualityGrade(5, 100, 100) === "A" && evaluateQualityGrade(2, 100, 100) === "S" && evaluateQualityGrade(9, 100, 100) === "A",
    "품질 숙련도 100 보정(×0.5): 5%→2.5% A · 2%→1% S · 9%→4.5% A",
  );
  check(
    approx(getQualityDefectAdjustment(0), 1) && approx(getQualityDefectAdjustment(50), 0.75) && approx(getQualityDefectAdjustment(100), 0.5) && approx(getQualityStaffSkill(s0), 50),
    "품질 숙련도 보정 계수 1.0 → 0.75(50) → 0.5(100) · 초기 품질검사 직원 숙련도 50",
  );
  check(QUALITY_GRADE_MULTIPLIER.S === 1.12 && QUALITY_GRADE_MULTIPLIER.A === 1.0 && QUALITY_GRADE_MULTIPLIER.B === 0.92, "품질 등급 단가 배율: S +12% · A +0% · B −8%");
  const nearWin: FactoryEmpireState = { ...s0, economy: { ...s0.economy, qWindowInspected: 99, qWindowDefects: 0, qualityGrade: "A" } };
  const recS = recordInspection(nearWin, false);
  check(
    recS.evaluated && recS.grade === "S" && recS.changed === true && nearWin.economy.qualityGrade === "S" && nearWin.economy.qWindowInspected === 0 && nearWin.economy.qWindowDefects === 0,
    "검사 구간 100개 완료(불량 0) → S등급 재판정 · 구간 초기화",
  );
  check(nearWin.eventLog[0].message.includes("품질 등급 A → S") && nearWin.eventLog[0].message.includes("+12%"), "품질 등급 상승 이벤트 로그 기록");
  const nearWinBad: FactoryEmpireState = { ...s0, economy: { ...s0.economy, qWindowInspected: 99, qWindowDefects: 20, qualityGrade: "A" } };
  const recB = recordInspection(nearWinBad, true);
  check(recB.evaluated && recB.grade === "B" && nearWinBad.economy.qualityGrade === "B", "검사 구간 불량 21/100(21% × 0.75 = 15.8%) → B등급");
  const notYet: FactoryEmpireState = { ...s0, economy: { ...s0.economy, qWindowInspected: 40, qWindowDefects: 1 } };
  const recN = recordInspection(notYet, false);
  check(!recN.evaluated && notYet.economy.qWindowInspected === 41 && notYet.economy.qWindowDefects === 1 && notYet.economy.qualityGrade === "A", "구간 미완료(41/100): 등급 유지 · 카운터만 누적");

  // 9-6. 품질 등급이 실제 출하 단가에 반영
  const sGradeS: FactoryEmpireState = { ...s0, economy: { ...s0.economy, qualityGrade: "S" } };
  const sGradeB: FactoryEmpireState = { ...s0, economy: { ...s0.economy, qualityGrade: "B" } };
  check(
    getEffectiveUnitPrice(sGradeS).unitPrice === 16_800 && getEffectiveUnitPrice(sGradeB).unitPrice === 13_800 && getEffectiveUnitPrice(s0).unitPrice === 15_000,
    "적용 단가: S ₩16,800 (+12%) · A ₩15,000 · B ₩13,800 (−8%)",
  );
  const run60S = advanceTicks(sGradeS, 60);
  const run60B = advanceTicks(sGradeB, 60);
  check(
    run60S.production.batchesShipped === 1 && run60S.company.totalRevenue === 84_000 && run60S.eventLog[0].amount === 84_000 && run60S.eventLog[0].message.includes("품질 S"),
    "S등급 출하: 배치 5개 × ₩16,800 = ₩84,000 입금 (로그에 품질 S)",
  );
  check(run60B.production.batchesShipped === 1 && run60B.company.totalRevenue === 69_000 && run60B.eventLog[0].amount === 69_000, "B등급 출하: 배치 5개 × ₩13,800 = ₩69,000 입금");
  const run60A = advanceTicks(s0, 60);
  check(run60A.company.totalRevenue === 75_000, "A등급(기본) 출하: 배치 5개 × ₩15,000 = ₩75,000");

  // 9-7. 시장 가격 변동 · 경기 사이클 (결정적 시드 · 3/5일 주기)
  const day2 = getMarketForDay(2);
  check(day2.materialPrice !== 4_500 && day2.demandMultiplier !== 1, `2일차 시세·수요 변동: ₩${day2.materialPrice} · ×${day2.demandMultiplier}`);
  check(JSON.stringify(getMarketForDay(17)) === JSON.stringify(getMarketForDay(17)) && JSON.stringify(getMarketForDay(40)) === JSON.stringify(getMarketForDay(40)), "결정적 시드: 같은 일차 → 항상 같은 시세·수요·사이클");
  let rangeOk = true;
  let cycleOk = true;
  let continuityOk = true;
  let sawBoom = false;
  let sawRecession = false;
  let sawStable = false;
  for (let d = 1; d <= 90; d++) {
    const m = getMarketForDay(d);
    if (m.materialPrice < 3_800 || m.materialPrice > 5_400 || m.materialPrice % 10 !== 0) rangeOk = false;
    if (m.demandMultiplier < 0.9 - 1e-9 || m.demandMultiplier > 1.15 + 1e-9) rangeOk = false;
    if (m.cycleEndDay < d || m.cycleStartDay > d) cycleOk = false;
  }
  let cur = 1;
  let guard = 0;
  while (cur <= 90 && guard < 200) {
    const info = getCycleAtDay(cur);
    const len = info.endDay - info.startDay + 1;
    if (info.startDay !== cur) continuityOk = false;
    if (len !== 3 && len !== 5) cycleOk = false;
    if (info.endDay > 90) break;
    if (info.cycle === "boom") sawBoom = true;
    if (info.cycle === "recession") sawRecession = true;
    if (info.cycle === "stable") sawStable = true;
    cur = info.endDay + 1;
    guard += 1;
  }
  check(rangeOk, "90일 시세 ₩3,800~₩5,400(10원 단위) · 수요 배율 ×0.90~×1.15 범위 유지");
  check(cycleOk && continuityOk, "경기 사이클: 3일 또는 5일 주기 · 빈틈없이 이어짐");
  check(sawStable && sawBoom && sawRecession, "90일 안에 안정·호황·침체 사이클이 모두 등장");
  check(CYCLE_META.boom.demandBase > 1 && CYCLE_META.recession.demandBase < 1 && CYCLE_META.boom.materialFactor > 1 && CYCLE_META.recession.materialFactor < 1, "호황: 수요·시세 ↑ / 침체: 수요·시세 ↓ / 안정: 기준");

  // 자정 시장 갱신 + 자동 발주가 오늘 시세로 결제
  const nearMid: FactoryEmpireState = { ...s0, clock: { ...s0.clock, tickOfDay: 5759 }, inventory: { ...s0.inventory, rawMaterial: 10, autoOrder: true } };
  const day2State = advanceTicks(nearMid, 1);
  check(
    day2State.clock.day === 2 && day2State.economy.materialPrice === day2.materialPrice && day2State.economy.demandMultiplier === day2.demandMultiplier && day2State.economy.cycle === day2.cycle,
    `자정 갱신: 2일차 시세 ₩${day2.materialPrice} · 수요 ×${day2.demandMultiplier} · 경기 ${day2.cycle}`,
  );
  check(
    day2State.company.expenseBreakdown.material === 100 * day2.materialPrice && day2State.inventory.rawMaterial === 110 && day2State.eventLog.some((e) => e.message.includes("자동 입고") && e.message.includes("시세")),
    `자동 발주 100개: 2일차 시세 ₩${day2.materialPrice} × 100 = ₩${(100 * day2.materialPrice).toLocaleString()} 결제`,
  );
  const marketHi: FactoryEmpireState = { ...s0, economy: { ...s0.economy, materialPrice: 5_200, demandMultiplier: 1.12 } };
  const buyHi = buyRawMaterial({ ...marketHi, inventory: { ...marketHi.inventory, rawMaterial: 0, autoOrder: false } }, 50);
  check(buyHi.ok && buyHi.cost === 260_000 + getTransportCost(marketHi, "raw_order", 50) && buyHi.state.company.expenseBreakdown.material === 260_000, "수동 발주 50개: 오늘 시세 ₩5,200 × 50 = ₩260,000 + 운송비");
  const shipHi = advanceTicks(marketHi, 60);
  check(shipHi.company.totalRevenue === 5 * Math.round(15_000 * 1.12) && shipHi.eventLog[0].amount === 84_000, "수요 ×1.12 출하: 개당 ₩16,800 × 5 = ₩84,000");
  const recvDet = getFacilityDetail(marketHi, "zone-receiving")!;
  check(!!recvDet.procurement && recvDet.procurement.unitPrice === 5_200 && recvDet.procurement.buy50.cost === 260_000, "입고 존 상세: 시세 ₩5,200 반영 (50개 ₩260,000)");

  // 9-8. 은행 대출 실행 · 상환 · 신용도
  const loan10 = takeLoan(s0, 10_000_000);
  check(
    loan10.ok && loan10.state.company.cash === 60_000_000 && loan10.state.finance.loanBalance === 10_000_000 && loan10.state.finance.totalBorrowed === 10_000_000 && loan10.state.finance.loanCount === 1,
    "대출 실행 ₩1,000만: 자금 5,000만→6,000만 · 잔액/누적 ₩1,000만",
  );
  check(loan10.state.finance.creditScore === 68 && loan10.state.eventLog[0].amount === 10_000_000 && loan10.state.eventLog[0].message.includes("대출 실행"), "대출 실행: 신용도 70→68 (−0.2/₩100만) · 로그 +₩1,000만");
  const loan25 = takeLoan(s0, 25_000_000);
  const loan50 = takeLoan(s0, 50_000_000);
  check(loan25.ok && loan25.state.finance.creditScore === 65 && loan50.ok && loan50.state.finance.creditScore === 60, "대출 실행: ₩2,500만 → 신용도 65 · ₩5,000만 → 신용도 60");
  check(!takeLoan(s0, 12_345_678).ok, "지원하지 않는 대출 금액 거부");
  check(!takeLoan({ ...s0, finance: { ...s0.finance, creditScore: 59 } }, 50_000_000).ok, "신용도 59 < 60 → ₩5,000만 대출 거부");
  check(!takeLoan({ ...s0, finance: { ...s0.finance, creditScore: 39 } }, 25_000_000).ok && !takeLoan({ ...s0, finance: { ...s0.finance, creditScore: 19 } }, 10_000_000).ok, "신용도 39 → ₩2,500만 거부 · 신용도 19 → ₩1,000만 거부");
  const atCap = takeLoan(loan50.state, 25_000_000);
  check(atCap.ok && atCap.state.finance.loanBalance === 75_000_000, "잔액 5,000만 + 2,500만 = 7,500만 (한도 8,000만 이내) 실행");
  check(!takeLoan(atCap.state, 10_000_000).ok && atCap.state.finance.loanBalance === 75_000_000, "한도 초과(7,500만 + 1,000만 > 8,000만) 거부");

  const rep1 = repayLoan(loan10.state, 1_000_000);
  check(
    rep1.ok && rep1.state.company.cash === 59_000_000 && rep1.state.finance.loanBalance === 9_000_000 && rep1.state.finance.totalRepaid === 1_000_000 && rep1.state.company.totalExpenses === 0,
    "부분 상환 ₩100만: 자금 6,000만→5,900만 · 잔액 900만 · 비용(손익) 불변",
  );
  check(rep1.state.finance.creditScore === 68.5 && rep1.state.eventLog[0].amount === -1_000_000 && rep1.state.eventLog[0].message.includes("상환"), "부분 상환: 신용도 68→68.5 (+0.5/₩100만) · 로그 −₩100만");
  const repFull = repayLoan(rep1.state, "full");
  check(
    repFull.ok && repFull.state.finance.loanBalance === 0 && repFull.state.finance.totalRepaid === 10_000_000 && repFull.state.company.cash === 50_000_000 && repFull.state.finance.creditScore === 73,
    "전액 상환: 잔액 0 · 누적 상환 ₩1,000만 · 자금 5,000만 복귀 · 신용도 68.5→73 (+4.5)",
  );
  check(!repayLoan(repFull.state, 1_000_000).ok, "잔액 0에서 상환 거부");
  check(!repayLoan({ ...loan10.state, company: { ...loan10.state.company, cash: 100 } }, 1_000_000).ok, "자금 부족 시 상환 거부");
  const dispFin = applyFinanceOp(s0, { type: "take-loan", amount: 10_000_000 });
  const dispFin2 = applyFinanceOp(dispFin.state, { type: "repay-loan", amount: "full" });
  check(dispFin.ok && dispFin2.ok && dispFin2.state.finance.loanBalance === 0, "applyFinanceOp 디스패처: 대출 실행 → 전액 상환");
  const offers = getLoanOffers(loan10.state);
  check(offers.length === 3 && offers[0].enabled && offers[0].rate === 5.8 && offers[0].dailyInterest === Math.round((10_000_000 * 0.058) / 365), "대출 상품 3종 · 현재 신용도 기준 연이율·일 이자 표시");
  const plan0 = getRepayPlan(s0);
  check(plan0.balance === 0 && !plan0.partialEnabled && !plan0.fullEnabled && plan0.partialReason !== undefined, "대출 없음: 부분/전액 상환 비활성 + 사유");

  // 9-9. 일일 대출 이자 자동 납부 · 신용도 변동 · 현금 불변식(재무 포함)
  const expectDaily = Math.round((25_000_000 * (getInterestRate(65) / 100)) / 365);
  check(getDailyInterest(loan25.state) === expectDaily && expectDaily === 4_041, `일일 이자 = ₩2,500만 × 5.9% ÷ 365 = ₩${expectDaily.toLocaleString()}`);
  check(getDailyInterest(s0) === 0, "대출 없으면 일일 이자 0");
  const loanMid = advanceTicks(loan25.state, 3840);
  check(loanMid.clock.day === 2 && loanMid.company.expenseBreakdown.interest === expectDaily, `자정 이자 자동 납부: expenseBreakdown.interest = ₩${loanMid.company.expenseBreakdown.interest.toLocaleString()}`);
  check(loanMid.eventLog.some((e) => e.message.includes("대출 이자 일일 납부")), "이자 납부 이벤트 로그 기록");
  check(loanMid.finance.creditScore === 65.2, "정상 이자 납부 1일 → 신용도 65 → 65.2 (+0.2)");
  check(
    loanMid.company.cash === INITIAL_CASH + loanMid.company.totalRevenue - loanMid.company.totalExpenses + loanMid.finance.totalBorrowed - loanMid.finance.totalRepaid,
    "현금 불변식(재무 포함): 현금 = 초기 + 매출 − 비용 + 대출 실행 − 원금 상환",
  );
  const overdueState: FactoryEmpireState = {
    ...loan25.state,
    machines: loan25.state.machines.map((m) => ({ ...m, enabled: false })),
    company: { ...loan25.state.company, cash: 1_000 },
  };
  const overdueMid = advanceTicks(overdueState, 3840);
  check(
    overdueMid.clock.day === 2 && overdueMid.company.cash < 0 && overdueMid.finance.creditScore === 62.5 && overdueMid.eventLog.some((e) => e.message.includes("연체 위험")),
    "자정 자금 마이너스(연체): 신용도 65 → 62.5 (−2.5) · 연체 위험 로그",
  );
  const noLoanIdle: FactoryEmpireState = { ...s0, machines: s0.machines.map((m) => ({ ...m, enabled: false })) };
  check(advanceTicks(noLoanIdle, 3840).finance.creditScore === 70.1, "무대출 정상 운영 1일 → 신용도 70 → 70.1 (+0.1 회복)");

  // 9-10. 주간 법인세 정산 (7일마다 · 간이 세율 10% · 흑자만)
  check(getNextTaxDay(1) === 8 && getNextTaxDay(7) === 8 && getNextTaxDay(8) === 15 && getNextTaxDay(9) === 15 && getNextTaxDay(15) === 22, "다음 법인세 정산일: 1·7→8일 · 8·9→15일 · 15→22일");
  const toDay8 = 3840 + 6 * 5760;
  const day8 = advanceTicks(s0, toDay8);
  const tax8 = day8.company.expenseBreakdown.tax;
  // 자정 법인세 정산 직후 같은 틱에서 00:00 관리·전기료(₩4,000)가 부과되므로 그만큼은 정산 시점 비용에서 제외
  const expectedTax8 = Math.round((day8.company.totalRevenue - (day8.company.totalExpenses - tax8 - ECONOMY.utilitiesPerHour)) * 0.1);
  check(day8.clock.day === 8 && day8.economy.taxSettlements === 1 && day8.economy.nextTaxDay === 15, "8일차 자정 첫 주간 법인세 정산 · 다음 정산 15일차");
  check(tax8 > 0 && tax8 === expectedTax8 && day8.economy.lastTaxAmount === tax8, `법인세 = 주간 과세표준 × 10% = ₩${tax8.toLocaleString()}`);
  const taxManualBase: FactoryEmpireState = {
    ...s0,
    company: { ...s0.company, expenseBreakdown: { ...s0.company.expenseBreakdown }, totalRevenue: 10_000_000, totalExpenses: 4_000_000, cash: 50_000_000 },
    economy: { ...s0.economy, taxLastRevenue: 0, taxLastExpense: 0, nextTaxDay: 2 },
    clock: { ...s0.clock, day: 2 },
  };
  const t1 = clone(taxManualBase);
  const manualTax1 = settleWeeklyTax(t1);
  check(
    manualTax1 === 600_000 && t1.company.expenseBreakdown.tax === 600_000 && t1.company.totalExpenses === 4_600_000 && t1.company.cash === 49_400_000 && t1.economy.nextTaxDay === 8 && t1.economy.taxLastRevenue === 10_000_000 && t1.economy.taxLastExpense === 4_000_000 && t1.economy.taxSettlements === 1,
    "법인세 직접 정산: (매출 ₩1,000만 − 비용 ₩400만) × 10% = ₩600,000 · 총비용/현금 반영 · 다음 정산 8일차",
  );
  const t2 = clone(t1);
  t2.clock = { ...t2.clock, day: 15 };
  t2.company = { ...t2.company, totalRevenue: 12_000_000, totalExpenses: 5_600_000 };
  const manualTax2 = settleWeeklyTax(t2);
  check(manualTax2 === 100_000 && t2.economy.taxSettlements === 2 && t2.economy.taxLastRevenue === 12_000_000 && t2.economy.taxLastExpense === 5_000_000 && t2.economy.nextTaxDay === 22, "2차 정산: 증분 손익 (매출 +₩200만 − 비용 +₩100만) × 10% = ₩100,000");
  check(s0.company.expenseBreakdown.tax === 0 && s0.economy.taxSettlements === 0, "직접 정산 테스트가 초기 상태(s0)를 오염시키지 않음");
  check(day8.eventLog.some((e) => e.message.includes("주간 법인세 정산")) || day8.eventLog[0].message.includes("법인세"), "법인세 정산 이벤트 로그 기록");
  check(
    day8.company.cash === INITIAL_CASH + day8.company.totalRevenue - day8.company.totalExpenses && approx(day8.company.totalExpenses, getFinanceSummary(day8).rows.reduce((a, r) => a + r.amount, 0), 1e-6),
    "법인세 포함 총비용 = 세부 합계 · 현금 불변식 유지",
  );
  const lossState: FactoryEmpireState = {
    ...s0,
    clock: { ...s0.clock, tickOfDay: 5759 },
    economy: { ...s0.economy, nextTaxDay: 2 },
    machines: s0.machines.map((m) => ({ ...m, enabled: false })),
  };
  const lossMid = advanceTicks(lossState, 1);
  check(lossMid.company.expenseBreakdown.tax === 0 && lossMid.economy.taxSettlements === 1 && lossMid.economy.lastTaxAmount === 0 && lossMid.eventLog.some((e) => e.message.includes("법인세")), "결손 주간: 법인세 0원 · 정산 기록만 남김");
  const taxDay2 = advanceTicks({ ...s0, economy: { ...s0.economy, nextTaxDay: 2 } }, 3840);
  check(taxDay2.economy.taxSettlements === 1 && taxDay2.company.expenseBreakdown.tax > 0, "흑자 주간 1회 정산: 법인세 > 0 · taxSettlements 1");

  // 9-11. 파산 위험 경고 (강제 게임오버 없음)
  check(isBankruptcyRisk({ company: { cash: -5_000_000 } } as FactoryEmpireState) && isBankruptcyRisk({ company: { cash: -6_000_000 } } as FactoryEmpireState) && !isBankruptcyRisk({ company: { cash: -4_999_999 } } as FactoryEmpireState) && !isBankruptcyRisk(s0), "파산 위험 조건: 자금 ≤ −₩5,000,000");
  const dead: FactoryEmpireState = {
    ...s0,
    machines: s0.machines.map((m) => ({ ...m, enabled: false })),
    company: { ...s0.company, cash: -6_000_000 },
  };
  const deadMid = advanceTicks(dead, 3840);
  check(
    deadMid.clock.day === 2 && deadMid.economy.bankruptcyWarned === true && deadMid.eventLog.some((e) => e.message.includes("파산 위험")) && deadMid.company.cash <= -5_000_000,
    "자금 −₩5,000,000 이하 자정 → 파산 위험 경고 로그 1회 · 게임은 계속 진행",
  );
  check(isBankruptcyRisk(deadMid) && deadMid.machines.length === 2 && deadMid.clock.day === 2, "파산 위험 상태에서도 강제 종료 없음 · 경고 배지 조건 유지");
  check(deadMid.finance.creditScore === 68.5, "무대출 + 자금 마이너스 1일 → 신용도 70 → 68.5 (−1.5)");
  const recovered: FactoryEmpireState = { ...deadMid, company: { ...deadMid.company, cash: 2_000_000, totalRevenue: 10_000_000 } };
  const recMid = advanceTicks({ ...recovered, clock: { ...recovered.clock, tickOfDay: 5759 }, machines: recovered.machines.map((m) => ({ ...m, enabled: false })) }, 1);
  check(recMid.economy.bankruptcyWarned === false, "자금이 기준 위로 회복되면 파산 경고 상태 해제");

  // 9-12. 현금 흐름표 (getFinanceSummary) — 영업 + 재무 = 순현금흐름 · 기초 + 순현금흐름 = 기말
  const finLoan = getFinanceSummary(loan10.state);
  check(
    finLoan.financing.borrowed === 10_000_000 && finLoan.financing.repaid === 0 && finLoan.netCashFlow === finLoan.profit + 10_000_000 && finLoan.cashBalanced && finLoan.closingCash === loan10.state.company.cash && finLoan.openingCash === INITIAL_CASH,
    "현금 흐름표(대출 직후): 영업이익 + 대출 실행 ₩1,000만 = 순현금흐름 · 기초+순현금흐름=기말 ✓",
  );
  const finRep = getFinanceSummary(repFull.state);
  check(
    finRep.financing.borrowed === 10_000_000 && finRep.financing.repaid === 10_000_000 && finRep.financing.net === 0 && finRep.cashBalanced && finRep.closingCash === 50_000_000,
    "현금 흐름표(전액 상환 후): 대출 ₩1,000만 · 상환 ₩1,000만 → 재무 순 0 · 현금 불변식 ✓",
  );
  check(finLoan.rows.some((r) => r.key === "interest" && r.label.includes("이자")) && finLoan.rows.some((r) => r.key === "tax" && r.label.includes("법인세")), "손익표 비용 항목에 대출 이자·법인세 포함");
  const finMid = getFinanceSummary(loanMid);
  check(finMid.rows.find((r) => r.key === "interest")!.amount === expectDaily && finMid.cashBalanced && finMid.rows.reduce((a, r) => a + r.amount, 0) === loanMid.company.totalExpenses, "이자 납부 후 손익표: 이자 행 = 실제 납부액 · 합계 = 총비용");

  // 9-13. v0.6.0 세이브 마이그레이션 (경제·대출·신용도·제품 재고·이자/세금 기본값 보강)
  const legacy7 = clone(s0) as Record<string, any>;
  delete legacy7.economy;
  delete legacy7.finance;
  delete legacy7.productStock;
  delete legacy7.company.expenseBreakdown.interest;
  delete legacy7.company.expenseBreakdown.tax;
  legacy7.clock.day = 5;
  legacy7.clock.tickOfDay = 8 * 240;
  legacy7.company.totalRevenue = 3_000_000;
  legacy7.company.totalExpenses = 1_000_000;
  let mig7: FactoryEmpireState | null = null;
  let mig7Ok = false;
  try {
    mig7 = validateStateObject(legacy7);
    mig7Ok = true;
  } catch {
    mig7Ok = false;
  }
  const m5 = getMarketForDay(5);
  check(mig7Ok && !!mig7, "v0.6.0 세이브(Phase 7 필드 없음) 정상 마이그레이션");
  check(
    !!mig7 && mig7.company.expenseBreakdown.interest === 0 && mig7.company.expenseBreakdown.tax === 0 && mig7.finance.creditScore === 70 && mig7.finance.loanBalance === 0 && mig7.finance.totalBorrowed === 0 && mig7.finance.totalRepaid === 0 && mig7.finance.loanCount === 0,
    "마이그레이션: interest·tax 0 · 신용도 70 · 대출 0",
  );
  check(
    !!mig7 && mig7.production.productId === "hb-100" && mig7.productStock["hb-100"] === 0 && mig7.productStock["hp-200"] === 0 && mig7.productStock["he-300"] === 0,
    "마이그레이션: 선택 제품 HB-100 · 제품별 보관 재고 0",
  );
  check(
    !!mig7 && mig7.economy.materialPrice === m5.materialPrice && mig7.economy.demandMultiplier === m5.demandMultiplier && mig7.economy.cycle === m5.cycle && mig7.economy.qualityGrade === "A" && mig7.economy.nextTaxDay === 8,
    `마이그레이션: 5일차 결정적 시장값(₩${m5.materialPrice} · ×${m5.demandMultiplier} · ${m5.cycle}) · 품질 A · 다음 세금 8일차`,
  );
  check(
    !!mig7 && mig7.economy.taxLastRevenue === 3_000_000 && mig7.economy.taxLastExpense === 1_000_000,
    "마이그레이션: 과거 누적 손익은 과세 기준점으로 이월 (이전 이익 재과세 없음)",
  );
  const mig7Run = advanceTicks(mig7!, 40);
  check(
    mig7Run.clock.elapsedTicks === 40 && isStateFinite(mig7Run) && mig7Run.company.cash === mig7!.company.cash + (mig7Run.company.totalRevenue - mig7!.company.totalRevenue) - (mig7Run.company.totalExpenses - mig7!.company.totalExpenses),
    "마이그레이션된 상태에서 진행 정상 · 수치 유한 · 현금 변화 = 매출 − 비용",
  );
  const mig7Store = new MemoryStorageAdapter();
  const mgr7 = new SaveManager(mig7Store, () => 1_800_000_000_030);
  const importLegacy7 = mgr7.importJSON(JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy7 }));
  check(importLegacy7.finance.creditScore === 70 && importLegacy7.economy.materialPrice === m5.materialPrice && importLegacy7.company.expenseBreakdown.tax === 0, "v0.6.0 JSON 파일 불러오기도 마이그레이션");
  const store7 = new MemoryStorageAdapter();
  const mgr7rt = new SaveManager(store7, () => 1_800_000_000_031);
  mgr7rt.saveToSlot(2, loan10.state);
  const loaded7 = mgr7rt.loadFromSlot(2)!;
  check(JSON.stringify(loaded7) === JSON.stringify(loan10.state), "대출·신용도·시장 포함 저장 → 불러오기 JSON 완전 동일");
  check(JSON.stringify(validateStateObject(clone(s0))) === JSON.stringify(s0), "초기 상태 저장 검증 → 키 순서까지 완전 동일");

  // 9-14. 변조 거부 — Phase 7 필드
  const tamper7 = (mut: (o: Record<string, any>) => void, name: string) => {
    const obj = clone(s0) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 7 변조 거부: ${name}`);
  };
  tamper7((o) => (o.economy = "none"), "economy 형식");
  tamper7((o) => (o.economy.materialPrice = 999_999), "materialPrice 범위 밖");
  tamper7((o) => (o.economy.materialPrice = 3_000), "materialPrice 최저 미만");
  tamper7((o) => (o.economy.demandMultiplier = 2), "demandMultiplier 범위 밖");
  tamper7((o) => (o.economy.cycle = "party"), "cycle 값");
  tamper7((o) => (o.economy.qualityGrade = "A+"), "qualityGrade 값");
  tamper7((o) => (o.economy.qWindowInspected = -1), "qWindowInspected 음수");
  tamper7((o) => (o.economy.qWindowInspected = 150), "qWindowInspected 구간 초과");
  tamper7((o) => (o.economy.qWindowDefects = 5), "qWindowDefects > 검사 수");
  tamper7((o) => (o.economy.nextTaxDay = 0), "nextTaxDay 0");
  tamper7((o) => (o.economy.taxSettlements = -1), "taxSettlements 음수");
  tamper7((o) => (o.economy.bankruptcyWarned = "yes"), "bankruptcyWarned 불리언 아님");
  tamper7((o) => (o.economy.cycleEndDay = o.economy.cycleStartDay + 9), "cycle 길이 초과");
  tamper7((o) => (o.finance = null), "finance 형식");
  tamper7((o) => (o.finance.creditScore = 150), "creditScore 100 초과");
  tamper7((o) => (o.finance.creditScore = -1), "creditScore 음수");
  tamper7((o) => (o.finance.loanBalance = -1), "loanBalance 음수");
  tamper7((o) => (o.finance.loanBalance = 5_000_000), "대출 잔액 불일치 (누적 대출 − 상환 ≠ 잔액)");
  tamper7((o) => (o.finance.totalBorrowed = 5_000_000), "totalBorrowed만 변조 (잔액 불일치)");
  tamper7((o) => (o.finance.totalRepaid = 1), "totalRepaid > totalBorrowed");
  tamper7((o) => (o.finance.loanBalance = 90_000_000), "loanBalance 한도 초과");
  tamper7((o) => (o.finance.loanCount = -1), "loanCount 음수");
  tamper7((o) => (o.productStock["hp-200"] = -1), "productStock 음수");
  tamper7((o) => (o.productStock["hb-100"] = 2), "활성 제품 보관 재고 > 0");
  tamper7((o) => (o.productStock["zz-999"] = 0), "productStock 알 수 없는 제품");
  tamper7((o) => (o.productStock = "stock"), "productStock 형식");
  tamper7((o) => (o.production.productId = "zz-999"), "production.productId 카탈로그 외 값");
  tamper7((o) => (o.company.expenseBreakdown.interest = -1), "expenseBreakdown.interest 음수");
  tamper7((o) => (o.company.expenseBreakdown.tax = -100), "expenseBreakdown.tax 음수");

  // 9-15. 결정적 동작 (시장·품질·이자 포함 480틱 완전 동일)
  const detA = advanceTicks(loan25.state, 480);
  const detB = advanceTicks(loan25.state, 480);
  check(JSON.stringify(detA) === JSON.stringify(detB) && isStateFinite(detA), "결정적 시뮬레이션: 같은 상태·같은 틱 → 시장·품질·이자 포함 완전 동일");
  const detMidA = advanceTicks(loan25.state, 3840);
  const detMidB = advanceTicks(loan25.state, 3840);
  check(JSON.stringify(detMidA) === JSON.stringify(detMidB), "자정 경계(시장 갱신·이자·신용도)도 결정적 동일");
}

/* ────────────────────────── 10. Phase 8 — 거래처 · 수주 계약 · 납품 · 신뢰도 · 위약금 · 마이그레이션 ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  section("10. Phase 8 — 거래처 5곳 · 수주 제안 · 계약 수락/납품 · 신뢰도 · 위약금 · 마이그레이션");

  // 10-1. 거래처 5곳 기본값
  check(
    s0.clients.length === 5 && CLIENT_DEFS.length === 5 && new Set(s0.clients.map((c) => c.id)).size === 5 && new Set(s0.clients.map((c) => c.name)).size === 5,
    "고유 거래처 5곳 (id·이름 중복 없음)",
  );
  check(
    s0.clients.map((c) => c.name).join(",") === "대한오토모티브,세진정밀,한강로보틱스,넥스트모빌리티,동양산업기계",
    "거래처 5곳: 대한오토모티브 · 세진정밀 · 한강로보틱스 · 넥스트모빌리티 · 동양산업기계",
  );
  check(
    s0.clients.every(
      (c) =>
        c.trust === 50 &&
        c.isLongTerm === false &&
        c.completedContracts === 0 &&
        c.failedContracts === 0 &&
        c.preferredProducts.length >= 1 &&
        c.preferredProducts.every((id) => !!getProduct(id)) &&
        ["S", "A", "B"].includes(c.requiredQuality) &&
        ["소", "중", "대"].includes(c.scale) &&
        c.industry.length > 0,
    ),
    "거래처별 industry·scale(소/중/대)·preferredProducts·requiredQuality(B/A/S)·trust 50·isLongTerm false·완료/실패 0",
  );
  check(
    s0.clients.filter((c) => c.requiredQuality === "S").length >= 1 && s0.clients.filter((c) => c.scale === "대").length >= 1 && CLIENT_SCALE_LABEL["소"] === "소형" && CLIENT_BY_ID["hangang"].name === "한강로보틱스",
    "품질 요구·규모 다양성 (S 요구 거래처·대형 거래처 포함)",
  );

  // 10-2. 결정적 수주 제안 풀
  check(JSON.stringify(generateOffer(1)) === JSON.stringify(generateOffer(1)) && JSON.stringify(generateOffer(7)) === JSON.stringify(generateOffer(7)), "결정적 시드: 같은 시퀀스 → 항상 같은 수주 제안");
  const firstOffer = generateOffer(1);
  check(
    firstOffer.id === "offer-1" && firstOffer.clientId === "sejin" && firstOffer.productId === "hp-200" && firstOffer.quantity === 10 && firstOffer.requiredQuality === "A" && firstOffer.deadlineDays === 2 && firstOffer.baseAmount === 360_000 && firstOffer.penalty === 72_000,
    "offer-1: 세진정밀 · HP-200 · 10개 · 요구 A · D-2일 · ₩360,000 · 위약금 ₩72,000 (20%)",
  );
  check(s0.contracts.offers.length >= 3 && s0.contracts.offers.length <= 5 && s0.contracts.active.length === 0 && s0.contracts.offerSeq === 6, "초기 제안 풀 3~5건 (5건) · 진행 계약 0 · offerSeq 6");
  let poolTargetOk = true;
  for (let q = 1; q <= 60; q++) {
    const t = getOfferPoolTarget(q);
    if (t < 3 || t > 5) poolTargetOk = false;
  }
  check(poolTargetOk, "제안 풀 목표 크기는 항상 3~5건 (시퀀스별 결정적)");
  const offersValid = s0.contracts.offers.every((o) => {
    const def = CLIENT_BY_ID[o.clientId];
    const [qMin, qMax] = CONTRACTS.quantityRange[def.scale];
    return (
      def.preferredProducts.includes(o.productId) &&
      o.requiredQuality === def.requiredQuality &&
      o.quantity >= qMin &&
      o.quantity <= qMax &&
      o.deadlineDays >= 2 &&
      o.deadlineDays <= 5 &&
      o.baseAmount > 0 &&
      o.baseAmount % 1000 === 0 &&
      o.penalty === Math.round((o.baseAmount * 0.2) / 1000) * 1000 &&
      calcPenalty(o.baseAmount) === o.penalty
    );
  });
  check(offersValid && new Set(s0.contracts.offers.map((o) => o.id)).size === s0.contracts.offers.length, "수주 제안 필드 유효: 거래처 선호 제품·요구 품질·수량 범위·기한 2~5일·금액·위약금 20%·고유 id");
  check(
    s0.contracts.offers.some((o) => o.productId === "hb-100") && new Set(s0.contracts.offers.map((o) => o.clientId)).size >= 3 && new Set(s0.contracts.offers.map((o) => o.productId)).size === 3,
    "초기 제안 풀에 HB-100 포함 · 거래처 3곳 이상 · 제품 3종 모두 등장",
  );
  check(JSON.stringify(createInitialState().contracts) === JSON.stringify(s0.contracts) && JSON.stringify(createInitialState().clients) === JSON.stringify(s0.clients), "새 게임 생성 시 거래처·수주 제안 동일 (결정적)");
  // 풀 보충: 3건 미만이 되면 3~5건까지 결정적으로 채운다
  const poolDraft = clone(s0);
  poolDraft.contracts.offers = poolDraft.contracts.offers.slice(0, 1);
  ensureOfferPoolState(poolDraft.contracts);
  check(poolDraft.contracts.offers.length >= 3 && poolDraft.contracts.offers.length <= 5 && poolDraft.contracts.offers[1].id === "offer-6", "제안 풀 보충: 1건 → 목표(3~5건)까지 offerSeq 순서대로 생성");

  // 10-3. 계약 수락 · 중복 · 최대 3건 제한
  const acc1 = acceptOffer(s0, "offer-2");
  const c1 = acc1.ok ? acc1.state.contracts.active[0] : null;
  check(
    acc1.ok && acc1.state.contracts.active.length === 1 && !!c1 &&
      c1.id === "contract-1" && c1.offerId === "offer-2" && c1.clientId === "next" && c1.productId === "hb-100" && c1.quantity === 8 && c1.requiredQuality === "B" &&
      c1.amount === 127_000 && c1.penalty === 25_000 && c1.acceptedDay === 1 && c1.dueDay === 6,
    "계약 수락 (offer-2): contract-1 · 넥스트모빌리티 HB-100 8개 · 계약금 ₩127,000 · 위약금 ₩25,000 · 납품 기한 6일차",
  );
  check(
    !!acc1.state && !acc1.state.contracts.offers.some((o) => o.id === "offer-2") && acc1.state.contracts.offers.length >= 3 && acc1.state.contracts.offers.length <= 5 && acc1.state.contracts.offerSeq >= 6,
    "수락 시 제안 풀에서 제거 후 3~5건으로 자동 보충",
  );
  check(!!acc1.state && acc1.state.eventLog[0].message.includes("수주 계약 체결") && acc1.state.eventLog[0].message.includes("넥스트모빌리티") && acc1.state.eventLog[0].message.includes("₩127,000"), "계약 체결 이벤트 로그 기록");
  check(!!acc1.state && acc1.state.company.cash === s0.company.cash && acc1.state.company.totalRevenue === 0 && acc1.state.company.totalExpenses === 0 && s0.contracts.active.length === 0, "수락은 자금·매출 변동 없음 · 원본 상태 불변");
  const dupAcc = acceptOffer(acc1.state, "offer-2");
  check(!dupAcc.ok && dupAcc.reason !== undefined && dupAcc.state === acc1.state, "이미 수락해 풀에서 사라진 제안 재수락 거부");
  const dupActiveBase = clone(acc1.state);
  dupActiveBase.contracts.offers = [dupActiveBase.contracts.offers[0], { ...s0.contracts.offers.find((o) => o.id === "offer-2")! }, ...dupActiveBase.contracts.offers.slice(1)];
  const dupActive = acceptOffer(dupActiveBase, "offer-2");
  check(!dupActive.ok && dupActive.reason!.includes("이미 수락"), "진행 중인 계약과 같은 제안은 중복 수락 거부");
  check(!acceptOffer(s0, "offer-999").ok, "존재하지 않는 제안 수락 거부");
  const accA = acceptOffer(s0, "offer-1");
  const accB = acceptOffer(accA.state, "offer-2");
  const accC = acceptOffer(accB.state, "offer-3");
  const nextOfferId = accC.state.contracts.offers[0].id;
  const accD = acceptOffer(accC.state, nextOfferId);
  check(accC.ok && accC.state.contracts.active.length === 3 && accC.state.contracts.active.map((a) => a.id).join(",") === "contract-1,contract-2,contract-3", "계약 3건 동시 진행 (contract-1·2·3)");
  check(!accD.ok && accD.reason!.includes("최대 3건") && accD.state === accC.state && accC.state.contracts.offers.some((o) => o.id === nextOfferId), "최대 동시 3건 제한: 4번째 수락 거부 · 상태 불변");
  const accDisp = applyContractsOp(s0, { type: "accept", offerId: "offer-1" });
  check(accDisp.ok && accDisp.state.contracts.active[0].id === "contract-1", "applyContractsOp 디스패처: 수락");

  // 10-4. 납품 성공 (조기 +3 · 신뢰도 +8 · 신용도 +0.5 · 매출·현금 반영 · 현금 불변식)
  const ready = clone(acc1.state);
  ready.inventory.finishedGoods = 10;
  const delT1 = getTransportCost(ready, "contract_delivery", 8);
  const del1 = deliverContract(ready, "contract-1");
  const nextClient = del1.state.clients.find((c) => c.id === "next")!;
  check(
    del1.ok && del1.state.contracts.active.length === 0 && del1.state.inventory.finishedGoods === 2 && del1.state.company.totalRevenue === 127_000 && del1.state.company.cash === 50_127_000 - delT1 && del1.state.company.totalExpenses === delT1 && del1.state.company.expenseBreakdown.logistics === delT1,
    "납품 성공: HB-100 8개 출고 (재고 10→2) · 계약금 ₩127,000 입금 · 운송비 차감 (매출·현금 +)",
  );
  check(nextClient.trust === 61 && nextClient.isLongTerm === false && nextClient.completedContracts === 1 && nextClient.failedContracts === 0, "품질 충족 + 조기 납품: 신뢰도 50 → 61 (+8 +3) · 완료 계약 1");
  check(del1.state.finance.creditScore === 70.5, "정상 납품: 기업 신용도 70 → 70.5 (+0.5)");
  check(
    del1.state.company.cash === INITIAL_CASH + del1.state.company.totalRevenue - del1.state.company.totalExpenses + del1.state.finance.totalBorrowed - del1.state.finance.totalRepaid,
    "납품 후 현금 불변식 유지 (현금 = 초기 + 매출 − 비용 + 대출 − 상환)",
  );
  check(
    del1.state.eventLog[0].message.includes("계약 납품 완료") && del1.state.eventLog[0].message.includes("조기 납품") && del1.state.eventLog[0].amount === 127_000 - delT1 && del1.state.contracts.offers.length >= 3,
    "납품 완료 이벤트 로그 (+₩127,000 · 조기 납품 · 운송비) · 제안 풀 유지",
  );
  check(del1.state.company.expenseBreakdown.penalty === 0, "정상 납품은 위약금 없음");

  // 10-5. 기한 당일 납품: 조기 보너스 없음 (+8만)
  const onDue = clone(acc1.state);
  onDue.inventory.finishedGoods = 10;
  onDue.clock.day = 6;
  const delDueT = getTransportCost(onDue, "contract_delivery", 8);
  const delDue = deliverContract(onDue, "contract-1");
  check(delDue.ok && delDue.state.clients.find((c) => c.id === "next")!.trust === 58 && delDue.state.finance.creditScore === 70.5 && delDue.state.company.cash === 50_127_000 - delDueT, "기한 당일(D-0) 납품: 신뢰도 +8만 (50 → 58) · 조기 +3 없음 · 전액 입금(운송비 차감)");
  check(getDueSoonContracts(onDue).length === 1 && getContractDaysLeft(onDue, onDue.contracts.active[0]) === 0, "D-0(오늘 마감) 계약은 임박(dueSoon) 목록에 포함");

  // 10-6. 품질 미달 납품: −15% 감액 · 신뢰도 −6 · 신용도 변동 없음
  const shortAccept = acceptOffer(s0, "offer-3"); // 대한오토모티브 HB-100 20개 요구 A · ₩300,000
  const shortState = clone(shortAccept.state);
  shortState.inventory.finishedGoods = 25;
  shortState.economy.qualityGrade = "B";
  const delShortT = getTransportCost(shortState, "contract_delivery", 20);
  const delShort = deliverContract(shortState, shortState.contracts.active[0].id);
  const daehan = delShort.state.clients.find((c) => c.id === "daehan")!;
  check(
    delShort.ok && delShort.state.company.totalRevenue === 255_000 && delShort.state.company.cash === 50_255_000 - delShortT && delShort.state.inventory.finishedGoods === 5,
    "품질 미달 납품: 계약금 ₩300,000 −15% = ₩255,000 입금(운송비 차감) · 재고 25→5",
  );
  check(daehan.trust === 44 && daehan.completedContracts === 1 && delShort.state.finance.creditScore === 70, "품질 미달: 신뢰도 50 → 44 (−6) · 신용도 변동 없음 (70)");
  check(
    delShort.state.eventLog[0].message.includes("품질 미달 납품") && delShort.state.eventLog[0].message.includes("−15%") && delShort.state.eventLog[0].amount === 255_000 - delShortT,
    "품질 미달 로그: 현재 품질 B < 요구 A · −15% 감액 기록 (운송비 반영)",
  );
  check(
    delShort.state.company.cash === INITIAL_CASH + delShort.state.company.totalRevenue - delShort.state.company.totalExpenses,
    "품질 미달 납품 후에도 현금 불변식 유지",
  );
  check(
    meetsRequiredQuality("A", "A") && meetsRequiredQuality("A", "B") && meetsRequiredQuality("S", "S") && meetsRequiredQuality("S", "A") && !meetsRequiredQuality("A", "S") && !meetsRequiredQuality("B", "A") && QUALITY_RANK.S > QUALITY_RANK.A && QUALITY_RANK.A > QUALITY_RANK.B,
    "요구 품질 판정: S > A > B (동일 이상 충족)",
  );

  // 10-7. 재고 부족 거부 · 비활성(보관) 제품 재고로 납품
  const notEnough = deliverContract(acc1.state, "contract-1");
  check(!notEnough.ok && notEnough.reason!.includes("재고 부족") && notEnough.state === acc1.state && acc1.state.contracts.active.length === 1, "재고 부족(3/8개): 납품 거부 · 사유 안내 · 상태 불변");
  const hpAccept = acceptOffer(s0, "offer-1"); // 세진정밀 HP-200 10개 요구 A · ₩360,000 · D-2
  const hpState = clone(hpAccept.state);
  hpState.productStock["hp-200"] = 10;
  check(getProductFinishedStock(hpState, "hp-200") === 10 && getProductFinishedStock(hpState, "hb-100") === 3, "보관 재고 조회: 비활성 HP-200 10개 · 활성 HB-100 3개");
  const delHp = deliverContract(hpState, "contract-1");
  check(
    delHp.ok && delHp.state.productStock["hp-200"] === 0 && delHp.state.inventory.finishedGoods === 3 && delHp.state.company.totalRevenue === 360_000 && delHp.state.clients.find((c) => c.id === "sejin")!.trust === 61,
    "보관 재고 납품: HP-200 10개 출고 · 활성 재고 불변 · ₩360,000 입금 · 세진정밀 신뢰도 50→61",
  );

  // 10-7b. 진행 계약 수량은 자동 배치 출하에서 유보 — 계약분이 쌓일 때까지 잉여분만 출하
  const reserveBase = clone(acc1.state); // contract-1: HB-100 8개 (요구 B)
  reserveBase.inventory = { ...reserveBase.inventory, rawMaterial: 120, cutParts: 12, finishedGoods: 0, autoOrder: false };
  const reserve60 = advanceTicks(reserveBase, 60);
  check(reserve60.inventory.finishedGoods === 5 && reserve60.production.batchesShipped === 0 && reserve60.company.totalRevenue === 0, "계약 유보: HB-100 8개 계약 중 5개 생산 시점에는 자동 출하를 보류하고 재고로 확보 (5개)");
  const reserve120 = advanceTicks(reserveBase, 120);
  check(reserve120.inventory.finishedGoods === 10 && reserve120.production.batchesShipped === 0 && reserve120.company.totalRevenue === 0, "계약 유보: 10개 생산까지 자동 출하 0 (유보 8 + 배치 5 = 13개부터 잉여 출하)");
  const reserveDel = deliverContract(reserve120, "contract-1");
  check(reserveDel.ok && reserveDel.state.inventory.finishedGoods === 2 && reserveDel.state.company.totalRevenue === 127_000, "유보 재고로 납품: 10 → 2개 · 계약금 ₩127,000 입금");
  const afterDelRun = advanceTicks(reserveDel.state, 60);
  check(afterDelRun.production.batchesShipped === 1 && afterDelRun.company.totalRevenue === 127_000 + 75_000 && afterDelRun.inventory.finishedGoods === 2, "납품 후 계약 유보 해제 → 다시 배치(5개) 자동 출하 재개 (+₩75,000)");

  // 10-8. 기한 초과 위약금 (자정 정산) · 신뢰도 −12 · 신용도 −1.5
  const exp0 = clone(acc1.state);
  exp0.clock.day = 6;
  clone(exp0);
  const expAtDue = clone(exp0);
  tickContractsDay(expAtDue);
  check(expAtDue.contracts.active.length === 1 && expAtDue.company.expenseBreakdown.penalty === 0 && expAtDue.clients.find((c) => c.id === "next")!.trust === 50, "기한 당일(dueDay) 자정에는 아직 만료되지 않음 — 위약금 0");
  const expOver = clone(exp0);
  expOver.clock.day = 7;
  tickContractsDay(expOver);
  const expClient = expOver.clients.find((c) => c.id === "next")!;
  check(
    expOver.contracts.active.length === 0 && expOver.company.expenseBreakdown.penalty === 25_000 && expOver.company.totalExpenses === 25_000 && expOver.company.cash === 49_975_000,
    "기한 초과 만료: 위약금 ₩25,000 → expenseBreakdown.penalty · 총비용 + · 현금 차감",
  );
  check(expClient.trust === 38 && expClient.failedContracts === 1 && expClient.completedContracts === 0 && expClient.isLongTerm === false && expOver.finance.creditScore === 68.5, "기한 초과: 신뢰도 50 → 38 (−12) · 실패 계약 1 · 신용도 70 → 68.5 (−1.5)");
  check(
    expOver.eventLog[0].message.includes("계약 기한 초과") && expOver.eventLog[0].message.includes("위약금 ₩25,000") && expOver.eventLog[0].amount === -25_000 && expOver.eventLog[0].type === "finance",
    "기한 초과 이벤트 로그 (finance · −₩25,000)",
  );
  check(expOver.contracts.offers.length >= 3 && expOver.contracts.offers.length <= 5, "자정 정산 후 제안 풀 3~5건 유지");
  check(
    expOver.company.cash === INITIAL_CASH + expOver.company.totalRevenue - expOver.company.totalExpenses && getFinanceSummary(expOver).rows.some((r) => r.key === "penalty" && r.amount === 25_000 && r.label.includes("위약금")),
    "위약금 차감 후 현금 불변식 유지 · 손익표에 계약 위약금 행 반영",
  );
  // 엔진 자정 경계: 기한(6일차)이 지나 7일차 자정에 자동 정산
  const midnightBase = clone(acc1.state);
  midnightBase.machines = midnightBase.machines.map((m) => ({ ...m, enabled: false }));
  midnightBase.inventory.autoOrder = false;
  const beforeDueMid = advanceTicks(midnightBase, 3840 + 4 * 5760); // 6일차 00:00
  check(beforeDueMid.clock.day === 6 && beforeDueMid.contracts.active.length === 1 && beforeDueMid.company.expenseBreakdown.penalty === 0, "엔진 자정: 6일차 00:00 시점에는 계약 유지 · 위약금 0");
  const afterDueMid = advanceTicks(midnightBase, 3840 + 5 * 5760); // 7일차 00:00
  check(
    afterDueMid.clock.day === 7 && afterDueMid.contracts.active.length === 0 && afterDueMid.company.expenseBreakdown.penalty === 25_000 && afterDueMid.clients.find((c) => c.id === "next")!.trust === 38 && afterDueMid.clients.find((c) => c.id === "next")!.failedContracts === 1 && afterDueMid.finance.creditScore === 69.1,
    "엔진 자정 7일차: 기한 초과 자동 정산 — 위약금 ₩25,000 · 신뢰도 38 · 신용도 70.6→69.1 (−1.5)",
  );
  check(
    afterDueMid.company.cash === INITIAL_CASH + afterDueMid.company.totalRevenue - afterDueMid.company.totalExpenses && isStateFinite(afterDueMid),
    "자정 위약금 정산 후 현금 불변식·유한성 유지",
  );

  // 10-9. 장기 거래처(신뢰도 80+) 계약 단가 +8% 보너스
  check(applyLongTermBonus(300_000, false) === 300_000 && applyLongTermBonus(300_000, true) === 324_000 && applyLongTermBonus(127_000, true) === 137_160, "장기 거래처 보너스: ₩300,000 → ₩324,000 (+8%)");
  const longBase = clone(s0);
  const dcl = longBase.clients.find((c) => c.id === "daehan")!;
  dcl.trust = 80;
  dcl.isLongTerm = true;
  check(
    getOfferAmount(longBase, longBase.contracts.offers.find((o) => o.id === "offer-3")!) === 324_000 &&
      getOfferAmount(longBase, longBase.contracts.offers.find((o) => o.id === "offer-1")!) === 360_000 &&
      getOfferAmount(s0, s0.contracts.offers.find((o) => o.id === "offer-3")!) === 300_000,
    "장기 거래처 제안 금액 자동 +8%: 대한오토모티브 ₩300,000 → ₩324,000 · 다른 거래처·일반 거래처는 그대로",
  );
  const longAcc = acceptOffer(longBase, "offer-3");
  check(longAcc.ok && longAcc.state.contracts.active[0].amount === 324_000 && longAcc.state.contracts.active[0].penalty === 60_000, "장기 거래처 계약 수락: 계약금 ₩324,000 (+8%) · 위약금은 기준 금액의 20% (₩60,000)");
  const longReady = clone(longAcc.state);
  longReady.inventory.finishedGoods = 20;
  const longDelT = getTransportCost(longReady, "contract_delivery", longReady.contracts.active[0].quantity);
  const longDel = deliverContract(longReady, longReady.contracts.active[0].id);
  const dclAfter = longDel.state.clients.find((c) => c.id === "daehan")!;
  check(longDel.ok && longDel.state.company.totalRevenue === 324_000 && longDel.state.company.cash === 50_324_000 - longDelT && dclAfter.trust === 91 && dclAfter.isLongTerm === true, "장기 거래처 납품: 계약금 ₩324,000 전액 입금(운송비 차감) · 신뢰도 80 → 91 · 장기 거래처 유지");
  // 신뢰도 80 도달 시 장기 거래처 자동 전환
  const growBase = clone(s0);
  const sejin = growBase.clients.find((c) => c.id === "sejin")!;
  sejin.trust = 77;
  sejin.isLongTerm = false;
  const growAcc = acceptOffer(growBase, "offer-1"); // 세진정밀 HP-200 10개 A · D-2
  const growState = clone(growAcc.state);
  growState.productStock["hp-200"] = 10;
  const growDel = deliverContract(growState, growAcc.state.contracts.active[0].id);
  check(growDel.ok && growDel.state.clients.find((c) => c.id === "sejin")!.trust === 88 && growDel.state.clients.find((c) => c.id === "sejin")!.isLongTerm === true, "신뢰도 77 → 88 (+8 +3) 도달 시 장기 거래처 자동 전환");
  // 신뢰도·신용도 상한 클램프
  const capBase = clone(s0);
  capBase.clients.find((c) => c.id === "next")!.trust = 95;
  capBase.clients.find((c) => c.id === "next")!.isLongTerm = true;
  capBase.finance.creditScore = 99.8;
  const capAcc = acceptOffer(capBase, "offer-2");
  const capState = clone(capAcc.state);
  capState.inventory.finishedGoods = 8;
  const capDel = deliverContract(capState, "contract-1");
  check(capDel.ok && capDel.state.clients.find((c) => c.id === "next")!.trust === 100 && capDel.state.finance.creditScore === 100, "신뢰도·신용도 상한 100 클램프");

  // 10-10. 계약 취소 (위약금 없음 · 상태 변동 없음 · 제안 풀 보충)
  const cancelRes = cancelContract(acc1.state, "contract-1");
  check(
    cancelRes.ok && cancelRes.state.contracts.active.length === 0 && cancelRes.state.company.cash === acc1.state.company.cash && cancelRes.state.company.totalExpenses === 0 && cancelRes.state.clients.find((c) => c.id === "next")!.trust === 50 && cancelRes.state.clients.find((c) => c.id === "next")!.completedContracts === 0 && cancelRes.state.clients.find((c) => c.id === "next")!.failedContracts === 0,
    "계약 취소: 진행 계약 제거 · 자금·신뢰도·완료/실패 변동 없음 (위약금 없음)",
  );
  check(cancelRes.state.eventLog[0].message.includes("계약 취소") && cancelRes.state.contracts.offers.length >= 3 && cancelRes.state.contracts.offers.length <= 5, "계약 취소 로그 · 제안 풀 3~5건 유지");
  check(!cancelContract(acc1.state, "contract-999").ok && !deliverContract(acc1.state, "contract-999").ok, "존재하지 않는 계약 납품·취소 거부");
  const cancelDisp = applyContractsOp(acc1.state, { type: "cancel", contractId: "contract-1" });
  check(cancelDisp.ok && cancelDisp.state.contracts.active.length === 0, "applyContractsOp 디스패처: 취소");

  // 10-11. 요약 · 임박 계약
  const sum0 = getContractsSummary(s0);
  check(sum0.offerCount === 5 && sum0.activeCount === 0 && sum0.maxActive === 3 && sum0.dueSoonCount === 0 && sum0.completedTotal === 0 && sum0.failedTotal === 0 && sum0.avgTrust === 50 && sum0.longTermCount === 0 && sum0.penaltyPaid === 0, "거래처 요약(초기): 제안 5 · 진행 0/3 · 평균 신뢰도 50 · 장기 0 · 완료/실패 0 · 위약금 0");
  const sumDel = getContractsSummary(del1.state);
  check(sumDel.completedTotal === 1 && sumDel.failedTotal === 0 && approx(sumDel.avgTrust, 52.2, 1e-9) && sumDel.activeCount === 0, "거래처 요약(납품 후): 완료 1 · 평균 신뢰도 52.2 ((61+50×4)÷5)");
  const due5 = clone(acc1.state);
  due5.clock.day = 5;
  check(getContractDaysLeft(due5, due5.contracts.active[0]) === 1 && getDueSoonContracts(due5).length === 1 && getDueSoonContracts(acc1.state).length === 0, "D-1 임박 판정: 5일차(D-1) 경고 대상 · 1일차(D-5) 아님");

  // 10-12. v0.7.0 세이브 마이그레이션 (거래처·수주 제안 풀·진행 계약·penalty 기본값 보강)
  const legacy8 = clone(s0) as Record<string, any>;
  delete legacy8.clients;
  delete legacy8.contracts;
  delete legacy8.company.expenseBreakdown.penalty;
  legacy8.clock.day = 4;
  legacy8.clock.tickOfDay = 8 * 240;
  legacy8.company.cash = 43_400_000;
  let mig8: FactoryEmpireState | null = null;
  let mig8Ok = false;
  try {
    mig8 = validateStateObject(legacy8);
    mig8Ok = true;
  } catch {
    mig8Ok = false;
  }
  check(mig8Ok && !!mig8, "v0.7.0 세이브(Phase 8 필드 없음) 정상 마이그레이션");
  check(
    !!mig8 && mig8.company.expenseBreakdown.penalty === 0 && mig8.clients.length === 5 &&
      mig8.clients.every((c) => c.trust === 50 && c.isLongTerm === false && c.completedContracts === 0 && c.failedContracts === 0) &&
      mig8.clients.map((c) => c.name).join(",") === "대한오토모티브,세진정밀,한강로보틱스,넥스트모빌리티,동양산업기계",
    "마이그레이션: 거래처 5곳 (신뢰도 50·장기 false·완료/실패 0) · penalty 0",
  );
  check(
    !!mig8 && mig8.contracts.active.length === 0 && mig8.contracts.offers.length >= 3 && mig8.contracts.offers.length <= 5 && JSON.stringify(mig8.contracts) === JSON.stringify(createInitialContracts()),
    "마이그레이션: 진행 계약 0 · 결정적 수주 제안 풀(3~5건) = 새 게임과 동일",
  );
  check(!!mig8 && mig8.company.cash === 43_400_000 && mig8.clock.day === 4, "마이그레이션: 기존 자금·일차 유지");
  const mig8Run = advanceTicks(mig8!, 40);
  check(
    mig8Run.clock.elapsedTicks === 40 && isStateFinite(mig8Run) && mig8Run.company.cash === mig8!.company.cash + (mig8Run.company.totalRevenue - mig8!.company.totalRevenue) - (mig8Run.company.totalExpenses - mig8!.company.totalExpenses),
    "마이그레이션된 상태에서 진행 정상 · 수치 유한 · 현금 변화 = 매출 − 비용",
  );
  const mig8Store = new MemoryStorageAdapter();
  const mgr8 = new SaveManager(mig8Store, () => 1_800_000_000_040);
  const importLegacy8 = mgr8.importJSON(JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy8 }));
  check(importLegacy8.clients.length === 5 && importLegacy8.contracts.offers.length >= 3 && importLegacy8.company.expenseBreakdown.penalty === 0, "v0.7.0 JSON 파일 불러오기도 Phase 8 마이그레이션");
  const store8 = new MemoryStorageAdapter();
  const mgr8rt = new SaveManager(store8, () => 1_800_000_000_041);
  mgr8rt.saveToSlot(3, acc1.state);
  const loaded8 = mgr8rt.loadFromSlot(3)!;
  check(JSON.stringify(loaded8) === JSON.stringify(acc1.state), "거래처·진행 계약 포함 저장 → 불러오기 JSON 완전 동일");
  check(JSON.stringify(validateStateObject(clone(s0))) === JSON.stringify(s0), "Phase 8 포함 초기 상태 저장 검증 → 키 순서까지 완전 동일");

  // 10-13. 변조 거부 — Phase 8 필드
  const tamper8 = (mut: (o: Record<string, any>) => void, name: string, base: FactoryEmpireState = s0) => {
    const obj = clone(base) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 8 변조 거부: ${name}`);
  };
  tamper8((o) => (o.clients = null), "clients 형식");
  tamper8((o) => o.clients.pop(), "clients 4곳 (5곳 미만)");
  tamper8((o) => o.clients.push({ ...o.clients[0] }), "clients 6곳 (5곳 초과)");
  tamper8((o) => (o.clients[0].name = "가짜상사"), "거래처 name 변조");
  tamper8((o) => (o.clients[0].id = "unknown"), "알 수 없는 거래처 id");
  tamper8((o) => (o.clients[1].id = o.clients[0].id), "거래처 id 중복");
  tamper8((o) => (o.clients[0].trust = 150), "trust 100 초과");
  tamper8((o) => (o.clients[0].trust = -1), "trust 음수");
  tamper8((o) => (o.clients[0].isLongTerm = true), "isLongTerm 불일치 (신뢰도 50인데 장기 true)");
  tamper8((o) => { o.clients[0].trust = 80; o.clients[0].isLongTerm = false; }, "isLongTerm 불일치 (신뢰도 80인데 장기 false)");
  tamper8((o) => (o.clients[0].completedContracts = -1), "completedContracts 음수");
  tamper8((o) => (o.clients[0].failedContracts = 1.5), "failedContracts 정수 아님");
  tamper8((o) => (o.clients[0].preferredProducts = ["he-300"]), "preferredProducts 변조");
  tamper8((o) => (o.clients[0].requiredQuality = "S"), "requiredQuality 변조");
  tamper8((o) => (o.clients[0].scale = "특대"), "scale 값");
  tamper8((o) => (o.clients[0].industry = ""), "industry 변조");
  tamper8((o) => (o.contracts = "none"), "contracts 형식");
  tamper8((o) => (o.contracts.offers = null), "contracts.offers 형식");
  tamper8((o) => (o.contracts.active = "none"), "contracts.active 형식");
  tamper8((o) => { o.contracts.offers.pop(); o.contracts.offers.pop(); o.contracts.offers.pop(); }, "offers 2건 (3건 미만)");
  tamper8((o) => { for (let i = 0; i < 3; i++) o.contracts.offers.push({ ...o.contracts.offers[0], id: `offer-${200 + i}` }); }, "offers 8건 (5건 초과)");
  tamper8((o) => (o.contracts.offerSeq = 0), "offerSeq 0");
  tamper8((o) => (o.contracts.offerSeq = 2), "offerSeq < 기존 offer 번호");
  tamper8((o) => (o.contracts.contractSeq = 0), "contractSeq 0");
  tamper8((o) => (o.contracts.offers[0].penalty = 1), "제안 penalty 불일치 (기준 금액 × 20%)");
  tamper8((o) => (o.contracts.offers[0].baseAmount = -1000), "제안 baseAmount 음수");
  tamper8((o) => (o.contracts.offers[0].baseAmount = 360_500), "제안 baseAmount 1000원 단위 아님");
  tamper8((o) => (o.contracts.offers[0].quantity = 999), "제안 quantity 범위 밖");
  tamper8((o) => (o.contracts.offers[0].deadlineDays = 9), "제안 deadlineDays 범위 밖");
  tamper8((o) => (o.contracts.offers[0].clientId = "zz"), "제안 clientId 알 수 없음");
  tamper8((o) => (o.contracts.offers[0].productId = "hb-100"), "제안 productId 거래처 선호 제품 아님");
  tamper8((o) => (o.contracts.offers[0].requiredQuality = "S"), "제안 requiredQuality 거래처 요구와 불일치");
  tamper8((o) => (o.contracts.offers[0].id = "bad-id"), "제안 id 형식");
  tamper8((o) => (o.contracts.offers[0].id = "offer-99"), "제안 id 시퀀스 (offerSeq 이상)");
  tamper8((o) => (o.contracts.offers[1].id = o.contracts.offers[0].id), "제안 id 중복");
  tamper8((o) => (o.contracts.offers[0].productId = "zz-999"), "제안 productId 카탈로그 외");
  tamper8((o) => (o.company.expenseBreakdown.penalty = -1), "expenseBreakdown.penalty 음수");
  tamper8((o) => (o.company.expenseBreakdown.penalty = "0"), "expenseBreakdown.penalty 형식");
  tamper8((o) => (o.contracts.active.push({ ...o.contracts.active[0] }), o.contracts.active.push({ ...o.contracts.active[0] }), o.contracts.active.push({ ...o.contracts.active[0] })), "진행 계약 4건 (최대 3건 초과)", acc1.state);
  tamper8((o) => (o.contracts.active[0].id = "contract-99"), "계약 id 시퀀스 (contractSeq 이상)", acc1.state);
  tamper8((o) => (o.contracts.active[0].id = "bad"), "계약 id 형식", acc1.state);
  tamper8((o) => (o.contracts.active[0].offerId = "bad"), "계약 offerId 형식", acc1.state);
  tamper8((o) => (o.contracts.active[0].clientId = "zz"), "계약 clientId 알 수 없음", acc1.state);
  tamper8((o) => (o.contracts.active[0].productId = "hp-200"), "계약 productId 거래처 선호 제품 아님", acc1.state);
  tamper8((o) => (o.contracts.active[0].quantity = 0), "계약 quantity 범위 밖", acc1.state);
  tamper8((o) => (o.contracts.active[0].requiredQuality = "S"), "계약 requiredQuality 불일치", acc1.state);
  tamper8((o) => (o.contracts.active[0].amount = -1), "계약 amount 음수", acc1.state);
  tamper8((o) => (o.contracts.active[0].penalty = 0), "계약 penalty 0", acc1.state);
  tamper8((o) => (o.contracts.active[0].acceptedDay = 2), "계약 acceptedDay > 현재 일차", acc1.state);
  tamper8((o) => (o.contracts.active[0].dueDay = 1), "계약 dueDay < 현재 일차 (이미 기한 초과)", acc1.state);
  tamper8((o) => (o.contracts.active[0].dueDay = o.contracts.active[0].acceptedDay + 9), "계약 기한 9일 (2~5일 범위 밖)", acc1.state);

  // 10-14. 결정적 동작 (계약 포함 480틱 완전 동일)
  const det8A = advanceTicks(acc1.state, 480);
  const det8B = advanceTicks(acc1.state, 480);
  check(JSON.stringify(det8A) === JSON.stringify(det8B) && isStateFinite(det8A), "결정적 시뮬레이션: 거래처·계약 포함 480틱 완전 동일");
}

/* ────────────────────────── 11. Phase 9 — AI 경영 비서 (결정적 보고·제안 승인 실행·마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  section("11. Phase 9 — AI 경영 비서: 실제 상태 기반 보고·제안 · 승인 실행 · 거절/중복 방지 · 마이그레이션");

  const cashInvariant = (s: FactoryEmpireState) =>
    s.company.cash === INITIAL_CASH + s.company.totalRevenue - s.company.totalExpenses + s.finance.totalBorrowed - s.finance.totalRepaid;

  // 11-1. 초기 상태 — 실제 숙련도(42·50 < 55)에 근거한 교육 제안 2건만
  const initProps = generateProposals(s0);
  check(
    initProps.length === 2 && getPendingProposalCount(s0) === 2 && initProps.every((p) => p.kind === "train_employee") &&
      initProps.map((p) => p.id).join(",") === "train_employee:emp-1:d1,train_employee:emp-2:d1",
    "초기 상태 제안: 저숙련 직원 2명(숙련도 42·50 < 55) 교육 제안만 생성 · 대기 2건",
  );
  check(
    JSON.stringify(generateProposals(s0)) === JSON.stringify(initProps) && JSON.stringify(generateProposals(clone(s0))) === JSON.stringify(initProps),
    "제안 생성은 결정적 — 같은 상태 → 항상 같은 순서·같은 내용",
  );
  const p0 = initProps[0];
  check(
    p0.employeeId === "emp-1" && p0.employeeName === "김민수" && p0.employeeRank === "사원" && p0.employeeDept === "생산부" && p0.employeeRole === "생산직" &&
      p0.cost === EMPLOYEE_ECONOMY.trainingCost && p0.evidence.includes("숙련도 42") && p0.impact.includes("54") && p0.impact.includes("₩150,000"),
    "교육 제안 근거: 담당 김민수 사원·생산부 · 실제 숙련도 42 → 54 · 실제 비용 ₩150,000",
  );
  check(
    initProps.every((p) => isValidProposalId(p.id) && p.evidence.length > 0 && p.impact.length > 0 && p.employeeName.length > 0 && AI_PROPOSAL_KINDS.includes(p.kind)) &&
      !isValidProposalId("bad-id") && !isValidProposalId("unknown:raw:d1"),
    "모든 제안: 유효한 id · 근거·효과 문장 · 담당 직원 · 알려진 종류 6종",
  );
  check(s0.aiLogs.length === 0 && s0.dismissedProposals.length === 0, "초기 상태: aiLogs 0 · dismissedProposals 0");

  // 11-2. 실제 상태 기반 생성 — 고장·저내구·원자재 부족·납품 가능·생산품 전환·만족도 낮음·저숙련
  const makeScenario = (): FactoryEmpireState => {
    const sc = clone(s0);
    const cutter = sc.machines.find((m) => m.id === "cutter-1")!;
    cutter.broken = true;
    cutter.durability = 20;
    const asm = sc.machines.find((m) => m.id === "assembler-1")!;
    asm.durability = 35;
    sc.machines.push({
      id: "m-built-1", facilityId: "built-1", kind: "press", name: "유압 프레스 #1", enabled: true, progressTicks: 0, cycleTicks: 10, baseCycleTicks: 10,
      unitsDone: 0, runtimeTicks: 0, durability: 100, broken: false, level: 1, powerKw: 11,
    });
    sc.built.push({ id: "built-1", kind: "press", x: 4.5, z: -1.5, rot: 0, enabled: true, installedDay: 1, purchasePrice: 3_800_000, machineId: "m-built-1" });
    const e1 = sc.employees.find((e) => e.id === "emp-1")!;
    e1.satisfaction = 30;
    e1.assignedMachineId = "cutter-1";
    e1.status = "working";
    e1.efficiency = computeEfficiency(e1);
    sc.employees.push({
      id: "emp-3", name: "이서준", age: 36, role: "maintenance", rank: "사원", department: "maintenance", salary: 135_000, payType: "daily",
      experience: 30, skill: 64, efficiency: computeEfficiency({ skill: 64, rank: "사원", satisfaction: 75, fatigue: 5, personality: "신중" }),
      personality: "신중", satisfaction: 75, fatigue: 5, shift: "day", assignedMachineId: null, status: "idle", onBreak: false, dangerHours: 0, hiredDay: 1,
    });
    sc.inventory.rawMaterial = 8;
    sc.inventory.finishedGoods = 12;
    sc.inventory.cutParts = 4;
    sc.inventory.autoOrder = false;
    sc.economy.materialPrice = 4200;
    sc.clock.day = 2;
    sc.clock.tickOfDay = 1920;
    sc.clock.elapsedTicks = 2880;
    sc.contracts.active = [
      { id: "contract-1", offerId: "offer-2", clientId: "next", productId: "hb-100", quantity: 8, requiredQuality: "B", amount: 122_000, penalty: 24_000, acceptedDay: 1, dueDay: 3 },
      { id: "contract-2", offerId: "offer-1", clientId: "sejin", productId: "hp-200", quantity: 10, requiredQuality: "A", amount: 360_000, penalty: 72_000, acceptedDay: 1, dueDay: 5 },
    ];
    sc.contracts.contractSeq = 3;
    return sc;
  };
  const sc = makeScenario();
  const scBefore = JSON.stringify(sc);
  const sp = generateProposals(sc);
  const ids = sp.map((p) => p.id);
  check(cashInvariant(sc) && scBefore === JSON.stringify(sc), "시나리오 상태 현금 불변식 유지 · 제안 생성은 상태를 변경하지 않음(순수)");
  check(ids.includes("repair_machine:cutter-1:d2") && ids.includes("repair_machine:assembler-1:d2"), "고장(절단기) + 저내구(조립기 35% < 45%) → 수리·정비 제안 2건");
  const repC = sp.find((p) => p.id === "repair_machine:cutter-1:d2")!;
  const repA = sp.find((p) => p.id === "repair_machine:assembler-1:d2")!;
  const cutterM = sc.machines.find((m) => m.id === "cutter-1")!;
  const asmM = sc.machines.find((m) => m.id === "assembler-1")!;
  check(
    repC.kind === "repair_machine" && repC.employeeName === "이서준" && repC.employeeDept === "설비보전" && repC.cost === getRepairCost(cutterM) &&
      repC.evidence.includes("내구도 20%") && repC.evidence.includes("고장") && repC.tone === "bad",
    "절단기 수리 제안: 설비보전 이서준 담당 · 실제 수리비 · 내구도 20% · 고장 근거",
  );
  check(repA.cost === getRepairCost(asmM) && repA.evidence.includes("내구도 35%") && repA.tone === "warn" && repA.priority > repC.priority, "조립기 정비 제안: 실제 정비비 · 내구도 35% 근거 · 고장보다 후순위");
  check(
    ids.includes("deliver_contract:contract-1:d2") && ids.includes("switch_product:hp-200:d2") && ids.includes("buy_raw:raw:d2") &&
      ids.includes("negotiate_salary:emp-1:d2") && ids.includes("train_employee:emp-1:d2") && ids.includes("train_employee:emp-2:d2"),
    "5종 제안 모두 실제 상태에서 생성 (납품·생산품 전환·원자재 발주·급여 협상·교육)",
  );
  const delP = sp.find((p) => p.id === "deliver_contract:contract-1:d2")!;
  check(
    delP.employeeName === "박지훈" && delP.employeeDept === "품질관리부" && delP.amount === 122_000 && delP.evidence.includes("12/8개") &&
      delP.evidence.includes("D-1") && delP.cost === 0 && delP.tone === "bad",
    "납품 제안: 품질관리부 박지훈 담당 · 재고 12/8개 · D-1 임박 · 계약금 ₩122,000 · 즉시 비용 0",
  );
  const swP = sp.find((p) => p.id === "switch_product:hp-200:d2")!;
  check(
    swP.employeeName === "김민수" && swP.targetId === "hp-200" && swP.evidence.includes("HB-100") && swP.evidence.includes("HP-200") &&
      swP.evidence.includes("10개") && swP.evidence.includes("프레스") && swP.cost === 0,
    "생산품 전환 제안: 생산부 김민수 담당 · 현재 HB-100 vs 계약 HP-200 10개 · 프레스 설치(해금) 확인",
  );
  const buyP = sp.find((p) => p.id === "buy_raw:raw:d2")!;
  check(
    buyP.cost === 100 * 4200 && buyP.evidence.includes("8개") && buyP.evidence.includes("20개") && buyP.impact.includes("108") &&
      buyP.impact.includes("₩420,000") && buyP.employeeName === "김민수",
    "원자재 발주 제안: 재고 8개 ≤ 20 · 100개 × 오늘 시세 ₩4,200 = ₩420,000 · 재고 8→108 · 생산부 담당",
  );
  const salP = sp.find((p) => p.id === "negotiate_salary:emp-1:d2")!;
  check(
    salP.cost === 0 && salP.evidence.includes("만족도 30") && salP.impact.includes("₩120,000 → ₩132,000") && salP.amount === 12_000 &&
      salP.impact.includes("₩12,000"),
    "급여 협상 제안: 만족도 30 < 50 · ₩120,000 → ₩132,000 (+10%) · 일 급여 부담 +₩12,000",
  );
  const train1 = sp.find((p) => p.id === "train_employee:emp-1:d2")!;
  check(
    train1.employeeId === "emp-1" && train1.cost === 150_000 && ids.includes("train_employee:emp-2:d2") && !ids.includes("train_employee:emp-3:d2"),
    "교육 제안: 숙련도 42·50 대상 2명만 (숙련도 64 이서준 제외)",
  );
  const salIdx = ids.indexOf("deliver_contract:contract-1:d2");
  const repairIdx = ids.indexOf("repair_machine:cutter-1:d2");
  check(salIdx < repairIdx && sp.length === 8, "제안 정렬: 임박 납품(우선순위 5) → 고장 수리(10) → … · 총 8건 (상한 12 이내)");

  // 11-3. 승인 실행 — 실제 시뮬레이션 함수 호출 · 자금/재고/수리/교육/납품 반영 · 현금 불변식
  const appC = approveProposal(sc, "repair_machine:cutter-1:d2");
  const aCutter = appC.state.machines.find((m) => m.id === "cutter-1")!;
  check(
    appC.ok && aCutter.broken === false && aCutter.durability === 100 && appC.state.company.cash === sc.company.cash - repC.cost &&
      appC.state.company.expenseBreakdown.maintenance === sc.company.expenseBreakdown.maintenance + repC.cost &&
      appC.state.company.totalExpenses === sc.company.totalExpenses + repC.cost && cashInvariant(appC.state),
    "승인 실행(수리): 절단기 고장 해제·내구도 100% · 자금·정비비·총비용 실제 차감 · 현금 불변식 유지",
  );
  check(
    appC.state.aiLogs.length === 1 && appC.state.aiLogs[0].status === "approved" && appC.state.aiLogs[0].proposalId === "repair_machine:cutter-1:d2" &&
      appC.state.aiLogs[0].cost === repC.cost && appC.state.aiLogs[0].employeeName === "이서준" &&
      appC.state.eventLog.some((e) => e.message.includes("AI 제안 승인")),
    "승인 결과 aiLogs·이벤트 로그 기록 (담당 직원·비용 포함)",
  );
  check(
    !generateProposals(appC.state).some((p) => p.id === "repair_machine:cutter-1:d2") && generateProposals(appC.state).some((p) => p.id === "repair_machine:assembler-1:d2"),
    "승인 후 해당 제안은 사라지고 나머지 제안은 유지",
  );
  const appC2 = approveProposal(appC.state, "repair_machine:cutter-1:d2");
  check(!appC2.ok && appC2.state === appC.state && appC.state.aiLogs.length === 1, "같은 제안 중복 승인 거부 · 상태 불변");

  const appB = approveProposal(sc, "buy_raw:raw:d2");
  const appBT = getTransportCost(sc, "raw_order", 100);
  check(
    appB.ok && appB.state.inventory.rawMaterial === 108 && appB.state.company.cash === sc.company.cash - buyP.cost - appBT &&
      appB.state.company.expenseBreakdown.material === sc.company.expenseBreakdown.material + buyP.cost &&
      appB.state.company.expenseBreakdown.logistics === appBT &&
      appB.state.production.manualOrders === sc.production.manualOrders + 1 && appB.state.production.deliveriesReceived === sc.production.deliveriesReceived + 1 &&
      cashInvariant(appB.state),
    "승인 실행(원자재 발주): 재고 8→108개 · 자재비 ₩420,000 + 운송비 차감 · 수동 발주 +1 · 현금 불변식 유지",
  );

  const appT = approveProposal(sc, "train_employee:emp-1:d2");
  const tEmp = appT.state.employees.find((e) => e.id === "emp-1")!;
  check(
    appT.ok && tEmp.skill === 54 && tEmp.satisfaction === 35 && appT.state.company.cash === sc.company.cash - 150_000 &&
      appT.state.company.expenseBreakdown.payroll === sc.company.expenseBreakdown.payroll + 150_000 && cashInvariant(appT.state),
    "승인 실행(교육): 김민수 숙련도 42→54 · 만족도 30→35 · 인건비·자금 ₩150,000 차감",
  );
  check(
    !generateProposals(appT.state).some((p) => p.id === "train_employee:emp-1:d2") && appT.state.aiLogs.filter((l) => l.proposalId === "train_employee:emp-1:d2").length === 1 &&
      !approveProposal(appT.state, "train_employee:emp-1:d2").ok,
    "승인한 제안은 숙련도 54(<55)로 조건이 남아도 같은 날 재생성·재승인 차단",
  );

  const appS = approveProposal(sc, "negotiate_salary:emp-1:d2");
  const sEmp = appS.state.employees.find((e) => e.id === "emp-1")!;
  check(appS.ok && sEmp.salary === 132_000 && sEmp.satisfaction === 44 && appS.state.company.cash === sc.company.cash && cashInvariant(appS.state), "승인 실행(급여 협상): 일급 ₩120,000→₩132,000 · 만족도 30→44 · 즉시 자금 변동 없음");

  const appD = approveProposal(sc, "deliver_contract:contract-1:d2");
  const appDT = getTransportCost(sc, "contract_delivery", 8);
  check(
    appD.ok && appD.state.inventory.finishedGoods === 4 && appD.state.company.cash === sc.company.cash + 122_000 - appDT &&
      appD.state.company.totalRevenue === sc.company.totalRevenue + 122_000 && appD.state.clients.find((c) => c.id === "next")!.trust === 61 &&
      appD.state.finance.creditScore === 70.5 && appD.state.contracts.active.length === 1 && appD.state.aiLogs[0].amount === 122_000 && cashInvariant(appD.state),
    "승인 실행(납품): 완제품 12→4개 · 계약금 ₩122,000 입금(운송비 차감) · 신뢰도 50→61 (조기 +3) · 신용도 +0.5",
  );

  const appW = approveProposal(sc, "switch_product:hp-200:d2");
  check(
    appW.ok && appW.state.production.productId === "hp-200" && appW.state.inventory.finishedGoods === 0 &&
      appW.state.productStock["hb-100"] === 12 && appW.state.productStock["hp-200"] === 0 && appW.state.company.cash === sc.company.cash && cashInvariant(appW.state),
    "승인 실행(생산품 전환): 활성 HP-200 · HB-100 재고 12개 보관 전환 · 자금 변동 없음",
  );

  // 11-4. 거절(보류) · 중복 방지 · 다음 날 재제안
  const dis = dismissProposal(sc, "buy_raw:raw:d2");
  check(
    dis.ok && dis.state.dismissedProposals.includes("buy_raw:raw:d2") && dis.state.aiLogs[0].status === "dismissed" &&
      dis.state.company.cash === sc.company.cash && dis.state.inventory.rawMaterial === sc.inventory.rawMaterial && cashInvariant(dis.state),
    "보류(무시): dismissedProposals·aiLogs 기록 · 자금·재고 변동 없음",
  );
  check(!generateProposals(dis.state).some((p) => p.id === "buy_raw:raw:d2") && generateProposals(dis.state).length === sp.length - 1, "보류한 제안은 같은 날 다시 표시되지 않음");
  const disAgain = dismissProposal(dis.state, "buy_raw:raw:d2");
  const appDis = approveProposal(dis.state, "buy_raw:raw:d2");
  check(!disAgain.ok && !appDis.ok && appDis.state === dis.state, "보류한 제안 재보류·승인 거부 · 상태 불변");
  const nextDay = clone(dis.state);
  nextDay.clock.day = 3;
  check(generateProposals(nextDay).some((p) => p.id === "buy_raw:raw:d3"), "다음 날(D+1)에는 같은 문제를 새 제안 id(d3)로 다시 제안");
  check(!approveProposal(sc, "no_such:proposal:d2").ok, "존재하지 않는 제안 id 승인 거부 · 상태 불변");

  // 11-5. 자금 부족 시 실행 불가 제안 미생성
  const poor = clone(sc);
  poor.company.cash = 100_000;
  const poorIds = generateProposals(poor).map((p) => p.id);
  check(
    !poorIds.includes("repair_machine:cutter-1:d2") && !poorIds.includes("buy_raw:raw:d2") && !poorIds.includes("train_employee:emp-1:d2") &&
      poorIds.includes("deliver_contract:contract-1:d2") && poorIds.includes("switch_product:hp-200:d2"),
    "자금 부족(₩100,000): 실행 불가 제안(수리·발주·교육) 미생성 · 비용 0 제안(납품·전환)은 유지",
  );
  check(!approveProposal(poor, "repair_machine:cutter-1:d2").ok, "자금 부족 상태에서 수리 제안 승인 거부");

  // 11-6. 결정적 경영 보고 · 직원별 역할 맞춤 보고
  const br = buildAiBriefing(sc);
  check(
    br.day === 2 && br.timeLabel === "08:00" && aiTimeLabel(sc) === "08:00" && br.headline.includes("2일차 08:00") &&
      br.headline.includes(formatWon(sc.company.cash)) && br.headline.includes("₩4,200/개") && br.headline.includes("품질 A") &&
      br.headline.includes("HB-100") && br.headline.includes(`대기 제안 ${sp.length}건`),
    "경영 보고 헤드라인: 실제 일차·시각·자금·시세·품질·활성 생산·대기 제안 수",
  );
  check(
    br.alerts.some((a) => a.text.includes("설비 1대 고장")) && br.alerts.some((a) => a.text.includes("원자재 재고 8개")) &&
      br.alerts.some((a) => a.text.includes("납품 기한 임박") && a.text.includes("1건")) && !br.alerts.some((a) => a.text.includes("퇴사 위험")),
    "경고: 실제 상태의 고장 1대 · 원자재 8개 · 임박 1건만 표시 (없는 위험 지어내지 않음)",
  );
  const prodStaff = br.staff.find((r) => r.employeeId === "emp-1")!;
  const qualStaff = br.staff.find((r) => r.employeeId === "emp-2")!;
  const maintStaff = br.staff.find((r) => r.employeeId === "emp-3")!;
  check(
    prodStaff.department === "생산부" && prodStaff.headline.includes("CNC 절단기 #1 담당") && prodStaff.lines.some((l) => l.label === "활성 생산" && l.value.includes("HB-100")) &&
      prodStaff.lines.some((l) => l.label === "재고" && l.value.includes("원자재 8개")) && prodStaff.proposalCount === 4,
    "생산부 보고(김민수): 담당 절단기 · 활성 생산 HB-100 · 재고 8/4/12 · 담당 제안 4건",
  );
  check(
    qualStaff.department === "품질관리부" && qualStaff.headline.includes("품질 등급 A") && qualStaff.lines.some((l) => l.label === "진행 계약 품질" && l.value.includes("2건 중 2건")) &&
      qualStaff.proposalCount === 2,
    "품질관리부 보고(박지훈): 품질 등급 A · 진행 계약 2건 품질 충족 · 담당 제안 2건",
  );
  check(
    maintStaff.department === "설비보전" && maintStaff.headline.includes("설비 3대") && maintStaff.headline.includes("고장 1대") &&
      maintStaff.lines.some((l) => l.label === "설비 상태" && l.value.includes("CNC 절단기 #1 20%(고장)")) && maintStaff.proposalCount === 2,
    "설비보전 보고(이서준): 설비 3대 · 고장 1대 · 절단기 20%(고장) · 담당 제안 2건",
  );
  check(br.staff.reduce((n, r) => n + r.proposalCount, 0) === sp.length, "직원별 담당 제안 수 합계 = 전체 대기 제안 수");
  check(
    br.stats.find((s) => s.label === "보유 자금")!.value === formatWon(sc.company.cash) && br.stats.find((s) => s.label === "경기 · 원자재 시세")!.value.includes("안정") &&
      br.stats.find((s) => s.label === "활성 생산")!.value.includes("HB-100") && br.stats.find((s) => s.label === "대기 제안")!.value === `${sp.length}건`,
    "경영 요약 스탯: 보유 자금·경기·활성 생산·대기 제안이 실제 값과 일치",
  );
  const scOffice = clone(sc);
  scOffice.employees.push({
    id: "emp-4", name: "최유진", age: 38, role: "office", rank: "대리", department: "office", salary: 3_000_000, payType: "monthly", experience: 40, skill: 72,
    efficiency: computeEfficiency({ skill: 72, rank: "대리", satisfaction: 70, fatigue: 8, personality: "활발" }), personality: "활발", satisfaction: 70, fatigue: 8, shift: "day",
    assignedMachineId: null, status: "idle", onBreak: false, dangerHours: 0, hiredDay: 1,
  });
  const officeBr = buildAiBriefing(scOffice);
  const officeReport = officeBr.staff.find((r) => r.employeeId === "emp-4")!;
  check(
    officeReport.department === "인사·사무" && officeReport.headline.includes("재직 4명") && officeReport.headline.includes(formatWon(getDailyPayrollTotal(scOffice))) &&
      officeReport.lines.some((l) => l.label === "인원 현황") && officeBr.staff.every((r) => r.employeeId !== null),
    "사무직 보고: 재직 4명 · 실제 일 급여 합계 · 인원 현황 (역할 4종 모두 보고 생성)",
  );
  const noEmp = clone(sc);
  noEmp.employees = [];
  const noEmpBr = buildAiBriefing(noEmp);
  check(noEmpBr.staff.length === 1 && noEmpBr.staff[0].employeeId === null && noEmpBr.staff[0].name === "경영자 직접" && generateProposals(noEmp).every((p) => p.employeeId === null), "재직 직원 0명: '경영자 직접' 보고·제안 (없는 직원을 지어내지 않음)");
  check(JSON.stringify(buildAiBriefing(sc)) === JSON.stringify(br), "경영 보고도 결정적 — 같은 상태 → 같은 보고");

  // 11-7. LLM 상태 요약 — 실제 값만 1:1
  const sum = buildAiStateSummary(sc);
  check(
    sum.day === 2 && sum.timeLabel === "08:00" && sum.company.cash === sc.company.cash && sum.inventory.rawMaterial === 8 && sum.employees.length === 3 &&
      sum.employees.find((e) => e.id === "emp-1")!.skill === 42 && sum.employees.find((e) => e.id === "emp-1")!.personality === "성실" &&
      sum.machines.length === 3 && sum.machines.find((m) => m.id === "cutter-1")!.broken === true && sum.machines.find((m) => m.id === "cutter-1")!.durability === 20 &&
      sum.contracts.active.length === 2 && sum.contracts.active.find((c) => c.id === "contract-1")!.daysLeft === 1 &&
      sum.contracts.active.find((c) => c.id === "contract-1")!.shortfall === 0 && sum.pendingProposals.length === sp.length &&
      sum.economy.materialPrice === 4200 && sum.economy.qualityGrade === "A",
    "LLM 상태 요약: 실제 값만 1:1 반영 (자금·재고·기계·직원 성격/숙련도·계약·경기)",
  );
  check(JSON.stringify(sum).length < 24_000 && JSON.stringify(buildAiStateSummary(clone(sc))) === JSON.stringify(sum), "상태 요약 결정적 · 24KB 이내");

  // 11-8. v0.8.0 세이브 마이그레이션 · aiLogs 저장 라운드트립
  const legacy9 = clone(s0) as Record<string, any>;
  delete legacy9.aiLogs;
  delete legacy9.dismissedProposals;
  const mig9 = validateStateObject(legacy9);
  check(
    mig9.aiLogs.length === 0 && mig9.dismissedProposals.length === 0 && mig9.company.cash === s0.company.cash && mig9.contracts.offers.length === s0.contracts.offers.length &&
      mig9.employees.length === s0.employees.length && mig9.clients.length === 5,
    "v0.8.0 세이브(aiLogs·dismissedProposals 없음) → 빈 배열 기본값 보강 · 기존 상태 유지",
  );
  check(mig9.aiLogs.length === 0 && JSON.stringify(mig9) === JSON.stringify(s0), "v0.8.0 마이그레이션 결과 = Phase 9 초기 상태와 완전 동일");
  const mig9Run = advanceTicks(mig9, 40);
  check(isStateFinite(mig9Run) && mig9Run.aiLogs.length === 0 && mig9Run.company.cash === mig9.company.cash + (mig9Run.company.totalRevenue - mig9.company.totalRevenue) - (mig9Run.company.totalExpenses - mig9.company.totalExpenses), "마이그레이션된 상태에서 진행 정상 · 수치 유한 · 현금 변화 = 매출 − 비용");
  const store9 = new MemoryStorageAdapter();
  const mgr9 = new SaveManager(store9, () => 1_800_000_000_050);
  mgr9.saveToSlot(2, appC.state);
  const loaded9 = mgr9.loadFromSlot(2)!;
  check(JSON.stringify(loaded9) === JSON.stringify(appC.state), "aiLogs 포함 저장 → 불러오기 JSON 완전 동일");
  check(JSON.stringify(validateStateObject(clone(appC.state))) === JSON.stringify(appC.state), "aiLogs 포함 상태 저장 검증 → 키 순서까지 완전 동일");
  const importLegacy9 = mgr9.importJSON(JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy9 }));
  check(importLegacy9.aiLogs.length === 0 && importLegacy9.dismissedProposals.length === 0, "v0.8.0 JSON 파일 불러오기도 Phase 9 마이그레이션");

  // 11-9. 변조 거부 — Phase 9 필드
  const tamper9 = (mut: (o: Record<string, any>) => void, name: string, base: FactoryEmpireState = appC.state) => {
    const obj = clone(base) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 9 변조 거부: ${name}`);
  };
  tamper9((o) => (o.aiLogs = "none"), "aiLogs 형식");
  tamper9((o) => (o.aiLogs = {}), "aiLogs 객체");
  tamper9((o) => { for (let i = 0; i < 61; i++) o.aiLogs.push({ ...o.aiLogs[0], proposalId: `buy_raw:raw:d${100 + i}` }); }, "aiLogs 62건 상한 초과");
  tamper9((o) => (o.aiLogs[0].proposalId = "bad-id"), "aiLogs proposalId 형식");
  tamper9((o) => (o.aiLogs[0].kind = "buy_raw"), "aiLogs proposalId ↔ kind 불일치");
  tamper9((o) => (o.aiLogs[0].kind = "hack"), "aiLogs kind 값");
  tamper9((o) => (o.aiLogs[0].status = "pending"), "aiLogs status 값");
  tamper9((o) => (o.aiLogs[0].tick = -1), "aiLogs tick 음수");
  tamper9((o) => (o.aiLogs[0].day = 0), "aiLogs day 0");
  tamper9((o) => (o.aiLogs[0].cost = -1), "aiLogs cost 음수");
  tamper9((o) => (o.aiLogs[0].amount = -1), "aiLogs amount 음수");
  tamper9((o) => (o.aiLogs[0].message = ""), "aiLogs message 빈 문자열");
  tamper9((o) => (o.aiLogs[0].employeeName = 123), "aiLogs employeeName 형식");
  tamper9((o) => (o.aiLogs[0].employeeId = 123), "aiLogs employeeId 형식");
  tamper9((o) => o.aiLogs.push({ ...o.aiLogs[0] }), "aiLogs proposalId 중복");
  tamper9((o) => (o.dismissedProposals = "x"), "dismissedProposals 형식");
  tamper9((o) => (o.dismissedProposals = [123]), "dismissedProposals 항목 형식");
  tamper9((o) => (o.dismissedProposals = ["unknown:raw:d2"]), "dismissedProposals 알 수 없는 kind");
  tamper9((o) => (o.dismissedProposals = ["buy_raw:raw:d2", "buy_raw:raw:d2"]), "dismissedProposals 중복");
  tamper9((o) => { o.dismissedProposals = Array.from({ length: 201 }, (_, i) => `buy_raw:raw:d${i + 1}`); }, "dismissedProposals 201건 상한 초과");

  // 11-10. 결정적 동작 (AI 상태 포함 240틱 완전 동일)
  const det9A = advanceTicks(sc, 240);
  const det9B = advanceTicks(sc, 240);
  check(JSON.stringify(det9A) === JSON.stringify(det9B) && isStateFinite(det9A), "결정적 시뮬레이션: Phase 9 상태 포함 240틱 완전 동일");
}

/* ────────────────────────── 12. Phase 10 — 연구개발 · 기술 트리 (3트랙 9기술 · RP · 실제 효과 · 마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const cashInvariant = (s: FactoryEmpireState) =>
    s.company.cash === INITIAL_CASH + s.company.totalRevenue - s.company.totalExpenses + s.finance.totalBorrowed - s.finance.totalRepaid;
  const withTechs = (base: FactoryEmpireState, unlockedTechs: string[]): FactoryEmpireState => {
    const s = clone(base);
    s.research.unlockedTechs = [...unlockedTechs];
    return s;
  };
  const tamper10 = (mut: (o: Record<string, any>) => void, name: string, base: FactoryEmpireState = s0) => {
    const obj = clone(base) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 10 변조 거부: ${name}`);
  };
  section("12. Phase 10 — 연구개발 · 기술 트리: 9기술 카탈로그 · RP 자정 적립 · 시작/진행/완료/취소 · 실제 효과 · 마이그레이션");

  // 12-1. 카탈로그 — 3트랙 · 9기술 · 선행 체인 · 비용/시간/효과
  const tracks = TECH_DEFS.map((t) => t.track);
  check(
    TECH_COUNT === 9 && TECH_DEFS.length === 9 && RESEARCH_TRACKS.length === 3 &&
      RESEARCH_TRACKS.map((t) => t.id).join(",") === "자동화,소재·품질,공정·경영",
    "기술 카탈로그: 3트랙(자동화 · 소재·품질 · 공정·경영) × 9기술",
  );
  check(
    TECH_DEFS.map((t) => t.id).join(",") === "auto-feeder,predictive-maint,smart-factory,alloy-opt,vision-qc,nano-coating,lean-ops,erp-sync,eco-power" &&
      ["자동화", "소재·품질", "공정·경영"].every((tr) => TECH_DEFS.filter((t) => t.track === tr).length === 3) &&
      new Set(tracks).size === 3 && Object.keys(TECH_BY_ID).length === 9,
    "9개 기술 id·트랙별 3개씩 (자동화 ①→②→③ · 소재·품질 ①→②→③ · 공정·경영 ①→②→③)",
  );
  check(
    TECH_DEFS.every((t) => t.costCash > 0 && t.costRp > 0 && t.durationHours > 0 && t.effectLabel.length > 0 && t.description.length > 10 && Object.keys(t.effects).length >= 1 && TECH_BY_ID[t.id] === t) &&
      TECH_DEFS.every((t, i) => t.tier === ((i % 3) + 1) as 1 | 2 | 3),
    "모든 기술: 연구비(costCash)·RP(costRp)·게임 시간(durationHours)·effectLabel·effects·description 완비 (티어 1→3)",
  );
  check(
    TECH_DEFS[0].requires.length === 0 && TECH_DEFS[1].requires.join(",") === "auto-feeder" && TECH_DEFS[2].requires.join(",") === "predictive-maint" &&
      TECH_DEFS[3].requires.length === 0 && TECH_DEFS[4].requires.join(",") === "alloy-opt" && TECH_DEFS[5].requires.join(",") === "vision-qc" &&
      TECH_DEFS[6].requires.length === 0 && TECH_DEFS[7].requires.join(",") === "lean-ops" && TECH_DEFS[8].requires.join(",") === "erp-sync",
    "선행 관계: 자동화 auto-feeder→predictive-maint→smart-factory · 소재·품질 alloy-opt→vision-qc→nano-coating · 공정·경영 lean-ops→erp-sync→eco-power",
  );
  check(
    TECH_DEFS[0].effects.speedBonus === 0.12 && TECH_DEFS[1].effects.wearReduction === 0.25 && TECH_DEFS[2].effects.speedBonus === 0.2 && TECH_DEFS[2].effects.failureReduction === 0.35 &&
      TECH_DEFS[3].effects.priceBonus === 0.06 && TECH_DEFS[4].effects.defectReduction === 0.35 && TECH_DEFS[5].effects.priceBonus === 0.12 && TECH_DEFS[5].effects.qualityThresholdRelax === 0.25 &&
      TECH_DEFS[6].effects.overheadReduction === 0.2 && TECH_DEFS[7].effects.contractBonus === 0.08 && TECH_DEFS[7].effects.penaltyReduction === 0.25 &&
      TECH_DEFS[8].effects.powerReduction === 0.35 && TECH_DEFS[8].effects.creditDailyBonus === 0.2,
    "9기술 효과 수치: 속도 +12%·마모 −25%·속도 +20%/고장 −35%·단가 +6%·불량 −35%·단가 +12%/S기준 완화·관리비 −20%·계약 +8%/위약금 −25%·전력비 −35%/신용도 +0.2",
  );
  check(
    TECH_DEFS[0].effectLabel === "생산 속도 +12%" && TECH_DEFS[1].effectLabel === "기계 마모율 −25%" && TECH_DEFS[2].effectLabel.includes("+20%") && TECH_DEFS[2].effectLabel.includes("−35%") &&
      TECH_DEFS[5].effectLabel.includes("+12%") && TECH_DEFS[7].effectLabel.includes("+8%") && TECH_DEFS[8].effectLabel.includes("−35%") && TECH_DEFS[8].effectLabel.includes("+0.2"),
    "효과 라벨 문구가 효과 수치와 일치",
  );

  // 12-2. 초기 상태 · 로드맵 · 메뉴
  check(
    s0.research.rp === 20 && s0.research.unlockedTechs.length === 0 && s0.research.activeResearch === null && JSON.stringify(s0.research) === JSON.stringify(createInitialResearch()),
    "초기 연구 상태: RP 20 · 완료 기술 0 · 진행 중 연구 없음",
  );
  check(s0.company.expenseBreakdown.research === 0 && isStateFinite(s0) && s0.company.cash === INITIAL_CASH, "초기 연구개발비 0 · 수치 유한 · 현금 불변");
  check(
    LEFT_MENUS.find((m) => m.id === "research")!.activePhase === 10 && LEFT_MENUS.find((m) => m.id === "research")!.phaseTitle.includes("Phase 10 구현") &&
      ROADMAP[9].status === "done",
    "연구 메뉴 Phase 10 활성(더 이상 예정 잠금 아님) · 로드맵 10단계 완료",
  );

  // 12-3. 수정자 — 미완료면 모두 1/0, 단일·전체 기술 수치
  const neutral = getResearchModifiers(s0);
  check(
    neutral.unlockedCount === 0 && neutral.speedMult === 1 && neutral.wearMult === 1 && neutral.failureMult === 1 && neutral.priceMult === 1 && neutral.defectMult === 1 &&
      neutral.qualityThresholdRelax === 0 && neutral.utilitiesMult === 1 && neutral.contractBonus === 0 && neutral.penaltyMult === 1 && neutral.maintenanceMult === 1 &&
      neutral.powerCostMult === 1 && neutral.creditDailyBonus === 0,
    "미완료 기술 0개: 모든 수정자 중립 (배율 1 · 보너스 0)",
  );
  const mAuto = getResearchModifiers(withTechs(s0, ["auto-feeder"]));
  const mAlloy = getResearchModifiers(withTechs(s0, ["alloy-opt"]));
  const mVision = getResearchModifiers(withTechs(s0, ["alloy-opt", "vision-qc"]));
  const mErp = getResearchModifiers(withTechs(s0, ["lean-ops", "erp-sync"]));
  check(
    mAuto.speedMult === 1.12 && mAuto.speedBonus === 0.12 && mAlloy.priceMult === 1.06 && mVision.defectMult === 0.65 && mVision.defectReduction === 0.35 &&
      mErp.contractBonus === 0.08 && mErp.penaltyMult === 0.75 && mErp.utilitiesMult === 0.8,
    "단일/체인 기술 수정자: 자동 공급 속도 ×1.12 · 합금 단가 ×1.06 · 비전 불량 ×0.65 · ERP 계약 +0.08/위약금 ×0.75 · 린 관리비 ×0.80",
  );
  const allTechs = withTechs(s0, TECH_DEFS.map((t) => t.id));
  const mAll = getResearchModifiers(allTechs);
  check(
    mAll.unlockedCount === 9 && mAll.speedMult === 1.32 && mAll.wearMult === 0.75 && mAll.failureMult === 0.65 && mAll.priceMult === 1.18 && mAll.defectMult === 0.65 &&
      mAll.qualityThresholdRelax === 0.25 && mAll.utilitiesMult === 0.8 && mAll.contractBonus === 0.08 && mAll.penaltyMult === 0.75 && mAll.maintenanceMult === 0.65 &&
      mAll.powerCostMult === 0.65 && mAll.creditDailyBonus === 0.2,
    "9기술 전부 완료 수정자: 속도 ×1.32 · 마모 ×0.75 · 고장 ×0.65 · 단가 ×1.18 · 불량 ×0.65 · S기준 +25% · 관리비 ×0.80 · 계약 +8% · 위약금 ×0.75 · 유지보수/전력 ×0.65 · 신용 +0.2",
  );

  // 12-4. RP 자정 적립 — 기본 10 + 품질·생산 숙련 + 가동 설비
  const d0 = getDailyResearchRp(s0);
  check(
    d0.base === 10 && d0.staffCount === 2 && approx(d0.staffAvgSkill, 46) && d0.staffBonus === 5 && d0.runningMachines === 2 && d0.machineBonus === 4 && d0.total === 19,
    "초기 일일 RP: 기본 10 + 품질·생산 평균 숙련 46→+5 + 가동 설비 2대→+4 = +19 RP",
  );
  const noStaff = clone(s0);
  noStaff.employees = [];
  const dNoStaff = getDailyResearchRp(noStaff);
  const highStaff = clone(s0);
  highStaff.employees.forEach((e) => (e.skill = 100));
  const dHigh = getDailyResearchRp(highStaff);
  const noneRun = clone(s0);
  noneRun.machines.forEach((m) => (m.enabled = false));
  const dNone = getDailyResearchRp(noneRun);
  const oneRun = clone(s0);
  oneRun.machines[0].broken = true;
  const dOne = getDailyResearchRp(oneRun);
  const manyMachines = clone(s0);
  for (let i = 0; i < 6; i++) manyMachines.machines.push({ ...manyMachines.machines[1], id: `m-extra-${i}`, facilityId: `built-extra-${i}` });
  const dMany = getDailyResearchRp(manyMachines);
  check(
    dNoStaff.staffBonus === 0 && dNoStaff.total === 14 && dHigh.staffBonus === 10 && dHigh.total === 24 && getResearchStaffSkill(s0).count === 2 && approx(getResearchStaffSkill(s0).avgSkill, 46),
    "RP 보너스: 직원 0명 → 숙련 +0(14) · 숙련 100 → +10(24) · 연구 인력은 품질·생산직만",
  );
  check(
    dNone.machineBonus === 0 && dNone.total === 15 && dOne.runningMachines === 1 && dOne.machineBonus === 2 && dMany.machineBonus === 10 && getRunningMachineCount(s0) === 2,
    "설비 보너스: 전부 정지 +0 · 1대 고장 → +2 · 8대 가동 → 상한 +10 · 가동 설비 = enabled & 미고장",
  );
  const accDraft = clone(s0);
  const accBefore = { cash: accDraft.company.cash, exp: accDraft.company.totalExpenses };
  const accGain = accrueResearchDay(accDraft);
  check(
    accGain === 19 && accDraft.research.rp === 39 && accDraft.company.cash === accBefore.cash && accDraft.company.totalExpenses === accBefore.exp && accDraft.company.expenseBreakdown.research === 0 &&
      accDraft.eventLog[0].message.includes("연구 포인트 +19 RP") && accDraft.eventLog[0].message.includes("누적 39 RP"),
    "accrueResearchDay: RP 20→39 · 현금·원장 불변 · 이벤트 로그 기록",
  );
  const beforeMid = advanceTicks(s0, 3840 - 1);
  const day2 = advanceTicks(s0, 3840);
  check(beforeMid.research.rp === 20 && beforeMid.clock.day === 1, "자정 전에는 RP 미적립 (1일차 23:59:45 → 20 RP 유지)");
  check(
    day2.clock.day === 2 && day2.clock.tickOfDay === 0 && day2.research.rp === 39 && day2.eventLog.some((e) => e.message.includes("연구 포인트 +19 RP")) &&
      cashInvariant(day2) && isStateFinite(day2),
    "자정 정산: 2일차 00:00 → RP 20→39 (+19) · 현금 불변식 유지 · 유한",
  );
  const threeDays = advanceTicks(s0, 3 * 5760);
  check(threeDays.clock.day === 4 && threeDays.research.rp >= 20 + 19 * 3 - 6 && threeDays.research.rp > 39 && cashInvariant(threeDays), "3일 운영: RP 지속 누적(3회 자정) · 현금 불변식 유지");

  // 12-5. 시작 조건 — 선행 · RP · 자금 · 중복 · 진행 중 거부
  check(getTechStartBlock(s0, "auto-feeder") === null && startResearch(s0, "nope").ok === false && startResearch(s0, "nope").reason!.includes("알 수 없는 기술"), "시작 가능 판정: auto-feeder 가능 · 알 수 없는 기술 거부");
  const blockPrereq = getTechStartBlock(s0, "predictive-maint");
  check(blockPrereq !== null && blockPrereq.includes("선행 기술 필요") && blockPrereq.includes("자동 공급 장치"), "선행 기술 미완료: predictive-maint 거부 사유에 '선행 기술 필요: 자동 공급 장치'");
  const resPrereq = startResearch(s0, "predictive-maint");
  check(!resPrereq.ok && resPrereq.state === s0 && resPrereq.reason!.includes("선행 기술"), "선행 기술 없이 시작 거부 · 상태 불변");
  const lowRp = clone(s0);
  lowRp.research.rp = 19;
  const resRp = startResearch(lowRp, "auto-feeder");
  check(!resRp.ok && resRp.state === lowRp && resRp.reason!.includes("연구 포인트 부족") && resRp.reason!.includes("19 RP"), "RP 부족(19 < 20) 거부 · 사유에 필요/보유 RP · 상태 불변");
  const lowCash = clone(s0);
  lowCash.company.cash = 799_999;
  const resCash = startResearch(lowCash, "auto-feeder");
  check(!resCash.ok && resCash.state === lowCash && resCash.reason!.includes("자금 부족") && resCash.reason!.includes("₩800,000"), "자금 부족(₩799,999 < ₩800,000) 거부 · 상태 불변");
  const already = withTechs(s0, ["auto-feeder"]);
  const resAlready = startResearch(already, "auto-feeder");
  check(!resAlready.ok && resAlready.reason!.includes("이미 완료한 기술"), "이미 완료한 기술 재시작 거부");

  const stA = applyResearchOp(s0, { type: "start", techId: "auto-feeder" });
  const a = stA.state;
  check(
    stA.ok && a.research.activeResearch !== null && a.research.activeResearch!.techId === "auto-feeder" && a.research.activeResearch!.remainingHours === 6 && a.research.activeResearch!.totalHours === 6 &&
      a.research.rp === 0 && a.company.cash === 50_000_000 - 800_000 && a.company.expenseBreakdown.research === 800_000 && a.company.totalExpenses === 800_000 && cashInvariant(a) && isStateFinite(a),
    "연구 시작: 자동 공급 장치 — 연구비 ₩800,000·RP 20 차감 · activeResearch(6h/6h) · 현금 불변식 유지",
  );
  check(
    a.eventLog[0].message.includes("연구 시작") && a.eventLog[0].message.includes("자동 공급 장치") && a.eventLog[0].amount === -800_000 && a.research.unlockedTechs.length === 0,
    "연구 시작 이벤트 로그(연구비 부호 포함) · 아직 완료 기술 없음",
  );
  const resBusy = startResearch(a, "alloy-opt");
  check(!resBusy.ok && resBusy.state === a && resBusy.reason!.includes("다른 연구가 진행 중") && resBusy.reason!.includes("자동 공급 장치"), "다른 연구 진행 중 새 연구 거부 · 상태 불변");
  const fin10 = getFinanceSummary(a);
  check(
    fin10.rows.find((r) => r.key === "research")!.amount === 800_000 && fin10.rows.reduce((n, r) => n + r.amount, 0) === a.company.totalExpenses && fin10.cashBalanced,
    "재무 요약: 연구개발비 행 ₩800,000 · 비용 합계 일치 · 현금 불변식 일치",
  );

  // 12-6. 진행 → 완료 (게임 시간) — 6시간 = 1440틱
  const p1 = advanceTicks(a, 240);
  check(
    p1.research.activeResearch !== null && approx(p1.research.activeResearch!.remainingHours, 5, 1e-6) && approx(getResearchProgress(p1.research.activeResearch!), 1 / 6, 1e-6) && p1.research.unlockedTechs.length === 0,
    "1시간(240틱) 경과: 남은 시간 6→5h · 진행도 16.7% · 아직 미완료",
  );
  const pNotYet = advanceTicks(a, 6 * 240 - 5);
  check(pNotYet.research.activeResearch !== null && pNotYet.research.unlockedTechs.length === 0, "완료 5틱 전: 아직 연구 진행 중 · 미해금");
  const pDone = advanceTicks(a, 6 * 240 + 2);
  check(
    pDone.research.activeResearch === null && pDone.research.unlockedTechs.join(",") === "auto-feeder" && pDone.research.rp === 0 && cashInvariant(pDone) && isStateFinite(pDone),
    "6게임시간(1440틱) 경과: 연구 완료 — unlockedTechs ['auto-feeder'] · activeResearch null · RP 추가 차감 없음 · 현금 불변식",
  );
  check(
    pDone.eventLog.some((e) => e.message.includes("연구 완료") && e.message.includes("자동 공급 장치") && e.message.includes("누적 완료 1/9")),
    "연구 완료 이벤트 로그 (기술명 · 누적 1/9)",
  );
  check(getResearchModifiers(pDone).speedMult === 1.12 && getTechStartBlock(pDone, "predictive-maint")!.includes("연구 포인트 부족"), "완료 즉시 효과 활성(속도 ×1.12) · 다음 티어는 RP 부족으로 대기");

  // 12-7. 취소 — 연구비 50% 환급 · RP 미환급 · 현금 불변식
  const stAlloy = startResearch(s0, "alloy-opt").state;
  const cancelled = cancelResearch(stAlloy);
  check(
    cancelled.ok && cancelled.state.research.activeResearch === null && cancelled.state.research.unlockedTechs.length === 0 && cancelled.state.research.rp === 0 &&
      cancelled.state.company.cash === 50_000_000 - 900_000 + 450_000 && cancelled.state.company.expenseBreakdown.research === 450_000 && cancelled.state.company.totalExpenses === 450_000 &&
      cashInvariant(cancelled.state) && cancelled.refund === 450_000,
    "연구 취소: 합금 가공 최적화 — 연구비 50% ₩450,000 환급 · 연구개발비/총비용 차감 · RP 20 미환급 · 현금 불변식 유지",
  );
  check(
    cancelled.state.eventLog[0].message.includes("연구 취소") && cancelled.state.eventLog[0].message.includes("₩450,000") && cancelled.state.eventLog[0].amount === 450_000,
    "연구 취소 이벤트 로그 (환급액)",
  );
  const cancelNone = cancelResearch(s0);
  check(!cancelNone.ok && cancelNone.state === s0 && cancelNone.reason!.includes("진행 중인 연구가 없습니다"), "진행 중 연구 없을 때 취소 거부");
  const cancelPartial = cancelResearch(advanceTicks(stAlloy, 100));
  check(cancelPartial.ok && cancelPartial.refund === 450_000 && cashInvariant(cancelPartial.state) && cancelPartial.state.research.unlockedTechs.length === 0, "진행 중(100틱) 취소도 동일 50% 환급 · 미해금 · 현금 불변식");

  // 12-8. 실제 효과 ① 자동화 — 생산 속도 (+12% / +20%)
  const runBase = advanceTicks(s0, 2400);
  const runAuto = advanceTicks(withTechs(s0, ["auto-feeder"]), 2400);
  const runSmart = advanceTicks(withTechs(s0, ["auto-feeder", "predictive-maint", "smart-factory"]), 2400);
  const asmBase = runBase.machines[1].unitsDone;
  const asmAuto = runAuto.machines[1].unitsDone;
  const asmSmart = runSmart.machines[1].unitsDone;
  check(
    asmBase === 200 && asmAuto > asmBase && Math.abs(asmAuto / asmBase - 1.12) < 0.08 && asmSmart > asmAuto + 10 && Math.abs(asmSmart / asmBase - 1.32) < 0.1,
    `생산 속도 반영(2400틱 조립기): 기본 ${asmBase}개 → 자동 공급 ${asmAuto}개(×1.12) → 스마트 팩토리 ${asmSmart}개(×1.32)`,
  );

  // 12-9. 실제 효과 ② 예지 보전 — 마모 −25%
  const wearA = advanceTicks(s0, 300);
  const wearB = advanceTicks(withTechs(s0, ["auto-feeder", "predictive-maint"]), 300);
  check(
    wearA.machines[0].runtimeTicks === 300 && wearB.machines[0].runtimeTicks === 300 && approx(wearA.machines[0].durability, 100 - 0.0025 * 300, 1e-6) &&
      approx(wearB.machines[0].durability, 100 - 0.0025 * 300 * 0.75, 1e-6),
    `마모 −25% 반영(300틱): 기본 내구도 ${wearA.machines[0].durability.toFixed(4)} → 예지 보전 ${wearB.machines[0].durability.toFixed(4)}`,
  );

  // 12-10. 실제 효과 ③ 스마트 팩토리 — 고장 확률 −35% (엔진 틱 판정에 실제 반영)
  {
    const targetAsm = { ...s0.machines[1], durability: 0, broken: false, level: 1 as const };
    const pBase = getFailureChance(targetAsm);
    const pSmart = pBase * getResearchModifiers(withTechs(s0, ["auto-feeder", "predictive-maint", "smart-factory"])).failureMult;
    let found: { mi: number; tick: number } | null = null;
    for (let mi = 0; mi < 16 && !found; mi++) {
      let firstBase = -1;
      let firstSmart = -1;
      for (let t = 1; t <= 4000; t++) {
        const h = hash01(t, mi, 1);
        if (firstBase < 0 && h < pBase) firstBase = t;
        if (firstSmart < 0 && h < pSmart) firstSmart = t;
        if (firstBase >= 0 && firstSmart > firstBase) break;
      }
      if (firstBase > 0 && firstSmart > firstBase) found = { mi, tick: firstBase };
      else if (firstBase > 0 && firstSmart === firstBase) continue;
      else if (firstBase > 0 && firstSmart < 0) found = { mi, tick: firstBase };
    }
    check(found !== null && approx(pBase, 0.006, 1e-12) && approx(pSmart, 0.006 * 0.65, 1e-12), `고장 확률: 내구도 0% 절단기 Lv1 ${pBase} → 스마트 팩토리 ×0.65 = ${pSmart}`);
    if (found) {
      const mk = (unlocked: string[]): FactoryEmpireState => {
        const s = clone(s0);
        s.research.unlockedTechs = [...unlocked];
        s.machines = [];
        for (let i = 0; i < found!.mi; i++) {
          const dummy = { ...targetAsm, id: `m-dummy-${i}`, facilityId: `built-dummy-${i}`, enabled: false, durability: 100 };
          s.machines.push(dummy);
        }
        s.machines.push({ ...targetAsm });
        s.inventory.autoOrder = false;
        s.inventory.cutParts = 5000;
        s.inventory.finishedGoods = 0;
        return s;
      };
      const fA = advanceTicks(mk([]), found.tick);
      const fB = advanceTicks(mk(["auto-feeder", "predictive-maint", "smart-factory"]), found.tick);
      check(
        fA.machines[found.mi].broken === true && fB.machines[found.mi].broken === false && fA.machines[found.mi].durability === 0 && fB.machines[found.mi].durability === 0,
        `엔진 고장 판정: 같은 틱(${found.tick})·같은 난수에서 기본은 고장 · 스마트 팩토리는 미고장 (확률 −35% 실제 반영)`,
      );
    }
  }

  // 12-11. 실제 효과 ④ 비전 품질검사 — 불량률 −35%
  {
    const mkAsm = (unlocked: string[]): FactoryEmpireState => {
      const s = clone(s0);
      s.research.unlockedTechs = [...unlocked];
      s.machines = [{ ...s0.machines[1], durability: 100, broken: false, progressTicks: 0 }];
      s.inventory.cutParts = 5000;
      s.inventory.finishedGoods = 0;
      s.inventory.autoOrder = false;
      s.employees = [];
      return s;
    };
    const qA = advanceTicks(mkAsm([]), 4800);
    const qB = advanceTicks(mkAsm(["alloy-opt", "vision-qc"]), 4800);
    const dA = getAverageDesignDefectRate(mkAsm([]));
    const dB = getAverageDesignDefectRate(mkAsm(["alloy-opt", "vision-qc"]));
    check(
      qA.production.inspected === 400 && qB.production.inspected === 400 && qB.production.defects < qA.production.defects && qB.production.unitsProduced > qA.production.unitsProduced,
      `불량률 −35% 반영(400회 검사): 기본 불량 ${qA.production.defects}개 → 비전 품질검사 ${qB.production.defects}개 (양품 ${qA.production.unitsProduced}→${qB.production.unitsProduced})`,
    );
    check(approx(dA, 0.035, 1e-9) && approx(dB, 0.035 * 0.65, 1e-9), `설계 불량률 표시: 기본 ${(dA * 100).toFixed(2)}% → 비전 품질검사 ${(dB * 100).toFixed(2)}%`);
    const opsA = getMachineOpsDetail(mkAsm([]), mkAsm([]).machines[0]);
    const opsB = getMachineOpsDetail(mkAsm(["alloy-opt", "vision-qc"]), mkAsm(["alloy-opt", "vision-qc"]).machines[0]);
    check(approx(opsB.defectRate, opsA.defectRate * 0.65, 1e-9), `기계 상세 불량률: ${(opsA.defectRate * 100).toFixed(2)}% → ${(opsB.defectRate * 100).toFixed(2)}%`);
  }

  // 12-12. 실제 효과 ⑤ 출하 단가 +6% / +12%
  check(
    getEffectiveUnitPrice(withTechs(s0, ["alloy-opt"]), "hb-100").unitPrice === 15_900 && getEffectiveUnitPrice(withTechs(s0, ["alloy-opt"]), "hb-100").researchPriceMult === 1.06 &&
      getEffectiveUnitPrice(withTechs(s0, ["alloy-opt", "nano-coating"]), "hb-100").unitPrice === 17_700 && getEffectiveUnitPrice(withTechs(s0, ["alloy-opt", "nano-coating"]), "hb-100").researchPriceMult === 1.18 &&
      getEffectiveUnitPrice(s0, "hb-100").unitPrice === 15_000,
    "출하 단가: 기본 ₩15,000 → 합금 최적화 ₩15,900(+6%) → +나노 코팅 ₩17,700(+18%)",
  );
  const shipAlloy = advanceTicks(withTechs(s0, ["alloy-opt"]), 60);
  check(
    shipAlloy.production.batchesShipped === 1 && shipAlloy.company.totalRevenue === 79_500 && shipAlloy.eventLog[0].amount === 79_500 && shipAlloy.eventLog[0].message.includes("₩15,900"),
    "엔진 출하 정산: 합금 최적화 — 5개 × ₩15,900 = ₩79,500 입금 (기본 ₩75,000 대비 +6%)",
  );

  // 12-13. 실제 효과 ⑥ 정밀 나노 코팅 — S등급 기준 완화 (S 2.0%→2.5%)
  check(
    evaluateQualityGrade(3, 100, 50) === "A" && evaluateQualityGrade(3, 100, 50, 0.25) === "S" && evaluateQualityGrade(7, 100, 50) === "B" && evaluateQualityGrade(7, 100, 50, 0.25) === "A" && evaluateQualityGrade(9, 100, 50, 0.25) === "B",
    "품질 등급 완화: 불량 3%(숙련 50 보정 2.25%) → 기본 A · 나노 코팅 S / 7%(5.25%) → 기본 B · 나노 A / 9%(6.75%) → 나노도 B",
  );
  const recA = clone(s0);
  recA.economy.qWindowInspected = 99;
  recA.economy.qWindowDefects = 2;
  const resA = recordInspection(recA, true);
  const recN = withTechs(s0, ["alloy-opt", "vision-qc", "nano-coating"]);
  recN.economy.qWindowInspected = 99;
  recN.economy.qWindowDefects = 2;
  const resN = recordInspection(recN, true);
  check(
    resA.grade === "A" && recA.economy.qualityGrade === "A" && resN.grade === "S" && recN.economy.qualityGrade === "S" && recN.eventLog[0].message.includes("품질 등급 A → S") && recN.eventLog[0].message.includes("기술 기준 완화 +25%"),
    "recordInspection: 같은 불량 3/100에서 기본 A등급 · 나노 코팅 S등급 (로그에 기술 기준 완화 표시)",
  );

  // 12-14. 실제 효과 ⑦ 린 생산 관리 — 관리·전기료 −20%
  const lean240 = advanceTicks(withTechs(s0, ["lean-ops"]), 240);
  const base240 = advanceTicks(s0, 240);
  check(
    base240.company.expenseBreakdown.utilities === 4_000 && lean240.company.expenseBreakdown.utilities === 3_200 && lean240.company.expenseBreakdown.power === base240.company.expenseBreakdown.power,
    "관리·전기료: 시간당 ₩4,000 → 린 생산 관리 ₩3,200 (−20%) · 전력비는 변동 없음(별도 기술)",
  );

  // 12-15. 실제 효과 ⑧ ERP 공정 동기화 — 계약 금액 +8% · 위약금 −25%
  {
    const offer = s0.contracts.offers[0];
    const accBase = acceptOffer(s0, offer.id);
    const erpState = withTechs(s0, ["lean-ops", "erp-sync"]);
    const accErp = acceptOffer(erpState, offer.id);
    check(
      accBase.ok && accBase.state.contracts.active[0].amount === offer.baseAmount && getOfferAmount(s0, offer) === offer.baseAmount &&
        accErp.ok && accErp.state.contracts.active[0].amount === Math.round(offer.baseAmount * 1.08) && accErp.state.contracts.active[0].amount === getOfferAmount(erpState, offer) &&
        accErp.state.eventLog[0].message.includes("ERP 동기화 +8%"),
      `계약 금액: 기본 ₩${offer.baseAmount.toLocaleString()} → ERP 동기화 ₩${Math.round(offer.baseAmount * 1.08).toLocaleString()} (+8%) · 제안 표시 금액도 동일`,
    );
    const longBase = clone(s0);
    const lc = longBase.clients.find((c) => c.id === offer.clientId)!;
    lc.trust = 85;
    lc.isLongTerm = true;
    check(
      getOfferAmount(longBase, offer) === Math.round(offer.baseAmount * 1.08) &&
        getOfferAmount(withTechs(longBase, ["lean-ops", "erp-sync"]), offer) === Math.round(Math.round(offer.baseAmount * 1.08) * 1.08),
      "장기 거래처(+8%)와 ERP(+8%) 중첩: 제안 금액에 순차 반영",
    );
    const overdueBase = clone(s0);
    overdueBase.contracts.active = [
      { id: "contract-1", offerId: "offer-2", clientId: "next", productId: "hb-100", quantity: 8, requiredQuality: "B", amount: 122_000, penalty: 24_000, acceptedDay: 1, dueDay: 1 },
    ];
    overdueBase.contracts.contractSeq = 2;
    overdueBase.clock.day = 2;
    overdueBase.clock.tickOfDay = 0;
    const oBase = clone(overdueBase);
    tickContractsDay(oBase);
    const oErp = withTechs(overdueBase, ["lean-ops", "erp-sync"]);
    const cashBefore = oErp.company.cash;
    tickContractsDay(oErp);
    check(
      oBase.company.expenseBreakdown.penalty === 24_000 && oBase.company.cash === overdueBase.company.cash - 24_000 && oErp.company.expenseBreakdown.penalty === 18_000 &&
        oErp.company.cash === cashBefore - 18_000 && oErp.eventLog[0].message.includes("위약금 ₩18,000") && oErp.eventLog[0].message.includes("ERP −25%"),
      "위약금: 기한 초과 ₩24,000 → ERP 동기화 ₩18,000 (−25%) · 실제 차감·로그 반영",
    );
    check(applyPenaltyReduction(24_000, 0.25) === 18_000 && applyPenaltyReduction(24_000, 0) === 24_000 && applyContractBonus(100_000, 0.08) === 108_000 && applyContractBonus(100_000, 0) === 100_000, "계약 보너스·위약금 감액 순수 함수");
  }

  // 12-16. 실제 효과 ⑨ 친환경 자가발전 — 유지보수/전력비 −35% · 신용도 자정 +0.2
  {
    const ecoState = withTechs(s0, ["lean-ops", "erp-sync", "eco-power"]);
    const ecoDay = advanceTicks(ecoState, 3840);
    const baseDay = advanceTicks(s0, 3840);
    check(
      baseDay.company.expenseBreakdown.maintenance === 54_000 && ecoDay.company.expenseBreakdown.maintenance === 35_100 && ecoDay.company.expenseBreakdown.utilities === baseDay.company.expenseBreakdown.utilities * 0.8,
      `일일 유지보수비: ₩54,000 → 친환경 자가발전 ₩35,100 (−35%) · 관리·전기료 ₩${baseDay.company.expenseBreakdown.utilities.toLocaleString()} → ₩${ecoDay.company.expenseBreakdown.utilities.toLocaleString()} (−20%)`,
    );
    const eco240 = advanceTicks(ecoState, 240);
    const kwh = eco240.production.powerKwh;
    check(
      approx(kwh, base240.production.powerKwh, 1e-9) && eco240.company.expenseBreakdown.power === Math.round(kwh * MACHINE_ECONOMY.electricityWonPerKwh * 0.65) &&
        base240.company.expenseBreakdown.power === Math.round(kwh * MACHINE_ECONOMY.electricityWonPerKwh),
      `전력비: 같은 소비 ${kwh.toFixed(2)} kWh에서 기본 ₩${base240.company.expenseBreakdown.power.toLocaleString()} → 친환경 자가발전 ₩${eco240.company.expenseBreakdown.power.toLocaleString()} (×0.65)`,
    );
    check(
      getPowerCostPerHour(ecoState) === Math.round(getCurrentPowerKw(ecoState) * MACHINE_ECONOMY.electricityWonPerKwh * 0.65) &&
        getPowerCostPerHour(s0) === Math.round(getCurrentPowerKw(s0) * MACHINE_ECONOMY.electricityWonPerKwh) && getDailyMaintenanceCost(ecoState) === 35_100 && getDailyMaintenanceCost(s0) === 54_000,
      "지표 셀렉터(시간당 전력비·일 유지보수비)도 같은 감액 반영",
    );
    check(
      baseDay.finance.creditScore === 70.1 && ecoDay.finance.creditScore === 70.3 && cashInvariant(ecoDay),
      `기업 신용도 자정: 기본 70→${baseDay.finance.creditScore} (+0.1) → 친환경 자가발전 70→${ecoDay.finance.creditScore} (+0.3, +0.2 추가)`,
    );
  }

  // 12-17. v0.9.0 세이브 마이그레이션 · 저장 라운드트립
  const legacy10 = clone(s0) as Record<string, any>;
  delete legacy10.research;
  delete legacy10.company.expenseBreakdown.research;
  const mig10 = validateStateObject(legacy10);
  check(
    mig10.research.rp === 20 && mig10.research.unlockedTechs.length === 0 && mig10.research.activeResearch === null && mig10.company.expenseBreakdown.research === 0 &&
      mig10.company.cash === s0.company.cash && mig10.employees.length === s0.employees.length && mig10.contracts.offers.length === s0.contracts.offers.length,
    "v0.9.0 세이브(research·expenseBreakdown.research 없음) → research {rp 20, [], null} · 연구개발비 0 보강 · 기존 상태 유지",
  );
  check(JSON.stringify(mig10) === JSON.stringify(s0), "v0.9.0 마이그레이션 결과 = Phase 10 초기 상태와 완전 동일(키 순서 포함)");
  const mig10Run = advanceTicks(mig10, 3840);
  check(isStateFinite(mig10Run) && mig10Run.research.rp === 39 && cashInvariant(mig10Run), "마이그레이션된 v0.9.0 세이브에서 진행 정상: 자정 RP 39 · 현금 불변식");
  const store10 = new MemoryStorageAdapter();
  const mgr10 = new SaveManager(store10, () => 1_800_000_000_060);
  mgr10.saveToSlot(1, a);
  const loaded10 = mgr10.loadFromSlot(1)!;
  check(JSON.stringify(loaded10) === JSON.stringify(a) && loaded10.research.activeResearch!.techId === "auto-feeder" && loaded10.company.expenseBreakdown.research === 800_000, "진행 중 연구 포함 저장 → 불러오기 JSON 완전 동일");
  const imported10 = mgr10.importJSON(JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy10 }));
  check(imported10.research.rp === 20 && imported10.company.expenseBreakdown.research === 0, "v0.9.0 JSON 파일 불러오기도 Phase 10 마이그레이션");
  const activeValid = withTechs(s0, ["auto-feeder", "predictive-maint"]);
  activeValid.research.activeResearch = { techId: "smart-factory", remainingHours: 8.5, totalHours: 16 };
  const activeValidRound = validateStateObject(clone(activeValid));
  check(
    JSON.stringify(activeValidRound) === JSON.stringify(activeValid) && activeValidRound.research.activeResearch!.remainingHours === 8.5,
    "선행 기술 완료 + 진행 중 연구(remaining 8.5h/16h) 상태 저장 검증 통과 · 키 순서 동일",
  );
  const storeActive = new MemoryStorageAdapter();
  const mgrActive = new SaveManager(storeActive, () => 1_800_000_000_061);
  mgrActive.saveAutosave(pDone);
  check(JSON.stringify(mgrActive.loadAutosave()) === JSON.stringify(pDone) && mgrActive.importJSON(mgrActive.exportJSON(pDone)).research.unlockedTechs.join(",") === "auto-feeder", "완료 기술 포함 자동 저장 · JSON 내보내기/불러오기 왕복 동일");

  // 12-18. 변조 거부 — Phase 10 필드
  tamper10((o) => (o.research = "none"), "research 문자열");
  tamper10((o) => (o.research = null), "research null");
  tamper10((o) => (o.research = []), "research 배열");
  tamper10((o) => (o.research.rp = -1), "rp 음수");
  tamper10((o) => (o.research.rp = 20.5), "rp 소수");
  tamper10((o) => (o.research.rp = "20"), "rp 문자열");
  tamper10((o) => (o.research.rp = RESEARCH.maxRp + 1), "rp 상한 초과");
  tamper10((o) => (o.research.unlockedTechs = "auto-feeder"), "unlockedTechs 형식");
  tamper10((o) => (o.research.unlockedTechs = [123]), "unlockedTechs 항목 형식");
  tamper10((o) => (o.research.unlockedTechs = ["plasma-cannon"]), "unlockedTechs 알 수 없는 기술");
  tamper10((o) => (o.research.unlockedTechs = ["alloy-opt", "alloy-opt"]), "unlockedTechs 중복");
  tamper10((o) => (o.research.unlockedTechs = ["predictive-maint"]), "unlockedTechs 선행 기술 누락");
  tamper10((o) => (o.research.unlockedTechs = ["alloy-opt", "vision-qc", "nano-coating", "lean-ops", "erp-sync", "eco-power", "auto-feeder", "predictive-maint", "smart-factory", "auto-feeder"]), "unlockedTechs 10개 상한 초과");
  tamper10((o) => (o.research.activeResearch = "auto-feeder"), "activeResearch 문자열");
  tamper10((o) => (o.research.activeResearch = {}), "activeResearch 빈 객체");
  tamper10((o) => (o.research.activeResearch = { techId: "plasma-cannon", remainingHours: 1, totalHours: 1 }), "activeResearch 알 수 없는 기술");
  tamper10((o) => (o.research.activeResearch = { techId: "predictive-maint", remainingHours: 5, totalHours: 10 }), "activeResearch 선행 기술 미완료");
  tamper10((o) => (o.research.activeResearch = { techId: "auto-feeder", remainingHours: 5, totalHours: 5 }), "activeResearch totalHours 불일치(5≠6)");
  tamper10((o) => (o.research.activeResearch = { techId: "auto-feeder", remainingHours: 0, totalHours: 6 }), "activeResearch remainingHours 0");
  tamper10((o) => (o.research.activeResearch = { techId: "auto-feeder", remainingHours: -1, totalHours: 6 }), "activeResearch remainingHours 음수");
  tamper10((o) => (o.research.activeResearch = { techId: "auto-feeder", remainingHours: 7, totalHours: 6 }), "activeResearch remainingHours > totalHours");
  tamper10((o) => (o.research.unlockedTechs = ["auto-feeder"]), "이미 완료된 기술이 activeResearch", a);
  tamper10((o) => (o.company.expenseBreakdown.research = -1), "expenseBreakdown.research 음수");
  tamper10((o) => (o.company.expenseBreakdown.research = "0"), "expenseBreakdown.research 문자열");

  // 12-19. AI 보고·상태 요약 연동
  {
    const br0 = buildAiBriefing(s0);
    const brA = buildAiBriefing(a);
    const st0 = br0.stats.find((x) => x.label === "연구 · 기술")!;
    const stA = brA.stats.find((x) => x.label === "연구 · 기술")!;
    check(
      !!st0 && st0.value === "20 RP · 완료 0/9" && (st0.sub ?? "").includes("연구개발비 ₩0") && !!stA && stA.value === "0 RP · 완료 0/9" && (stA.sub ?? "").includes("자동 공급 장치") && (stA.sub ?? "").includes("남은 6.0시간") && brA.stats.length === 10,
      "AI 경영 보고: '연구 · 기술' 스탯 — 20 RP·완료 0/9 → 진행 중 자동 공급 장치·남은 6.0시간",
    );
    const sum0 = buildAiStateSummary(s0);
    const sumA = buildAiStateSummary(a);
    const sumDone = buildAiStateSummary(pDone);
    check(
      sum0.research.rp === 20 && sum0.research.unlockedCount === 0 && sum0.research.totalTechs === 9 && sum0.research.active === null && sum0.research.researchExpense === 0 &&
        sumA.research.rp === 0 && sumA.research.researchExpense === 800_000 && sumA.research.active !== null && sumA.research.active!.techId === "auto-feeder" &&
        sumA.research.active!.name === "자동 공급 장치" && sumA.research.active!.remainingHours === 6 && sumA.research.active!.totalHours === 6 &&
        sumDone.research.unlockedTechs.join(",") === "auto-feeder" && sumDone.research.unlockedCount === 1 && sumDone.research.active === null,
      "LLM 상태 요약: research(RP·연구개발비·완료 기술·진행 중 연구) 실제 값 1:1 반영",
    );
    check(JSON.stringify(sumA).length < 24_000 && JSON.stringify(buildAiStateSummary(clone(a))) === JSON.stringify(sumA), "상태 요약 결정적 · 24KB 이내");
  }

  // 12-20. 결정적 동작 (진행 중 연구 · 완료 기술 포함 480틱 완전 동일)
  const det10A = advanceTicks(a, 480);
  const det10B = advanceTicks(a, 480);
  check(JSON.stringify(det10A) === JSON.stringify(det10B) && isStateFinite(det10A) && det10A.research.activeResearch !== null, "결정적 시뮬레이션: Phase 10 상태 포함 480틱 완전 동일");
  const det10C = advanceTicks(withTechs(s0, ["auto-feeder", "predictive-maint", "alloy-opt", "lean-ops"]), 480);
  check(JSON.stringify(det10C) === JSON.stringify(advanceTicks(withTechs(s0, ["auto-feeder", "predictive-maint", "alloy-opt", "lean-ops"]), 480)) && cashInvariant(det10C), "완료 기술 효과 포함 480틱 결정적 · 현금 불변식 유지");
}

/* ────────────────────────── 13. Phase 11 — 물류 · 창고 · 운송 (창고 Lv1~4 · 안전재고 · 트럭 배차 · 운송비 · 마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const cashInvariant = (s: FactoryEmpireState) =>
    s.company.cash === INITIAL_CASH + s.company.totalRevenue - s.company.totalExpenses + s.finance.totalBorrowed - s.finance.totalRepaid;
  const tamper11 = (mut: (o: Record<string, any>) => void, name: string, base: FactoryEmpireState = s0) => {
    const obj = clone(base) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 11 변조 거부: ${name}`);
  };
  const withLogistics = (base: FactoryEmpireState, partial: Partial<FactoryEmpireState["logistics"]>): FactoryEmpireState => {
    const s = clone(base);
    s.logistics = { ...s.logistics, ...partial };
    return s;
  };
  section("13. Phase 11 — 물류 · 창고 · 운송: 창고 확장 · 안전재고 · 트럭 배차 · 운송비 · 운송 이력 · 마이그레이션");

  // 13-1. 상수 · 카탈로그
  check(
    WAREHOUSE_LEVELS.length === 4 && WAREHOUSE_LEVELS.map((w) => w.capacity).join(",") === "300,600,1000,1600" &&
      WAREHOUSE_LEVELS.map((w) => w.upgradeCost).join(",") === "2000000,4500000,8000000,0" && LOGISTICS.maxWarehouseLevel === 4,
    "창고 카탈로그: Lv1 300 → Lv2 600(₩2,000,000) → Lv3 1,000(₩4,500,000) → Lv4 1,600(₩8,000,000)",
  );
  check(
    LOGISTICS.safetyStock.base === 40 && LOGISTICS.safetyStock.min === 20 && LOGISTICS.safetyStock.max === 200 && LOGISTICS.safetyStock.step === 10 &&
      LOGISTICS.truck.baseCount === 1 && LOGISTICS.truck.maxCount === 4 && LOGISTICS.truck.price === 3_500_000 && LOGISTICS.truck.tonnage === 5 &&
      LOGISTICS.truck.capacityPerTrip === 60 && LOGISTICS.truck.upkeepPerDay === 6_000 && LOGISTICS.transport.expressMult === 1.45 &&
      LOGISTICS.transport.expressTrustBonus === 1 && LOGISTICS.transport.standardMinutes === 15 && LOGISTICS.transport.expressMinutes === 5 && LOGISTICS.transport.logCap === 12,
    "물류 상수: 안전재고 기본 40(20~200) · 5톤 트럭 1대(최대 4대 · ₩3,500,000 · 적재 60개 · 일 ₩6,000) · 급행 ×1.45/신뢰도 +1/5분 · 이력 12건",
  );
  check(
    TRANSPORT_RATES.raw_order.label === "원자재 발주" && TRANSPORT_RATES.raw_delivery.label === "원자재 입고" && TRANSPORT_RATES.batch_shipment.label === "제품 출하" && TRANSPORT_RATES.contract_delivery.label === "계약 납품",
    "운송 유형 4종 라벨: 원자재 발주 · 원자재 입고 · 제품 출하 · 계약 납품",
  );

  // 13-2. 초기 상태 · 로드맵 · 하단 메뉴
  check(
    JSON.stringify(s0.logistics) === JSON.stringify({ warehouseLevel: 1, safetyStock: 40, truckCount: 1, expressMode: false, shipmentLogs: [] }),
    "초기 물류 상태: 창고 Lv1 · 안전재고 40 · 트럭 1대 · 일반 운송 · 운송 이력 0건",
  );
  check(s0.company.expenseBreakdown.logistics === 0 && isStateFinite(s0) && s0.company.cash === INITIAL_CASH, "초기 물류·운송비 0 · 수치 유한 · 현금 불변");
  const lgMenu = BOTTOM_MENUS.find((m) => m.id === "logistics")!;
  check(lgMenu.activePhase === 11 && lgMenu.plannedPhase === undefined && ROADMAP[10].status === "done", "하단 '물류' 메뉴 Phase 11 활성(P11 예정 배지 제거) · 로드맵 11단계 완료");
  const usage0 = getWarehouseUsage(s0);
  check(
    usage0.raw === 120 && usage0.cutParts === 12 && usage0.finishedGoods === 3 && usage0.storedProducts === 0 && usage0.total === 135 &&
      usage0.capacity === 300 && usage0.remaining === 165 && usage0.full === false && usage0.usagePct === 45 && getWarehouseCapacity(s0) === 300,
    "통합 창고 사용량: 원자재 120 + 반제품 12 + 완제품 3 = 135/300개 (45.0% · 잔여 165개)",
  );

  // 13-3. 창고 확장 Lv1→4 · 최대 · 자금 부족
  const upW1 = upgradeWarehouse(s0);
  check(
    upW1.ok && upW1.cost === 2_000_000 && upW1.state.logistics.warehouseLevel === 2 && upW1.state.company.cash === INITIAL_CASH - 2_000_000 &&
      upW1.state.company.expenseBreakdown.capital === 2_000_000 && upW1.state.company.expenseBreakdown.logistics === 0 && getWarehouseCapacity(upW1.state) === 600 &&
      upW1.state.eventLog[0].message.includes("창고 확장 완료") && upW1.state.eventLog[0].message.includes("Lv2") && cashInvariant(upW1.state),
    "창고 확장 Lv1→2: ₩2,000,000 투자비(capital) 차감 · 수용 300→600개 · 이벤트 로그",
  );
  const upW2 = upgradeWarehouse(upW1.state);
  const upW3 = upgradeWarehouse(upW2.state);
  const upW4 = upgradeWarehouse(upW3.state);
  check(
    upW2.ok && upW2.state.logistics.warehouseLevel === 3 && getWarehouseCapacity(upW2.state) === 1_000 && upW2.state.company.cash === INITIAL_CASH - 2_000_000 - 4_500_000 &&
      upW3.ok && upW3.state.logistics.warehouseLevel === 4 && getWarehouseCapacity(upW3.state) === 1_600 && upW3.state.company.cash === INITIAL_CASH - 2_000_000 - 4_500_000 - 8_000_000 &&
      upW3.state.company.expenseBreakdown.capital === 14_500_000 && cashInvariant(upW3.state),
    "창고 확장 Lv2→3(₩4,500,000 · 1,000개) → Lv3→4(₩8,000,000 · 1,600개) · 누적 투자 ₩14,500,000",
  );
  check(!upW4.ok && upW4.reason!.includes("최대 레벨") && upW4.state === upW3.state, "창고 Lv4 최대: 추가 확장 거부 · 상태 불변");
  const poorW: FactoryEmpireState = { ...s0, company: { ...s0.company, cash: 1_999_999 } };
  const poorWRes = upgradeWarehouse(poorW);
  check(!poorWRes.ok && poorWRes.reason!.includes("자금이 부족") && poorWRes.state === poorW, "창고 확장 자금 부족 거부 (₩1,999,999 < ₩2,000,000)");
  check(getWarehouseUpgradeCost(1) === 2_000_000 && getWarehouseUpgradeCost(4) === null && upgradeWarehouse(s0).ok && s0.logistics.warehouseLevel === 1, "원본 상태 불변(확장은 복제본에서만 변경)");

  // 13-4. 안전재고 설정 (20~200 · 10단위 · 클램프)
  const sg60 = setSafetyStock(s0, 60);
  check(sg60.ok && sg60.state.logistics.safetyStock === 60 && sg60.state.company.cash === INITIAL_CASH && sg60.state.company.totalExpenses === 0 && sg60.state.eventLog[0].message.includes("안전재고 목표"), "안전재고 40→60 설정: 자금 변동 없음 · 이벤트 로그");
  check(setSafetyStock(s0, 5).state.logistics.safetyStock === 20 && setSafetyStock(s0, 250).state.logistics.safetyStock === 200 && setSafetyStock(s0, 47).state.logistics.safetyStock === 50, "안전재고 클램프: 5→20 · 250→200 · 47→50 (10개 단위 반올림)");
  check(!setSafetyStock(s0, Number.NaN).ok && s0.logistics.safetyStock === 40, "안전재고 NaN 거부 · 상태 불변");
  check(
    applyLogisticsOp(s0, { type: "set-safety-stock", value: 80 }).state.logistics.safetyStock === 80 &&
      applyLogisticsOp(s0, { type: "set-express", enabled: true }).state.logistics.expressMode === true &&
      applyLogisticsOp(s0, { type: "upgrade-warehouse" }).state.logistics.warehouseLevel === 2 &&
      applyLogisticsOp(s0, { type: "buy-truck" }).state.logistics.truckCount === 2,
    "물류 조작 디스패처: set-safety-stock · set-express · upgrade-warehouse · buy-truck",
  );
  check(!applyLogisticsOp(s0, { type: "nope" } as never).ok, "알 수 없는 물류 조작 거부");

  // 13-5. 안전재고 자동 발주량 (배송 단위 100개 배수)
  const raw39 = (() => {
    const s = clone(s0);
    s.inventory.rawMaterial = 39;
    return s;
  })();
  const s150 = withLogistics(raw39, { safetyStock: 150 });
  const sSafetyEq: FactoryEmpireState = clone(s0);
  check(
    getAutoOrderQty(raw39) === 100 && getAutoOrderQty(s150) === 200 && getAutoOrderQty(sSafetyEq) === 0 && getAutoOrderQty(clone(withLogistics(s0, { safetyStock: 200 }))) === 100,
    "자동 발주량: 재고 39·안전 40 → 100개 · 재고 39·안전 150 → 200개 · 재고 120 ≥ 안전 40 → 0개 · 안전 200 → 100개",
  );
  const ord1 = advanceTicks(raw39, 1);
  const ol1 = ord1.logistics.shipmentLogs[0];
  check(
    ord1.inventory.rawMaterial === 139 && ord1.production.deliveriesReceived === 1 && ord1.company.expenseBreakdown.material === 450_000 &&
      ord1.company.expenseBreakdown.logistics === 10_000 && ord1.company.totalExpenses === 460_000 && ord1.company.cash === INITIAL_CASH - 460_000 &&
      ol1.kind === "raw_delivery" && ol1.typeLabel === "원자재 입고" && ol1.label === "원자재 100개" && ol1.qty === 100 && ol1.cost === 10_000 && ol1.express === false && ol1.completed === false && ol1.departTick === 1 && ol1.arriveTick === 61 &&
      ord1.eventLog[0].message.includes("자동 입고") && ord1.eventLog[0].message.includes("안전재고 40개") && ord1.eventLog[0].message.includes("운송비 ₩10,000") && cashInvariant(ord1),
    "안전재고 미달 자동 발주: 재고 39→139개 · 자재비 ₩450,000 + 운송비 ₩10,000 · 운송 이력(원자재 입고 100개 · 10,000 · 출발 1틱 → 도착 61틱)",
  );
  const ord61 = advanceTicks(raw39, 61);
  const rawLog61 = ord61.logistics.shipmentLogs.find((e) => e.kind === "raw_delivery" && e.label === "원자재 100개");
  check(!!rawLog61 && rawLog61.completed === true && getInTransitCount(ord1) === 1, "운송 이력 완료 처리: 61틱(15게임분) 후 원자재 입고 완료(true) · 발차 직후 운송 중 1건");

  // 13-6. 창고 한도 — 만재 시 자동 발주 보류·경고, 부분 입고, 수동 발주 제한
  const fullState = withLogistics(clone(s0), { safetyStock: 40 });
  fullState.inventory.rawMaterial = 30;
  fullState.inventory.cutParts = 60;
  fullState.inventory.finishedGoods = 60;
  fullState.productStock["hp-200"] = 150;
  check(getWarehouseUsage(fullState).total === 300 && getWarehouseUsage(fullState).full === true && getWarehouseUsage(fullState).remaining === 0, "창고 만재 상태: 30+60+60+보관 150 = 300/300개 (full)");
  const fullRun1 = advanceTicks(fullState, 1);
  const fullRun2 = advanceTicks(fullState, 2);
  check(
    fullRun1.inventory.rawMaterial === 30 && fullRun1.production.deliveriesReceived === 0 && fullRun1.company.expenseBreakdown.material === 0 && fullRun1.company.expenseBreakdown.logistics === 0 &&
      fullRun1.eventLog[0].message.includes("⚠ 창고 만재") && fullRun1.eventLog[0].message.includes("자동 발주 보류"),
    "창고 만재: 자동 발주 보류(재고·비용 변동 없음) + 경고 로그",
  );
  check(fullRun2.eventLog.filter((e) => e.message.includes("⚠ 창고 만재")).length === 1, "창고 만재 경고는 중복 기록되지 않음 (직전 로그와 같으면 생략)");
  const partialState = clone(fullState);
  partialState.productStock["hp-200"] = 140; // 총 290 → 잔여 10
  const partialRun = advanceTicks(partialState, 1);
  check(
    partialRun.inventory.rawMaterial === 40 && getWarehouseUsage(partialRun).total === 300 && getWarehouseUsage(partialRun).full === true &&
      partialRun.company.expenseBreakdown.material === 45_000 && partialRun.company.expenseBreakdown.logistics === 3_400 &&
      partialRun.eventLog[0].message.includes("부분 입고") && partialRun.eventLog[0].message.includes("100개 중 10개") && cashInvariant(partialRun),
    "창고 한도 부분 입고: 잔여 10개만 발주 (10×₩4,500 + 운송비 ₩3,400) · '100개 중 10개 부분 입고' 로그",
  );
  const buyFull = buyRawMaterial(fullState, 50);
  check(!buyFull.ok && buyFull.reason!.includes("창고 한도 초과") && buyFull.state === fullState, "수동 발주 창고 한도 초과 거부 (300/300 · 50개 불가)");
  const upFull = upgradeWarehouse(fullState);
  const buyAfterUp = buyRawMaterial(upFull.state, 50);
  check(
    buyAfterUp.ok && buyAfterUp.state.inventory.rawMaterial === 80 && buyAfterUp.state.company.expenseBreakdown.material === 225_000 &&
      buyAfterUp.state.company.expenseBreakdown.logistics === 5_000 && buyAfterUp.state.company.expenseBreakdown.capital === 2_000_000 &&
      buyAfterUp.state.company.cash === INITIAL_CASH - 2_000_000 - 225_000 - 5_000 && buyAfterUp.state.logistics.shipmentLogs[0].kind === "raw_order" && cashInvariant(buyAfterUp.state),
    "창고 확장(Lv2 600개) 후 수동 발주 가능: 50개 입고 · 자재비 ₩225,000 + 운송비 ₩5,000 · 발주 이력(raw_order)",
  );

  // 13-7. 트럭 구매 (최대 4대) · 운송비 효율
  check(
    getTransportQuote(s0, "raw_delivery", 100).trips === 2 && getTransportQuote(s0, "raw_delivery", 100).cost === 10_000 &&
      getTransportQuote(s0, "batch_shipment", 5).trips === 1 && getTransportQuote(s0, "batch_shipment", 5).cost === 1_500 &&
      getTransportQuote(s0, "contract_delivery", 10).cost === 3_300 && getTransportQuote(s0, "contract_delivery", 100).cost === 13_000,
    "운송비 계산 (5톤 1대 · 일반): 원자재 100개 2배차 ₩10,000 · 배치 5개 ₩1,500 · 계약 10개 ₩3,300 · 계약 100개 2배차 ₩13,000",
  );
  const truck2 = buyTruck(s0);
  const truck3 = buyTruck(truck2.state);
  const truck4 = buyTruck(truck3.state);
  const truck5 = buyTruck(truck4.state);
  check(
    truck2.ok && truck2.cost === 3_500_000 && truck2.state.logistics.truckCount === 2 && truck2.state.company.cash === INITIAL_CASH - 3_500_000 && truck2.state.company.expenseBreakdown.capital === 3_500_000 &&
      truck3.state.logistics.truckCount === 3 && truck4.state.logistics.truckCount === 4 && truck4.state.company.cash === INITIAL_CASH - 10_500_000 && cashInvariant(truck4.state),
    "트럭 추가 구매 1→4대: 대당 ₩3,500,000 투자비(capital) · 누적 ₩10,500,000",
  );
  check(!truck5.ok && truck5.reason!.includes("최대 4대") && truck5.state === truck4.state, "트럭 최대 4대: 추가 구매 거부 · 상태 불변");
  check(
    getTransportQuote(truck2.state, "raw_delivery", 100).trips === 1 && getTransportQuote(truck2.state, "raw_delivery", 100).cost === 7_000 &&
      getTransportQuote(truck4.state, "raw_delivery", 100).cost === 7_000 && getTransportQuote(truck4.state, "contract_delivery", 100).trips === 1 && getTransportQuote(truck4.state, "contract_delivery", 100).cost === 10_500 &&
      getTransportQuote(truck4.state, "contract_delivery", 240).trips === 1 && getTransportQuote(truck4.state, "contract_delivery", 241).trips === 2,
    "트럭 효율 반영: 원자재 100개 1대 2배차 ₩10,000 → 2대 1배차 ₩7,000 · 계약 100개 4대 1배차 ₩10,500 · 240개=1배차/241개=2배차",
  );
  const poorT: FactoryEmpireState = { ...s0, company: { ...s0.company, cash: 3_499_999 } };
  check(!buyTruck(poorT).ok && buyTruck(poorT).reason!.includes("자금이 부족"), "트럭 구매 자금 부족 거부 (₩3,499,999 < ₩3,500,000)");

  // 13-8. 운송 옵션 2종 — 일반 / 급행 (×1.45 · 소요 1/3 · 계약 신뢰도 +1)
  const stdQ = getTransportQuote(s0, "raw_delivery", 100, false);
  const expQ = getTransportQuote(s0, "raw_delivery", 100, true);
  check(
    stdQ.cost === 10_000 && stdQ.transitTicks === 60 && stdQ.express === false && stdQ.expressMult === 1 && expQ.cost === 14_500 && expQ.transitTicks === 20 && expQ.express === true && expQ.expressMult === 1.45,
    "급행 운송 견적: 원자재 100개 ₩10,000 → ₩14,500 (×1.45) · 소요 60틱(15게임분) → 20틱(5게임분)",
  );
  const expOn = setExpressMode(s0, true);
  const expOff = setExpressMode(expOn.state, false);
  check(
    expOn.ok && expOn.state.logistics.expressMode === true && expOn.state.eventLog[0].message.includes("급행 운송") && expOn.state.eventLog[0].message.includes("×1.45") &&
      expOff.ok && expOff.state.logistics.expressMode === false && expOff.state.eventLog[0].message.includes("일반 운송") && expOn.state.company.cash === INITIAL_CASH,
    "운송 옵션 전환: 일반 → 급행(운송비 ×1.45 · 계약 신뢰도 +1) → 일반 · 자금 변동 없음",
  );
  const accE = acceptOffer(s0, "offer-1");
  const ctrE = accE.state.contracts.active[0];
  const mkDeliver = (express: boolean): FactoryEmpireState => {
    const b = clone(accE.state);
    b.logistics.expressMode = express;
    if (b.production.productId === ctrE.productId) b.inventory.finishedGoods = ctrE.quantity;
    else b.productStock[ctrE.productId] = ctrE.quantity;
    b.economy.qualityGrade = "S";
    return b;
  };
  const stdStateE = mkDeliver(false);
  const expStateE = mkDeliver(true);
  const stdQuoteE = getTransportQuote(stdStateE, "contract_delivery", ctrE.quantity);
  const expQuoteE = getTransportQuote(expStateE, "contract_delivery", ctrE.quantity);
  const dStdE = deliverContract(stdStateE, ctrE.id);
  const dExpE = deliverContract(expStateE, ctrE.id);
  const cStdE = dStdE.state.clients.find((c) => c.id === ctrE.clientId)!;
  const cExpE = dExpE.state.clients.find((c) => c.id === ctrE.clientId)!;
  check(
    accE.ok && dStdE.ok && dExpE.ok && stdQuoteE.cost > 0 && expQuoteE.cost === Math.round(stdQuoteE.cost * 1.45) && stdQuoteE.transitTicks === 60 && expQuoteE.transitTicks === 20 &&
      cStdE.trust === 61 && cExpE.trust === 62 &&
      dStdE.state.company.expenseBreakdown.logistics === stdQuoteE.cost && dExpE.state.company.expenseBreakdown.logistics === expQuoteE.cost &&
      dStdE.state.company.cash === INITIAL_CASH + dStdE.state.company.totalRevenue - stdQuoteE.cost &&
      dExpE.state.company.cash === INITIAL_CASH + dExpE.state.company.totalRevenue - expQuoteE.cost &&
      dExpE.state.eventLog[0].message.includes("급행") && dExpE.state.eventLog[0].message.includes("운송비") &&
      dExpE.state.logistics.shipmentLogs[0].express === true && dExpE.state.logistics.shipmentLogs[0].kind === "contract_delivery" &&
      cashInvariant(dStdE.state) && cashInvariant(dExpE.state),
    `급행 계약 납품: 운송비 ×1.45 (₩${stdQuoteE.cost.toLocaleString()} → ₩${expQuoteE.cost.toLocaleString()}) · 신뢰도 +1 추가 (${cStdE.trust} vs ${cExpE.trust}) · 운송 이력(계약 납품 · 급행)`,
  );

  // 13-9. 자정 트럭 일일 유류·유지비
  const upkeep1 = tickLogisticsDay(clone(s0));
  const up2State = withLogistics(clone(s0), { truckCount: 2 });
  const upkeep2 = tickLogisticsDay(up2State);
  check(
    upkeep1 === 6_000 && up2State.company.expenseBreakdown.logistics === 12_000 && up2State.company.cash === INITIAL_CASH - 12_000 &&
      upkeep2 === 12_000 && getDailyLogisticsCost(s0) === 6_000 && getDailyLogisticsCost(up2State) === 12_000 &&
      up2State.eventLog[0].message.includes("트럭 2대 일일 유류·유지비 ₩12,000"),
    "자정 트럭 일일 유류·유지비: 1대 ₩6,000 · 2대 ₩12,000 → 물류·운송비 · 이벤트 로그",
  );
  const day11 = advanceTicks(s0, 3840);
  check(
    day11.clock.day === 2 && day11.eventLog.some((e) => e.message.includes("트럭 1대 일일 유류·유지비 ₩6,000")) &&
      day11.company.expenseBreakdown.logistics > 6_000 && cashInvariant(day11) && isStateFinite(day11),
    "엔진 자정 경계: 2일차 00:00 트럭 유지비 부과 + 누적 운송비 · 현금 불변식 유지",
  );
  const fin11 = getFinanceSummary(s0);
  const finRun = getFinanceSummary(day11);
  check(
    fin11.rows.some((r) => r.key === "logistics" && r.amount === 0 && r.label.includes("물류·운송비")) &&
      finRun.rows.find((r) => r.key === "logistics")!.amount === day11.company.expenseBreakdown.logistics &&
      approx(finRun.rows.reduce((n, r) => n + r.amount, 0), day11.company.totalExpenses, 1e-6) && finRun.cashBalanced,
    "재무 요약: '물류·운송비 (창고·트럭)' 행 반영 · 손익표 합계 = 총비용 · 현금 불변식 일치",
  );

  // 13-10. 배치 출하 운송비 · 운송 이력(완료 여부 · 12건 상한 · 최신순)
  const run60 = advanceTicks(s0, 60);
  const bl60 = run60.logistics.shipmentLogs;
  check(
    bl60.length >= 1 && run60.production.batchesShipped >= 1 && bl60[0].kind === "batch_shipment" && bl60[0].typeLabel === "제품 출하" && bl60[0].qty === 5 &&
      bl60[0].cost === 1_500 && bl60[0].label === "HB-100 5개 배치" && bl60[0].express === false &&
      run60.company.expenseBreakdown.logistics === run60.production.batchesShipped * 1_500 && bl60.every((e) => e.completed === false) &&
      run60.company.cash === INITIAL_CASH + run60.company.totalRevenue - run60.company.totalExpenses && cashInvariant(run60),
    "배치 출하 운송비: 5개 배치마다 ₩1,500 → 물류·운송비 · 운송 이력('제품 출하 · HB-100 5개 배치') · 60틱 시점 운송 중",
  );
  const run90 = advanceTicks(s0, 90);
  check(
    run90.logistics.shipmentLogs.some((e) => e.completed === true) && run90.logistics.shipmentLogs.some((e) => e.completed === false),
    "운송 이력 완료 여부: 90틱 시점 먼저 출발한 배차는 완료 · 최근 배차는 운송 중",
  );
  const run600 = advanceTicks(s0, 1200);
  const logs600 = run600.logistics.shipmentLogs;
  check(
    logs600.length === 12 && logs600.every((e, i) => i === 0 || logs600[i - 1].departTick >= e.departTick) &&
      logs600.every((e) => e.arriveTick === e.departTick + (e.express ? 20 : 60) && e.typeLabel === TRANSPORT_RATES[e.kind].label && e.label.length > 0 && e.cost > 0) &&
      logs600.some((e) => e.kind === "batch_shipment" && e.qty === 5 && e.cost === 1_500) &&
      logs600.some((e) => e.kind === "raw_delivery" && e.qty === 100 && e.cost === 10_000) &&
      run600.production.batchesShipped > 12 && getLogisticsSummary(run600).logs.length === 12,
    "운송 이력 상한 12건 · 최신순(출발 시각 내림차순) · 제품 출하(5개 · ₩1,500)와 원자재 입고(100개 · ₩10,000) 이력 공존",
  );

  // 13-11. 물류 요약 · AI 보고 · 상태 요약 연동
  const sum11 = getLogisticsSummary(s0);
  check(
    sum11.warehouseLevel === 1 && sum11.capacity === 300 && sum11.nextLevel === 2 && sum11.nextCapacity === 600 && sum11.upgradeCost === 2_000_000 && sum11.upgradeEnabled === true &&
      sum11.safetyStock === 40 && sum11.truckCount === 1 && sum11.maxTrucks === 4 && sum11.truckEnabled === true && sum11.expressMode === false && sum11.slots === 1 &&
      sum11.inTransit === 0 && sum11.dailyUpkeep === 6_000 && sum11.logisticsExpense === 0 && sum11.logs.length === 0,
    "물류 요약(초기): 창고 Lv1 300개 → Lv2 600개 ₩2,000,000 확장 가능 · 트럭 1/4대 · 일반 운송 · 일 유지비 ₩6,000",
  );
  const br11 = buildAiBriefing(s0);
  const lgStat = br11.stats.find((x) => x.label === "물류 · 창고")!;
  const sumAI11 = buildAiStateSummary(s0);
  check(
    !!lgStat && lgStat.value === "창고 45% · 트럭 1대" && (lgStat.sub ?? "").includes("안전재고 40개") && (lgStat.sub ?? "").includes("일반 운송") &&
      sumAI11.logistics.warehouseLevel === 1 && sumAI11.logistics.warehouseCapacity === 300 && sumAI11.logistics.warehouseUsed === 135 && sumAI11.logistics.warehouseUsagePct === 45 &&
      sumAI11.logistics.safetyStock === 40 && sumAI11.logistics.truckCount === 1 && sumAI11.logistics.expressMode === false && sumAI11.logistics.logisticsExpense === 0 && sumAI11.logistics.inTransit === 0 &&
      sumAI11.logistics.recentShipments.length === 0,
    "AI 보고: '물류 · 창고' 스탯 = 창고 45% · 트럭 1대 · 안전재고 40개 · 일반 운송 / LLM 상태 요약 logistics 1:1 반영",
  );
  const brFull = buildAiBriefing(fullState);
  const sumFull = buildAiStateSummary(fullState);
  check(
    brFull.alerts.some((a) => a.tone === "bad" && a.text.includes("창고 만재")) && sumFull.logistics.warehouseUsagePct === 100 &&
      br11.alerts.every((a) => !a.text.includes("창고 만재")),
    "AI 보고 경고: 창고 만재(300/300) → '창고 만재' 경고 · 초기(45%)는 경고 없음",
  );
  const brRun = buildAiBriefing(run90);
  const sumRun = buildAiStateSummary(run90);
  check(
    sumRun.logistics.logisticsExpense === run90.company.expenseBreakdown.logistics && sumRun.logistics.inTransit === getInTransitCount(run90) &&
      sumRun.logistics.recentShipments.length === Math.min(5, run90.logistics.shipmentLogs.length) && sumRun.logistics.recentShipments[0].kind === "batch_shipment" &&
      JSON.stringify(buildAiStateSummary(clone(run90))) === JSON.stringify(sumRun) && JSON.stringify(sumRun).length < 24_000 && brRun.stats.length === 10,
    "LLM 상태 요약: 최근 운송 5건 · 운송 중 건수 · 물류·운송비 실제 값 1:1 반영 · 결정적 · 24KB 이내",
  );

  // 13-12. v0.10.0 세이브 마이그레이션 · 변조 거부 · 저장 왕복
  const legacy11 = clone(s0) as Record<string, any>;
  delete legacy11.logistics;
  delete legacy11.company.expenseBreakdown.logistics;
  const mig11 = validateStateObject(legacy11);
  check(JSON.stringify(mig11) === JSON.stringify(s0), "v0.10.0 마이그레이션 결과 = Phase 11 초기 상태와 완전 동일(키 순서 포함)");
  check(
    JSON.stringify(mig11.logistics) === JSON.stringify({ warehouseLevel: 1, safetyStock: 40, truckCount: 1, expressMode: false, shipmentLogs: [] }) && mig11.company.expenseBreakdown.logistics === 0,
    "v0.10.0 마이그레이션 기본값: warehouseLevel 1 · safetyStock 40 · truckCount 1 · expressMode false · shipmentLogs [] · 물류비 0",
  );
  const legacy11b = clone(s0);
  legacy11b.clock.day = 5;
  legacy11b.company.cash = 41_000_000;
  const lgB = clone(legacy11b) as Record<string, any>;
  delete lgB.logistics;
  delete lgB.company.expenseBreakdown.logistics;
  const mig11b = validateStateObject(lgB);
  check(
    mig11b.clock.day === 5 && mig11b.company.cash === 41_000_000 && JSON.stringify(mig11b.logistics) === JSON.stringify(createInitialLogistics()) && mig11b.company.expenseBreakdown.logistics === 0,
    "v0.10.0 마이그레이션: 기존 자금(₩41,000,000)·일차(5일차) 보존 · 물류 기본값 보강",
  );
  const mig11Run = advanceTicks(mig11b, 480);
  check(
    isStateFinite(mig11Run) && mig11Run.logistics.shipmentLogs.length > 0 && mig11Run.company.expenseBreakdown.logistics > 0 &&
      mig11Run.company.cash === mig11b.company.cash + (mig11Run.company.totalRevenue - mig11b.company.totalRevenue) - (mig11Run.company.totalExpenses - mig11b.company.totalExpenses),
    "마이그레이션된 상태에서 진행 정상(운송 이력·운송비 발생) · 현금 변화 = 매출 − 비용 · 유한성 유지",
  );
  const store11 = new MemoryStorageAdapter();
  const mgr11 = new SaveManager(store11, () => 1772000000000);
  mgr11.saveToSlot(1, run90);
  const loaded11 = mgr11.loadFromSlot(1);
  check(!!loaded11 && JSON.stringify(loaded11) === JSON.stringify(run90), "저장 → 불러오기 왕복: 운송 이력·창고·트럭 상태 JSON 완전 동일");
  const exported11 = mgr11.importJSON(mgr11.exportJSON(run90));
  check(JSON.stringify(exported11) === JSON.stringify(run90), "JSON 내보내기 → 불러오기: Phase 11 상태(운송 이력 12건) 완전 동일");
  const legacyStore = new MemoryStorageAdapter();
  legacyStore.setItem(AUTOSAVE_KEY, JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: lgB }));
  const legacyMgr = new SaveManager(legacyStore, () => 1);
  const legacyLoaded = legacyMgr.loadAutosave();
  check(!!legacyLoaded && JSON.stringify(legacyLoaded.logistics) === JSON.stringify(createInitialLogistics()) && legacyLoaded.company.expenseBreakdown.logistics === 0, "v0.10.0 자동 저장 불러오기(loadAutosave)도 Phase 11 마이그레이션");

  const validLog: ShipmentLogEntry = { kind: "batch_shipment", typeLabel: "제품 출하", label: "HB-100 5개 배치", qty: 5, departTick: 24, arriveTick: 84, cost: 1500, express: false, completed: false };
  const withLog = clone(s0);
  withLog.logistics.shipmentLogs = [{ ...validLog }];
  check(JSON.stringify(validateStateObject(clone(withLog))) === JSON.stringify(withLog), "유효한 운송 이력 1건 저장 검증 통과 (키 순서까지 동일)");
  tamper11((o) => (o.logistics = "빈"), "logistics 문자열");
  tamper11((o) => (o.logistics = null), "logistics null");
  tamper11((o) => delete o.logistics.warehouseLevel, "warehouseLevel 누락");
  tamper11((o) => (o.logistics.warehouseLevel = 0), "warehouseLevel 0");
  tamper11((o) => (o.logistics.warehouseLevel = 5), "warehouseLevel 5");
  tamper11((o) => (o.logistics.warehouseLevel = 1.5), "warehouseLevel 소수");
  tamper11((o) => (o.logistics.safetyStock = 10), "safetyStock 하한 미만(10)");
  tamper11((o) => (o.logistics.safetyStock = 250), "safetyStock 상한 초과(250)");
  tamper11((o) => (o.logistics.safetyStock = 40.5), "safetyStock 소수");
  tamper11((o) => (o.logistics.safetyStock = "40"), "safetyStock 문자열");
  tamper11((o) => (o.logistics.truckCount = 0), "truckCount 0");
  tamper11((o) => (o.logistics.truckCount = 5), "truckCount 최대 초과(5)");
  tamper11((o) => (o.logistics.truckCount = 1.5), "truckCount 소수");
  tamper11((o) => (o.logistics.expressMode = "on"), "expressMode 문자열");
  tamper11((o) => (o.logistics.shipmentLogs = {}), "shipmentLogs 객체");
  tamper11((o) => (o.logistics.shipmentLogs = Array.from({ length: 13 }, () => ({ ...validLog }))), "shipmentLogs 13건 상한 초과");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, kind: "teleport" }]), "운송 이력 알 수 없는 kind");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, typeLabel: "원자재 입고" }]), "운송 이력 typeLabel 불일치");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, label: "" }]), "운송 이력 label 빈 문자열");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, qty: 0 }]), "운송 이력 qty 0");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, departTick: -1 }]), "운송 이력 departTick 음수");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, arriveTick: 23 }]), "운송 이력 arriveTick < departTick");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, arriveTick: 24 + 61 }]), "운송 이력 운송 소요 60틱 초과");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, cost: -1 }]), "운송 이력 cost 음수");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, express: "no" }]), "운송 이력 express 문자열");
  tamper11((o) => (o.logistics.shipmentLogs = [{ ...validLog, completed: "yes" }]), "운송 이력 completed 문자열");
  tamper11((o) => (o.company.expenseBreakdown.logistics = -1), "expenseBreakdown.logistics 음수");
  tamper11((o) => (o.company.expenseBreakdown.logistics = "0"), "expenseBreakdown.logistics 문자열");

  // 13-13. 결정적 동작 (물류 상태 포함 480틱 완전 동일)
  const det11A = advanceTicks(s0, 480);
  const det11B = advanceTicks(s0, 480);
  check(
    JSON.stringify(det11A) === JSON.stringify(det11B) && isStateFinite(det11A) && cashInvariant(det11A) && det11A.logistics.shipmentLogs.length > 0 && det11A.company.expenseBreakdown.logistics > 0,
    "결정적 시뮬레이션: Phase 11 상태(운송 이력·운송비) 포함 480틱 완전 동일 · 현금 불변식 유지",
  );
}

/* ────────────────────────── 14. Phase 12 — 재무 · 회계 · 투자 (일별 스냅샷 · 재무비율·기업가치 · 대차대조표 · 투자 상품 3종 · 마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  /** Phase 12 현금 불변식: cash = 초기 + 매출 − 비용 + 대출실행 − 원금상환 − (누적 가입 − 누적 해지·만기) */
  const cashInvariant12 = (s: FactoryEmpireState) =>
    s.company.cash ===
    INITIAL_CASH +
      s.company.totalRevenue -
      s.company.totalExpenses +
      s.finance.totalBorrowed -
      s.finance.totalRepaid -
      (s.accounting.totalInvested - s.accounting.totalWithdrawn);
  const tamper12 = (mut: (o: Record<string, any>) => void, name: string, base?: FactoryEmpireState) => {
    const obj = clone(base ?? vState) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 12 변조 거부: ${name}`);
  };
  const invest = (s: FactoryEmpireState, product: InvestmentProductId, amount: number) => {
    const r = investDeposit(s, product, amount);
    if (!r.ok) throw new Error(`invest 실패: ${r.reason}`);
    return r.state;
  };
  /** 첫 자정까지 남은 틱 수: 08:00 시작 → 24:00 = 3840틱 */
  const FIRST_DAY_TICKS = 3840;
  /** 틱 1회로 자정 정산을 연속 발생시키는 헬퍼 (각 호출은 1틱만 진행) */
  const advanceMidnights = (st: FactoryEmpireState, count: number): FactoryEmpireState => {
    let cur = st;
    for (let k = 0; k < count; k++) {
      cur = clone(cur);
      cur.clock.tickOfDay = TICKS_PER_DAY - 1;
      cur = advanceTicks(cur, 1);
    }
    return cur;
  };
  /** 1틱으로 특정 마감 일차의 자정 정산을 발생시키는 합성 상태 (보유 인덱스 펀드 1건 포함) */
  const stockDayState = (closingDay: number) => {
    const st = clone(s0);
    st.clock.day = closingDay;
    st.clock.tickOfDay = TICKS_PER_DAY - 1;
    st.accounting.deposits = [
      { id: "dep-1", product: "stock-index", principal: 1_000_000, openedDay: 1, openedTick: 0, maturityDay: null, accrued: 0 },
    ];
    st.accounting.totalInvested = 1_000_000;
    st.company.cash -= 1_000_000;
    return st;
  };
  section("14. Phase 12 — 재무 · 회계 · 투자: 일별 스냅샷 · 재무비율/기업가치 · 대차대조표 · 투자 상품 3종 · 마이그레이션");

  // 14-1. 상수 · 상품 카탈로그
  check(
    ACCOUNTING.snapshotCap === 30 && ACCOUNTING.maxDeposits === 12 && ACCOUNTING.investTiers.join(",") === "1000000,5000000" &&
      ACCOUNTING.mmfAnnualRatePct === 3.2 && ACCOUNTING.bondAnnualRatePct === 5.4 && ACCOUNTING.bondTermDays === 7 &&
      ACCOUNTING.evProfitMultiple === 10 && ACCOUNTING.trustBonusPerPoint === 200_000 && ACCOUNTING.trustBaseline === 50 &&
      ACCOUNTING.baseLotValue === 10_000_000,
    "회계 상수: 스냅샷 30일 · 투자 최대 12건 · 가입 단위 ₩100만/₩500만 · MMF 3.2% · 채권 5.4%/7일 · EV 일이익×10 · 신뢰도 1점당 ₩200,000",
  );
  check(
    INVESTMENT_PRODUCTS.length === 3 && INVESTMENT_PRODUCT_IDS.join(",") === "mmf,bond,stock-index" &&
      INVESTMENT_PRODUCTS.map((p) => p.id).join(",") === "mmf,bond,stock-index" &&
      getInvestmentProduct("mmf")!.annualRatePct === 3.2 && getInvestmentProduct("bond")!.termDays === 7 &&
      getInvestmentProduct("stock-index")!.termDays === null && getInvestmentProduct("mmf")!.rateLabel.includes("3.2%") &&
      getInvestmentProduct("bond")!.rateLabel.includes("5.4%") && getInvestmentProduct("bond")!.rateLabel.includes("7일 만기") &&
      getInvestmentProduct("gold") === undefined,
    "투자 상품 3종 카탈로그: mmf(연 3.2% 수시) · bond(연 5.4% 7일 만기) · stock-index(경기 연동 변동)",
  );
  check(INITIAL_CASH === 50_000_000, "초기 자금 리터럴 확인 (현금 불변식 기준 ₩50,000,000)");

  // 14-2. 초기 상태 · 초기 대차대조표/기업가치
  check(
    JSON.stringify(s0.accounting) ===
      JSON.stringify({ dailySnapshots: [], deposits: [], totalInvested: 0, totalWithdrawn: 0, totalInvestmentIncome: 0, lastCloseRevenue: 0, lastCloseExpenses: 0 }),
    "초기 회계 상태: 스냅샷 [] · 보유 상품 [] · 누적 투자/해지/손익 0 · 마감 기준점 0",
  );
  check(isStateFinite(s0) && s0.company.cash === INITIAL_CASH && cashInvariant12(s0), "초기 상태 유한성 · 현금 불변식(투자 0)");
  const val0 = getValuation(s0);
  const r0 = getFinancialRatios(s0, val0);
  check(
    val0.cash === 50_000_000 && val0.rawValue === 540_000 && val0.cutPartsValue === 72_000 && val0.finishedValue === 45_000 &&
      val0.storedValue === 0 && val0.inventoryValue === 657_000 && val0.depositValue === 0 && val0.currentAssets === 50_657_000,
    "초기 유동자산: 현금 ₩50,000,000 + 재고 시가 ₩657,000 (원자재 120×₩4,500 · 반제품 12×₩6,000 · 완제품 3×₩15,000) = ₩50,657,000",
  );
  check(
    val0.machineValue === 9_700_000 && val0.warehouseValue === 0 && val0.truckValue === 3_500_000 && val0.landValue === 10_000_000 &&
      val0.fixedAssets === 23_200_000 && val0.totalAssets === 73_857_000 && val0.liabilities === 0 && val0.equity === 73_857_000,
    "초기 고정자산: 설비 ₩9,700,000(절단기 450만+조립기 520만) + 창고 0 + 트럭 ₩3,500,000 + 부지 ₩10,000,000 = ₩23,200,000 · 자산 ₩73,857,000 · 자본 동일",
  );
  check(
    val0.trustBonus === 0 && val0.latestDailyProfit === 0 && val0.enterpriseValue === 73_857_000 &&
      r0.netProfitMarginPct === 0 && r0.debtRatioPct === 0 && r0.roePct === 0 && r0.roaPct === 0,
    "초기 기업가치 EV = 순자산 ₩73,857,000 (신뢰도 보너스 0 · 최근 일이익 0) · 비율 모두 0",
  );

  // 14-3. 자정 일별 스냅샷 누적 · 30일 상한 · 결정성
  const d1 = advanceTicks(s0, FIRST_DAY_TICKS);
  const snap1 = d1.accounting.dailySnapshots[0];
  const valD1 = getValuation(d1);
  // Phase 14: 자정 스냅샷 직후 기업 등급 자동 승급이 일어나면 승급 보너스(영업외수익)가 현금·매출·EV를 늘린다
  // (1일차 마감 EV ₩81,235,395 ≥ ₩8,000만 → 2단계 중소 정밀 제조사 승급 · 보너스 ₩2,000,000)
  const promoBonus1 = d1.group.tier >= 2 ? 2_000_000 : 0;
  check(
    d1.clock.day === 2 && d1.accounting.dailySnapshots.length === 1 && snap1.day === 1 &&
      snap1.revenue === d1.company.totalRevenue - promoBonus1 && snap1.expenses === d1.company.totalExpenses &&
      snap1.netProfit === snap1.revenue - snap1.expenses && snap1.cash === d1.company.cash - promoBonus1 &&
      snap1.loanBalance === d1.finance.loanBalance && snap1.enterpriseValue === valD1.enterpriseValue - promoBonus1 &&
      d1.accounting.lastCloseRevenue === d1.company.totalRevenue - promoBonus1 && d1.accounting.lastCloseExpenses === d1.company.totalExpenses &&
      d1.group.tier === 2 && d1.group.endingAchieved === false && d1.eventLog.some((e) => e.type === "group" && e.message.includes("기업 승급 — 중소 정밀 제조사")),
    "자정(1일차 마감) 스냅샷 1건: day 1 · 일 증분 매출/비용 · netProfit = 매출−비용 · 기말 현금/대출/기업가치 기록 · 직후 2단계 승급(보너스 ₩2,000,000)",
    `snap=${JSON.stringify(snap1)} tier=${d1.group.tier}`,
  );
  check(
    snap1.expenses > 0 && d1.eventLog.some((e) => e.message.includes("임대료 일할 부과 (1일차 마감)")) && cashInvariant12(d1),
    "1일차 비용(임대료 등) > 0 · 현금 불변식 유지",
  );
  const d2 = advanceTicks(d1, TICKS_PER_DAY);
  const snap2 = d2.accounting.dailySnapshots[1];
  check(
    d2.clock.day === 3 && d2.accounting.dailySnapshots.length === 2 && snap2.day === 2 && d2.accounting.dailySnapshots[0].day === 1 &&
      snap2.revenue === d2.company.totalRevenue - snap1.revenue && snap2.expenses === d2.company.totalExpenses - snap1.expenses &&
      snap2.netProfit === snap2.revenue - snap2.expenses && snap2.cash === d2.company.cash && snap2.enterpriseValue === getValuation(d2).enterpriseValue &&
      snap2.revenue > 0,
    "2일차 스냅샷: 일 증분 매출 = 누적 매출 차이 · 일 증분 비용 = 누적 비용 차이 · 2일차 매출 > 0 (실제 생산·출하)",
    `snap2=${JSON.stringify(snap2)}`,
  );
  const capState = advanceMidnights(clone(s0), 31);
  const capSnaps = capState.accounting.dailySnapshots;
  check(
    capState.clock.day === 32 && capSnaps.length === ACCOUNTING.snapshotCap && capSnaps[0].day === 2 && capSnaps[29].day === 31 &&
      capState.accounting.lastCloseRevenue === capState.company.totalRevenue && cashInvariant12(capState) && isStateFinite(capState),
    "일별 스냅샷 30일 상한: 31일 경과 → 최근 30일(2~31일차)만 보관 · 마지막 마감 일차 = 현재 일차 − 1 · 현금 불변식",
    `len=${capSnaps.length} first=${capSnaps[0]?.day} last=${capSnaps[capSnaps.length - 1]?.day}`,
  );
  check(capSnaps.every((sn, i) => i === 0 || sn.day === capSnaps[i - 1].day + 1), "스냅샷 일차 연속(2,3,…,31) · 빠짐 없음");
  const det12A = advanceTicks(d1, TICKS_PER_DAY);
  const det12B = advanceTicks(d1, TICKS_PER_DAY);
  check(JSON.stringify(det12A) === JSON.stringify(det12B) && JSON.stringify(det12A.accounting) === JSON.stringify(det12B.accounting), "결정적 시뮬레이션: 일별 스냅샷 포함 480틱 결과 완전 동일");

  // 14-4. 재무 비율 · 기업가치 평가 (알려진 수치)
  const vRatio = clone(s0);
  vRatio.company.totalRevenue = 10_000_000;
  vRatio.company.totalExpenses = 4_000_000;
  vRatio.finance.loanBalance = 5_000_000;
  vRatio.finance.totalBorrowed = 5_000_000;
  vRatio.company.cash = INITIAL_CASH - 5_000_000 + 10_000_000 - 4_000_000; // 불변식 유지
  for (const c of vRatio.clients) c.trust = 70; // 평균 70 → 보너스 (70−50)×200,000 = +₩4,000,000
  vRatio.accounting.dailySnapshots = [
    { day: 1, revenue: 900_000, expenses: 700_000, netProfit: 200_000, cash: 50_000_000, loanBalance: 0, enterpriseValue: 73_857_000 },
  ];
  vRatio.clock.day = 2;
  const valR = getValuation(vRatio);
  const ratR = getFinancialRatios(vRatio, valR);
  check(
    ratR.netProfitMarginPct === 60 && valR.equity === valR.totalAssets - 5_000_000 &&
      ratR.debtRatioPct === Math.round((5_000_000 / valR.equity) * 1000) / 10 &&
      ratR.roePct === Math.round((6_000_000 / valR.equity) * 1000) / 10 &&
      ratR.roaPct === Math.round((6_000_000 / valR.totalAssets) * 1000) / 10,
    "재무 비율: 순이익률 60.0% (순이익 600만 ÷ 매출 1000만) · 부채비율·ROE·ROA = 부채/순이익 ÷ 자본·총자산",
    `debt=${ratR.debtRatioPct} roe=${ratR.roePct} roa=${ratR.roaPct} equity=${valR.equity}`,
  );
  check(
    valR.liabilities === 5_000_000 && valR.trustBonus === 4_000_000 && valR.latestDailyProfit === 200_000 &&
      valR.enterpriseValue === valR.equity + 200_000 * 10 + 4_000_000 && getLatestDailyProfit(vRatio) === 200_000,
    "기업가치 EV = 순자산 + 최근 일이익 200,000×10 (+₩2,000,000) + 거래처 신뢰도 보너스 +₩4,000,000 (평균 70)",
    `EV=${valR.enterpriseValue} equity=${valR.equity}`,
  );
  const vNeg = clone(s0);
  vNeg.finance.loanBalance = 80_000_000;
  vNeg.finance.totalBorrowed = 80_000_000;
  vNeg.company.cash = 0; // 자산(재고+고정) < 부채 8,000만 → 자본잠식
  const ratNeg = getFinancialRatios(vNeg);
  check(ratNeg.debtRatioPct === null && ratNeg.roePct === null && ratNeg.roaPct !== null, "자본잠식(순자산 ≤ 0)이면 부채비율·ROE = null · ROA는 총자산 기준 산정");
  const vExpand = clone(s0);
  vExpand.expansion.east = true;
  vExpand.expansion.north = true;
  vExpand.logistics.warehouseLevel = 3;
  vExpand.logistics.truckCount = 3;
  const valE = getValuation(vExpand);
  check(
    getWarehouseBookValue(1) === 0 && getWarehouseBookValue(2) === 2_000_000 && getWarehouseBookValue(3) === 6_500_000 && getWarehouseBookValue(4) === 14_500_000 &&
      valE.warehouseValue === 6_500_000 && valE.truckValue === 10_500_000 && valE.landValue === 10_000_000 + 12_000_000 + 15_000_000 &&
      valE.fixedAssets === valE.machineValue + 6_500_000 + 10_500_000 + 37_000_000,
    "고정자산 변동: 창고 Lv3 장부가 ₩6,500,000 · 트럭 3대 ₩10,500,000 · 부지 = 기본 ₩10,000,000 + 동 1,200만 + 북 1,500만 = ₩37,000,000",
  );

  // 14-5. 투자 상품 3종 가입 · 검증
  const i1 = investDeposit(s0, "mmf", 1_000_000);
  const i2 = investDeposit(i1.state, "bond", 5_000_000);
  const i3 = investDeposit(i2.state, "stock-index", 1_000_000);
  const inv = i3.state;
  check(
    i1.ok && i2.ok && i3.ok && inv.company.cash === 43_000_000 && inv.accounting.totalInvested === 7_000_000 &&
      inv.accounting.totalWithdrawn === 0 && inv.accounting.totalInvestmentIncome === 0 && inv.accounting.deposits.length === 3 &&
      inv.company.totalExpenses === 0,
    "투자 3종 가입: MMF ₩100만 + 채권형 ₩500만 + 인덱스 ₩100만 → 현금 ₩43,000,000 · 누적 가입 ₩7,000,000 · 비용(expenses) 불변",
  );
  check(
    JSON.stringify(inv.accounting.deposits[0]) ===
      JSON.stringify({ id: "dep-1", product: "mmf", principal: 1_000_000, openedDay: 1, openedTick: 0, maturityDay: null, accrued: 0 }) &&
      JSON.stringify(inv.accounting.deposits[1]) ===
        JSON.stringify({ id: "dep-2", product: "bond", principal: 5_000_000, openedDay: 1, openedTick: 0, maturityDay: 8, accrued: 0 }) &&
      JSON.stringify(inv.accounting.deposits[2]) ===
        JSON.stringify({ id: "dep-3", product: "stock-index", principal: 1_000_000, openedDay: 1, openedTick: 0, maturityDay: null, accrued: 0 }),
    "가입 상품 레코드: dep-1 MMF(만기 null) · dep-2 채권형(만기 8일차 = 가입일+7) · dep-3 인덱스(만기 null)",
  );
  check(cashInvariant12(inv) && getFinanceSummary(inv).cashBalanced && getAccountingSummary(inv).cashBalanced, "투자 후 현금 불변식: 기초 + 매출 − 비용 − 순투자(₩7,000,000) = 기말 ₩43,000,000");
  const badAmt = investDeposit(s0, "mmf", 2_000_000);
  const badProd = investDeposit(s0, "gold" as InvestmentProductId, 1_000_000);
  check(!badAmt.ok && !!badAmt.reason && !badProd.ok && !!badProd.reason, "가입 거부: ₩200만(가입 단위 아님) · 알 수 없는 상품");
  let many = clone(s0);
  for (let k = 0; k < ACCOUNTING.maxDeposits; k++) many = invest(many, "mmf", 1_000_000);
  const thirteenth = investDeposit(many, "mmf", 1_000_000);
  check(
    many.accounting.deposits.length === 12 && many.accounting.deposits[11].id === "dep-12" && !thirteenth.ok && (thirteenth.reason ?? "").includes("최대 12건"),
    "보유 상품 최대 12건: 12회 가입(dep-1~dep-12) 성공 · 13번째는 거부",
  );
  const noCash2 = clone(s0);
  noCash2.company.cash = 500_000;
  const poor = investDeposit(noCash2, "mmf", 1_000_000);
  check(!poor.ok && (poor.reason ?? "").includes("자금이 부족"), "가입 거부: 자금 부족 (보유 ₩500,000 < 가입 ₩1,000,000)");

  // 14-6. 자정 이자 · 평가손익 반영
  const invD2 = advanceTicks(inv, FIRST_DAY_TICKS);
  const mmfAcc = Math.round((1_000_000 * 3.2) / 100 / 365);
  const bondAcc = Math.round((5_000_000 * 5.4) / 100 / 365);
  const idxRate1 = getStockIndexDailyRate(1);
  const idxAcc = Math.round(1_000_000 * idxRate1);
  check(
    invD2.accounting.deposits[0].accrued === mmfAcc && mmfAcc === 88 &&
      invD2.accounting.deposits[1].accrued === bondAcc && bondAcc === 740 &&
      invD2.accounting.deposits[2].accrued === idxAcc,
    "자정 이자·평가손익: MMF 100만 → +₩88 (3.2%÷365) · 채권 500만 → +₩740 (5.4%÷365) · 인덱스 → round(100만×당일 수익률)",
    `mmf=${invD2.accounting.deposits[0].accrued} bond=${invD2.accounting.deposits[1].accrued} idx=${invD2.accounting.deposits[2].accrued} rate=${idxRate1}`,
  );
  check(
    invD2.company.cash === inv.company.cash + (invD2.company.totalRevenue - inv.company.totalRevenue) - (invD2.company.totalExpenses - inv.company.totalExpenses) &&
      invD2.accounting.totalWithdrawn === 0 && invD2.accounting.totalInvestmentIncome === 0 && cashInvariant12(invD2) &&
      invD2.eventLog.some((e) => e.message.includes("투자 일일 정산") && e.message.includes("1일차 마감")),
    "이자·평가는 미실현: 자정 현금 변동 없음(영업 손익만) · 누적 실현손익 0 유지 · '투자 일일 정산' 로그 · 현금 불변식",
  );
  check(
    getDepositCurrentValue(invD2.accounting.deposits[0]) === 1_000_000 + mmfAcc &&
      getDepositDailyInterest({ product: "mmf", principal: 1_000_000 }) === 88 &&
      getDepositDailyInterest({ product: "bond", principal: 5_000_000 }) === 740 &&
      getDepositDailyInterest({ product: "stock-index", principal: 5_000_000 }) === 0 &&
      getDepositMaturityLeft({ maturityDay: 8 }, 2) === 6 && getDepositMaturityLeft({ maturityDay: null }, 2) === null,
    "평가액·일일 이자·만기 잔여일 헬퍼: MMF 100만 ₩88/일 · 채권 500만 ₩740/일 · 인덱스 0 · 만기 D-6",
  );

  // 14-7. 산업 인덱스 펀드 — 경기 사이클 연동 (결정적)
  let boomDay = -1;
  let recessionDay = -1;
  let stableDay = -1;
  let cb = 0;
  let cr = 0;
  let cs2 = 0;
  let rangeOk = true;
  for (let d = 1; d <= 240; d++) {
    const cyc = getCycleAtDay(d).cycle;
    const rate = getStockIndexDailyRate(d);
    if (cyc === "boom") {
      cb++;
      if (boomDay < 0) boomDay = d;
      if (!(rate >= 0.0016 - 0.0012 - 1e-9 && rate <= 0.0016 + 0.0012 + 1e-9) || !(rate > 0)) rangeOk = false;
    } else if (cyc === "recession") {
      cr++;
      if (recessionDay < 0) recessionDay = d;
      if (!(rate >= -0.003 - 1e-9 && rate <= -0.0006 + 1e-9) || !(rate < 0)) rangeOk = false;
    } else {
      cs2++;
      if (stableDay < 0) stableDay = d;
      if (!(rate >= 0.0004 - 0.0012 - 1e-9 && rate <= 0.0004 + 0.0012 + 1e-9)) rangeOk = false;
    }
  }
  check(
    cb > 0 && cr > 0 && cs2 > 0 && rangeOk && getStockIndexDailyRate(boomDay) === getStockIndexDailyRate(boomDay) &&
      getStockIndexDailyRate(boomDay) !== getStockIndexDailyRate(boomDay + 1),
    "산업 인덱스 펀드 수익률: 호황일 항상 양수(0.04%~0.28%) · 침체일 항상 음수(−0.30%~−0.06%) · 안정일 ±0.12% · 일별 결정적 변동",
  );
  const boomState = advanceTicks(stockDayState(boomDay), 1);
  const recState = advanceTicks(stockDayState(recessionDay), 1);
  const stabState = advanceTicks(stockDayState(stableDay), 1);
  check(
    boomState.accounting.deposits[0].accrued === Math.round(1_000_000 * getStockIndexDailyRate(boomDay)) &&
      boomState.accounting.deposits[0].accrued > 0 && recState.accounting.deposits[0].accrued < 0 &&
      recState.accounting.deposits[0].accrued === Math.round(1_000_000 * getStockIndexDailyRate(recessionDay)) &&
      stabState.accounting.deposits[0].accrued === Math.round(1_000_000 * getStockIndexDailyRate(stableDay)) &&
      boomState.accounting.dailySnapshots[0].day === boomDay && recState.accounting.dailySnapshots[0].day === recessionDay,
    "인덱스 펀드 자정 반영: 호황일 평가이익(+) · 침체일 평가손실(−) · 안정일 당일 수익률 그대로 · 마감 스냅샷과 동일 일차",
    `boom=${boomState.accounting.deposits[0].accrued} rec=${recState.accounting.deposits[0].accrued} stable=${stabState.accounting.deposits[0].accrued}`,
  );
  check(cashInvariant12(boomState) && cashInvariant12(recState), "인덱스 펀드 평가손익은 미실현 — 현금 불변식 유지 (현금 변동 없음)");

  // 14-8. 해지 — MMF(이자 포함) · 채권 조기 해지(원금만) · 인덱스(평가액)
  const wMmf = withdrawDeposit(invD2, "dep-1");
  check(
    wMmf.ok && wMmf.state.accounting.deposits.length === 2 &&
      wMmf.state.company.cash === invD2.company.cash + 1_000_000 + mmfAcc &&
      wMmf.state.accounting.totalWithdrawn === 1_000_000 + mmfAcc && wMmf.state.accounting.totalInvestmentIncome === mmfAcc &&
      !wMmf.state.accounting.deposits.some((d) => d.id === "dep-1") && cashInvariant12(wMmf.state) &&
      wMmf.state.eventLog[0].message.includes("투자 상품 해지") && wMmf.state.eventLog[0].amount === 1_000_000 + mmfAcc,
    "MMF 해지: 원금 ₩1,000,000 + 이자 ₩88 = ₩1,000,088 입금 · 누적 해지·실현손익 +₩88 · 상품 제거 · 현금 불변식",
    `cash=${wMmf.state.company.cash} income=${wMmf.state.accounting.totalInvestmentIncome}`,
  );
  const wBondEarly = withdrawDeposit(invD2, "dep-2");
  check(
    wBondEarly.ok && wBondEarly.state.company.cash === invD2.company.cash + 5_000_000 &&
      wBondEarly.state.accounting.totalWithdrawn === 5_000_000 && wBondEarly.state.accounting.totalInvestmentIncome === 0 &&
      wBondEarly.state.eventLog[0].message.includes("중도 해지") && cashInvariant12(wBondEarly.state),
    "채권형 조기 해지(2일차 · 만기 8일차 전): 원금 ₩5,000,000만 반환 · 이자 ₩740 미지급(실현손익 0) · '중도 해지' 로그",
    `cash=${wBondEarly.state.company.cash} income=${wBondEarly.state.accounting.totalInvestmentIncome}`,
  );
  const wIdx = withdrawDeposit(invD2, "dep-3");
  check(
    wIdx.ok && wIdx.state.company.cash === invD2.company.cash + 1_000_000 + idxAcc &&
      wIdx.state.accounting.totalWithdrawn === 1_000_000 + idxAcc && wIdx.state.accounting.totalInvestmentIncome === idxAcc &&
      cashInvariant12(wIdx.state),
    "인덱스 펀드 환매: 평가액 ₩1,000,000 + 평가손익 입금 · 실현손익 = 평가손익 · 현금 불변식",
    `cash=${wIdx.state.company.cash} idxAcc=${idxAcc}`,
  );
  const badWithdraw = withdrawDeposit(invD2, "dep-99");
  check(!badWithdraw.ok && !!badWithdraw.reason, "없는 상품 해지 거부 (dep-99)");
  check(
    JSON.stringify(validateStateObject(clone(wMmf.state))) === JSON.stringify(wMmf.state) &&
      JSON.stringify(validateStateObject(clone(wBondEarly.state))) === JSON.stringify(wBondEarly.state) &&
      JSON.stringify(validateStateObject(clone(wIdx.state))) === JSON.stringify(wIdx.state),
    "해지 후 상태 저장 검증 통과 (누적 투자·해지·실현손익 불변식 포함 · 키 순서 동일)",
  );
  const applyRes = applyAccountingOp(clone(s0), { type: "invest", product: "mmf", amount: 1_000_000 });
  const applyRes2 = applyAccountingOp(applyRes.state, { type: "withdraw", depositId: "dep-1" });
  const applyBad = applyAccountingOp(clone(s0), { type: "withdraw", depositId: "dep-1" });
  check(
    applyRes.ok && applyRes2.ok && applyRes2.state.accounting.deposits.length === 0 && applyRes2.state.company.cash === 50_000_000 &&
      applyRes2.state.accounting.totalInvestmentIncome === 0 && !applyBad.ok,
    "applyAccountingOp 디스패처: invest → withdraw 왕복 후 현금 원복(₩50,000,000) · 없는 상품 해지 거부",
  );

  // 14-9. 채권형 7일 만기 자동 상환
  const bondState = clone(s0);
  bondState.accounting.deposits = [
    { id: "dep-1", product: "bond", principal: 5_000_000, openedDay: 1, openedTick: 0, maturityDay: 8, accrued: 0 },
  ];
  bondState.accounting.totalInvested = 5_000_000;
  bondState.company.cash -= 5_000_000;
  const bondMat = advanceMidnights(clone(bondState), 8);
  const bondInterest = 740 * 7;
  check(
    bondMat.clock.day === 9 && bondMat.accounting.deposits.length === 0 && bondMat.accounting.totalWithdrawn === 5_000_000 + bondInterest &&
      bondMat.accounting.totalInvestmentIncome === bondInterest && bondInterest === 5_180 &&
      bondMat.eventLog.some((e) => e.message.includes("채권형 만기 상환") && e.amount === 5_000_000 + bondInterest) &&
      cashInvariant12(bondMat),
    "채권형 7일 만기: 자정 7회 이자 ₩740×7 = ₩5,180 누적 → 8일차 마감 자동 상환 ₩5,005,180 입금 · 상품 제거 · 실현손익 +₩5,180",
    `withdrawn=${bondMat.accounting.totalWithdrawn} income=${bondMat.accounting.totalInvestmentIncome}`,
  );
  const bondBefore = advanceMidnights(clone(bondState), 7);
  check(
    bondBefore.clock.day === 8 && bondBefore.accounting.deposits.length === 1 && bondBefore.accounting.deposits[0].accrued === 740 * 7 &&
      bondBefore.accounting.totalWithdrawn === 0 && cashInvariant12(bondBefore) &&
      JSON.stringify(validateStateObject(clone(bondBefore))) === JSON.stringify(bondBefore),
    "채권형 만기 전날(8일차): 보유 유지 · 이자 7회 누적 ₩5,180 · 아직 상환 전 · 저장 검증 통과",
    `accrued=${bondBefore.accounting.deposits[0]?.accrued}`,
  );

  // 14-10. 현금 흐름표 · 재무 요약 · AI 보고 연동
  const finInv = getFinanceSummary(invD2);
  check(
    finInv.investing.invested === 7_000_000 && finInv.investing.withdrawn === 0 && finInv.investing.net === 7_000_000 &&
      finInv.netCashFlow === finInv.profit + finInv.financing.net - 7_000_000 && finInv.cashBalanced &&
      finInv.closingCash === invD2.company.cash,
    "현금 흐름표(투자 활동): 가입 ₩7,000,000 · 해지 ₩0 · 순투자 ₩7,000,000 · 순현금흐름 = 영업 + 재무 − 순투자 · 불변식 일치",
  );
  const acctSum = getAccountingSummary(invD2);
  check(
    acctSum.deposits.length === 3 && acctSum.deposits[0].productName === "수시 입출금 MMF" &&
      acctSum.deposits[1].productName === "안정 채권형" && acctSum.deposits[1].maturityLeftDays === 6 &&
      acctSum.deposits[1].maturityDay === 8 && acctSum.deposits[2].maturityLeftDays === null &&
      acctSum.depositPrincipal === 7_000_000 && acctSum.depositValue === 7_000_000 + mmfAcc + bondAcc + idxAcc &&
      acctSum.unrealizedIncome === mmfAcc + bondAcc + idxAcc && acctSum.estimatedDailyInterest === 88 + 740 &&
      acctSum.snapshots.length === 1 && acctSum.valuation.depositValue === acctSum.depositValue && acctSum.maxDeposits === 12 &&
      acctSum.cashBalanced,
    "회계 요약: 보유 3건(상품명·평가액·만기 D-6) · 원금 ₩7,000,000 · 평가액 = 원금 + 이자·평가손익 · 예상 일 이자 ₩828 · 스냅샷 1일",
    `value=${acctSum.depositValue} unreal=${acctSum.unrealizedIncome}`,
  );
  const br12 = buildAiBriefing(invD2);
  const finStat = br12.stats.find((x) => x.label === "재무 · 기업가치")!;
  const sumAI12 = buildAiStateSummary(invD2);
  check(
    !!finStat && br12.stats.length === 10 && finStat.value === `기업가치 ${formatWon(acctSum.valuation.enterpriseValue)}` &&
      (finStat.sub ?? "").includes(`순자산 ${formatWon(acctSum.valuation.equity)}`) &&
      sumAI12.accounting.equity === acctSum.valuation.equity && sumAI12.accounting.enterpriseValue === acctSum.valuation.enterpriseValue &&
      sumAI12.accounting.totalAssets === acctSum.valuation.totalAssets && sumAI12.accounting.totalLiabilities === 0 &&
      sumAI12.accounting.debtRatioPct === acctSum.ratios.debtRatioPct && sumAI12.accounting.netProfitMarginPct === acctSum.ratios.netProfitMarginPct &&
      sumAI12.accounting.totalInvested === 7_000_000 && sumAI12.accounting.totalWithdrawn === 0 &&
      sumAI12.accounting.unrealizedIncome === mmfAcc + bondAcc + idxAcc && sumAI12.accounting.dailyDays.join(",") === "1" &&
      sumAI12.accounting.deposits.length === 3 && sumAI12.accounting.deposits[1].maturityDay === 8 &&
      sumAI12.accounting.latestDailyProfit === acctSum.valuation.latestDailyProfit &&
      JSON.stringify(buildAiStateSummary(clone(invD2))) === JSON.stringify(sumAI12) && JSON.stringify(sumAI12).length < 24_000,
    "AI 보고: '재무 · 기업가치' 스탯 = 기업가치 · 순자산 · 부채비율 · 일별 이익(총 9스탯) / LLM 상태 요약 accounting 1:1 반영 · 결정적 · 24KB 이내",
  );

  // 14-11. v0.11.0 세이브 마이그레이션 · 저장 왕복
  const legacy12 = clone(s0) as Record<string, any>;
  delete legacy12.accounting;
  const mig12 = validateStateObject(legacy12);
  check(JSON.stringify(mig12) === JSON.stringify(s0), "v0.11.0 마이그레이션 결과 = Phase 12 초기 상태와 완전 동일(키 순서 포함)");
  check(
    JSON.stringify(mig12.accounting) ===
      JSON.stringify({ dailySnapshots: [], deposits: [], totalInvested: 0, totalWithdrawn: 0, totalInvestmentIncome: 0, lastCloseRevenue: 0, lastCloseExpenses: 0 }),
    "v0.11.0 마이그레이션 기본값: dailySnapshots [] · deposits [] · totalInvested/Withdrawn/InvestmentIncome 0 · 기준점 0",
  );
  const legacy12b = clone(s0);
  legacy12b.clock.day = 5;
  legacy12b.company.cash = 41_000_000;
  legacy12b.company.totalRevenue = 3_000_000;
  legacy12b.company.totalExpenses = 12_000_000;
  const lgB = clone(legacy12b) as Record<string, any>;
  delete lgB.accounting;
  const mig12b = validateStateObject(lgB);
  check(
    mig12b.clock.day === 5 && mig12b.company.cash === 41_000_000 && mig12b.accounting.lastCloseRevenue === 3_000_000 &&
      mig12b.accounting.lastCloseExpenses === 12_000_000 && mig12b.accounting.deposits.length === 0 && mig12b.accounting.dailySnapshots.length === 0,
    "v0.11.0 마이그레이션: 기존 자금(₩41,000,000)·5일차 보존 · 일 증분 기준점 = 기존 누적 매출/비용 (이전 손익 중복 계상 없음)",
  );
  const mig12Run = advanceMidnights(clone(mig12b), 1);
  const migSnap = mig12Run.accounting.dailySnapshots[0];
  check(
    mig12Run.clock.day === 6 && migSnap.day === 5 && migSnap.revenue === mig12Run.company.totalRevenue - 3_000_000 &&
      migSnap.expenses === mig12Run.company.totalExpenses - 12_000_000 && migSnap.netProfit === migSnap.revenue - migSnap.expenses &&
      mig12Run.company.cash === mig12b.company.cash + (mig12Run.company.totalRevenue - mig12b.company.totalRevenue) - (mig12Run.company.totalExpenses - mig12b.company.totalExpenses) &&
      cashInvariant12(mig12Run) && isStateFinite(mig12Run) && JSON.stringify(validateStateObject(clone(mig12Run))) === JSON.stringify(mig12Run),
    "마이그레이션 상태에서 진행 정상: 첫 스냅샷(5일차)은 이전 누적이 아닌 당일 증분만 기록 · 현금 불변식 · 유한성 · 저장 검증 통과",
    `snap=${JSON.stringify(migSnap)}`,
  );
  const store12 = new MemoryStorageAdapter();
  const mgr12 = new SaveManager(store12, () => 1772000000000);
  mgr12.saveToSlot(1, invD2);
  const loaded12 = mgr12.loadFromSlot(1);
  check(!!loaded12 && JSON.stringify(loaded12) === JSON.stringify(invD2), "저장 → 불러오기 왕복: 일별 스냅샷·보유 투자 상품·누적 투자 상태 JSON 완전 동일");
  const exported12 = mgr12.importJSON(mgr12.exportJSON(bondMat));
  check(JSON.stringify(exported12) === JSON.stringify(bondMat), "JSON 내보내기 → 불러오기: 만기 상환 후 Phase 12 상태 완전 동일");
  const legacyStore12 = new MemoryStorageAdapter();
  legacyStore12.setItem(AUTOSAVE_KEY, JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: lgB }));
  const legacyMgr12 = new SaveManager(legacyStore12, () => 1);
  const legacyLoaded12 = legacyMgr12.loadAutosave();
  check(
    !!legacyLoaded12 && JSON.stringify(legacyLoaded12.accounting) === JSON.stringify(mig12b.accounting) && legacyLoaded12.clock.day === 5,
    "v0.11.0 자동 저장 불러오기(loadAutosave)도 Phase 12 마이그레이션",
  );

  // 14-12. 변조 거부 (스냅샷 · 보유 상품 · 누적 투자 · 기준점)
  const vState = invD2; // 유효한 Phase 12 상태 (day 2 · 스냅샷 1건 · 상품 3건)
  check(JSON.stringify(validateStateObject(clone(vState))) === JSON.stringify(vState), "유효한 Phase 12 상태(스냅샷 1건 · 상품 3건) 저장 검증 통과 (키 순서까지 동일)");
  tamper12((o) => (o.accounting = "빈"), "accounting 문자열");
  tamper12((o) => (o.accounting = null), "accounting null");
  tamper12((o) => (o.accounting = []), "accounting 배열");
  tamper12((o) => delete o.accounting.dailySnapshots, "dailySnapshots 누락");
  tamper12((o) => delete o.accounting.deposits, "deposits 누락");
  tamper12((o) => delete o.accounting.totalInvested, "totalInvested 누락");
  tamper12((o) => (o.accounting.dailySnapshots = {}), "dailySnapshots 객체");
  tamper12((o) => (o.accounting.deposits = {}), "deposits 객체");
  tamper12((o) => (o.accounting.dailySnapshots[0].revenue = -1), "스냅샷 revenue 음수");
  tamper12((o) => (o.accounting.dailySnapshots[0].expenses = -1), "스냅샷 expenses 음수");
  tamper12((o) => (o.accounting.dailySnapshots[0].revenue = "0"), "스냅샷 revenue 문자열");
  tamper12((o) => (o.accounting.dailySnapshots[0].netProfit += 1), "스냅샷 netProfit 불일치 (매출 − 비용)");
  tamper12((o) => (o.accounting.dailySnapshots[0].cash = 1.5), "스냅샷 cash 소수");
  tamper12((o) => (o.accounting.dailySnapshots[0].loanBalance = 80_000_001), "스냅샷 loanBalance 한도 초과");
  tamper12((o) => (o.accounting.dailySnapshots[0].loanBalance = -1), "스냅샷 loanBalance 음수");
  tamper12((o) => (o.accounting.dailySnapshots[0].enterpriseValue = "큼"), "스냅샷 enterpriseValue 문자열");
  tamper12((o) => (o.accounting.dailySnapshots[0].day = 0), "스냅샷 day 0");
  tamper12((o) => (o.accounting.dailySnapshots[0].day = 2), "스냅샷 day ≥ 현재 일차(2)");
  tamper12((o) => (o.accounting.dailySnapshots[0].day = 1.5), "스냅샷 day 소수");
  tamper12((o) => (o.accounting.dailySnapshots = [{ ...o.accounting.dailySnapshots[0], day: 1 }, { ...o.accounting.dailySnapshots[0], day: 1 }]), "스냅샷 일차 중복(연속성)");
  tamper12((o) => o.accounting.dailySnapshots.pop(), "마지막 스냅샷 일차 ≠ 직전 일차", capState);
  tamper12(
    (o) => o.accounting.dailySnapshots.push({ ...o.accounting.dailySnapshots[o.accounting.dailySnapshots.length - 1] }),
    "스냅샷 31건 상한 초과",
    capState,
  );
  tamper12((o) => o.accounting.dailySnapshots.forEach((s: any, i: number) => i > 0 && (s.day = s.day + 1)), "스냅샷 일차 비연속", capState);
  tamper12((o) => o.accounting.deposits.push({ ...o.accounting.deposits[0] }), "보유 상품 4번째에 중복 id", vState);
  tamper12((o) => (o.accounting.deposits = Array.from({ length: 13 }, (_, i) => ({ ...vState.accounting.deposits[0], id: `dep-${i + 1}` }))), "보유 상품 13건 상한 초과", vState);
  tamper12((o) => (o.accounting.deposits[0].id = "deposit-1"), "상품 id 형식 오류");
  tamper12((o) => (o.accounting.deposits[1].id = "dep-1"), "상품 id 중복");
  tamper12((o) => (o.accounting.deposits[0].product = "gold"), "알 수 없는 투자 상품");
  tamper12((o) => (o.accounting.deposits[0].principal = 2_000_000), "원금 ₩2,000,000 (단위 아님)");
  tamper12((o) => (o.accounting.deposits[0].principal = 500_000), "원금 ₩500,000 (하한 미만)");
  tamper12((o) => (o.accounting.deposits[0].openedDay = 0), "openedDay 0");
  tamper12((o) => (o.accounting.deposits[0].openedDay = 3), "openedDay > 현재 일차");
  tamper12((o) => (o.accounting.deposits[0].openedTick = -1), "openedTick 음수");
  tamper12((o) => (o.accounting.deposits[0].openedTick = 0.5), "openedTick 소수");
  tamper12((o) => (o.accounting.deposits[0].maturityDay = 8), "MMF 에 maturityDay 설정");
  tamper12((o) => (o.accounting.deposits[1].maturityDay = 7), "채권형 maturityDay 불일치 (가입일+6)");
  tamper12((o) => (o.accounting.deposits[1].maturityDay = null), "채권형 maturityDay null");
  tamper12((o) => (o.accounting.deposits[0].accrued = -1), "MMF accrued 음수");
  tamper12((o) => (o.accounting.deposits[1].accrued = -1), "채권형 accrued 음수");
  tamper12((o) => (o.accounting.deposits[0].accrued = 3_000_000), "accrued > 원금×2 상한");
  tamper12((o) => (o.accounting.deposits[2].accrued = -1_000_001), "인덱스 accrued < −원금");
  tamper12((o) => (o.accounting.deposits[0].accrued = 88.5), "accrued 소수");
  tamper12((o) => (o.accounting.deposits[0].accrued = "88"), "accrued 문자열");
  tamper12((o) => (o.accounting.totalInvestmentIncome = 1), "실현손익 불일치 (보유 중)", wMmf.state);
  tamper12((o) => (o.accounting.totalWithdrawn = 1_000_087), "해지액 불일치 (실현손익 불변식)", wMmf.state);
  tamper12((o) => (o.accounting.totalInvested = 1_000_000), "totalInvested < 보유 원금 합계");
  tamper12((o) => (o.accounting.totalInvested = "7000000"), "totalInvested 문자열");
  tamper12((o) => (o.accounting.totalWithdrawn = -1), "totalWithdrawn 음수");
  tamper12((o) => (o.accounting.totalWithdrawn = 1_000_000), "totalWithdrawn 변조 (실현손익 불변식)");
  tamper12((o) => (o.accounting.totalInvestmentIncome = 1), "totalInvestmentIncome 불일치");
  tamper12((o) => (o.accounting.totalInvestmentIncome = "0"), "totalInvestmentIncome 문자열");
  tamper12((o) => (o.accounting.lastCloseRevenue = o.company.totalRevenue + 1), "lastCloseRevenue > 누적 매출");
  tamper12((o) => (o.accounting.lastCloseExpenses = o.company.totalExpenses + 1), "lastCloseExpenses > 누적 비용");
  tamper12((o) => (o.accounting.lastCloseRevenue = -1), "lastCloseRevenue 음수");
  tamper12((o) => (o.accounting.lastCloseExpenses = "0"), "lastCloseExpenses 문자열");
  tamper12((o) => delete o.accounting.lastCloseRevenue, "lastCloseRevenue 누락");

  // 14-13. 결정적 동작 (투자 상품 보유·이자 발생 상태 포함 9600틱 완전 동일 · 현금 불변식)
  const detInvA = advanceTicks(inv, FIRST_DAY_TICKS + TICKS_PER_DAY);
  const detInvB = advanceTicks(inv, FIRST_DAY_TICKS + TICKS_PER_DAY);
  check(
    JSON.stringify(detInvA) === JSON.stringify(detInvB) && isStateFinite(detInvA) && cashInvariant12(detInvA) &&
      detInvA.clock.day === 3 && detInvA.accounting.deposits.length === 3 && detInvA.accounting.dailySnapshots.length === 2 &&
      detInvA.accounting.deposits[0].accrued === 88 * 2 && detInvA.accounting.deposits[1].accrued === 740 * 2 &&
      getFinanceSummary(detInvA).cashBalanced,
    "결정적 시뮬레이션: Phase 12 상태(보유 3건 · 일별 스냅샷 2일 · 이자 누적) 포함 9600틱 완전 동일 · 현금 불변식 유지",
  );
}

/* ────────────────────────── 15. Phase 13 — 시장 · 경쟁기업 · 돌발 이벤트 (경쟁사 3곳 · 점유율 100% · 돌발 이벤트 6종 · 위기 대응 · 마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone13 = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  /** Phase 13 현금 불변식 (정부 보조금은 totalRevenue 에 계상되므로 Phase 12 식 그대로 성립) */
  const cashInvariant13 = (s: FactoryEmpireState) =>
    s.company.cash ===
    INITIAL_CASH +
      s.company.totalRevenue -
      s.company.totalExpenses +
      s.finance.totalBorrowed -
      s.finance.totalRepaid -
      (s.accounting.totalInvested - s.accounting.totalWithdrawn);
  const shareUnits = (s: FactoryEmpireState) =>
    Math.round(s.market.playerShare * 10) + s.market.competitors.reduce((n, c) => n + Math.round(c.share * 10), 0);
  /** 자정 1회를 일으키는 헬퍼 (23:59:45로 당긴 뒤 1틱) */
  const midnight = (st: FactoryEmpireState): FactoryEmpireState => {
    const c = clone13(st);
    c.clock.tickOfDay = TICKS_PER_DAY - 1;
    return advanceTicks(c, 1);
  };
  /** 특정 돌발 이벤트가 활성인 합성 상태 (로직 테스트용 — 저장 검증 대상 아님) */
  const withEvent = (base: FactoryEmpireState, id: MarketEventId, dur = 1, response: MarketEventResponse | null = null): FactoryEmpireState => {
    const st = clone13(base);
    st.market.activeEvent = { id, startDay: st.clock.day, endDay: st.clock.day + dur - 1, response, seq: 1 };
    st.market.lastEventDay = st.clock.day + dur - 1;
    return st;
  };
  section("15. Phase 13 — 시장 · 경쟁 · 돌발 이벤트: 경쟁사 3곳 · 점유율 100% · 돌발 이벤트 6종 · 위기 대응 · 마이그레이션");

  // 15-1. 규칙 상수 · 카탈로그
  check(
    MARKET_ENGINE.firstEventDay === 3 && MARKET_ENGINE.firstEventForceDay === 5 && MARKET_ENGINE.minGapDays === 2 && MARKET_ENGINE.spawnChance === 0.45 &&
      MARKET_ENGINE.maxDurationDays === 2 && MARKET_ENGINE.maxHistory === 10 && MARKET_ENGINE.subsidy === 1_500_000 && MARKET_ENGINE.stockpileQty === 100 &&
      MARKET_ENGINE.stockpileDiscount === 0.85 && MARKET_ENGINE.austerityCost === 150_000 && MARKET_ENGINE.austerityMult === 0.8 && MARKET_ENGINE.shareUnits === 1000,
    "시장 엔진 상수: 첫 이벤트 3일차(5일차 강제) · 휴식 2일 · 발생확률 45% · 지속 1~2일 · 이력 10건 · 보조금 ₩1,500,000 · 비축 100개/85% · 긴급 절감 ₩150,000/×0.80",
  );
  check(
    MARKET_EVENTS.length === 6 && MARKET_EVENT_IDS.join(",") === "special_orders,gov_subsidy,tariff_cut,material_shortage,power_peak,rival_dumping" &&
      MARKET_EVENTS.map((e) => e.id).join(",") === MARKET_EVENT_IDS.join(",") &&
      MARKET_EVENTS.filter((e) => e.kind === "positive").length === 3 && MARKET_EVENTS.filter((e) => e.kind === "crisis").length === 3,
    "돌발 이벤트 6종 카탈로그: 긍정 3(특수 수주 붐 · 정부 제조 보조금 · 원자재 수입 관세 인하) · 위기 3(원자재 공급난 · 전력 피크 요금 · 경쟁사 덤핑 공세)",
  );
  check(
    MARKET_EVENT_BY_ID.special_orders.name === "특수 수주 붐" && MARKET_EVENT_BY_ID.special_orders.demandMult === 1.18 &&
      MARKET_EVENT_BY_ID.gov_subsidy.name === "정부 제조 보조금" && MARKET_EVENT_BY_ID.gov_subsidy.subsidy === 1_500_000 &&
      MARKET_EVENT_BY_ID.tariff_cut.name === "원자재 수입 관세 인하" && MARKET_EVENT_BY_ID.tariff_cut.materialMult === 0.85 &&
      MARKET_EVENT_BY_ID.material_shortage.name === "원자재 공급난" && MARKET_EVENT_BY_ID.material_shortage.materialMult === 1.2 &&
      MARKET_EVENT_BY_ID.power_peak.name === "전력 피크 요금" && MARKET_EVENT_BY_ID.power_peak.costMult === 1.25 &&
      MARKET_EVENT_BY_ID.rival_dumping.name === "경쟁사 덤핑 공세" && MARKET_EVENT_BY_ID.rival_dumping.demandMult === 0.88,
    "이벤트별 효과 수치: 특수 수주 붐 수요 ×1.18 · 보조금 ₩1,500,000 · 관세 인하 시세 ×0.85 · 공급난 시세 ×1.20 · 피크 요금 전력·유지비 ×1.25 · 덤핑 공세 수요 ×0.88",
  );
  check(
    MARKET_EVENT_BY_ID.material_shortage.responses.join(",") === "stockpile,austerity,hold" && MARKET_EVENT_BY_ID.power_peak.responses.join(",") === "austerity,hold" &&
      MARKET_EVENT_BY_ID.rival_dumping.responses.join(",") === "austerity,hold" && MARKET_EVENT_BY_ID.tariff_cut.responses.join(",") === "stockpile" &&
      MARKET_EVENT_BY_ID.special_orders.responses.length === 0 && MARKET_EVENT_BY_ID.gov_subsidy.responses.length === 0 &&
      MARKET_RESPONSE_IDS.join(",") === "stockpile,austerity,hold" && MARKET_RESPONSES.stockpile.label === "원자재 비축 할인 구매" &&
      MARKET_RESPONSES.austerity.label === "긴급 절감 모드" && MARKET_RESPONSES.hold.label === "대응 보류",
    "대응 조치 구성: 공급난 3종(비축·긴급 절감·보류) · 피크 요금/덤핑 2종(긴급 절감·보류) · 관세 인하 비축 1종 · 긍정 이벤트(수주 붐·보조금) 없음",
  );
  check(
    COMPETITOR_DEFS.length === 3 && COMPETITOR_DEFS.map((c) => c.id).join(",") === "daesung,seojin,mirae" && COMPETITOR_DEFS.map((c) => c.name).join(",") === "대성정밀,서진테크,미래산업" &&
      COMPETITOR_DEFS.map((c) => c.style).join(",") === "price,premium,tech" && COMPETITOR_DEFS[0].styleLabel.includes("가격 공세") &&
      COMPETITOR_DEFS[1].styleLabel.includes("고품질 프리미엄") && COMPETITOR_DEFS[2].styleLabel.includes("기술 혁신") &&
      COMPETITOR_DEFS[2].growthRate > COMPETITOR_DEFS[0].growthRate && COMPETITOR_DEFS[0].growthRate > COMPETITOR_DEFS[1].growthRate &&
      COMPETITOR_DEFS[0].basePriceIndex < 100 && COMPETITOR_DEFS[1].basePriceIndex > 100 && COMPETITOR_DEFS[1].baseQuality > COMPETITOR_DEFS[0].baseQuality,
    "경쟁기업 3곳: 대성정밀(가격 공세형 · 저가) · 서진테크(고품질 프리미엄형 · 최고 품질) · 미래산업(기술 혁신형 · 최고 성장률)",
  );
  check(
    isMarketEventId("power_peak") && !isMarketEventId("gold_rush") && isMarketResponse("hold") && !isMarketResponse("bailout") &&
      getActiveMarketEventDef(s0) === null && getEventMaterialMult(s0) === 1 && getEventDemandMult(s0) === 1 && getMarketCostMult(s0) === 1,
    "헬퍼: 이벤트 id/대응 검증 · 이벤트 없을 때 모든 배율 1",
  );

  // 15-2. 초기 상태 — 경쟁사 3곳 · 점유율 합계 100% · 랭킹
  check(
    JSON.stringify(Object.keys(s0.market)) === JSON.stringify(["competitors", "playerShare", "activeEvent", "eventHistory", "totalSubsidy", "nextEventSeq", "lastEventDay"]) &&
      s0.market.competitors.length === 3 &&
      JSON.stringify(Object.keys(s0.market.competitors[0])) === JSON.stringify(["id", "name", "style", "share", "priceIndex", "qualityScore", "growthDelta"]) &&
      s0.market.activeEvent === null && s0.market.eventHistory.length === 0 && s0.market.totalSubsidy === 0 && s0.market.nextEventSeq === 1 && s0.market.lastEventDay === 0,
    "초기 시장 상태: 경쟁사 3곳 · activeEvent null · 이력 [] · 보조금 0 · nextEventSeq 1 · lastEventDay 0 (키 순서 고정)",
  );
  check(
    s0.market.playerShare === 26.3 && s0.market.competitors[0].share === 25.6 && s0.market.competitors[1].share === 24.6 && s0.market.competitors[2].share === 23.5 &&
      shareUnits(s0) === 1000 && marketShareUnitsSum(s0) === 1000 && s0.market.competitors.every((c) => c.growthDelta === 0),
    "초기 점유율: 한빛정밀 26.3% · 대성정밀 25.6% · 서진테크 24.6% · 미래산업 23.5% — 합계 100.0% (0.1% 단위 1000) · growthDelta 0",
    `player=${s0.market.playerShare} comps=${s0.market.competitors.map((c) => c.share).join("/")}`,
  );
  check(
    approx(getPlayerMarketScore(s0, getValuation(s0).enterpriseValue), 20 + Math.sqrt(73.857) * 12, 1e-6) &&
      getCompetitorScore(COMPETITOR_DEFS[0], 1) === 120 && getCompetitorScore(COMPETITOR_DEFS[1], 1) === 115 && getCompetitorScore(COMPETITOR_DEFS[2], 1) === 110 &&
      approx(getCompetitorScore(COMPETITOR_DEFS[0], 11), 120 * Math.pow(1.004, 10), 1e-9),
    "점수식: 한빛정밀 = 20 + √(기업가치÷100만)×12 (초기 EV ₩73,857,000 → 123.13) · 경쟁사 1일차 120/115/110 · 하루 복리 성장(대성 ×1.004)",
  );
  const rank0 = getMarketRanking(s0);
  check(
    rank0.length === 4 && rank0[0].id === "hanbit" && rank0[0].name === "한빛정밀" && rank0[0].isPlayer && rank0[0].rank === 1 && rank0[0].share === 26.3 &&
      rank0[1].id === "daesung" && rank0[2].id === "seojin" && rank0[3].id === "mirae" && rank0[3].rank === 4 && getPlayerMarketRank(s0) === 1 &&
      rank0.every((r, i) => i === 0 || rank0[i - 1].share >= r.share),
    "초기 랭킹: 1위 한빛정밀 26.3% → 2위 대성정밀 → 3위 서진테크 → 4위 미래산업 (점유율 내림차순 · 한빛정밀 1위)",
  );
  check(
    s0.market.competitors.every((c) => c.priceIndex >= MARKET_ENGINE.priceIndexMin && c.priceIndex <= MARKET_ENGINE.priceIndexMax && c.qualityScore >= 0 && c.qualityScore <= 100) &&
      s0.market.competitors[0].priceIndex < 100 && s0.market.competitors[1].priceIndex > 100 && s0.market.competitors[1].qualityScore > s0.market.competitors[0].qualityScore,
    "경쟁사 지표: 가격 지수 대성정밀 < 100 < 서진테크 · 품질 점수 서진테크 > 대성정밀 (범위 내)",
  );
  check(isStateFinite(s0) && JSON.stringify(validateStateObject(clone13(s0))) === JSON.stringify(s0), "초기 상태 유한 · 저장 검증 통과 (키 순서 포함)");

  // 15-3. 최대잉여법 점유율 배분 — 합계 항상 정확히 100.0
  const eq3 = distributeShares([{ id: "a", score: 1 }, { id: "b", score: 1 }, { id: "c", score: 1 }]);
  check(
    eq3.a === 33.4 && eq3.b === 33.3 && eq3.c === 33.3 && Math.round((eq3.a + eq3.b + eq3.c) * 10) === 1000,
    "최대잉여법 배분: 동점 3팀(1:1:1) → 앞 순서부터 33.4 / 33.3 / 33.3 — 합계 100.0",
  );
  let distOk = true;
  for (let k = 0; k < 60; k++) {
    const sc = [
      { id: "hanbit", score: 40 + ((k * 37) % 130) },
      { id: "daesung", score: 118 + k * 0.41 },
      { id: "seojin", score: 112 + k * 0.27 },
      { id: "mirae", score: 108 + k * 0.53 },
    ];
    const sh = distributeShares(sc);
    const units = Math.round(sh.hanbit * 10) + Math.round(sh.daesung * 10) + Math.round(sh.seojin * 10) + Math.round(sh.mirae * 10);
    if (units !== 1000) distOk = false;
    for (const v of Object.values(sh)) if (Math.abs(v * 10 - Math.round(v * 10)) > 1e-6) distOk = false;
  }
  check(distOk, "배분 불변식: 임의 점수 60조합 → 항상 합계 100.0 · 모든 값이 0.1% 정확 단위");
  const zeroShare = distributeShares([{ id: "a", score: 0 }, { id: "b", score: 0 }]);
  check(zeroShare.a === 0 && zeroShare.b === 0 && distributeShares([{ id: "x", score: 5 }]).x === 100, "배분 경계값: 전부 0 → 0% · 단일 팀 → 100%");

  // 15-4. 결정적 이벤트 발생 규칙 (일차·시드)
  check(
    !shouldSpawnMarketEvent(1, 0) && !shouldSpawnMarketEvent(2, 0) && shouldSpawnMarketEvent(3, 0) && shouldSpawnMarketEvent(5, 0) &&
      !shouldSpawnMarketEvent(3, 2) && !shouldSpawnMarketEvent(4, 3) && shouldSpawnMarketEvent(5, 3) && !shouldSpawnMarketEvent(6, 5) && shouldSpawnMarketEvent(7, 5),
    "발생 규칙: 1~2일차 없음 · 3일차 발생 · 첫 이벤트는 5일차 강제 · 종료 후 2일 휴식(3→2, 4→3, 6→5 거부 · 5→3, 7→5 허용)",
  );
  check(
    rollMarketEventId(3) === "material_shortage" && rollMarketEventDuration(3) === 1 && rollMarketEventId(3) === rollMarketEventId(3) && logRollOk(),
    "결정적 시드: 3일차 = 원자재 공급난 · 1일 지속 · 같은 일차는 항상 같은 결과 (90일 모두 유효 id · 지속 1~2일)",
  );
  function logRollOk(): boolean {
    const seen = new Set<string>();
    let kindOk = true;
    for (let d = 1; d <= 90; d++) {
      const id = rollMarketEventId(d);
      if (!isMarketEventId(id)) kindOk = false;
      seen.add(id);
      const dur = rollMarketEventDuration(d);
      if (dur !== 1 && dur !== 2) kindOk = false;
    }
    return kindOk && seen.size >= 5;
  }
  check(
    getCompetitorPriceIndex(COMPETITOR_BY_ID.daesung, 3, "rival_dumping") === Math.round((getCompetitorPriceIndex(COMPETITOR_BY_ID.daesung, 3, null) - 8) * 10) / 10 &&
      getCompetitorPriceIndex(COMPETITOR_BY_ID.seojin, 3, "rival_dumping") === getCompetitorPriceIndex(COMPETITOR_BY_ID.seojin, 3, null) &&
      getCompetitorQualityScore(COMPETITOR_BY_ID.seojin, 3) !== getCompetitorQualityScore(COMPETITOR_BY_ID.seojin, 4),
    "경쟁사 지표: 덤핑 공세 중 대성정밀 가격 지수 −8 (서진테크 무변) · 품질 점수는 일차별 결정적 변동",
  );

  // 15-5. 실제 엔진 진행 — 자정 돌발 이벤트 발생 · 점유율 재계산 · 효과 반영
  const d2 = advanceTicks(s0, 3840); // 2일차 00:00
  check(
    d2.clock.day === 2 && d2.market.activeEvent === null && d2.market.eventHistory.length === 0 && shareUnits(d2) === 1000 &&
      d2.market.playerShare !== s0.market.playerShare && d2.market.competitors.some((c) => c.growthDelta !== 0 || c.share !== s0.market.competitors.find((x) => x.id === c.id)!.share),
    "2일차 자정: 돌발 이벤트 없음(첫 이벤트는 3일차) · 시장 점유율 재계산(합계 100.0 · 성장률 반영으로 변동)",
    `d2 player=${d2.market.playerShare}`,
  );
  const d3 = advanceTicks(d2, TICKS_PER_DAY); // 3일차 00:00 — 첫 돌발 이벤트
  check(
    d3.clock.day === 3 && d3.market.activeEvent !== null && d3.market.activeEvent!.id === "material_shortage" && d3.market.activeEvent!.startDay === 3 &&
      d3.market.activeEvent!.endDay === 3 && d3.market.activeEvent!.seq === 1 && d3.market.activeEvent!.response === null &&
      d3.market.nextEventSeq === 2 && d3.market.lastEventDay === 3 && d3.market.eventHistory.length === 1,
    "3일차 자정 첫 돌발 이벤트: 원자재 공급난(위기) 3~3일차 · seq 1 · 대응 전 · nextEventSeq 2 · lastEventDay 3",
    JSON.stringify(d3.market.activeEvent),
  );
  check(
    JSON.stringify(d3.market.eventHistory[0]) ===
      JSON.stringify({ id: "evt-1", eventId: "material_shortage", name: "원자재 공급난", kind: "crisis", startDay: 3, endDay: 3, response: null, effectSummary: "원자재 시세 ×1.20" }),
    "이벤트 이력 1건(evt-1): 원자재 공급난 · 위기 · 3~3일차 · 대응 null · 효과 요약 '원자재 시세 ×1.20' (보조금 없는 이벤트는 amount 없음)",
  );
  check(
    d3.eventLog.some((e) => e.type === "market" && e.message.includes("⚠ 돌발 이벤트 — 원자재 공급난") && e.message.includes("3~3일차")) &&
      d3.eventLog.some((e) => e.message.includes("돌발 이벤트 — 원자재 공급난") && e.message.includes("대응 조치 가능")),
    "이벤트 로그: type 'market' · '⚠ 돌발 이벤트 — 원자재 공급난: 원자재 시세 ×1.20 (3~3일차 · 대응 조치 가능)'",
  );
  check(
    getEffectiveMaterialPrice(d3) === Math.round((d3.economy.materialPrice * 1.2) / 10) * 10 && getEffectiveMaterialPrice(d3) === 5440 && d3.economy.materialPrice === 4530 &&
      getEffectiveDemandMultiplier(d3) === d3.economy.demandMultiplier && getMarketCostMult(d3) === 1 && getEventMaterialMult(d3) === 1.2 && getEventDemandMult(d3) === 1,
    "원자재 공급난 효과: 기본 시세 ₩4,530 → 유효 시세 ₩5,440 (×1.20 · 10원 단위) · 수요·비용 배율 무변",
    `eff=${getEffectiveMaterialPrice(d3)} base=${d3.economy.materialPrice}`,
  );
  check(shareUnits(d3) === 1000 && getPlayerMarketRank(d3) >= 1 && getPlayerMarketRank(d3) <= 4 && d3.market.competitors.every((c) => c.growthDelta >= -100 && c.growthDelta <= 100), "3일차 점유율 합계 100.0 · 순위 1~4위 · growthDelta 범위 내");
  check(
    JSON.stringify(validateStateObject(clone13(d3))) === JSON.stringify(d3) && isStateFinite(d3) && cashInvariant13(d3),
    "3일차(활성 이벤트 포함) 상태 저장 검증 통과 · 유한 · 현금 불변식",
  );

  // 15-6. 이벤트별 실제 효과 — 수요 · 시세 · 비용
  const evSpecial = withEvent(s0, "special_orders");
  check(
    getEffectiveDemandMultiplier(evSpecial) === Math.round(s0.economy.demandMultiplier * 1.18 * 1000) / 1000 && getEventDemandMult(evSpecial) === 1.18 &&
      getEffectiveUnitPrice(evSpecial).unitPrice === Math.round(15_000 * s0.economy.demandMultiplier * 1.18 * 1.0 * 1.0) &&
      getEffectiveUnitPrice(evSpecial).unitPrice > getEffectiveUnitPrice(s0).unitPrice &&
      getProductMargin(evSpecial).margin > getProductMargin(s0).margin,
    "특수 수주 붐: 유효 수요 ×1.18 · 개당 출하 단가 ↑ (15,000×수요×1.18) · 개당 마진 ↑",
  );
  const evDump = withEvent(s0, "rival_dumping");
  check(
    getEffectiveDemandMultiplier(evDump) === Math.round(s0.economy.demandMultiplier * 0.88 * 1000) / 1000 && getEffectiveUnitPrice(evDump).unitPrice === Math.round(15_000 * s0.economy.demandMultiplier * 0.88) &&
      getEffectiveUnitPrice(evDump).unitPrice < getEffectiveUnitPrice(s0).unitPrice && getEffectiveMaterialPrice(evDump) === s0.economy.materialPrice,
    "경쟁사 덤핑 공세: 유효 수요 ×0.88 · 출하 단가 ↓ · 원자재 시세 무변",
  );
  const evTariff = withEvent(s0, "tariff_cut");
  check(
    getEffectiveMaterialPrice(evTariff) === Math.round((s0.economy.materialPrice * 0.85) / 10) * 10 && getEffectiveMaterialPrice(evTariff) === 3830 &&
      getProductMargin(evTariff).materialCost === 3830 && getProductMargin(evTariff).margin > getProductMargin(s0).margin &&
      getEffectiveDemandMultiplier(evTariff) === s0.economy.demandMultiplier,
    "원자재 수입 관세 인하: 기본 ₩4,500 → 유효 ₩3,830 (×0.85 · 10원 단위) · 개당 원자재비 ₩3,830 · 마진 ↑",
    `eff=${getEffectiveMaterialPrice(evTariff)}`,
  );
  const evShort = withEvent(s0, "material_shortage");
  check(
    getEffectiveMaterialPrice(evShort) === 5400 && getProductMargin(evShort).materialCost === 5400 && getProductMargin(evShort).margin < getProductMargin(s0).margin,
    "원자재 공급난: 기본 ₩4,500 → 유효 ₩5,400 (×1.20) · 개당 원자재비 ₩5,400 · 마진 ↓",
    `eff=${getEffectiveMaterialPrice(evShort)}`,
  );
  const autoBase: FactoryEmpireState = { ...clone13(s0), inventory: { ...s0.inventory, rawMaterial: 10, autoOrder: true } };
  // 이벤트(공급난 · 관세 인하)가 활성인 합성 상태에서 1틱 진행 → 자동 발주 100개가 오늘 유효 시세로 결제된다
  const autoShort2 = clone13(autoBase);
  autoShort2.market.activeEvent = { id: "material_shortage", startDay: 1, endDay: 5, response: null, seq: 1 };
  const autoShortRun = advanceTicks(autoShort2, 1);
  const autoTariff2 = clone13(autoBase);
  autoTariff2.market.activeEvent = { id: "tariff_cut", startDay: 1, endDay: 5, response: null, seq: 1 };
  const autoTariffRun = advanceTicks(autoTariff2, 1);
  check(
    autoShortRun.inventory.rawMaterial === 110 && autoShortRun.company.expenseBreakdown.material === 100 * 5400 &&
      autoTariffRun.inventory.rawMaterial === 110 && autoTariffRun.company.expenseBreakdown.material === 100 * 3830 && autoTariff2.economy.materialPrice === 4500,
    "자동 발주 실제 결제: 공급난 100×₩5,400=₩540,000 · 관세 인하 100×₩3,830=₩383,000 (기본 시세 필드 ₩4,500 은 그대로)",
    `short=${autoShortRun.company.expenseBreakdown.material} tariff=${autoTariffRun.company.expenseBreakdown.material}`,
  );
  const buyShort = buyRawMaterial(withEvent(clone13(s0), "material_shortage"), 50);
  const buyTariff = buyRawMaterial(withEvent(clone13(s0), "tariff_cut"), 50);
  check(
    buyShort.ok && buyShort.state.company.expenseBreakdown.material === 50 * 5400 && buyTariff.ok && buyTariff.state.company.expenseBreakdown.material === 50 * 3830 &&
      buyShort.message!.includes("5,400") && buyTariff.message!.includes("3,830"),
    "수동 발주도 이벤트 시세 반영: 공급난 50×₩5,400=₩270,000 · 관세 인하 50×₩3,830=₩191,500",
  );
  // 전력 피크 요금 — 관리·전기료 + 전력비 ×1.25 (1시간 = 240틱 진행)
  const hourBase = advanceTicks(clone13(s0), 240);
  const hourPeak = advanceTicks(withEvent(clone13(s0), "power_peak"), 240);
  check(
    getMarketCostMult(withEvent(clone13(s0), "power_peak")) === 1.25 && hourBase.company.expenseBreakdown.utilities === 4000 && hourPeak.company.expenseBreakdown.utilities === 5000 &&
      hourBase.production.powerKwh > 0 && hourPeak.production.powerKwh === hourBase.production.powerKwh &&
      hourPeak.company.expenseBreakdown.power === Math.round(hourBase.production.powerKwh * MACHINE_ECONOMY.electricityWonPerKwh * 1.25) &&
      hourBase.company.expenseBreakdown.power === Math.round(hourBase.production.powerKwh * MACHINE_ECONOMY.electricityWonPerKwh),
    "전력 피크 요금: 관리·전기료 ₩4,000 → ₩5,000 (×1.25) · 같은 소비량의 전력비도 ×1.25 · 소비량 자체는 동일",
    `peakUtil=${hourPeak.company.expenseBreakdown.utilities} baseUtil=${hourBase.company.expenseBreakdown.utilities} peakPower=${hourPeak.company.expenseBreakdown.power} basePower=${hourBase.company.expenseBreakdown.power}`,
  );
  const maintBase = advanceTicks({ ...clone13(s0), clock: { ...s0.clock, tickOfDay: 5759 } }, 1);
  const peakMidState = withEvent(clone13(s0), "power_peak", 2);
  const maintPeak = advanceTicks({ ...peakMidState, clock: { ...peakMidState.clock, tickOfDay: 5759 } }, 1);
  const peakState = withEvent(clone13(s0), "power_peak");
  check(
    maintBase.company.expenseBreakdown.maintenance === 54_000 && maintPeak.company.expenseBreakdown.maintenance === 67_500 &&
      getDailyMaintenanceCost(peakState) === 67_500 && getDailyMaintenanceCost(s0) === 54_000 && getPowerCostPerHour(peakState) === Math.round(getPowerCostPerHour(s0) * 1.25),
    "전력 피크 요금 자정 유지보수비: ₩54,000 → ₩67,500 (×1.25) · 지표 셀렉터(일 유지보수·시간당 전력비)도 동일 반영",
  );
  // 기업가치·대차대조표에도 이벤트 시세 반영
  check(
    getValuation(evShort).rawValue === s0.inventory.rawMaterial * 5400 && getValuation(s0).rawValue === s0.inventory.rawMaterial * 4500 &&
      getValuation(evTariff).rawValue === s0.inventory.rawMaterial * 3830 && getValuation(evShort).enterpriseValue !== getValuation(s0).enterpriseValue,
    "기업가치·재고 평가: 공급난 원자재 시가 120×₩5,400 · 관세 인하 120×₩3,830 (기본 120×₩4,500) → EV 에도 반영",
  );

  // 15-7. 위기 대응 조치 — 비축 할인 구매 · 긴급 절감 모드 · 대응 보류
  const shortAct = withEvent(clone13(s0), "material_shortage");
  const qShort = getStockpileQuote(shortAct);
  check(
    qShort.qty === 100 && qShort.effectiveUnitPrice === 5400 && qShort.unitPrice === 4590 && qShort.cost === 459_000,
    "비축 견적(공급난): 100개 × 유효 시세 ₩5,400의 85% = ₩4,590 → 총 ₩459,000 (10원 단위 반올림)",
    JSON.stringify(qShort),
  );
  const respStock = respondMarketEvent(shortAct, "stockpile");
  check(
    respStock.ok && respStock.state.market.activeEvent!.response === "stockpile" && respStock.state.market.eventHistory.length === 0 &&
      respStock.state.inventory.rawMaterial === s0.inventory.rawMaterial + 100 &&
      respStock.state.company.expenseBreakdown.material === s0.company.expenseBreakdown.material + 459_000 &&
      respStock.state.company.totalExpenses === s0.company.totalExpenses + 459_000 && respStock.state.company.cash === s0.company.cash - 459_000 &&
      cashInvariant13(respStock.state) && respStock.cost === 459_000 && respStock.state.eventLog[0].type === "market" && respStock.state.eventLog[0].amount === -459_000 &&
      respStock.state.eventLog[0].message.includes("위기 대응 — 원자재 비축 할인 구매") && respStock.state.eventLog[0].message.includes("₩459,000"),
    "대응① 원자재 비축 할인 구매: 재고 120→220개 · 원자재비/총비용 +₩459,000 · 현금 −₩459,000 · response 'stockpile' · 로그 −₩459,000 · 현금 불변식",
    `cash=${respStock.state.company.cash} raw=${respStock.state.inventory.rawMaterial}`,
  );
  const againStock = respondMarketEvent(respStock.state, "austerity");
  check(!againStock.ok && (againStock.reason ?? "").includes("이미 대응을 완료") && againStock.state === respStock.state, "대응은 이벤트당 1회 — 두 번째 대응 거부(사유: 이미 대응 완료) · 상태 불변");
  const stockOnPeak = respondMarketEvent(withEvent(clone13(s0), "power_peak"), "stockpile");
  check(!stockOnPeak.ok && (stockOnPeak.reason ?? "").includes("선택할 수 없습니다"), "전력 피크 요금에 비축 구매 선택 거부 (허용되지 않은 대응)");

  const austShort = respondMarketEvent(shortAct, "austerity");
  check(
    austShort.ok && austShort.state.market.activeEvent!.response === "austerity" && austShort.state.company.cash === s0.company.cash - 150_000 &&
      austShort.state.company.expenseBreakdown.maintenance === s0.company.expenseBreakdown.maintenance + 150_000 && austShort.state.company.totalExpenses === s0.company.totalExpenses + 150_000 &&
      getMarketCostMult(austShort.state) === 0.8 && cashInvariant13(austShort.state) && austShort.state.eventLog[0].amount === -150_000 &&
      austShort.state.eventLog[0].message.includes("긴급 절감 모드") && austShort.state.eventLog[0].message.includes("×0.80"),
    "대응② 긴급 절감 모드: 재편성 비용 ₩150,000 차감 · 유지보수 비용 계상 · 전력·관리·유지비 배율 ×0.80 · 현금 불변식",
  );
  const austPeak = respondMarketEvent(withEvent(clone13(s0), "power_peak"), "austerity");
  check(austPeak.ok && getMarketCostMult(austPeak.state) === 1 && Math.round(1.25 * 0.8 * 100) / 100 === 1, "피크 요금 ×1.25 + 긴급 절감 ×0.80 = 실효 배율 ×1.00 (상쇄)");
  const austHour = advanceTicks(austShort.state, 240);
  check(
    austHour.company.expenseBreakdown.utilities === 3200 && getPowerCostPerHour(austShort.state) === Math.round(getCurrentPowerKw(austShort.state) * MACHINE_ECONOMY.electricityWonPerKwh * 0.8),
    "긴급 절감 실효 반영: 관리·전기료 ₩4,000 → ₩3,200 (×0.80) · 시간당 전력비도 ×0.80",
  );

  const holdAct = withEvent(clone13(s0), "rival_dumping", 2);
  const respHold = respondMarketEvent(holdAct, "hold");
  check(
    respHold.ok && respHold.state.market.activeEvent!.response === "hold" && respHold.state.company.cash === holdAct.company.cash &&
      respHold.state.company.totalExpenses === holdAct.company.totalExpenses && getMarketCostMult(respHold.state) === 1 && respHold.cost === undefined &&
      respHold.state.eventLog[0].message.includes("대응 보류") && respHold.state.eventLog[0].amount === undefined && cashInvariant13(respHold.state),
    "대응③ 대응 보류: 비용·상태 변화 없음(response 'hold' · 로그만) · 덤핑 공세 비용 배율 무변(×1) · 현금 불변식",
  );
  const noEvent = respondMarketEvent(clone13(s0), "hold");
  check(!noEvent.ok && (noEvent.reason ?? "").includes("활성 돌발 이벤트가 없습니다"), "활성 이벤트 없을 때 대응 거부");
  const poorStock = clone13(shortAct);
  poorStock.company.cash = 100_000;
  const poorRes = respondMarketEvent(poorStock, "stockpile");
  const poorAust = respondMarketEvent(poorStock, "austerity");
  check(
    !poorRes.ok && (poorRes.reason ?? "").includes("자금이 부족") && !poorAust.ok && (poorAust.reason ?? "").includes("자금이 부족"),
    "자금 부족(₩100,000)이면 비축(₩459,000)·긴급 절감(₩150,000) 모두 거부 · 사유 안내",
  );
  const fullStock = clone13(shortAct);
  fullStock.inventory.rawMaterial = 150;
  fullStock.inventory.cutParts = 60;
  fullStock.inventory.finishedGoods = 60;
  fullStock.productStock = { "hb-100": 0, "hp-200": 0, "he-300": 0 };
  const fullRes = respondMarketEvent(fullStock, "stockpile");
  check(!fullRes.ok && (fullRes.reason ?? "").includes("창고 한도 초과"), "창고 만재(270/300 + 100 > 300)이면 비축 거부 · 사유 안내");
  const dispMarket = applyMarketOp(clone13(shortAct), { type: "respond", response: "stockpile" });
  const dispBad = applyMarketOp(clone13(shortAct), { type: "nope" } as unknown as Parameters<typeof applyMarketOp>[1]);
  check(dispMarket.ok && dispMarket.state.market.activeEvent!.response === "stockpile" && !dispBad.ok && dispBad.state.market.activeEvent!.response === null, "applyMarketOp 디스패처: respond 실행 · 알 수 없는 조작 거부");

  // 대응 후 기록 갱신 — 실제 진행 상태(3일차 이력 있음)에서 확인
  const d3Stock = respondMarketEvent(d3, "stockpile");
  check(
    d3Stock.ok && d3Stock.state.market.activeEvent!.response === "stockpile" && d3Stock.state.market.eventHistory[0].response === "stockpile" &&
      d3Stock.state.inventory.rawMaterial === d3.inventory.rawMaterial + 100 && d3Stock.state.company.cash === d3.company.cash - 462_000 &&
      d3Stock.state.company.expenseBreakdown.material === d3.company.expenseBreakdown.material + 462_000 && cashInvariant13(d3Stock.state),
    "3일차 실제 상태 비축: 유효 시세 ₩5,440×85%=₩4,620×100=₩462,000 · 이력 evt-1.response='stockpile' · 재고 73→173 · 현금 불변식",
    `cash=${d3Stock.state.company.cash} raw=${d3Stock.state.inventory.rawMaterial}`,
  );
  check(
    JSON.stringify(validateStateObject(clone13(d3Stock.state))) === JSON.stringify(d3Stock.state) && isStateFinite(d3Stock.state),
    "대응 후 상태(활성 이벤트 response · 이력 갱신) 저장 검증 통과 · 유한",
  );
  const d3ViewBefore = getMarketEventView(d3);
  const d3ViewAfter = getMarketEventView(d3Stock.state);
  const viewPeak = getMarketEventView(withEvent(clone13(s0), "power_peak"))!;
  const viewSpecial = getMarketEventView(withEvent(clone13(s0), "special_orders"))!;
  check(
    !!d3ViewBefore && d3ViewBefore.id === "material_shortage" && d3ViewBefore.kind === "crisis" && d3ViewBefore.kindLabel === "위기" && d3ViewBefore.daysLeft === 1 &&
      d3ViewBefore.options.length === 3 && d3ViewBefore.options[0].type === "stockpile" && d3ViewBefore.options[0].cost === 462_000 && !d3ViewBefore.options[0].disabled &&
      d3ViewBefore.options[1].type === "austerity" && d3ViewBefore.options[1].cost === 150_000 && d3ViewBefore.options[2].type === "hold" && d3ViewBefore.options[2].cost === 0 &&
      !!d3ViewAfter && d3ViewAfter.options.length === 0 && d3ViewAfter.response === "stockpile" && d3ViewAfter.responseLabel === "원자재 비축 할인 구매" &&
      getMarketEventView(s0) === null && viewPeak.options.length === 2 && viewSpecial.options.length === 0,
    "이벤트 UI 뷰: 공급난 위기·D-1·대응 3종(비축 ₩462,000 · 절감 ₩150,000 · 보류 ₩0) → 대응 후 옵션 0·완료 라벨 / 피크 요금 2종 / 긍정 이벤트 0종 / 없음 null",
  );
  const viewDisabled = getMarketEventView(poorStock);
  check(
    !!viewDisabled && viewDisabled.options[0].disabled && (viewDisabled.options[0].reason ?? "").includes("자금 부족") && viewDisabled.options[1].disabled &&
      !viewDisabled.options[2].disabled,
    "이벤트 UI 뷰: 자금 부족 시 비축·절감 버튼 비활성 + 사유 표기 · 보류는 항상 활성",
  );
  const crisisInfo = getActiveCrisisEvent(d3);
  check(
    !!crisisInfo && crisisInfo.id === "material_shortage" && crisisInfo.name === "원자재 공급난" && !crisisInfo.responded && crisisInfo.endDay === 3 &&
      getActiveCrisisEvent(d3Stock.state)!.responded === true && getActiveCrisisEvent(s0) === null && getActiveCrisisEvent(evSpecial) === null,
    "HUD 경고 칩용 헬퍼: 활성 위기 이벤트만 반환(긍정 이벤트·없음 → null) · 대응 전후 responded 구분",
  );

  // 15-8. 정부 제조 보조금 — 즉시 입금 · totalRevenue 계상 · 현금 불변식
  const subState = clone13(s0);
  subState.clock.day = 5;
  subState.clock.tickOfDay = 0;
  spawnMarketEvent(subState, 5, "gov_subsidy", 1);
  check(
    subState.market.activeEvent!.id === "gov_subsidy" && subState.market.activeEvent!.startDay === 5 && subState.market.activeEvent!.endDay === 5 &&
      subState.company.cash === s0.company.cash + 1_500_000 && subState.company.totalRevenue === 1_500_000 && subState.market.totalSubsidy === 1_500_000 &&
      subState.company.totalExpenses === 0 && cashInvariant13(subState) && isStateFinite(subState),
    "정부 제조 보조금: 즉시 현금 +₩1,500,000 · totalRevenue(매출) +₩1,500,000 · totalSubsidy ₩1,500,000 · 비용 무변 · 현금 불변식 유지",
  );
  check(
    subState.market.eventHistory[0].id === "evt-1" && subState.market.eventHistory[0].eventId === "gov_subsidy" && subState.market.eventHistory[0].kind === "positive" &&
      subState.market.eventHistory[0].amount === 1_500_000 && subState.market.eventHistory[0].effectSummary.includes("₩1,500,000") &&
      subState.eventLog[0].type === "market" && subState.eventLog[0].amount === 1_500_000 && subState.eventLog[0].message.includes("정부 제조 보조금") &&
      subState.eventLog[0].message.includes("매출로 계상") && getEffectiveMaterialPrice(subState) === subState.economy.materialPrice && getEffectiveDemandMultiplier(subState) === subState.economy.demandMultiplier,
    "보조금 이력·로그: evt-1 positive · amount ₩1,500,000 · type 'market' 로그 +₩1,500,000 · 시세·수요 배율은 무변",
  );
  check(getFinanceSummary(subState).cashBalanced && getAccountingSummary(subState).cashBalanced && getFinanceSummary(subState).profit === 1_500_000, "보조금 입금 후 재무 요약: 현금 불변식 일치 · 순이익 +₩1,500,000 (영업외수익 계상)");
  check(getMarketEventView(subState)!.options.length === 0 && getMarketEventView(subState)!.kind === "positive" && getMarketEventView(subState)!.effectText.includes("₩1,500,000"), "보조금 뷰: 긍정 이벤트 · 대응 옵션 없음 · 효과 문구에 ₩1,500,000");

  // 15-9. 만료 · 연속 일정 · 이력 상한 · 장기 결정성
  const d4 = midnight(d3);
  check(
    d4.clock.day === 4 && d4.market.activeEvent === null && d4.market.eventHistory.length === 1 && d4.market.lastEventDay === 3 &&
      d4.eventLog.some((e) => e.type === "market" && e.message.includes("돌발 이벤트 종료 — 원자재 공급난") && e.message.includes("3~3일차")) && shareUnits(d4) === 1000,
    "4일차 자정: 공급난 만료(activeEvent null) · '돌발 이벤트 종료' 로그 · 이력 1건 유지 · 휴식(2일 미만)이라 새 이벤트 없음",
  );
  const d5 = midnight(d4);
  check(
    d5.clock.day === 5 && d5.market.activeEvent !== null && d5.market.activeEvent!.id === "tariff_cut" && d5.market.activeEvent!.startDay === 5 && d5.market.activeEvent!.endDay === 5 &&
      d5.market.activeEvent!.seq === 2 && d5.market.eventHistory.length === 2 && d5.market.eventHistory[0].id === "evt-2" && d5.market.eventHistory[1].id === "evt-1" &&
      d5.market.nextEventSeq === 3 && d5.market.lastEventDay === 5 && getEffectiveMaterialPrice(d5) === Math.round((d5.economy.materialPrice * 0.85) / 10) * 10,
    "5일차 자정 두 번째 이벤트: 원자재 수입 관세 인하(긍정) 5~5일차 · seq 2 · 이력 [evt-2, evt-1] · 유효 시세 ×0.85",
    JSON.stringify(d5.market.activeEvent),
  );
  const d6 = midnight(d5);
  const d7 = midnight(d6);
  const d8 = midnight(d7);
  check(
    d6.market.activeEvent === null && d7.market.activeEvent !== null && d7.market.activeEvent!.id === "rival_dumping" && d7.market.activeEvent!.endDay === 8 &&
      d8.market.activeEvent !== null && d8.market.activeEvent!.id === "rival_dumping" && d8.market.activeEvent!.seq === 3 && d8.market.nextEventSeq === 4 &&
      getEffectiveDemandMultiplier(d8) === Math.round(d8.economy.demandMultiplier * 0.88 * 1000) / 1000,
    "7~8일차 이틀 이벤트: 경쟁사 덤핑 공세 [7~8] · 둘째 날에도 유지(seq 3) · 유효 수요 ×0.88",
  );
  const d9 = midnight(d8);
  check(d9.clock.day === 9 && d9.market.activeEvent === null && d9.market.eventHistory.length === 3 && d9.market.lastEventDay === 8, "9일차 자정: 이틀 이벤트 만료(activeEvent null) · 이력 3건 · lastEventDay 8");

  let run = clone13(s0);
  let allSumsOk = true;
  let allValidShape = true;
  for (let k = 0; k < 100; k++) {
    run = midnight(run);
    if (shareUnits(run) !== 1000) allSumsOk = false;
    const ae = run.market.activeEvent;
    if (ae) {
      if (ae.startDay > run.clock.day || ae.endDay < run.clock.day || ae.endDay - ae.startDay > 1) allValidShape = false;
      if (run.market.eventHistory[0].id !== `evt-${ae.seq}`) allValidShape = false;
    }
    if (run.market.eventHistory.length > MARKET_ENGINE.maxHistory) allValidShape = false;
    if (run.market.lastEventDay !== (run.market.eventHistory[0]?.endDay ?? 0)) allValidShape = false;
    if (!cashInvariant13(run)) allValidShape = false;
  }
  check(
    run.clock.day === 101 && allSumsOk && allValidShape && run.market.eventHistory.length === MARKET_ENGINE.maxHistory &&
      run.market.eventHistory[0].id === `evt-${run.market.nextEventSeq - 1}` && run.market.eventHistory[9].id === `evt-${run.market.nextEventSeq - 10}` &&
      run.market.nextEventSeq === 27 && run.market.totalSubsidy === 1_500_000 && run.company.totalRevenue >= 1_500_000,
    "100일 연속 자정: 매일 점유율 합계 100.0 · 활성 이벤트 정합(기간·seq·이력 머리) · 이력 최대 10건(evt-17~26) · 누적 보조금 ₩1,500,000(99일차) · 매일 현금 불변식",
    `day=${run.clock.day} hist=${run.market.eventHistory.length} nextSeq=${run.market.nextEventSeq} sub=${run.market.totalSubsidy}`,
  );
  check(
    JSON.stringify(validateStateObject(clone13(run))) === JSON.stringify(run) && isStateFinite(run),
    "100일 경과 상태(이력 10건 상한 · 보조금 포함) 저장 검증 통과 · 유한",
  );
  check(
    run.market.eventHistory[0].eventId === "gov_subsidy" && run.market.eventHistory[0].id === "evt-26" && run.market.eventHistory[0].amount === 1_500_000 &&
      run.market.eventHistory[0].startDay === 99 && run.market.eventHistory[0].endDay === 100 && run.market.eventHistory[0].kind === "positive" &&
      run.market.eventHistory.every((e, i) => i === 0 || e.startDay < run.market.eventHistory[i - 1].startDay) && JSON.stringify(run.market).length < 4000,
    "이력 최신 머리 = 99~100일차 정부 제조 보조금(evt-26 · positive · amount ₩1,500,000) · 발생 일차 내림차순 · 이력 10건 상한 유지",
  );

  // 15-10. v0.12.0 세이브 마이그레이션 · 저장 왕복
  const legacy13 = clone13(s0) as Record<string, any>;
  delete legacy13.market;
  const mig13 = validateStateObject(legacy13);
  check(JSON.stringify(mig13) === JSON.stringify(s0), "v0.12.0 마이그레이션 결과 = Phase 13 초기 상태와 완전 동일 (market 기본값 · 점유율 재계산 · 키 순서 포함)");
  check(
    JSON.stringify(Object.keys(mig13.market)) === JSON.stringify(["competitors", "playerShare", "activeEvent", "eventHistory", "totalSubsidy", "nextEventSeq", "lastEventDay"]) &&
      mig13.market.competitors.length === 3 && mig13.market.playerShare === 26.3 && mig13.market.activeEvent === null && mig13.market.eventHistory.length === 0 &&
      mig13.market.totalSubsidy === 0 && mig13.market.nextEventSeq === 1 && mig13.market.lastEventDay === 0,
    "v0.12.0 마이그레이션 기본값: 경쟁사 3곳 · playerShare 26.3% · activeEvent null · eventHistory [] · totalSubsidy 0 · nextEventSeq 1 · lastEventDay 0",
  );
  const legacy13b = clone13(s0) as Record<string, any>;
  legacy13b.clock.day = 6;
  delete legacy13b.market;
  const mig13b = validateStateObject(legacy13b);
  check(
    mig13b.clock.day === 6 && mig13b.market.playerShare > 0 && shareUnits(mig13b) === 1000 && mig13b.market.competitors.every((c) => c.share > 0 && c.growthDelta === 0) &&
      JSON.stringify(validateStateObject(clone13(mig13b))) === JSON.stringify(mig13b) && mig13b.market.competitors[0].priceIndex === getCompetitorPriceIndex(COMPETITOR_BY_ID.daesung, 6, null),
    "v0.12.0 마이그레이션(6일차 저장): 현재 일차 기준 점유율 재계산(합계 100.0 · growthDelta 0) · 경쟁사 지표도 6일차 시드 반영 · 재검증 통과",
    `player=${mig13b.market.playerShare}`,
  );
  const mig13run = midnight(clone13(mig13b));
  check(
    mig13run.clock.day === 7 && mig13run.market.eventHistory.length === 1 && mig13run.market.activeEvent !== null &&
      mig13run.market.activeEvent!.id === rollMarketEventId(7) && mig13run.market.activeEvent!.startDay === 7 && mig13run.market.activeEvent!.seq === 1 &&
      shareUnits(mig13run) === 1000 && cashInvariant13(mig13run) && JSON.stringify(validateStateObject(clone13(mig13run))) === JSON.stringify(mig13run),
    "마이그레이션 상태에서 진행 정상: 7일차 자정 첫 이벤트가 결정적 시드로 발생(seq 1) · 점유율 재계산 · 상태 검증 통과",
    JSON.stringify(mig13run.market.activeEvent),
  );
  const store13 = new MemoryStorageAdapter();
  const mgr13 = new SaveManager(store13, () => 1772000000000);
  mgr13.saveToSlot(1, d3Stock.state);
  const loaded13 = mgr13.loadFromSlot(1);
  check(!!loaded13 && JSON.stringify(loaded13) === JSON.stringify(d3Stock.state), "저장 → 불러오기 왕복: 활성 이벤트·대응·이력·점유율 상태 JSON 완전 동일");
  const exported13 = mgr13.importJSON(mgr13.exportJSON(run));
  check(JSON.stringify(exported13) === JSON.stringify(run), "JSON 내보내기 → 불러오기: 100일 경과(이력 10건 상한) 상태 완전 동일");
  const legacyStore13 = new MemoryStorageAdapter();
  legacyStore13.setItem(AUTOSAVE_KEY, JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy13b }));
  const legacyMgr13 = new SaveManager(legacyStore13, () => 1);
  const legacyLoaded13 = legacyMgr13.loadAutosave();
  check(!!legacyLoaded13 && JSON.stringify(legacyLoaded13.market) === JSON.stringify(mig13b.market) && legacyLoaded13.clock.day === 6, "v0.12.0 자동 저장 불러오기(loadAutosave)도 Phase 13 마이그레이션");

  // 15-11. 변조 거부 (경쟁사 · 점유율 합계 · 활성 이벤트 · 이력 · 보조금 · lastEventDay)
  const vEvt = d3; // 3일차 · 활성 공급난 · 이력 1건 · seq 1
  const vHist = d5; // 5일차 · 활성 관세 인하 · 이력 2건 · nextEventSeq 3
  const vLong = run; // 101일차 · 이력 10건 · 보조금 ₩1,500,000
  const tamper13 = (mut: (o: Record<string, any>) => void, name: string, base?: FactoryEmpireState) => {
    const obj = clone13(base ?? vEvt) as Record<string, any>;
    mut(obj);
    let threw = false;
    try {
      validateStateObject(obj);
    } catch {
      threw = true;
    }
    check(threw, `Phase 13 변조 거부: ${name}`);
  };
  check(
    JSON.stringify(validateStateObject(clone13(vEvt))) === JSON.stringify(vEvt) && JSON.stringify(validateStateObject(clone13(vHist))) === JSON.stringify(vHist),
    "유효한 Phase 13 상태(3일차 활성 이벤트 · 5일차 이력 2건) 저장 검증 통과 (키 순서까지 동일)",
  );
  tamper13((o) => (o.market = "빈"), "market 문자열");
  tamper13((o) => (o.market = null), "market null");
  tamper13((o) => (o.market = []), "market 배열");
  tamper13((o) => delete o.market.competitors, "competitors 누락");
  tamper13((o) => (o.market.competitors = {}), "competitors 객체");
  tamper13((o) => (o.market.competitors = o.market.competitors.slice(0, 2)), "경쟁사 2곳 (3곳 아님)");
  tamper13((o) => o.market.competitors.push({ ...o.market.competitors[0], id: "extra" }), "경쟁사 4곳");
  tamper13((o) => (o.market.competitors[0].id = "seojin"), "경쟁사 id 순서 오류");
  tamper13((o) => (o.market.competitors[1].name = "가짜테크"), "경쟁사 name 변조");
  tamper13((o) => (o.market.competitors[2].style = "price"), "경쟁사 style 변조");
  tamper13((o) => (o.market.competitors[0].share = -1), "경쟁사 share 음수");
  tamper13((o) => (o.market.competitors[0].share = 100.1), "경쟁사 share 100 초과");
  tamper13((o) => (o.market.competitors[0].share = 25.65), "경쟁사 share 0.1% 단위 아님");
  tamper13((o) => (o.market.competitors[0].share = "25.6"), "경쟁사 share 문자열");
  tamper13((o) => (o.market.competitors[0].priceIndex = 69), "경쟁사 priceIndex 하한 미만");
  tamper13((o) => (o.market.competitors[0].priceIndex = 141), "경쟁사 priceIndex 상한 초과");
  tamper13((o) => (o.market.competitors[0].priceIndex = "88"), "경쟁사 priceIndex 문자열");
  tamper13((o) => (o.market.competitors[0].qualityScore = -1), "경쟁사 qualityScore 음수");
  tamper13((o) => (o.market.competitors[0].qualityScore = 100.5), "경쟁사 qualityScore 100 초과");
  tamper13((o) => (o.market.competitors[0].growthDelta = 101), "경쟁사 growthDelta 범위 초과");
  tamper13((o) => (o.market.competitors[0].growthDelta = 0.05), "경쟁사 growthDelta 0.1% 단위 아님");
  tamper13((o) => (o.market.competitors[0].growthDelta = "0.1"), "경쟁사 growthDelta 문자열");
  tamper13((o) => (o.market.playerShare = 99), "점유율 합계 불일치 (playerShare 99 → 100 초과)");
  tamper13((o) => (o.market.playerShare = -0.1), "playerShare 음수");
  tamper13((o) => (o.market.playerShare = 23.55), "playerShare 0.1% 단위 아님");
  tamper13((o) => (o.market.competitors[0].share = Math.round((o.market.competitors[0].share + 1) * 10) / 10), "경쟁사 share +1% 변조 (합계 101)");
  tamper13((o) => (o.market.playerShare = "23.5"), "playerShare 문자열");
  tamper13((o) => (o.market.activeEvent = "event"), "activeEvent 문자열");
  tamper13((o) => (o.market.activeEvent.id = "gold_rush"), "activeEvent.id 알 수 없음");
  tamper13((o) => (o.market.activeEvent.startDay = 0), "activeEvent.startDay 0");
  tamper13((o) => (o.market.activeEvent.startDay = 4), "activeEvent.startDay > 현재 일차");
  tamper13((o) => (o.market.activeEvent.endDay = 2), "activeEvent.endDay < startDay");
  tamper13((o) => (o.market.activeEvent.endDay = 5), "activeEvent 지속 3일 (최대 2일 초과)");
  tamper13((o) => (o.market.activeEvent.endDay = 2), "activeEvent 이미 만료", vHist);
  tamper13((o) => (o.market.activeEvent.seq = 0), "activeEvent.seq 0");
  tamper13((o) => (o.market.activeEvent.seq = 3), "activeEvent.seq ≥ nextEventSeq", vHist);
  tamper13((o) => (o.market.activeEvent.response = "bailout"), "activeEvent.response 알 수 없음");
  tamper13((o) => (o.market.activeEvent.response = "austerity"), "activeEvent.response — 관세 인하에 없는 대응", vHist);
  tamper13((o) => (o.market.activeEvent.id = "special_orders"), "activeEvent.id 변조 (이력·종료일 불일치)");
  tamper13((o) => (o.market.lastEventDay = 5), "lastEventDay 불일치 (활성 이벤트 종료 일차)");
  tamper13((o) => (o.market.lastEventDay = 0), "lastEventDay 0 (이력 있는데)");
  tamper13((o) => (o.market.lastEventDay = -1), "lastEventDay 음수");
  tamper13((o) => (o.market.lastEventDay = 10), "lastEventDay 현재 일차+1 초과");
  tamper13((o) => (o.market.nextEventSeq = 0), "nextEventSeq 0");
  tamper13((o) => (o.market.nextEventSeq = 3), "nextEventSeq 불일치 (최신 seq+1 아님)");
  tamper13((o) => (o.market.nextEventSeq = 4), "nextEventSeq 불일치 (건너뜀)", vHist);
  tamper13((o) => (o.market.nextEventSeq = 2), "nextEventSeq 이력 없는데 1 아님", s0);
  tamper13((o) => (o.market.eventHistory = {}), "eventHistory 객체");
  tamper13((o) => (o.market.eventHistory = Array.from({ length: 11 }, (_, i) => ({ ...o.market.eventHistory[0], id: `evt-${i + 1}` }))), "eventHistory 11건 상한 초과", vLong);
  tamper13((o) => (o.market.eventHistory[0] = "evt"), "eventHistory 항목 문자열");
  tamper13((o) => (o.market.eventHistory[0].id = "event-1"), "이력 id 형식 오류");
  tamper13((o) => (o.market.eventHistory[0].id = "evt-1"), "이력 id 중복", vHist);
  tamper13((o) => (o.market.eventHistory[0].id = "evt-5"), "이력 최신 시퀀스 = nextEventSeq−1 아님");
  tamper13((o) => (o.market.eventHistory[0].eventId = "gold_rush"), "이력 eventId 알 수 없음");
  tamper13((o) => (o.market.eventHistory[0].name = "가짜 이벤트"), "이력 name 불일치");
  tamper13((o) => (o.market.eventHistory[0].kind = "positive"), "이력 kind 불일치");
  tamper13((o) => (o.market.eventHistory[0].startDay = 0), "이력 startDay 0");
  tamper13((o) => (o.market.eventHistory[0].startDay = 4), "이력 startDay > 현재 일차");
  tamper13((o) => (o.market.eventHistory[0].endDay = 1), "이력 endDay < startDay");
  tamper13((o) => (o.market.eventHistory[0].endDay = 8), "이력 endDay 지속 3일 초과", vHist);
  tamper13((o) => [o.market.eventHistory[0], o.market.eventHistory[1]] = [o.market.eventHistory[1], o.market.eventHistory[0]], "이력 순서 뒤바뀜 (발생 일차 오름차순)", vHist);
  tamper13((o) => (o.market.eventHistory[0].response = "bailout"), "이력 response 알 수 없음");
  tamper13((o) => (o.market.eventHistory[0].response = "austerity"), "이력 response — 관세 인하에 없는 대응", vHist);
  tamper13((o) => (o.market.eventHistory[0].effectSummary = ""), "이력 effectSummary 빈 문자열");
  tamper13((o) => (o.market.eventHistory[0].effectSummary = 123), "이력 effectSummary 숫자");
  tamper13((o) => (o.market.eventHistory[0].amount = 1_500_000), "보조금 없는 이력에 amount");
  tamper13((o) => (o.market.eventHistory[0].amount = 1_500_000), "관세 인하 이력에 amount", vHist);
  tamper13((o) => (o.market.totalSubsidy = -1), "totalSubsidy 음수");
  tamper13((o) => (o.market.totalSubsidy = 1), "totalSubsidy 보조금 배수 아님");
  tamper13((o) => (o.market.totalSubsidy = "0"), "totalSubsidy 문자열");
  tamper13((o) => (o.market.totalSubsidy = 3_000_000), "totalSubsidy 변조 (실제 0)");
  // 보조금 이력이 있는 장기 상태 변조
  const hasSubsidy = vLong.market.eventHistory.some((e) => e.eventId === "gov_subsidy");
  check(hasSubsidy, "100일 경과 상태 이력에 정부 제조 보조금 포함 (보조금 amount 검증용)");
  tamper13(
    (o) => {
      const idx = o.market.eventHistory.findIndex((e: any) => e.eventId === "gov_subsidy");
      o.market.eventHistory[idx].amount = 1_000_000;
    },
    "보조금 이력 amount 불일치 (₩1,000,000)",
    vLong,
  );
  tamper13(
    (o) => {
      const idx = o.market.eventHistory.findIndex((e: any) => e.eventId === "gov_subsidy");
      delete o.market.eventHistory[idx].amount;
    },
    "보조금 이력 amount 누락",
    vLong,
  );
  tamper13((o) => (o.market.totalSubsidy = 0), "보조금 이력 있는데 totalSubsidy 0", vLong);

  // 15-12. AI 보고 · LLM 상태 요약 연동
  const br13 = buildAiBriefing(d3);
  const stat13 = br13.stats.find((x) => x.label === "경기 · 원자재 시세")!;
  check(
    br13.stats.length === 10 && br13.alerts.some((a) => a.tone === "bad" && a.text.includes("돌발 이벤트 — 원자재 공급난") && a.text.includes("원자재 시세 ×1.20") && a.text.includes("3일차까지") && a.text.includes("위기 대응 필요")) &&
      br13.alerts.some((a) => a.text.includes("3일차까지")),
    "AI 보고: 위기 이벤트 경고(bad) '돌발 이벤트 — 원자재 공급난: 원자재 시세 ×1.20 (3일차까지 · 위기 대응 필요)' · 스탯 카드 10개 유지 (Phase 14 기업 그룹 카드 포함)",
  );
  check(
    !!stat13 && stat13.value === `안정 · ${formatWon(5440)}/개` && stat13.value.includes("₩5,440/개") &&
      stat13.sub!.includes(`시장 점유율 ${d3.market.playerShare.toFixed(1)}% (${getPlayerMarketRank(d3)}위/4)`) && stat13.sub!.includes("돌발 원자재 공급난 진행 중"),
    "AI 보고 '경기 · 원자재 시세' 카드: 유효 시세 ₩5,440/개 · 유효 수요 · 시장 점유율 23.5% (4위/4) · 돌발 원자재 공급난 진행 중",
    JSON.stringify(stat13),
  );
  check(
    br13.headline.includes(`시장 점유율 ${d3.market.playerShare.toFixed(1)}% (${getPlayerMarketRank(d3)}위)`) && br13.headline.includes("원자재 시세 ₩5,440/개") &&
      buildAiBriefing(d3Stock.state).alerts.some((a) => a.tone === "warn" && a.text.includes("원자재 공급난") && a.text.includes("대응 완료")),
    "AI 보고 헤드라인: 시장 점유율·순위·유효 시세 포함 · 대응 완료 후에는 경고 톤 warn + '대응 완료'",
  );
  const sum13 = buildAiStateSummary(d3);
  const sum13Stock = buildAiStateSummary(d3Stock.state);
  check(
    sum13.market.playerShare === d3.market.playerShare && sum13.market.playerRank === getPlayerMarketRank(d3) && sum13.market.totalCompetitors === 3 &&
      sum13.market.competitors.length === 3 && sum13.market.competitors[0].name === "대성정밀" && sum13.market.competitors[0].share === d3.market.competitors[0].share &&
      sum13.market.competitors[0].priceIndex === d3.market.competitors[0].priceIndex && sum13.market.competitors[0].qualityScore === d3.market.competitors[0].qualityScore &&
      sum13.market.competitors[0].growthDelta === d3.market.competitors[0].growthDelta &&
      !!sum13.market.activeEvent && sum13.market.activeEvent.id === "material_shortage" && sum13.market.activeEvent.name === "원자재 공급난" &&
      sum13.market.activeEvent.kind === "crisis" && sum13.market.activeEvent.startDay === 3 && sum13.market.activeEvent.endDay === 3 &&
      sum13.market.activeEvent.response === null && sum13.market.totalSubsidy === 0 && sum13.market.eventHistoryCount === 1,
    "LLM 상태 요약 market: 점유율·순위·경쟁사 3곳(지표·변동) · 활성 이벤트(원자재 공급난 · crisis · 3~3 · 대응 null) · 이력 1건",
  );
  check(
    sum13Stock.market.activeEvent!.response === "stockpile" && buildAiStateSummary(s0).market.activeEvent === null && buildAiStateSummary(s0).market.playerShare === 26.3 &&
      buildAiStateSummary(s0).market.playerRank === 1 && JSON.stringify(buildAiStateSummary(d3)) === JSON.stringify(sum13) && JSON.stringify(sum13).length < 24_000,
    "LLM 상태 요약: 대응 후 response 'stockpile' · 이벤트 없음 null · 초기 점유율 26.3% 1위 · 결정적 · 24KB 이내",
  );

  // 15-13. 결정적 동작 (돌발 이벤트 3일 포함 3일 진행 완전 동일)
  const det13A = advanceTicks(clone13(s0), 9600);
  const det13B = advanceTicks(clone13(s0), 9600);
  check(
    JSON.stringify(det13A) === JSON.stringify(det13B) && JSON.stringify(det13A.market) === JSON.stringify(det13B.market) && isStateFinite(det13A) && cashInvariant13(det13A) &&
      det13A.clock.day === 3 && det13A.market.activeEvent !== null && det13A.market.activeEvent.id === "material_shortage" && shareUnits(det13A) === 1000,
    "결정적 시뮬레이션: 돌발 이벤트(3일차 원자재 공급난) 포함 9,600틱 진행 결과 완전 동일 · 현금 불변식",
    `day=${det13A.clock.day} evt=${JSON.stringify(det13A.market.activeEvent)}`,
  );
  const detRespA = applyMarketOp(det13A, { type: "respond", response: "austerity" });
  const detRespB = applyMarketOp(det13B, { type: "respond", response: "austerity" });
  check(
    detRespA.ok && detRespB.ok && JSON.stringify(detRespA.state) === JSON.stringify(detRespB.state) && cashInvariant13(detRespA.state) &&
      JSON.stringify(validateStateObject(clone13(detRespA.state))) === JSON.stringify(detRespA.state),
    "결정적 대응: 긴급 절감 모드 실행 결과 완전 동일 · 현금 불변식 · 저장 검증 통과",
  );
}

/* ────────────────────────── 16. Phase 14 — 다중 공장 · 기업 그룹 · 승급 (기업 등급 5단계 · 제2·3공장 · 자정 지점 수익 · 엔딩 · v0.13.0 마이그레이션) ────────────────────────── */
{
  const s0 = createInitialState();
  const clone14 = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  /** Phase 14 현금 불변식 — 지점 수익·승급 보너스는 totalRevenue 에 계상되므로 Phase 12 식 그대로 성립 */
  const cashInvariant14 = (s: FactoryEmpireState) =>
    s.company.cash ===
    INITIAL_CASH +
      s.company.totalRevenue -
      s.company.totalExpenses +
      s.finance.totalBorrowed -
      s.finance.totalRepaid -
      (s.accounting.totalInvested - s.accounting.totalWithdrawn);
  /** 자정 1회를 일으키는 헬퍼 (23:59:45로 당긴 뒤 1틱) */
  const midnight14 = (st: FactoryEmpireState): FactoryEmpireState => {
    const c = clone14(st);
    c.clock.tickOfDay = TICKS_PER_DAY - 1;
    return advanceTicks(c, 1);
  };
  /** 완료 계약 n건 분배 */
  const withContracts = (st: FactoryEmpireState, n: number): FactoryEmpireState => {
    const c = clone14(st);
    for (const cl of c.clients) cl.completedContracts = 0;
    let left = n;
    for (const cl of c.clients) {
      const add = Math.min(left, n);
      cl.completedContracts = add;
      left -= add;
      if (left <= 0) break;
    }
    return c;
  };
  /** 완료 기술 (선행 기술 사슬 순서대로) */
  const withTechs = (st: FactoryEmpireState, ids: string[]): FactoryEmpireState => {
    const c = clone14(st);
    c.research.unlockedTechs = [...ids];
    c.research.activeResearch = null;
    return c;
  };
  /** 시장 점유율을 고정값으로 (경쟁사 합계 = 100.0 − playerShare · 0.1 단위) */
  const withShare = (st: FactoryEmpireState, playerShare: number, comp: [number, number, number]): FactoryEmpireState => {
    const c = clone14(st);
    c.market.playerShare = playerShare;
    c.market.competitors.forEach((x, i) => {
      x.share = comp[i];
      x.growthDelta = 0;
    });
    return c;
  };
  /** 현금·매출을 같은 금액만큼 늘려 현금 불변식을 유지한 '부유한' 상태 (실제 EV 상승) */
  const richTo = (st: FactoryEmpireState, delta: number): FactoryEmpireState => {
    const c = clone14(st);
    c.company.cash += delta;
    c.company.totalRevenue += delta;
    return c;
  };
  const plant = (id: PlantId, level: PlantLevel, active = true, establishedDay = 1): PlantState => ({
    id,
    name: PLANT_BY_ID[id].name,
    active,
    level,
    establishedDay,
  });
  const shareUnits14 = (s: FactoryEmpireState) =>
    Math.round(s.market.playerShare * 10) + s.market.competitors.reduce((n, c) => n + Math.round(c.share * 10), 0);
  section("16. Phase 14 — 다중 공장 · 기업 그룹 · 승급: 기업 등급 5단계 · 제2·3공장 · 자정 지점 수익 · 엔딩 · v0.13.0 마이그레이션");

  // 16-1. 규칙 상수 · 카탈로그
  check(
    GROUP_TIERS.length === 5 && GROUP_TIERS.map((t) => t.tier).join(",") === "1,2,3,4,5" &&
      GROUP_TIERS.map((t) => t.name).join(",") === "스타트업 공방,중소 정밀 제조사,강소 제조 기업,중견 산업 그룹,글로벌 제조 제국" &&
      GROUP_TIERS[0].evRequired === 0 && GROUP_TIERS[1].evRequired === 80_000_000 && GROUP_TIERS[2].evRequired === 150_000_000 && GROUP_TIERS[2].shareRequired === 28 &&
      GROUP_TIERS[3].evRequired === 300_000_000 && GROUP_TIERS[3].plantsRequired === 2 && GROUP_TIERS[4].evRequired === 600_000_000 && GROUP_TIERS[4].plantsRequired === 3 &&
      GROUP_TIERS[4].shareRequired === 38 && GROUP_TIERS.map((t) => t.bonus).join(",") === "0,2000000,5000000,12000000,30000000" &&
      GROUP_ENGINE.maxTier === 5 && GROUP_ENGINE.endingTier === 5 && GROUP_ENGINE.maxPlants === 3 && getGroupTierName(5) === "글로벌 제조 제국",
    "기업 등급 5단계 카탈로그: 스타트업 공방 → 중소 정밀 제조사(EV 8,000만) → 강소 제조 기업(EV 1억 5,000만·점유율 28%) → 중견 산업 그룹(EV 3억·제2공장) → 글로벌 제조 제국(EV 6억·제3공장·점유율 38%·엔딩) · 보너스 0/200/500/1,200/3,000만",
  );
  check(
    PLANT_DEFS.length === 2 && PLANT_IDS.join(",") === "plant-2,plant-3" && PLANT_LEVELS.join(",") === "1,2,3" &&
      PLANT_DEFS[0].id === "plant-2" && PLANT_DEFS[0].name === "안산 자동화 제2공장" && PLANT_DEFS[0].establishCost === 35_000_000 && PLANT_DEFS[0].baseDailyRevenue === 2_400_000 &&
      PLANT_DEFS[0].upgradeCosts.join(",") === "12000000,22000000" && PLANT_DEFS[0].requiresPlant === null &&
      PLANT_DEFS[1].id === "plant-3" && PLANT_DEFS[1].name === "평택 스마트 제3공장" && PLANT_DEFS[1].establishCost === 80_000_000 && PLANT_DEFS[1].baseDailyRevenue === 6_000_000 &&
      PLANT_DEFS[1].upgradeCosts.join(",") === "28000000,50000000" && PLANT_DEFS[1].requiresPlant === "plant-2",
    "지점 공장 카탈로그: 제2공장 안산 자동화(설립 ₩35,000,000 · 일 ₩2,400,000 · 업그레이드 ₩1,200만/₩2,200만) · 제3공장 평택 스마트(설립 ₩80,000,000 · 일 ₩6,000,000 · 업그레이드 ₩2,800만/₩5,000만 · 제2공장 후 해금)",
  );
  check(
    getPlantLevelMult(PLANT_DEFS[0], 1) === 1 && getPlantLevelMult(PLANT_DEFS[0], 2) === 1.4 && getPlantLevelMult(PLANT_DEFS[0], 3) === 1.9 &&
      getPlantDailyRevenue(PLANT_DEFS[0], 1) === 2_400_000 && getPlantDailyRevenue(PLANT_DEFS[0], 2) === 3_360_000 && getPlantDailyRevenue(PLANT_DEFS[0], 3) === 4_560_000 &&
      getPlantDailyRevenue(PLANT_DEFS[1], 1) === 6_000_000 && getPlantDailyRevenue(PLANT_DEFS[1], 2) === 8_400_000 && getPlantDailyRevenue(PLANT_DEFS[1], 3) === 11_400_000,
    "지점 공장 일일 순매출: 제2공장 Lv1 ₩2,400,000 → Lv2 ₩3,360,000 (×1.4) → Lv3 ₩4,560,000 (×1.9) · 제3공장 ₩6,000,000 → ₩8,400,000 → ₩11,400,000",
  );
  check(
    getPlantUpgradeCost(PLANT_DEFS[0], 1) === 12_000_000 && getPlantUpgradeCost(PLANT_DEFS[0], 2) === 22_000_000 && getPlantUpgradeCost(PLANT_DEFS[0], 3) === null &&
      getPlantUpgradeCost(PLANT_DEFS[1], 1) === 28_000_000 && getPlantUpgradeCost(PLANT_DEFS[1], 2) === 50_000_000 && getPlantUpgradeCost(PLANT_DEFS[1], 3) === null &&
      getPlantBookValue(PLANT_DEFS[0], 1) === 35_000_000 && getPlantBookValue(PLANT_DEFS[0], 2) === 47_000_000 && getPlantBookValue(PLANT_DEFS[0], 3) === 69_000_000 &&
      getPlantBookValue(PLANT_DEFS[1], 1) === 80_000_000 && getPlantBookValue(PLANT_DEFS[1], 2) === 108_000_000 && getPlantBookValue(PLANT_DEFS[1], 3) === 158_000_000 &&
      getPlantStateBookValue(plant("plant-2", 2)) === 47_000_000 && getPlantStateBookValue(plant("plant-3", 3)) === 158_000_000,
    "공장 업그레이드 비용(Lv3 = null) · 장부가: 제2공장 ₩35M→₩47M→₩69M · 제3공장 ₩80M→₩108M→₩158M",
  );
  check(
    isPlantId("plant-2") && isPlantId("plant-3") && !isPlantId("plant-1") && !isPlantId("plant-4") && !isPlantId("2") &&
      isPlantLevel(1) && isPlantLevel(2) && isPlantLevel(3) && !isPlantLevel(0) && !isPlantLevel(4) && !isPlantLevel(1.5),
    "공장 id·레벨 타입 가드: plant-2 | plant-3 · Lv 1~3만 허용",
  );

  // 16-2. 초기 상태 · 요약
  check(
    JSON.stringify(s0.group) === JSON.stringify({ tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false }) &&
      JSON.stringify(Object.keys(s0.group)) === JSON.stringify(["tier", "plants", "totalPlantRevenue", "endingAchieved"]) &&
      JSON.stringify(Object.keys(s0)) === JSON.stringify([
        "schema", "version", "company", "clock", "machines", "inventory", "production", "facilities", "eventLog", "nextEventId", "settings",
        "built", "expansion", "employees", "applicants", "applicantSeq", "economy", "finance", "productStock", "clients", "contracts", "aiLogs",
        "dismissedProposals", "research", "logistics", "accounting", "market", "group",
      ]) && createInitialGroup().tier === 1 && createInitialGroup().plants.length === 0,
    "초기 기업 그룹 상태: { tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false } · state 키 순서 group 이 market 뒤",
  );
  const gs0 = getGroupSummary(s0);
  check(
    gs0.tier === 1 && gs0.tierName === "스타트업 공방" && gs0.nextTier === 2 && gs0.nextTierName === "중소 정밀 제조사" &&
      gs0.enterpriseValue === 73_857_000 && gs0.marketShare === 26.3 && gs0.completedContracts === 0 && gs0.techCount === 0 &&
      gs0.plantCount === 1 && gs0.activeBranchCount === 0 && gs0.dailyPlantRevenue === 0 && gs0.totalPlantRevenue === 0 && gs0.endingAchieved === false &&
      gs0.requirements.length === 1 && gs0.requirements[0].key === "ev" && gs0.requirements[0].required === 80_000_000 && gs0.requirements[0].met === false &&
      gs0.progressPct === 92 && gs0.tierStepPct === 0 && gs0.nextTierReady === false && gs0.maxPlants === 3 && gs0.capital === 0,
    "초기 그룹 요약: 1단계 스타트업 공방 · 다음 등급 중소 정밀 제조사(EV ₩73,857,000/₩80,000,000 → 92%) · 보유 공장 1곳(제1공장) · 지점 수익 0 · 엔딩 false",
    `progress=${gs0.progressPct} ev=${gs0.enterpriseValue}`,
  );
  check(
    gs0.plants.map((p) => p.key).join(",") === "plant-1,plant-2,plant-3" && gs0.plants[0].isHome && gs0.plants[0].name === "한빛정밀 제1공장" && gs0.plants[0].active &&
      !gs0.plants[1].established && gs0.plants[1].canEstablish && gs0.plants[1].potentialDailyRevenue === 2_400_000 && !gs0.plants[1].locked &&
      !gs0.plants[2].established && !gs0.plants[2].canEstablish && gs0.plants[2].locked && gs0.plants[2].lockedReason === "제2공장 설립 후 해금" &&
      gs0.plants[2].potentialDailyRevenue === 6_000_000,
    "공장 뷰(초기): 제1공장 본사 항상 가동 · 제2공장 설립 가능(₩3,500만) · 제3공장은 '제2공장 설립 후 해금'으로 잠김",
  );
  check(JSON.stringify(validateStateObject(clone14(s0))) === JSON.stringify(s0), "초기 Phase 14 상태 저장 검증 통과 (키 순서 포함)");

  // 16-3. 제2공장 설립 — 자금 차감 · capital · 장부가 · EV 보존
  const upBefore = applyGroupOp(s0, { type: "upgrade", plantId: "plant-2" });
  const togBefore = applyGroupOp(s0, { type: "toggle", plantId: "plant-2" });
  check(
    !upBefore.ok && upBefore.reason!.includes("설립된 공장") && upBefore.state === s0 && !togBefore.ok && togBefore.state === s0,
    "미설립 공장 업그레이드·가동 토글 거부: '설립된 공장을 찾을 수 없습니다' · 상태 불변",
  );
  const est3Early = establishPlant(s0, "plant-3");
  check(!est3Early.ok && est3Early.reason!.includes("제2공장 설립 후 해금") && est3Early.state === s0, "제2공장 설립 전 제3공장 설립 거부: '제2공장 설립 후 해금됩니다'");
  const poor14 = clone14(s0);
  poor14.company.cash = 30_000_000;
  const estPoor = establishPlant(poor14, "plant-2");
  check(!estPoor.ok && estPoor.reason!.includes("자금이 부족합니다") && estPoor.reason!.includes("₩35,000,000") && estPoor.state === poor14, "자금 부족 시 제2공장 설립 거부 사유에 설립비·보유액 표시");
  const est2 = establishPlant(s0, "plant-2");
  const stP2 = est2.state;
  const valBefore14 = getValuation(s0);
  const valAfter14 = getValuation(stP2);
  check(
    est2.ok && est2.cost === 35_000_000 && est2.promotion === null &&
      stP2.company.cash === 15_000_000 && stP2.company.expenseBreakdown.capital === 35_000_000 && stP2.company.totalExpenses === 35_000_000 &&
      stP2.group.tier === 1 && stP2.group.plants.length === 1 && JSON.stringify(stP2.group.plants[0]) === JSON.stringify({ id: "plant-2", name: "안산 자동화 제2공장", active: true, level: 1, establishedDay: 1 }) &&
      stP2.eventLog[0].type === "group" && stP2.eventLog[0].amount === -35_000_000 && stP2.eventLog[0].message.includes("지점 공장 설립 — 안산 자동화 제2공장") &&
      stP2.eventLog[0].message.includes("설립비 ₩35,000,000") && stP2.eventLog[0].message.includes("일일 순매출 ₩2,400,000") &&
      est2.message!.includes("제2공장 설립 완료 — 안산 자동화 제2공장") && cashInvariant14(stP2) && isStateFinite(stP2) &&
      JSON.stringify(validateStateObject(clone14(stP2))) === JSON.stringify(stP2),
    "제2공장 설립: ₩35,000,000 capital 차감(현금 ₩5,000만→₩1,500만) · group.plants[0] Lv1 가동 · group 로그(-₩35,000,000) · 현금 불변식 · 저장 검증",
  );
  check(
    valAfter14.plantValue === 35_000_000 && valBefore14.plantValue === 0 && valAfter14.fixedAssets === valBefore14.fixedAssets + 35_000_000 &&
      valAfter14.totalAssets === valBefore14.totalAssets && valAfter14.equity === valBefore14.equity && valAfter14.enterpriseValue === valBefore14.enterpriseValue &&
      valAfter14.enterpriseValue === 73_857_000,
    "대차대조표·EV 반영: 지점 공장 장부가 ₩35,000,000 → 고정자산만 +₩35,000,000 (자산 합계·순자산·EV ₩73,857,000 그대로 보존)",
  );
  const est2Dup = establishPlant(stP2, "plant-2");
  check(!est2Dup.ok && est2Dup.reason!.includes("이미 설립"), "중복 설립 거부: '제2공장은(는) 이미 설립되었습니다'");
  const gsP2 = getGroupSummary(stP2);
  check(
    gsP2.plantCount === 2 && gsP2.activeBranchCount === 1 && gsP2.dailyPlantRevenue === 2_400_000 && gsP2.plants[1].established && gsP2.plants[1].active &&
      gsP2.plants[1].bookValue === 35_000_000 && gsP2.plants[1].establishedDay === 1 && gsP2.plants[1].nextUpgradeCost === 12_000_000 && gsP2.plants[1].upgradeDisabled === false &&
      gsP2.plants[1].toggleDisabled === false && !gsP2.plants[2].locked && !gsP2.plants[2].canEstablish && gsP2.plants[2].establishReason!.includes("자금 부족"),
    "설립 후 요약: 보유 공장 2곳 · 가동 지점 1곳 · 일일 ₩2,400,000 · 제2공장 Lv1(장부가 ₩35,000,000 · 다음 업그레이드 ₩1,200만) · 제3공장은 해금됐지만 자금 부족(현금 ₩1,500만 < ₩8,000만)",
  );

  // 16-4. 자동화 업그레이드 Lv1→2→3
  const up1 = upgradePlant(stP2, "plant-2");
  const stP2Lv2 = up1.state;
  check(
    up1.ok && up1.cost === 12_000_000 && up1.state.group.plants[0].level === 2 && stP2Lv2.company.cash === 3_000_000 &&
      stP2Lv2.company.expenseBreakdown.capital === 47_000_000 && getValuation(stP2Lv2).plantValue === 47_000_000 && getValuation(stP2Lv2).equity === valBefore14.equity &&
      getActivePlantDailyRevenue(stP2Lv2) === 3_360_000 && up1.message!.includes("자동화 업그레이드 완료 — Lv2") && up1.message!.includes("₩3,360,000") &&
      stP2Lv2.eventLog[0].type === "group" && stP2Lv2.eventLog[0].amount === -12_000_000 && cashInvariant14(stP2Lv2) &&
      JSON.stringify(validateStateObject(clone14(stP2Lv2))) === JSON.stringify(stP2Lv2),
    "제2공장 Lv1→Lv2: ₩12,000,000 capital · 현금 ₩1,500만→₩300만 · 일일 순매출 ₩2,400,000→₩3,360,000 · 장부가 ₩47,000,000 · EV 보존 · 로그·저장 검증",
  );
  const up2Poor = upgradePlant(stP2Lv2, "plant-2");
  check(!up2Poor.ok && up2Poor.reason!.includes("자금이 부족합니다") && up2Poor.reason!.includes("₩22,000,000"), "Lv2→Lv3 자금 부족(보유 ₩300만 < ₩2,200만) 거부");
  const richP2Lv2 = clone14(stP2Lv2);
  richP2Lv2.company.cash += 30_000_000;
  richP2Lv2.company.totalRevenue += 30_000_000;
  const up2 = upgradePlant(richP2Lv2, "plant-2");
  const stP2Lv3 = up2.state;
  const up3 = upgradePlant(stP2Lv3, "plant-2");
  check(
    up2.ok && up2.cost === 22_000_000 && stP2Lv3.group.plants[0].level === 3 && getActivePlantDailyRevenue(stP2Lv3) === 4_560_000 &&
      getValuation(stP2Lv3).plantValue === 69_000_000 && stP2Lv3.company.expenseBreakdown.capital === 69_000_000 && cashInvariant14(stP2Lv3) &&
      !up3.ok && up3.reason!.includes("최고 레벨(Lv 3)") && up3.state === stP2Lv3,
    "제2공장 Lv2→Lv3: ₩22,000,000 capital · 일일 ₩4,560,000 · 장부가 ₩69,000,000 · Lv3 에서 추가 업그레이드 거부('이미 최고 레벨(Lv 3)입니다')",
  );

  // 16-5. 가동/일시중지 토글 · 자정 지점 수익
  const togOff = togglePlant(stP2, "plant-2");
  const stP2Off = togOff.state;
  check(
    togOff.ok && !stP2Off.group.plants[0].active && togOff.message!.includes("가동 일시중지") && getActivePlantDailyRevenue(stP2Off) === 0 &&
      getGroupSummary(stP2Off).activeBranchCount === 0 && getGroupSummary(stP2Off).dailyPlantRevenue === 0 &&
      stP2Off.eventLog[0].type === "group" && stP2Off.eventLog[0].amount === undefined && cashInvariant14(stP2Off) &&
      JSON.stringify(validateStateObject(clone14(stP2Off))) === JSON.stringify(stP2Off),
    "가동 일시중지 토글: active false · 가동 지점 0곳 · 일일 지점 수익 ₩0 · 자금 변동 없음 · 로그 · 저장 검증",
  );
  const midnightOff = midnight14(stP2Off);
  check(
    midnightOff.clock.day === 2 && midnightOff.group.totalPlantRevenue === 0 && !midnightOff.eventLog.some((e) => e.message.includes("지점 공장 일일 순매출")),
    "일시중지 상태 자정: 지점 수익 ₩0 미적립 · '지점 공장 일일 순매출' 로그 없음",
  );
  const togOn = togglePlant(stP2Off, "plant-2");
  const stP2On = togOn.state;
  check(togOn.ok && stP2On.group.plants[0].active && togOn.message!.includes("가동 재개") && getActivePlantDailyRevenue(stP2On) === 2_400_000, "가동 재개 토글: active true · 일일 ₩2,400,000 복귀");
  const midnightOn = midnight14(stP2);
  const snapDay1 = midnightOn.accounting.dailySnapshots[0];
  const plantLog14 = midnightOn.eventLog.find((e) => e.message.includes("지점 공장 일일 순매출"));
  const promoAfterM = midnightOn.group.tier >= 2 ? 2_000_000 : 0;
  check(
    midnightOn.clock.day === 2 && midnightOn.group.totalPlantRevenue === 2_400_000 &&
      !!plantLog14 && plantLog14.type === "group" && plantLog14.amount === 2_400_000 &&
      plantLog14.message === "지점 공장 일일 순매출 — 안산 자동화 제2공장 Lv1 ₩2,400,000 입금 (1일차 마감)" &&
      snapDay1.day === 1 && snapDay1.revenue >= 2_400_000 && snapDay1.cash === midnightOn.company.cash - promoAfterM &&
      midnightOn.company.totalRevenue === snapDay1.revenue + promoAfterM && midnightOn.company.totalRevenue > stP2.company.totalRevenue &&
      cashInvariant14(midnightOn) && isStateFinite(midnightOn) && JSON.stringify(validateStateObject(clone14(midnightOn))) === JSON.stringify(midnightOn),
    "자정 지점 수익 반영: 제2공장 Lv1 ₩2,400,000 입금(현금·totalRevenue·totalPlantRevenue) · 일별 스냅샷 매출에 포함 · 현금 불변식 · 저장 검증",
    `log=${plantLog14?.message} snapRevenue=${snapDay1.revenue}`,
  );
  // 가동 지점 2곳 (제2공장 Lv2 ₩3,360,000 + 제3공장 Lv1 ₩6,000,000) 합산
  const twoPlantsState = clone14(stP2);
  twoPlantsState.group.plants = [plant("plant-2", 2, true, 1), plant("plant-3", 1, true, 1)];
  const midnightTwo = midnight14(twoPlantsState);
  check(
    midnightTwo.group.totalPlantRevenue === 9_360_000 && getActivePlantDailyRevenue(twoPlantsState) === 9_360_000 &&
      midnightTwo.eventLog.some((e) => e.message === "지점 공장 일일 순매출 — 안산 자동화 제2공장 Lv2 ₩3,360,000 입금 (1일차 마감)") &&
      midnightTwo.eventLog.some((e) => e.message === "지점 공장 일일 순매출 — 평택 스마트 제3공장 Lv1 ₩6,000,000 입금 (1일차 마감)") &&
      cashInvariant14(midnightTwo) && getPlantsEstablishedCount(twoPlantsState) === 3,
    "가동 지점 2곳 자정 합산: 제2공장 Lv2 ₩3,360,000 + 제3공장 Lv1 ₩6,000,000 = ₩9,360,000 · 각 공장별 로그 · 현금 불변식",
  );
  const accrueDirect = clone14(twoPlantsState);
  const accrued = accruePlantRevenue(accrueDirect);
  check(accrued === 9_360_000 && accrueDirect.group.totalPlantRevenue === 9_360_000 && accrueDirect.company.cash === twoPlantsState.company.cash + 9_360_000, "accruePlantRevenue 직접 호출: ₩9,360,000 적립 · 현금 +동일액");

  // 16-6. 승급 5단계 — 조건별 게이트
  const gh = (st: FactoryEmpireState, ev: number) => evaluateTierRequirements(st, getGroupTierDef(3), ev);
  const t3Base = withShare(withTechs(withContracts(stP2, 2), ["auto-feeder"]), 28.0, [24.0, 24.0, 24.0]);
  const reqs3 = evaluateTierRequirements(t3Base, getGroupTierDef(3), 150_000_000);
  check(
    reqs3.map((r) => r.key).join(",") === "ev,share,contracts,techs" && reqs3.every((r) => r.met) && reqs3.every((r) => r.ratio === 1) && isTierEligible(t3Base, getGroupTierDef(3), 150_000_000) &&
      !isTierEligible(t3Base, getGroupTierDef(3), 149_999_999) && !isTierEligible(withShare(t3Base, 27.9, [24.05, 24.05, 24]), getGroupTierDef(3), 150_000_000) &&
      !isTierEligible(withContracts(t3Base, 1), getGroupTierDef(3), 150_000_000) && !isTierEligible(withTechs(t3Base, []), getGroupTierDef(3), 150_000_000),
    "3단계 강소 제조 기업 조건 게이트: EV ≥ ₩1억 5,000만 · 점유율 ≥ 28% · 완료 계약 ≥ 2건 · 완료 기술 ≥ 1개 — 하나라도 미달이면 불가",
  );
  const reqs4 = evaluateTierRequirements(stP2, getGroupTierDef(4), 300_000_000);
  const reqs4NoPlant = evaluateTierRequirements(s0, getGroupTierDef(4), 300_000_000);
  check(
    reqs4.map((r) => r.key).join(",") === "ev,contracts,techs,plants" && reqs4.find((r) => r.key === "plants")!.label === "제2공장 설립" &&
      reqs4.find((r) => r.key === "plants")!.met && !reqs4NoPlant.find((r) => r.key === "plants")!.met &&
      !isTierEligible(withContracts(withTechs(s0, ["auto-feeder", "predictive-maint"]), 3), getGroupTierDef(4), 300_000_000) &&
      isTierEligible(withContracts(withTechs(stP2, ["auto-feeder", "predictive-maint"]), 3), getGroupTierDef(4), 300_000_000),
    "4단계 중견 산업 그룹 조건 게이트: EV ≥ ₩3억 · 완료 계약 ≥ 3건 · 완료 기술 ≥ 2개 · 제2공장 설립(plants 조건)",
  );
  const reqs5 = evaluateTierRequirements(twoPlantsState, getGroupTierDef(5), 600_000_000);
  check(
    reqs5.map((r) => r.key).join(",") === "ev,share,contracts,techs,plants" && reqs5.find((r) => r.key === "plants")!.label === "제3공장 설립" &&
      reqs5.find((r) => r.key === "plants")!.currentLabel === "보유 공장 3곳" && !isTierEligible(twoPlantsState, getGroupTierDef(5), 600_000_000) &&
      isTierEligible(withShare(withTechs(withContracts(twoPlantsState, 5), ["auto-feeder", "predictive-maint", "smart-factory"]), 38.0, [21.0, 20.5, 20.5]), getGroupTierDef(5), 600_000_000) &&
      !isTierEligible(withShare(withTechs(withContracts(twoPlantsState, 5), ["auto-feeder", "predictive-maint", "smart-factory"]), 37.9, [21.0, 20.55, 20.55]), getGroupTierDef(5), 600_000_000),
    "5단계 글로벌 제조 제국 조건 게이트: EV ≥ ₩6억 · 점유율 ≥ 38% · 완료 계약 ≥ 5건 · 완료 기술 ≥ 3개 · 제3공장 설립(보유 공장 3곳)",
  );

  // 16-7. 승급 실행 — 2단계 → 3단계 → 4단계 → 5단계(엔딩)
  const toT2 = clone14(s0);
  const promo2 = checkTierUpgrade(toT2, 80_000_000);
  check(
    promo2 !== null && promo2.from === 1 && promo2.to === 2 && promo2.bonus === 2_000_000 && promo2.tierName === "중소 정밀 제조사" && promo2.ending === false &&
      promo2.steps.join(",") === "2" && toT2.group.tier === 2 && toT2.group.endingAchieved === false && toT2.company.cash === 52_000_000 && toT2.company.totalRevenue === 2_000_000 &&
      toT2.eventLog[0].type === "group" && toT2.eventLog[0].amount === 2_000_000 && toT2.eventLog[0].message.includes("기업 승급 — 중소 정밀 제조사") &&
      cashInvariant14(toT2) && JSON.stringify(validateStateObject(clone14(toT2))) === JSON.stringify(toT2) &&
      checkTierUpgrade(clone14(toT2), 80_000_000) === null && checkTierUpgrade(clone14(s0), 79_999_999) === null,
    "2단계 승급: EV ₩8,000만 → 중소 정밀 제조사 · 보너스 ₩2,000,000(현금·totalRevenue) · group 로그 · 현금 불변식 · 같은 조건 재승급 없음(경계값 ₩79,999,999 불가)",
  );
  const t2Base = withShare(withTechs(withContracts(toT2, 2), ["auto-feeder"]), 28.0, [24.0, 24.0, 24.0]);
  const toT3 = clone14(t2Base);
  const promo3 = checkTierUpgrade(toT3, 150_000_000);
  check(
    promo3 !== null && promo3.from === 2 && promo3.to === 3 && promo3.bonus === 5_000_000 && promo3.tierName === "강소 제조 기업" && toT3.group.tier === 3 &&
      toT3.company.cash === 57_000_000 && toT3.eventLog[0].amount === 5_000_000 && toT3.eventLog[0].message.includes("강소 제조 기업") &&
      cashInvariant14(toT3) && JSON.stringify(validateStateObject(clone14(toT3))) === JSON.stringify(toT3),
    "3단계 승급: 강소 제조 기업 · 보너스 ₩5,000,000 · 로그·현금 불변식·저장 검증",
  );
  const t3Base4 = withShare(withTechs(withContracts(toT3, 3), ["auto-feeder", "predictive-maint"]), 28.0, [24.0, 24.0, 24.0]);
  t3Base4.group.plants = [plant("plant-2", 1, true, 1)];
  const toT4 = clone14(t3Base4);
  const promo4 = checkTierUpgrade(toT4, 300_000_000);
  const t3NoPlant = clone14(t3Base4);
  t3NoPlant.group.plants = [];
  check(
    promo4 !== null && promo4.from === 3 && promo4.to === 4 && promo4.bonus === 12_000_000 && promo4.tierName === "중견 산업 그룹" && toT4.group.tier === 4 &&
      toT4.eventLog[0].amount === 12_000_000 && cashInvariant14(toT4) && JSON.stringify(validateStateObject(clone14(toT4))) === JSON.stringify(toT4) &&
      checkTierUpgrade(t3NoPlant, 300_000_000) === null && t3NoPlant.group.tier === 3,
    "4단계 승급: 중견 산업 그룹(EV ₩3억 · 제2공장 설립) · 보너스 ₩12,000,000 · 제2공장 없으면 미승급",
  );
  const t4Both = clone14(toT4);
  t4Both.group.plants = [plant("plant-2", 1, true, 1), plant("plant-3", 1, true, 1)];
  const t4Ready5 = withShare(withTechs(withContracts(t4Both, 5), ["auto-feeder", "predictive-maint", "smart-factory"]), 38.0, [21.0, 20.5, 20.5]);
  const toT5 = clone14(t4Ready5);
  const promo5 = checkTierUpgrade(toT5, 600_000_000);
  check(
    promo5 !== null && promo5.from === 4 && promo5.to === 5 && promo5.bonus === 30_000_000 && promo5.tierName === "글로벌 제조 제국" && promo5.ending === true && promo5.steps.join(",") === "5" &&
      toT5.group.tier === 5 && toT5.group.endingAchieved === true && toT5.eventLog[0].message.includes("글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩!") &&
      toT5.eventLog[1].amount === 30_000_000 && toT5.eventLog[1].message.includes("글로벌 제조 제국") && cashInvariant14(toT5) && isStateFinite(toT5) &&
      JSON.stringify(validateStateObject(clone14(toT5))) === JSON.stringify(toT5) && checkTierUpgrade(clone14(toT5), 900_000_000) === null,
    "5단계 승급(엔딩): 글로벌 제조 제국 · 보너스 ₩30,000,000 · endingAchieved true · 엔딩 로그 · 5단계 이상 승급 없음 · 저장 검증",
  );

  // 16-8. 연속 승급 (1→5) — 실제 EV 가 충분한 부유 상태
  const richAll = withShare(
    withTechs(withContracts(richTo(s0, 600_000_000), 5), ["auto-feeder", "predictive-maint", "smart-factory"]),
    38.0,
    [21.0, 20.5, 20.5],
  );
  richAll.group.plants = [plant("plant-2", 1, true, 1), plant("plant-3", 1, true, 1)];
  const richEv = getValuation(richAll).enterpriseValue;
  check(richEv >= 600_000_000 && JSON.stringify(validateStateObject(clone14(richAll))) === JSON.stringify(richAll) && richAll.group.tier === 1, "부유 합성 상태(현금·매출 +₩6억 · 두 지점 공장 · 조건 충족) EV ≥ ₩6억 · 저장 검증 통과 · 아직 1단계", `ev=${richEv}`);
  const cascade = clone14(richAll);
  const promoAll = checkTierUpgrade(cascade);
  check(
    promoAll !== null && promoAll.from === 1 && promoAll.to === 5 && promoAll.steps.join(",") === "2,3,4,5" && promoAll.bonus === 49_000_000 && promoAll.ending === true &&
      cascade.group.tier === 5 && cascade.group.endingAchieved === true && cascade.company.expenseBreakdown.capital === 0 &&
      cascade.company.totalRevenue === 649_000_000 && cascade.company.cash === 699_000_000 && cashInvariant14(cascade) && isStateFinite(cascade) &&
      JSON.stringify(validateStateObject(clone14(cascade))) === JSON.stringify(cascade) &&
      cascade.eventLog.some((e) => e.message.includes("기업 승급 — 중소 정밀 제조사")) && cascade.eventLog.some((e) => e.message.includes("글로벌 제조 제국 달성")),
    "연속 승급: 조건을 모두 갖춘 부유 상태에서 한 번의 체크로 1→2→3→4→5단계 · 합산 보너스 ₩49,000,000 · 엔딩 달성 · 현금 불변식 · 저장 검증",
    JSON.stringify(promoAll && { to: promoAll.to, bonus: promoAll.bonus }),
  );
  const gsRich = getGroupSummary(cascade);
  check(
    gsRich.tier === 5 && gsRich.tierName === "글로벌 제조 제국" && gsRich.nextTier === null && gsRich.nextTierName === null && gsRich.requirements.length === 0 &&
      gsRich.nextTierReady === false && gsRich.progressPct === 100 && gsRich.tierStepPct === 100 && gsRich.endingAchieved === true && gsRich.plantCount === 3 &&
      gsRich.activeBranchCount === 2 && gsRich.dailyPlantRevenue === 8_400_000 && gsRich.plants.filter((p) => p.established && !p.isHome).length === 2 &&
      gsRich.plants[1].level === 1 && gsRich.plants[2].level === 1 && gsRich.plants[1].dailyRevenue === 2_400_000 && gsRich.plants[2].dailyRevenue === 6_000_000,
    "최종 등급 요약: 5단계 글로벌 제조 제국 · 다음 등급 없음 · 진행률 100% · 보유 공장 3곳(가동 지점 2곳) · 일일 지점 수익 ₩8,400,000 · 엔딩 true",
  );

  // 16-9. 설립 조작에서 즉시 승급 (EV ≥ 3억 · 3단계 상태에서 제2공장 설립 → 4단계)
  const preT4 = withShare(withTechs(withContracts(richTo(s0, 320_000_000), 3), ["auto-feeder", "predictive-maint"]), 28.0, [24.0, 24.0, 24.0]);
  preT4.group.tier = 3;
  preT4.company.expenseBreakdown.capital = 0;
  const estPromo = establishPlant(preT4, "plant-2");
  const estPromoVal = getValuation(estPromo.state);
  check(
    estPromo.ok && estPromo.promotion !== null && estPromo.promotion!.from === 3 && estPromo.promotion!.to === 4 && estPromo.promotion!.bonus === 12_000_000 &&
      estPromo.state.group.tier === 4 && estPromo.state.group.endingAchieved === false &&
      estPromo.state.company.cash === preT4.company.cash - 35_000_000 + 12_000_000 && estPromo.state.company.expenseBreakdown.capital === 35_000_000 &&
      estPromo.message!.includes("제2공장 설립 완료") && estPromo.message!.includes("기업 승급: 중견 산업 그룹") && estPromo.message!.includes("₩12,000,000") &&
      estPromoVal.plantValue === 35_000_000 && cashInvariant14(estPromo.state) && JSON.stringify(validateStateObject(clone14(estPromo.state))) === JSON.stringify(estPromo.state),
    "설립 즉시 승급: EV ≥ ₩3억·조건 충족 3단계 → 제2공장 설립(₩35,000,000 capital) → 4단계 중견 산업 그룹 승급 + 보너스 ₩12,000,000 · 메시지·현금 불변식·저장 검증",
  );
  const est3AfterT4 = establishPlant(estPromo.state, "plant-3");
  check(
    est3AfterT4.ok && est3AfterT4.promotion === null && est3AfterT4.state.group.tier === 4 && est3AfterT4.state.group.plants.length === 2 &&
      est3AfterT4.state.company.expenseBreakdown.capital === 115_000_000 && getValuation(est3AfterT4.state).plantValue === 115_000_000 && cashInvariant14(est3AfterT4.state),
    "이어서 제3공장 설립(₩80,000,000): EV ₩6억 미달이므로 4단계 유지(승급 없음) · 지점 공장 장부가 ₩115,000,000 · 현금 불변식",
  );

  // 16-10. 대차대조표 고정자산 합산 (지점 공장 장부가)
  const bsSyn = clone14(s0);
  bsSyn.group.plants = [plant("plant-2", 3, true, 1), plant("plant-3", 2, true, 1)];
  const vBs = getValuation(bsSyn);
  check(
    vBs.plantValue === 177_000_000 && vBs.fixedAssets === 23_200_000 + 177_000_000 && vBs.totalAssets === 73_857_000 + 177_000_000 && vBs.equity === vBs.totalAssets &&
      vBs.enterpriseValue === vBs.equity && vBs.landValue === 10_000_000 && vBs.truckValue === 3_500_000 && vBs.machineValue === 9_700_000,
    "대차대조표 합산: 제2공장 Lv3 ₩69,000,000 + 제3공장 Lv2 ₩108,000,000 = 지점 공장 ₩177,000,000 → 고정자산 ₩200,200,000 · 자산·순자산·EV +₩177,000,000",
  );

  // 16-11. v0.13.0 세이브 마이그레이션 · 저장 왕복
  const legacy14 = clone14(s0) as Record<string, any>;
  delete legacy14.group;
  const mig14 = validateStateObject(legacy14);
  check(
    JSON.stringify(mig14) === JSON.stringify(s0) && JSON.stringify(mig14.group) === JSON.stringify({ tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false }),
    "v0.13.0 마이그레이션: group 없음 → { tier: 1, plants: [], totalPlantRevenue: 0, endingAchieved: false } 보강 · Phase 14 초기 상태와 완전 동일 (키 순서 포함)",
  );
  const legacyRich = clone14(richAll) as Record<string, any>;
  delete legacyRich.group;
  const migRich = validateStateObject(legacyRich);
  check(
    migRich.group.tier === 1 && migRich.group.plants.length === 0 && migRich.group.totalPlantRevenue === 0 && migRich.group.endingAchieved === false &&
      migRich.company.cash === richAll.company.cash && migRich.clients[0].completedContracts === 5 && migRich.research.unlockedTechs.length === 3 &&
      migRich.market.playerShare === 38.0 && getValuation(migRich).plantValue === 0 && JSON.stringify(validateStateObject(clone14(migRich))) === JSON.stringify(migRich),
    "v0.13.0 마이그레이션(진행된 저장): group 만 기본값으로 보강하고 나머지(현금·계약·기술·점유율)는 그대로 보존 · 지점 공장 자산 ₩0 · 재검증 통과",
  );
  const migRichMid = midnight14(migRich);
  check(
    migRichMid.clock.day === migRich.clock.day + 1 && migRichMid.group.tier === 3 && migRichMid.group.endingAchieved === false &&
      migRichMid.company.totalRevenue > migRich.company.totalRevenue && cashInvariant14(migRichMid) &&
      JSON.stringify(validateStateObject(clone14(migRichMid))) === JSON.stringify(migRichMid),
    "마이그레이션 후 진행 정상: 다음 자정 EV·점유율·계약·기술 조건으로 자동 승급(공장 없음 → 3단계 강소 제조 기업까지) · 현금 불변식·저장 검증",
    `tier=${migRichMid.group.tier}`,
  );
  const store14 = new MemoryStorageAdapter();
  const mgr14 = new SaveManager(store14, () => 1772000000000);
  mgr14.saveToSlot(1, stP2Lv2);
  const loadedSlot14 = mgr14.loadFromSlot(1);
  check(!!loadedSlot14 && JSON.stringify(loadedSlot14) === JSON.stringify(stP2Lv2), "저장 → 불러오기 왕복: 지점 공장(제2공장 Lv2)·등급·누적 지점 수익·키 순서 JSON 완전 동일");
  const exported14 = mgr14.importJSON(mgr14.exportJSON(cascade));
  check(JSON.stringify(exported14) === JSON.stringify(cascade), "JSON 내보내기 → 불러오기: 엔딩 달성(5단계 · 두 지점 공장) 상태 완전 동일");
  const legacyStore14 = new MemoryStorageAdapter();
  legacyStore14.setItem(AUTOSAVE_KEY, JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: 1, state: legacy14 }));
  const legacyMgr14 = new SaveManager(legacyStore14, () => 1);
  const legacyLoaded14 = legacyMgr14.loadAutosave();
  check(!!legacyLoaded14 && JSON.stringify(legacyLoaded14.group) === JSON.stringify(s0.group), "v0.13.0 자동 저장 불러오기(loadAutosave)도 Phase 14 마이그레이션");

  // 16-12. 변조 거부 (group · tier · plants · totalPlantRevenue · endingAchieved)
  const tamper14 = (mut: (o: Record<string, any>) => void, name: string, base?: FactoryEmpireState) => {
    const obj = clone14(base ?? cascade) as Record<string, any>;
    mut(obj);
    let threw = false;
    let msg = "";
    try {
      validateStateObject(obj);
    } catch (e) {
      threw = true;
      msg = e instanceof Error ? e.message : String(e);
    }
    check(threw && msg.includes("저장 데이터가 올바르지 않습니다"), `Phase 14 변조 거부: ${name}`, threw ? msg.slice(0, 80) : "통과됨");
  };
  const vT2 = toT2;
  const vT4 = toT4;
  const vT5 = toT5;
  check(
    JSON.stringify(validateStateObject(clone14(vT2))) === JSON.stringify(vT2) && JSON.stringify(validateStateObject(clone14(vT4))) === JSON.stringify(vT4) &&
      JSON.stringify(validateStateObject(clone14(vT5))) === JSON.stringify(vT5) && JSON.stringify(validateStateObject(clone14(stP2Off))) === JSON.stringify(stP2Off),
    "유효한 Phase 14 상태(2단계 · 4단계 · 5단계 엔딩 · 일시중지 공장) 저장 검증 통과 (키 순서까지 동일)",
  );
  tamper14((o) => (o.group = "그룹"), "group 문자열");
  tamper14((o) => (o.group = null), "group null");
  tamper14((o) => (o.group = []), "group 배열");
  tamper14((o) => delete o.group.tier, "group.tier 누락");
  tamper14((o) => delete o.group.plants, "group.plants 누락");
  tamper14((o) => delete o.group.totalPlantRevenue, "group.totalPlantRevenue 누락");
  tamper14((o) => delete o.group.endingAchieved, "group.endingAchieved 누락");
  tamper14((o) => (o.group.tier = 0), "tier 0");
  tamper14((o) => (o.group.tier = 6), "tier 6");
  tamper14((o) => (o.group.tier = 2.5), "tier 2.5 (정수 아님)");
  tamper14((o) => (o.group.tier = "2"), "tier 문자열");
  tamper14((o) => (o.group.plants = {}), "plants 객체");
  tamper14((o) => (o.group.plants = "plant-2"), "plants 문자열");
  tamper14((o) => o.group.plants.push({ ...o.group.plants[0], id: "plant-4" }), "plants 3개 (상한 초과)");
  tamper14((o) => (o.group.plants[0].id = "plant-1"), "plants id plant-1 (제1공장은 설립 대상 아님)");
  tamper14((o) => (o.group.plants[1].id = "plant-2"), "plants id 중복 (plant-2 두 번)");
  tamper14((o) => (o.group.plants[0].name = "안산 공장"), "plants name 변조");
  tamper14((o) => (o.group.plants[0].active = "true"), "plants active 문자열");
  tamper14((o) => (o.group.plants[0].level = 0), "plants level 0");
  tamper14((o) => (o.group.plants[0].level = 4), "plants level 4");
  tamper14((o) => (o.group.plants[0].level = 1.5), "plants level 1.5");
  tamper14((o) => (o.group.plants[0].level = "1"), "plants level 문자열");
  tamper14((o) => (o.group.plants[0].establishedDay = 0), "plants establishedDay 0");
  tamper14((o) => (o.group.plants[0].establishedDay = 999), "plants establishedDay 미래 일차");
  tamper14((o) => (o.group.plants[0].establishedDay = 1.5), "plants establishedDay 소수");
  tamper14((o) => (o.group.plants[0].establishedDay = "1"), "plants establishedDay 문자열");
  tamper14((o) => (o.group.plants = [o.group.plants[1]]), "제2공장 없이 제3공장만 (선행 공장 오류)");
  tamper14((o) => o.group.plants.reverse(), "plants 순서 뒤바뀜 (제3공장 → 제2공장)");
  tamper14((o) => (o.group.totalPlantRevenue = -1), "totalPlantRevenue 음수");
  tamper14((o) => (o.group.totalPlantRevenue = 1.5), "totalPlantRevenue 소수");
  tamper14((o) => (o.group.totalPlantRevenue = "0"), "totalPlantRevenue 문자열");
  tamper14((o) => (o.group.totalPlantRevenue = 1_000_000_000_001), "totalPlantRevenue 상한 초과");
  tamper14((o) => (o.group.endingAchieved = "false"), "endingAchieved 문자열");
  tamper14((o) => (o.group.endingAchieved = 1), "endingAchieved 숫자");
  tamper14((o) => (o.group.endingAchieved = true), "endingAchieved true 인데 tier 4 (불일치)", vT4);
  tamper14((o) => (o.group.endingAchieved = false), "endingAchieved false 인데 tier 5 (불일치)", vT5);
  tamper14((o) => (o.group.tier = 1), "tier 1 인데 제2·3공장 보유 + ending true", vT5);
  tamper14((o) => (o.group.tier = 4), "tier 4 인데 제2공장 없음", clone14(Object.assign(withShare(withTechs(withContracts(toT2, 3), ["auto-feeder", "predictive-maint"]), 28.0, [24.0, 24.0, 24.0]), { group: { tier: 4, plants: [], totalPlantRevenue: 0, endingAchieved: false } })));
  tamper14((o) => (o.group.plants = [o.group.plants[0]]), "tier 5 인데 제3공장 없음", vT5);
  // ↑ 추가 키는 검증기가 고정 키만 재구성하므로 통과해야 한다 — 별도 확인
  {
    const extra = clone14(vT2) as Record<string, any>;
    extra.group.extra = 1;
    let ok = false;
    try {
      ok = JSON.stringify(validateStateObject(extra)) === JSON.stringify(vT2);
    } catch {
      ok = false;
    }
    check(ok, "group 알 수 없는 추가 키는 버리고 고정 키 순서로 재구성 (변조 아님)");
  }

  // 16-13. AI 보고 · LLM 상태 요약 연동
  const br14 = buildAiBriefing(stP2);
  const grpStat14 = br14.stats.find((x) => x.label === "기업 그룹");
  check(
    br14.stats.length === 10 && !!grpStat14 && grpStat14.value === "1단계 · 스타트업 공방" && grpStat14.tone === "plain" &&
      grpStat14.sub!.includes("보유 공장 2곳 (가동 지점 1곳)") && grpStat14.sub!.includes("일일 지점 수익 ₩2,400,000") && grpStat14.sub!.includes("누적 지점 수익 ₩0") &&
      grpStat14.sub!.includes("다음 등급 중소 정밀 제조사 (92%)") && br14.headline.includes("기업 등급 스타트업 공방(보유 공장 2곳)"),
    "AI 보고: '기업 그룹' 스탯 카드(1단계 스타트업 공방 · 보유 공장 2곳(가동 지점 1곳) · 일일 ₩2,400,000 · 다음 등급 중소 정밀 제조사 92%) · 헤드라인에 기업 등급·보유 공장 수",
    JSON.stringify(grpStat14),
  );
  const br14End = buildAiBriefing(cascade);
  const grpStatEnd = br14End.stats.find((x) => x.label === "기업 그룹")!;
  check(
    grpStatEnd.value === "5단계 · 글로벌 제조 제국" && grpStatEnd.tone === "good" && grpStatEnd.sub!.includes("보유 공장 3곳 (가동 지점 2곳)") &&
      grpStatEnd.sub!.includes("🏆 엔딩 달성") && br14End.headline.includes("기업 등급 글로벌 제조 제국(보유 공장 3곳)"),
    "AI 보고(엔딩 상태): 기업 그룹 카드 5단계 글로벌 제조 제국(good) · 보유 공장 3곳(가동 지점 2곳) · '🏆 엔딩 달성' · 헤드라인 반영",
  );
  const sum14 = buildAiStateSummary(stP2);
  const sum14End = buildAiStateSummary(cascade);
  check(
    sum14.group.tier === 1 && sum14.group.tierName === "스타트업 공방" && sum14.group.plantCount === 2 && sum14.group.activeBranchCount === 1 &&
      sum14.group.plants.length === 1 && JSON.stringify(sum14.group.plants[0]) === JSON.stringify({ id: "plant-2", name: "안산 자동화 제2공장", active: true, level: 1, establishedDay: 1, dailyRevenue: 2_400_000 }) &&
      sum14.group.dailyPlantRevenue === 2_400_000 && sum14.group.totalPlantRevenue === 0 && sum14.group.endingAchieved === false && sum14.group.nextTierName === "중소 정밀 제조사" &&
      sum14.group.progressPct === 92 &&
      sum14End.group.tier === 5 && sum14End.group.tierName === "글로벌 제조 제국" && sum14End.group.plantCount === 3 && sum14End.group.activeBranchCount === 2 &&
      sum14End.group.plants.length === 2 && sum14End.group.plants[1].id === "plant-3" && sum14End.group.plants[1].dailyRevenue === 6_000_000 &&
      sum14End.group.dailyPlantRevenue === 8_400_000 && sum14End.group.endingAchieved === true && sum14End.group.nextTierName === null && sum14End.group.progressPct === 100 &&
      JSON.stringify(buildAiStateSummary(clone14(stP2))) === JSON.stringify(sum14) && JSON.stringify(sum14End).length < 24_000,
    "LLM 상태 요약 group: 등급·보유/가동 공장 수·지점별(active·level·설립일·일일 수익)·일일/누적 지점 수익·엔딩·다음 등급·진행률 1:1 반영 · 결정적 · 24KB 이내",
  );

  // 16-14. 결정적 동작 (자정 지점 수익 + 연속 승급 포함 2일 진행 완전 동일)
  const det14A = advanceTicks(clone14(richAll), 2 * TICKS_PER_DAY);
  const det14B = advanceTicks(clone14(richAll), 2 * TICKS_PER_DAY);
  check(
    JSON.stringify(det14A) === JSON.stringify(det14B) && JSON.stringify(det14A.group) === JSON.stringify(det14B.group) && isStateFinite(det14A) && cashInvariant14(det14A) &&
      det14A.clock.day === 3 && det14A.group.tier === 5 && det14A.group.endingAchieved === true && det14A.group.totalPlantRevenue === 16_800_000 &&
      shareUnits14(det14A) === 1000 && JSON.stringify(validateStateObject(clone14(det14A))) === JSON.stringify(det14A),
    "결정적 시뮬레이션: 부유 상태(지점 공장 2곳) 2일(11,520틱) 진행 결과 완전 동일 · 매일 지점 수익 ₩8,400,000×2일=₩16,800,000 · 5단계 엔딩 유지 · 점유율 합계 100.0% · 현금 불변식 · 저장 검증",
    `day=${det14A.clock.day} tier=${det14A.group.tier} plantRev=${det14A.group.totalPlantRevenue}`,
  );
  const det14C = advanceTicks(clone14(s0), 2 * TICKS_PER_DAY);
  const det14D = advanceTicks(clone14(s0), 2 * TICKS_PER_DAY);
  check(
    JSON.stringify(det14C) === JSON.stringify(det14D) && det14C.group.tier === 2 && det14C.group.plants.length === 0 && det14C.group.totalPlantRevenue === 0 &&
      det14C.clock.day === 3 && det14C.company.totalRevenue >= 2_000_000 && cashInvariant14(det14C) &&
      JSON.stringify(validateStateObject(clone14(det14C))) === JSON.stringify(det14C),
    "결정적 시뮬레이션(초기 상태 2일): 결과 완전 동일 · 지점 공장 없음 → 지점 수익 ₩0 · 1일차 자정 2단계 중소 정밀 제조사 자동 승급(보너스 ₩2,000,000) 유지 · 현금 불변식",
    `tier=${det14C.group.tier}`,
  );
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
