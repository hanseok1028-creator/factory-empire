import {
  COMPANY_INITIAL,
  DEFAULT_SETTINGS,
  ECONOMY,
  INITIAL_CASH,
  MACHINE_DEFS,
  PRODUCT,
  START_TICK_OF_DAY,
} from "./constants";
import { formatWon } from "./format";
import { createInitialEconomy, createInitialFinance, createInitialProductStock } from "./economy";
import { createInitialClients, createInitialContracts } from "./clients";
import { createInitialApplicants, createInitialEmployees, INITIAL_APPLICANT_SEQ } from "./employees";
import { createInitialResearch } from "./research";
import { createInitialLogistics } from "./logistics";
import { createInitialAccounting, getValuation } from "./accounting";
import { createInitialMarket, recalcMarketShares } from "./market";
import { createInitialGroup } from "./group";
import type { EventLogEntry, FactoryEmpireState, MachineKind, MachineState } from "./types";

function createMachine(kind: "cutter" | "assembler"): MachineState {
  const def = MACHINE_DEFS[kind];
  return {
    id: def.machineId,
    facilityId: def.facilityId,
    kind,
    name: def.name,
    enabled: true,
    progressTicks: 0,
    cycleTicks: def.cycleTicks,
    baseCycleTicks: def.cycleTicks,
    unitsDone: 0,
    runtimeTicks: 0,
    durability: 100,
    broken: false,
    level: 1,
    powerKw: def.powerKw,
  };
}

/** 게임 시작 상태 — 소규모 임대 공장 「한빛정밀 제1공장」 (Phase 1~3 기본값) */
export function createInitialState(): FactoryEmpireState {
  const initialLogs: EventLogEntry[] = [
    {
      id: 1,
      tick: 0,
      type: "system",
      message: `한빛정밀 제1공장 가동 시작 — 초기 자금 ${formatWon(INITIAL_CASH)} · 소규모 임대 공장 1동`,
    },
    {
      id: 2,
      tick: 0,
      type: "info",
      message: `초기 설비: CNC 절단기 1대 · 자동 조립기 1대 / 초기 재고: 자재 ${ECONOMY.rawInitial} · 반제품 ${ECONOMY.cutPartsInitial} · 완제품 ${ECONOMY.finishedInitial}`,
    },
    {
      id: 3,
      tick: 0,
      type: "info",
      message: `주요 생산품: ${PRODUCT.name} — 개당 ${formatWon(PRODUCT.unitPrice)} (배치 ${PRODUCT.batchSize}개 단위 출하)`,
    },
  ];

  const state: FactoryEmpireState = {
    schema: "factory-empire-state",
    version: 1,
    company: {
      name: COMPANY_INITIAL.name,
      factoryName: COMPANY_INITIAL.factoryName,
      tier: COMPANY_INITIAL.tier,
      foundedDate: COMPANY_INITIAL.foundedDate,
      cash: INITIAL_CASH,
      totalRevenue: 0,
      totalExpenses: 0,
      expenseBreakdown: {
        material: 0,
        processing: 0,
        assembly: 0,
        utilities: 0,
        rent: 0,
        capital: 0,
        power: 0,
        maintenance: 0,
        payroll: 0,
        interest: 0,
        tax: 0,
        penalty: 0,
        research: 0,
        logistics: 0,
      },
    },
    clock: {
      day: 1,
      tickOfDay: START_TICK_OF_DAY,
      elapsedTicks: 0,
      carry: 0,
      speed: 1,
    },
    machines: [createMachine("cutter"), createMachine("assembler")],
    inventory: {
      rawMaterial: ECONOMY.rawInitial,
      cutParts: ECONOMY.cutPartsInitial,
      finishedGoods: ECONOMY.finishedInitial,
      autoOrder: true,
    },
    production: {
      productId: PRODUCT.id,
      unitsProduced: 0,
      unitsShipped: 0,
      batchesShipped: 0,
      deliveriesReceived: 0,
      lastBatchRevenue: 0,
      defects: 0,
      inspected: 0,
      manualOrders: 0,
      powerKwh: 0,
      powerKwTicks: 0,
    },
    facilities: {
      shutterOpen: false,
    },
    eventLog: initialLogs.reverse(), // 최신 이벤트가 앞
    nextEventId: 4,
    settings: { ...DEFAULT_SETTINGS },
    built: [],
    expansion: { east: false, north: false },
    employees: createInitialEmployees(),
    applicants: createInitialApplicants(),
    applicantSeq: INITIAL_APPLICANT_SEQ,
    economy: createInitialEconomy(1),
    finance: createInitialFinance(),
    productStock: createInitialProductStock(),
    clients: createInitialClients(),
    contracts: createInitialContracts(),
    aiLogs: [],
    dismissedProposals: [],
    research: createInitialResearch(),
    logistics: createInitialLogistics(),
    accounting: createInitialAccounting(),
    market: createInitialMarket(),
    group: createInitialGroup(),
  };
  // Phase 13: 1일차 기준 시장 점유율 초기 계산 (기업가치·품질등급·완료 계약·기술 수 vs 경쟁사 성장률 · 합계 100.0)
  recalcMarketShares(state, getValuation(state).enterpriseValue, false);
  return state;
}
