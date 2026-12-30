/**
 * FACTORY EMPIRE — Phase 9: AI 경영 비서 (결정적 보고·제안 엔진)
 *
 * 순수 함수 · React/Three/네트워크 비의존 · LLM 호출 0회 (기본 오프라인)
 *
 *  - 실제 게임 상태(자금, 원자재 재고/시세, 고장·저내구 기계, 피로·불만 직원,
 *    진행 계약 D-day/재고, 품질 등급, 경기 사이클)만 읽어
 *    직원별 역할 맞춤 보고와 실행 가능한 제안 카드를 결정적으로 만든다.
 *  - 절대 존재하지 않는 수치·사건을 지어내지 않는다 — 모든 문장은 현재 상태의 실제 값에 1:1 근거.
 *  - 제안 id = `${kind}:${targetId}:d${day}` — 같은 날 같은 대상에 대해서는 한 번만 등장하며,
 *    승인(aiLogs) 또는 보류(dismissedProposals)한 id 는 다시 생성하지 않는다(중복 방지).
 *  - 승인 시에는 실제 시뮬레이션 함수(repairMachine / buyRawMaterial / trainEmployee /
 *    negotiateSalary / deliverContract / switchProduct)를 호출해 게임 상태를 즉시 반영한다.
 */
import { buyRawMaterial, repairMachine } from "./actions";
import { CONTRACTS, deliverContract, getContractsSummary, getProductFinishedStock, meetsRequiredQuality } from "./clients";
import { ECONOMY, EMPLOYEE_ECONOMY, MACHINE_ECONOMY, TICKS_PER_HOUR } from "./constants";
import {
  CYCLE_META,
  getActiveProduct,
  getEffectiveUnitPrice,
  getProduct,
  getProductUnlock,
  getProductMargin,
  isBankruptcyRisk,
  MARKET,
  QUALITY_GRADE_LABEL,
  QUALITY_WINDOW,
  switchProduct,
} from "./economy";
import { departmentLabel, getEmployeeDailyPay, getExpectedDailyPay, getStaffSummary, isInDanger, negotiateSalary, roleLabel, trainEmployee } from "./employees";
import { formatWon } from "./format";
import { getMaintenancePerDay, getRepairCost } from "./machines";
import { LOGISTICS, getInTransitCount, getLogisticsSummary, getWarehouseUsage } from "./logistics";
import { getAccountingSummary } from "./accounting";
import { getEffectiveDemandMultiplier, getEffectiveMaterialPrice, getMarketRanking, getPlayerMarketRank, MARKET_EVENT_BY_ID, PLAYER_MARKET_NAME } from "./market";
import { getActiveCrisisEvent } from "./marketActions";
import { getGroupSummary } from "./group";
import { TECH_BY_ID, TECH_COUNT } from "./research";
import { appendLog, cloneState } from "./stateUtils";
import type {
  AiLogEntry,
  AiProposalKind,
  EmployeeRole,
  EmployeeState,
  FactoryEmpireState,
  MarketCycle,
  ProductId,
  QualityGrade,
  Tone,
} from "./types";

/* ────────────────────────── 규칙 상수 ────────────────────────── */

export const AI_BRIEFING = {
  /** 내구도가 이 값 미만이면 정비 제안 (고장은 항상 제안) */
  lowDurability: 45,
  /** 원자재 재고가 이 값 이하이면 발주 제안 (ECONOMY.reorderThreshold = 20) */
  lowRawThreshold: ECONOMY.reorderThreshold,
  /** 발주 제안 수량 (자동 발주 1회분과 동일한 100개) */
  buyRawQty: ECONOMY.deliverySize,
  /** 숙련도가 이 값 미만이면 교육 제안 */
  lowSkillThreshold: 55,
  /** 한 번에 교육 제안을 올릴 최대 인원 (숙련도 낮은 순) */
  maxTrainProposals: 2,
  /** 만족도가 이 값 미만이면 급여 협상 제안 */
  lowSatisfaction: 50,
  /** 한 번에 급여 협상 제안을 올릴 최대 인원 (만족도 낮은 순) */
  maxRaiseProposals: 3,
  /** 보관하는 AI 처리 이력 최대 건수 */
  logCap: 60,
  /** 보관하는 보류 제안 id 최대 건수 */
  dismissedCap: 200,
  /** 한 번에 표시하는 제안 최대 건수 */
  maxProposals: 12,
} as const;

export const AI_PROPOSAL_KINDS: AiProposalKind[] = [
  "repair_machine",
  "buy_raw",
  "train_employee",
  "negotiate_salary",
  "deliver_contract",
  "switch_product",
];

/** 제안 id 형식: `${kind}:${targetId}:d${day}` — 저장 데이터 검증에도 사용 */
export const AI_PROPOSAL_ID_RE = /^(repair_machine|buy_raw|train_employee|negotiate_salary|deliver_contract|switch_product):[A-Za-z0-9_-]{1,24}:d\d{1,7}$/;

export function isValidProposalId(id: unknown): id is string {
  return typeof id === "string" && id.length <= 64 && AI_PROPOSAL_ID_RE.test(id);
}

/** 제안 id 에서 종류 추출 (형식이 어긋나면 null) */
export function proposalKindOf(id: string): AiProposalKind | null {
  if (!isValidProposalId(id)) return null;
  const kind = id.split(":")[0] as AiProposalKind;
  return AI_PROPOSAL_KINDS.includes(kind) ? kind : null;
}

/* ────────────────────────── 타입 ────────────────────────── */

export interface AiProposal {
  id: string;
  kind: AiProposalKind;
  kindLabel: string;
  title: string;
  /** 실제 상태 수치에 근거한 설명 */
  evidence: string;
  /** 실행 시 실제로 반영되는 효과 */
  impact: string;
  employeeId: string | null;
  employeeName: string;
  employeeRank: string;
  employeeDept: string;
  employeeRole: string;
  targetId: string;
  targetLabel: string;
  /** 실행 시 즉시 차감되는 비용 (원). 0 = 즉시 비용 없음 */
  cost: number;
  /** 관련 금액 (계약 납품금·급여 인상분 등) */
  amount?: number;
  tone: Tone;
  /** 낮을수록 급함 */
  priority: number;
}

export interface AiReportLine {
  label: string;
  value: string;
  tone?: Tone;
}

export interface AiStaffReport {
  /** 재직 직원이 없을 때만 null (경영자 직접) */
  employeeId: string | null;
  name: string;
  rank: string;
  department: string;
  role: string;
  headline: string;
  lines: AiReportLine[];
  proposalCount: number;
  tone: Tone;
}

export interface AiAlert {
  tone: Tone;
  text: string;
}

export interface AiStatCard {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "bad" | "amber" | "cyan" | "plain";
}

export interface AiBriefing {
  day: number;
  timeLabel: string;
  headline: string;
  alerts: AiAlert[];
  proposals: AiProposal[];
  staff: AiStaffReport[];
  stats: AiStatCard[];
}

export interface AiActionResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  message?: string;
  cost?: number;
}

/* ────────────────────────── 결정적 도우미 ────────────────────────── */

function round0(v: number): number {
  return Math.round(v);
}

/** 현재 시각 라벨 (HH:MM) — clock.tickOfDay 기준 */
export function aiTimeLabel(s: Pick<FactoryEmpireState, "clock">): string {
  const hh = Math.floor(s.clock.tickOfDay / TICKS_PER_HOUR);
  const mm = Math.floor((s.clock.tickOfDay % TICKS_PER_HOUR) / 4);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** 부서 우선순위로 담당 직원을 고른다 (없으면 fallback → 첫 직원 → null) */
function pickOwner(
  s: Pick<FactoryEmpireState, "employees">,
  preferredDepartments: EmployeeRole[],
  fallback?: EmployeeState,
): EmployeeState | null {
  for (const dept of preferredDepartments) {
    const found = s.employees.find((e) => e.department === dept);
    if (found) return found;
  }
  if (fallback) return fallback;
  return s.employees[0] ?? null;
}

function ownerFields(e: EmployeeState | null): {
  employeeId: string | null;
  employeeName: string;
  employeeRank: string;
  employeeDept: string;
  employeeRole: string;
} {
  if (!e) {
    return { employeeId: null, employeeName: "경영자 직접", employeeRank: "대표", employeeDept: "경영", employeeRole: "경영" };
  }
  return {
    employeeId: e.id,
    employeeName: e.name,
    employeeRank: e.rank,
    employeeDept: departmentLabel(e.department),
    employeeRole: roleLabel(e.role),
  };
}

function processedIds(s: Pick<FactoryEmpireState, "aiLogs" | "dismissedProposals">): Set<string> {
  const set = new Set<string>();
  for (const id of s.dismissedProposals ?? []) set.add(id);
  for (const l of s.aiLogs ?? []) set.add(l.proposalId);
  return set;
}

/* ────────────────────────── 제안 생성 (순수·결정적) ────────────────────────── */

/**
 * 현재 게임 상태만으로 실행 가능한 제안 목록을 결정적으로 생성한다.
 * - 이미 승인/보류한 id(aiLogs · dismissedProposals)는 제외 → 중복 방지.
 * - 자금이 부족하거나 실제로 실행할 수 없는 제안은 아예 만들지 않는다(실행 가능한 제안만).
 * - 정렬: priority 오름차순 → id 오름차순 (항상 같은 순서).
 */
export function generateProposals(s: FactoryEmpireState): AiProposal[] {
  const day = s.clock.day;
  const processed = processedIds(s);
  const out: AiProposal[] = [];
  const add = (p: AiProposal) => {
    if (processed.has(p.id)) return;
    out.push(p);
  };

  /* 1) 고장·저내구 기계 → 수리/정비 */
  const needyMachines = s.machines
    .filter((m) => m.broken || m.durability < AI_BRIEFING.lowDurability)
    .slice()
    .sort((a, b) => Number(b.broken) - Number(a.broken) || a.durability - b.durability || a.id.localeCompare(b.id));
  for (const m of needyMachines) {
    const cost = getRepairCost(m);
    if (s.company.cash < cost) continue; // 자금 부족 — 실행 불가한 제안은 만들지 않는다
    add({
      id: `repair_machine:${m.id}:d${day}`,
      kind: "repair_machine",
      kindLabel: "설비 수리",
      title: `${m.name} ${m.broken ? "고장 수리" : "정비"}`,
      evidence: m.broken
        ? `고장으로 가동 중단 · 내구도 ${round0(m.durability)}% · 수리비 ${formatWon(cost)} (보유 자금 ${formatWon(s.company.cash)})`
        : `내구도 ${round0(m.durability)}% (정비 기준 ${AI_BRIEFING.lowDurability}% 미만 · 고장 위험 구간 ${MACHINE_ECONOMY.failThreshold}% 미만) · 정비비 ${formatWon(cost)} (보유 자금 ${formatWon(s.company.cash)})`,
      impact: m.broken
        ? `즉시 수리 — 내구도 100% 복구 · 고장 해제(가동 재개 가능) · 자금 −${formatWon(cost)}`
        : `내구도 100% 복구 · 고장 확률 제거 · 자금 −${formatWon(cost)}`,
      ...ownerFields(pickOwner(s, ["maintenance"])),
      targetId: m.id,
      targetLabel: m.name,
      cost,
      tone: m.broken ? "bad" : "warn",
      priority: m.broken ? 10 : 20,
    });
  }

  /* 2) 재고가 충분한 진행 계약 → 즉시 납품 */
  const deliverable = s.contracts.active
    .filter((c) => getProductFinishedStock(s, c.productId) >= c.quantity)
    .slice()
    .sort((a, b) => a.dueDay - b.dueDay || a.id.localeCompare(b.id));
  for (const c of deliverable) {
    const client = s.clients.find((cl) => cl.id === c.clientId);
    const prod = getProduct(c.productId);
    const stock = getProductFinishedStock(s, c.productId);
    const left = c.dueDay - day;
    const qualityMet = meetsRequiredQuality(s.economy.qualityGrade, c.requiredQuality);
    const payout = qualityMet ? c.amount : Math.round(c.amount * CONTRACTS.shortfallAmountFactor);
    const early = day < c.dueDay;
    add({
      id: `deliver_contract:${c.id}:d${day}`,
      kind: "deliver_contract",
      kindLabel: "계약 납품",
      title: `${client?.name ?? c.clientId} ${prod?.code ?? c.productId} ${c.quantity}개 납품`,
      evidence: `완제품 재고 ${stock}/${c.quantity}개 충족 · 납품 기한 ${left <= 0 ? "D-0 (오늘 마감)" : `D-${left} (${c.dueDay}일차)`} · 품질 ${s.economy.qualityGrade} ${qualityMet ? "≥" : "<"} 요구 ${c.requiredQuality} · 계약금 ${formatWon(c.amount)}`,
      impact: qualityMet
        ? `납품금 ${formatWon(payout)} 입금 · 신뢰도 +${CONTRACTS.deliverTrustGain}${early ? ` (조기 +${CONTRACTS.earlyTrustBonus})` : ""} · 신용도 +${CONTRACTS.deliverCreditGain} · 재고 −${c.quantity}개`
        : `품질 미달 납품 — 계약금 15% 감액 ${formatWon(payout)} 입금 · 신뢰도 −${CONTRACTS.shortfallTrustLoss} · 재고 −${c.quantity}개`,
      ...ownerFields(pickOwner(s, ["quality"])),
      targetId: c.id,
      targetLabel: `${client?.name ?? c.clientId} · ${prod?.code ?? c.productId} ${c.quantity}개`,
      cost: 0,
      amount: payout,
      tone: left <= 1 ? "bad" : "good",
      priority: left <= 1 ? 5 : 15,
    });
  }

  /* 3) 진행 계약이 다른 제품을 요구하고 해금돼 있으면 → 활성 생산품 전환 */
  const activeProd = getActiveProduct(s);
  const switchTargets: ProductId[] = [];
  const activeSorted = s.contracts.active.slice().sort((a, b) => a.dueDay - b.dueDay || a.id.localeCompare(b.id));
  for (const c of activeSorted) {
    const pid = c.productId as ProductId;
    if (pid === activeProd.id) continue;
    if (switchTargets.includes(pid)) continue;
    if (!getProductUnlock(s, pid).unlocked) continue; // 설비 미설치 제품은 전환 불가
    if (getProductFinishedStock(s, pid) >= c.quantity) continue; // 보관 재고로 이미 충당 가능
    switchTargets.push(pid);
  }
  for (const pid of switchTargets) {
    const p = getProduct(pid);
    if (!p) continue;
    const contracts = activeSorted.filter((c) => c.productId === pid);
    const needQty = contracts.reduce((n, c) => n + c.quantity, 0);
    const stock = getProductFinishedStock(s, pid);
    const nearest = contracts[0];
    const left = nearest.dueDay - day;
    const unit = getEffectiveUnitPrice(s, pid);
    add({
      id: `switch_product:${pid}:d${day}`,
      kind: "switch_product",
      kindLabel: "생산품 전환",
      title: `활성 생산품을 ${p.code} ${p.shortName}(으)로 전환`,
      evidence: `현재 생산 ${activeProd.code} ${activeProd.shortName} · 진행 계약 ${contracts.length}건이 ${p.code} ${needQty}개 요구 (보관 재고 ${stock}개 · ${left <= 0 ? "D-0 오늘 마감" : `D-${left}`}) · ${p.machineHint} 설비 설치됨`,
      impact: `즉시 ${p.code} 생산 시작 · 적용 출하 단가 ${formatWon(unit.unitPrice)} (수요 ×${unit.demandMult.toFixed(2)} · 품질 ${unit.grade} ×${unit.gradeMult.toFixed(2)}) · 비용 없음`,
      ...ownerFields(pickOwner(s, ["production"])),
      targetId: pid,
      targetLabel: `${p.code} ${p.shortName}`,
      cost: 0,
      tone: left <= 1 ? "warn" : "info",
      priority: left <= 1 ? 12 : 18,
    });
  }

  /* 4) 원자재 재고 부족 → 오늘 시세(돌발 이벤트 반영 유효 시세)로 100개 발주 */
  const raw = s.inventory.rawMaterial;
  if (raw <= AI_BRIEFING.lowRawThreshold) {
    const qty = AI_BRIEFING.buyRawQty;
    const unitPrice = getEffectiveMaterialPrice(s);
    const cost = qty * unitPrice;
    if (s.company.cash >= cost) {
      add({
        id: `buy_raw:raw:d${day}`,
        kind: "buy_raw",
        kindLabel: "원자재 발주",
        title: `원자재 ${qty}개 발주 (오늘 시세 ${formatWon(unitPrice)}/개)`,
        evidence: `원자재 재고 ${raw}개 (재주문 기준 ${ECONOMY.reorderThreshold}개 이하) · 자동 발주 ${s.inventory.autoOrder ? "켜짐" : "꺼짐"} · 활성 생산 ${activeProd.code} 1개당 원자재 ${activeProd.rawPerUnit}개 사용`,
        impact: `재고 ${raw} → ${raw + qty}개 · 발주금 ${formatWon(cost)} 차감 (오늘 시세 ${formatWon(unitPrice)}/개 · 시세 범위 ${formatWon(MARKET.materialMin)}~${formatWon(MARKET.materialMax)})`,
        ...ownerFields(pickOwner(s, ["production"])),
        targetId: "raw",
        targetLabel: `원자재 ${qty}개`,
        cost,
        tone: "warn",
        priority: 25,
      });
    }
  }

  /* 5) 만족도 낮은·퇴사 위험 직원 → 급여 +10% 협상 */
  const raiseTargets = s.employees
    .filter((e) => e.satisfaction < AI_BRIEFING.lowSatisfaction || isInDanger(e) || e.dangerHours > 0)
    .slice()
    .sort((a, b) => a.satisfaction - b.satisfaction || a.id.localeCompare(b.id))
    .slice(0, AI_BRIEFING.maxRaiseProposals);
  for (const e of raiseTargets) {
    const before = e.salary;
    const step = Math.max(1000, Math.round((e.salary * EMPLOYEE_ECONOMY.raiseRate) / 1000) * 1000);
    const after = e.salary + step;
    const dailyBefore = getEmployeeDailyPay(e);
    const dailyAfter = getEmployeeDailyPay({ salary: after, payType: e.payType });
    const expectedDaily = getExpectedDailyPay(e);
    const payWord = e.payType === "daily" ? "일급" : "월급";
    const dangerous = e.status === "resign_risk" || isInDanger(e) || e.dangerHours > 0;
    add({
      id: `negotiate_salary:${e.id}:d${day}`,
      kind: "negotiate_salary",
      kindLabel: "급여 협상",
      title: `${e.name} ${e.rank} 급여 +${Math.round(EMPLOYEE_ECONOMY.raiseRate * 100)}% 협상`,
      evidence: `만족도 ${round0(e.satisfaction)}/100 (기준 ${AI_BRIEFING.lowSatisfaction} 미만) · ${payWord} ${formatWon(before)} · 희망 일급 ${formatWon(expectedDaily)} (현재 일급 ${formatWon(dailyBefore)}) · 피로도 ${round0(e.fatigue)}%${dangerous ? ` · 퇴사 위험 누적 ${e.dangerHours}시간` : ""}`,
      impact: `${payWord} ${formatWon(before)} → ${formatWon(after)} · 만족도 +${EMPLOYEE_ECONOMY.raiseSatisfactionGain} · 일 급여 부담 +${formatWon(Math.max(0, dailyAfter - dailyBefore))}/일 · 즉시 비용 0`,
      ...ownerFields(pickOwner(s, ["office"], e)),
      targetId: e.id,
      targetLabel: `${e.name} (${e.rank})`,
      cost: 0,
      amount: Math.max(0, dailyAfter - dailyBefore),
      tone: dangerous ? "bad" : "warn",
      priority: dangerous ? 8 : 30,
    });
  }

  /* 6) 저숙련 직원 → 직무 교육 (₩150,000) */
  const trainTargets = s.employees
    .filter((e) => e.skill < AI_BRIEFING.lowSkillThreshold && e.skill < EMPLOYEE_ECONOMY.skillMax)
    .slice()
    .sort((a, b) => a.skill - b.skill || a.id.localeCompare(b.id))
    .slice(0, AI_BRIEFING.maxTrainProposals);
  const trainCost = EMPLOYEE_ECONOMY.trainingCost;
  for (const e of trainTargets) {
    if (s.company.cash < trainCost) continue;
    const machine = e.assignedMachineId ? s.machines.find((m) => m.id === e.assignedMachineId) : null;
    add({
      id: `train_employee:${e.id}:d${day}`,
      kind: "train_employee",
      kindLabel: "직원 교육",
      title: `${e.name} ${e.rank} 직무 교육`,
      evidence: `숙련도 ${round0(e.skill)}/100 (기준 ${AI_BRIEFING.lowSkillThreshold} 미만) · ${roleLabel(e.role)} ${e.rank} · 경력 ${e.experience}개월 · ${machine ? `${machine.name} 배치` : "기계 미배정"}`,
      impact: `숙련도 ${round0(e.skill)} → ${round0(Math.min(EMPLOYEE_ECONOMY.skillMax, e.skill + EMPLOYEE_ECONOMY.trainingSkillGain))} · 만족도 +${EMPLOYEE_ECONOMY.trainingSatisfactionGain} · 교육비 ${formatWon(trainCost)}`,
      ...ownerFields(pickOwner(s, ["office"], e)),
      targetId: e.id,
      targetLabel: `${e.name} (${e.rank})`,
      cost: trainCost,
      tone: "info",
      priority: 35,
    });
  }

  out.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return out.slice(0, AI_BRIEFING.maxProposals);
}

/** 미확인(대기) 제안 수 — 하단 'AI 보고' 점 표시용 */
export function getPendingProposalCount(s: FactoryEmpireState): number {
  return generateProposals(s).length;
}

/* ────────────────────────── 직원별 역할 맞춤 보고 ────────────────────────── */

function conditionLine(e: EmployeeState): AiReportLine {
  const risk = e.status === "resign_risk" || isInDanger(e) || e.dangerHours > 0;
  return {
    label: "컨디션",
    value: `숙련도 ${round0(e.skill)} · 만족도 ${round0(e.satisfaction)} · 피로 ${round0(e.fatigue)}%${risk ? ` · 퇴사 위험 누적 ${e.dangerHours}시간` : ""}`,
    tone: risk ? "bad" : e.fatigue >= 60 ? "warn" : "neutral",
  };
}

function buildStaffReport(s: FactoryEmpireState, e: EmployeeState, proposals: AiProposal[]): AiStaffReport {
  const lines: AiReportLine[] = [];
  let headline = "";
  const prod = getActiveProduct(s);

  if (e.department === "production") {
    const machine = e.assignedMachineId ? s.machines.find((m) => m.id === e.assignedMachineId) : null;
    const running = s.machines.filter((m) => !m.broken && m.enabled).length;
    headline = `${roleLabel(e.role)} ${e.rank} · ${machine ? `${machine.name} 담당` : "기계 미배정"} · 효율 ×${e.efficiency.toFixed(2)}`;
    lines.push({
      label: "활성 생산",
      value: `${prod.code} ${prod.shortName} — 원자재 ${prod.rawPerUnit}개 → 1개 · 배치 ${prod.batchSize}개 · 기준 단가 ${formatWon(prod.unitPrice)}`,
      tone: "info",
    });
    lines.push({
      label: "담당 설비",
      value: machine ? `${machine.name} · 내구도 ${round0(machine.durability)}%${machine.broken ? " · 고장" : !machine.enabled ? " · 정지" : ""}` : "배정된 기계 없음",
      tone: machine ? (machine.broken ? "bad" : machine.durability < AI_BRIEFING.lowDurability ? "warn" : "good") : "warn",
    });
    lines.push({
      label: "재고",
      value: `원자재 ${s.inventory.rawMaterial}개 · 반제품 ${s.inventory.cutParts}개 · 완제품 ${s.inventory.finishedGoods}개${s.inventory.autoOrder ? " · 자동 발주 켜짐" : " · 수동 발주"}`,
      tone: s.inventory.rawMaterial <= AI_BRIEFING.lowRawThreshold ? "warn" : "neutral",
    });
    lines.push({
      label: "설비 가동",
      value: `${s.machines.length}대 중 가동 가능 ${running}대 · 고장 ${s.machines.filter((m) => m.broken).length}대`,
      tone: s.machines.some((m) => m.broken) ? "bad" : "neutral",
    });
  } else if (e.department === "quality") {
    const grade = s.economy.qualityGrade;
    const activeReqs = s.contracts.active.map((c) => c.requiredQuality);
    const metCount = s.contracts.active.filter((c) => meetsRequiredQuality(grade, c.requiredQuality)).length;
    headline = `${roleLabel(e.role)} ${e.rank} · 품질 등급 ${grade} (${QUALITY_GRADE_LABEL[grade]}) · 검사 ${s.production.inspected}건 / 불량 ${s.production.defects}건`;
    lines.push({
      label: "품질 등급",
      value: `${grade} — ${QUALITY_GRADE_LABEL[grade]}`,
      tone: grade === "S" ? "good" : grade === "A" ? "info" : "warn",
    });
    lines.push({
      label: "최근 검사 구간",
      value: `${s.economy.qWindowInspected}/${QUALITY_WINDOW}건 검사 · 불량 ${s.economy.qWindowDefects}건 (구간이 차면 재판정)`,
      tone: "neutral",
    });
    lines.push({
      label: "진행 계약 품질",
      value:
        s.contracts.active.length === 0
          ? "진행 중인 계약 없음"
          : `${s.contracts.active.length}건 중 ${metCount}건 요구 품질 충족 (${activeReqs.map((q, i) => `${s.contracts.active[i].id} 요구 ${q}`).join(" · ")})`,
      tone: metCount < s.contracts.active.length ? "warn" : "good",
    });
  } else if (e.department === "maintenance") {
    const broken = s.machines.filter((m) => m.broken);
    const low = s.machines.filter((m) => !m.broken && m.durability < AI_BRIEFING.lowDurability);
    const dailyMaint = s.machines.reduce((n, m) => n + getMaintenancePerDay(m), 0);
    headline = `${roleLabel(e.role)} ${e.rank} · 설비 ${s.machines.length}대 · 고장 ${broken.length}대 · 저내구 ${low.length}대`;
    lines.push({
      label: "설비 상태",
      value: s.machines
        .map((m) => `${m.name} ${round0(m.durability)}%${m.broken ? "(고장)" : !m.enabled ? "(정지)" : ""}`)
        .join(" · "),
      tone: broken.length > 0 ? "bad" : low.length > 0 ? "warn" : "good",
    });
    lines.push({ label: "일 유지보수비", value: `${formatWon(dailyMaint)}/일 (${s.machines.length}대 합산)`, tone: "neutral" });
    lines.push({ label: "누적 정비·수리비", value: formatWon(s.company.expenseBreakdown.maintenance), tone: "neutral" });
  } else {
    const st = getStaffSummary(s);
    const minBonus = s.applicants.length > 0 ? Math.min(...s.applicants.map((a) => a.signingBonus)) : 0;
    const maxBonus = s.applicants.length > 0 ? Math.max(...s.applicants.map((a) => a.signingBonus)) : 0;
    headline = `${roleLabel(e.role)} ${e.rank} · 재직 ${st.count}명 · 일 급여 ${formatWon(st.dailyPayroll)} · 퇴사 위험 ${st.riskCount}명`;
    lines.push({
      label: "인원 현황",
      value: `근무 ${st.workingCount}명 · 휴식 ${st.restingCount}명 · 퇴사 위험 ${st.riskCount}명 · 지원자 ${s.applicants.length}명 대기`,
      tone: st.riskCount > 0 ? "bad" : "neutral",
    });
    lines.push({
      label: "평균 역량",
      value: `숙련도 ${st.avgSkill.toFixed(0)} · 만족도 ${st.avgSatisfaction.toFixed(0)} · 피로도 ${st.avgFatigue.toFixed(0)} · 효율 ×${st.avgEfficiency.toFixed(2)}`,
      tone: "neutral",
    });
    lines.push({
      label: "채용 계약금",
      value: s.applicants.length > 0 ? `${formatWon(minBonus)} ~ ${formatWon(maxBonus)} (지원자 ${s.applicants.length}명)` : "지원자 없음",
      tone: "neutral",
    });
  }

  lines.push(conditionLine(e));
  const proposalCount = proposals.filter((p) => p.employeeId === e.id).length;
  const risk = e.status === "resign_risk" || isInDanger(e) || e.dangerHours > 0;
  return {
    employeeId: e.id,
    name: e.name,
    rank: e.rank,
    department: departmentLabel(e.department),
    role: roleLabel(e.role),
    headline,
    lines,
    proposalCount,
    tone: risk ? "bad" : proposalCount > 0 ? "warn" : "good",
  };
}

/* ────────────────────────── 경영 보고 (결정적) ────────────────────────── */

/** 현재 상태만으로 만드는 경영 보고 — 모든 문장에 실제 수치가 들어간다 */
export function buildAiBriefing(s: FactoryEmpireState): AiBriefing {
  const proposals = generateProposals(s);
  const prod = getActiveProduct(s);
  const cycle = CYCLE_META[s.economy.cycle as MarketCycle] ?? CYCLE_META.stable;
  const cs = getContractsSummary(s);
  const st = getStaffSummary(s);
  const brokenCount = s.machines.filter((m) => m.broken).length;
  const lowDuraCount = s.machines.filter((m) => !m.broken && m.durability < AI_BRIEFING.lowDurability).length;
  const timeLabel = aiTimeLabel(s);

  const alerts: AiAlert[] = [];
  if (brokenCount > 0) alerts.push({ tone: "bad", text: `설비 ${brokenCount}대 고장 — 생산 중단 (수리 필요)` });
  if (lowDuraCount > 0) alerts.push({ tone: "warn", text: `저내구 설비 ${lowDuraCount}대 (내구도 ${AI_BRIEFING.lowDurability}% 미만) — 정비 권장` });
  if (s.inventory.rawMaterial <= AI_BRIEFING.lowRawThreshold) {
    alerts.push({ tone: "warn", text: `원자재 재고 ${s.inventory.rawMaterial}개 — 재주문 기준(${ECONOMY.reorderThreshold}개) 이하` });
  }
  if (st.riskCount > 0) {
    const names = s.employees
      .filter((e) => e.status === "resign_risk" || isInDanger(e) || e.dangerHours > 0)
      .map((e) => e.name);
    alerts.push({ tone: "bad", text: `퇴사 위험 직원 ${st.riskCount}명 — ${names.join(", ")}` });
  }
  if (cs.dueSoonCount > 0) {
    alerts.push({ tone: "warn", text: `납품 기한 임박(D-1 이하) 계약 ${cs.dueSoonCount}건 — 자정 넘기면 위약금` });
  }
  if (s.economy.qualityGrade === "B") {
    alerts.push({ tone: "warn", text: `품질 등급 B — 완제품 출하 단가 −8% (검사 ${s.production.inspected}건 / 불량 ${s.production.defects}건)` });
  }
  if (s.finance.loanBalance > 0 && isBankruptcyRisk(s)) {
    alerts.push({ tone: "bad", text: `파산 위험 — 보유 자금 ${formatWon(s.company.cash)} · 대출 잔액 ${formatWon(s.finance.loanBalance)}` });
  }
  // Phase 11: 물류·창고 경고
  const lgSummary = getLogisticsSummary(s);
  // Phase 12: 재무 · 기업가치 (대차대조표 · 비율 · 투자 상품)
  const acct = getAccountingSummary(s);
  // Phase 13: 돌발 시장 이벤트 · 시장 점유율/경쟁 순위
  const crisisEvent = getActiveCrisisEvent(s);
  const playerShare = s.market.playerShare;
  const playerRank = getPlayerMarketRank(s);
  const marketRanking = getMarketRanking(s);
  const effectiveMaterial = getEffectiveMaterialPrice(s);
  const effectiveDemand = getEffectiveDemandMultiplier(s);
  if (crisisEvent) {
    alerts.push({
      tone: crisisEvent.responded ? "warn" : "bad",
      text: `돌발 이벤트 — ${crisisEvent.name}: ${crisisEvent.effectText} (${crisisEvent.endDay}일차까지 · ${crisisEvent.responded ? "대응 완료" : "시장·경기에서 위기 대응 필요"})`,
    });
  }
  if (lgSummary.usage.full) {
    alerts.push({
      tone: "bad",
      text: `창고 만재 (${lgSummary.usage.total}/${lgSummary.usage.capacity}개) — 자동 발주 보류 · 창고 확장(Lv${lgSummary.warehouseLevel + 1 <= LOGISTICS.maxWarehouseLevel ? lgSummary.warehouseLevel + 1 : lgSummary.warehouseLevel}) 필요`,
    });
  } else if (lgSummary.usage.ratio >= 0.85) {
    alerts.push({
      tone: "warn",
      text: `창고 사용률 ${lgSummary.usage.usagePct}% (${lgSummary.usage.total}/${lgSummary.usage.capacity}개) — 창고 확장 권장`,
    });
  }

  // Phase 14: 기업 그룹 (기업 등급 · 다중 공장 · 엔딩)
  const grp = getGroupSummary(s, acct.valuation.enterpriseValue);
  const staff: AiStaffReport[] = s.employees.map((e) => buildStaffReport(s, e, proposals));
  if (staff.length === 0) {
    staff.push({
      employeeId: null,
      name: "경영자 직접",
      rank: "대표",
      department: "경영",
      role: "경영",
      headline: "재직 직원 없음 — 지원자 풀에서 채용이 필요합니다",
      lines: [
        { label: "지원자", value: `${s.applicants.length}명 대기 (인사·사무 직원이 없어 담당자는 경영자 직접)`, tone: s.applicants.length > 0 ? "info" : "warn" },
        { label: "설비", value: `${s.machines.length}대 · 고장 ${brokenCount}대 · 저내구 ${lowDuraCount}대`, tone: brokenCount > 0 ? "bad" : "neutral" },
      ],
      proposalCount: proposals.filter((p) => p.employeeId === null).length,
      tone: "warn",
    });
  }

  const margin = getProductMargin(s, prod.id);
  const stats: AiStatCard[] = [
    { label: "보유 자금", value: formatWon(s.company.cash), sub: `누적 매출 ${formatWon(s.company.totalRevenue)} · 비용 ${formatWon(s.company.totalExpenses)}`, tone: "amber" },
    {
      label: "경기 · 원자재 시세",
      value: `${cycle.label} · ${formatWon(effectiveMaterial)}/개`,
      sub: `수요 ×${effectiveDemand.toFixed(2)} · 사이클 ${s.economy.cycleStartDay}~${s.economy.cycleEndDay}일차 · 시장 점유율 ${playerShare.toFixed(1)}% (${playerRank}위/${marketRanking.length})` + (s.market.activeEvent ? ` · 돌발 ${MARKET_EVENT_BY_ID[s.market.activeEvent.id]?.name ?? s.market.activeEvent.id} 진행 중` : ""),
      tone: "cyan",
    },
    {
      label: "품질 등급",
      value: `${s.economy.qualityGrade} · ${QUALITY_GRADE_LABEL[s.economy.qualityGrade]}`,
      sub: `최근 구간 검사 ${s.economy.qWindowInspected}/${QUALITY_WINDOW} · 불량 ${s.economy.qWindowDefects}건`,
      tone: s.economy.qualityGrade === "S" ? "good" : s.economy.qualityGrade === "B" ? "bad" : "plain",
    },
    {
      label: "활성 생산",
      value: `${prod.code} ${prod.shortName}`,
      sub: `개당 마진 ${formatWon(margin.margin)} (${Math.round(margin.rate * 100)}%) · 재고 완제품 ${s.inventory.finishedGoods}개`,
      tone: "plain",
    },
    {
      label: "진행 계약 · 임박",
      value: `${cs.activeCount}/${cs.maxActive}건 · 임박 ${cs.dueSoonCount}건`,
      sub: `수주 제안 ${cs.offerCount}건 · 완료 ${cs.completedTotal}건 · 실패 ${cs.failedTotal}건`,
      tone: cs.dueSoonCount > 0 ? "bad" : "plain",
    },
    {
      label: "대기 제안",
      value: `${proposals.length}건`,
      sub: `직원 ${st.count}명 · 퇴사 위험 ${st.riskCount}명 · 일 급여 ${formatWon(st.dailyPayroll)}`,
      tone: proposals.length > 0 ? "amber" : "plain",
    },
    {
      label: "연구 · 기술",
      value: `${s.research.rp} RP · 완료 ${s.research.unlockedTechs.length}/${TECH_COUNT}`,
      sub: s.research.activeResearch
        ? `연구 중 ${TECH_BY_ID[s.research.activeResearch.techId]?.name ?? s.research.activeResearch.techId} · 남은 ${s.research.activeResearch.remainingHours.toFixed(1)}시간`
        : `연구개발비 ${formatWon(s.company.expenseBreakdown.research)} · 진행 중 연구 없음`,
      tone: s.research.activeResearch ? "cyan" : "plain",
    },
    {
      label: "물류 · 창고",
      value: `창고 ${lgSummary.usage.usagePct}% · 트럭 ${lgSummary.truckCount}대`,
      sub: `물류·운송비 ${formatWon(s.company.expenseBreakdown.logistics)} · 안전재고 ${lgSummary.safetyStock}개 · ${lgSummary.expressMode ? "급행 운송" : "일반 운송"}${lgSummary.inTransit > 0 ? ` · 운송 중 ${lgSummary.inTransit}건` : ""}`,
      tone: lgSummary.usage.full ? "bad" : lgSummary.usage.ratio >= 0.85 ? "amber" : "plain",
    },
    {
      label: "재무 · 기업가치",
      value: `기업가치 ${formatWon(acct.valuation.enterpriseValue)}`,
      sub: `순자산 ${formatWon(acct.valuation.equity)} · 부채비율 ${acct.ratios.debtRatioPct === null ? "—" : `${acct.ratios.debtRatioPct.toFixed(1)}%`} · 일별 이익 ${acct.valuation.latestDailyProfit >= 0 ? "+" : "-"}${formatWon(Math.abs(acct.valuation.latestDailyProfit))} · 운용 상품 ${acct.deposits.length}건`,
      tone: acct.valuation.equity > 0 ? "cyan" : "bad",
    },
    {
      label: "기업 그룹",
      value: `${grp.tier}단계 · ${grp.tierName}`,
      sub: `보유 공장 ${grp.plantCount}곳 (가동 지점 ${grp.activeBranchCount}곳) · 일일 지점 수익 ${formatWon(grp.dailyPlantRevenue)} · 누적 지점 수익 ${formatWon(grp.totalPlantRevenue)}` +
        (grp.endingAchieved ? " · 🏆 엔딩 달성" : grp.nextTierName ? ` · 다음 등급 ${grp.nextTierName} (${grp.progressPct}%)` : ""),
      tone: grp.endingAchieved ? "good" : grp.nextTierReady ? "amber" : "plain",
    },
  ];

  const headline = `${s.clock.day}일차 ${timeLabel} · 자금 ${formatWon(s.company.cash)} · ${cycle.label} · 원자재 시세 ${formatWon(effectiveMaterial)}/개 · 품질 ${s.economy.qualityGrade} · 활성 생산 ${prod.code} ${prod.shortName} · 시장 점유율 ${playerShare.toFixed(1)}% (${playerRank}위) · 기업 등급 ${grp.tierName}(보유 공장 ${grp.plantCount}곳) · 대기 제안 ${proposals.length}건`;

  return { day: s.clock.day, timeLabel, headline, alerts, proposals, staff, stats };
}

/* ────────────────────────── 승인 실행 · 보류 ────────────────────────── */

/**
 * 제안 승인 → 실제 시뮬레이션 함수 실행 + 결과 로그(aiLogs) 기록 + 제안 완료 처리.
 * 현재 상태로 다시 생성한 제안 목록에 없는 id 는 이미 처리되었거나 유효하지 않은 제안 → 거부(중복 방지).
 */
export function approveProposal(state: FactoryEmpireState, proposalId: string): AiActionResult {
  const proposal = generateProposals(state).find((p) => p.id === proposalId);
  if (!proposal) {
    return { ok: false, reason: "이미 처리되었거나 현재 상태에서 유효하지 않은 제안입니다", state };
  }
  let res: { ok: boolean; reason?: string; state: FactoryEmpireState; message?: string; cost?: number };
  switch (proposal.kind) {
    case "repair_machine":
      res = repairMachine(state, proposal.targetId);
      break;
    case "buy_raw":
      res = buyRawMaterial(state, AI_BRIEFING.buyRawQty);
      break;
    case "train_employee":
      res = trainEmployee(state, proposal.targetId);
      break;
    case "negotiate_salary":
      res = negotiateSalary(state, proposal.targetId);
      break;
    case "deliver_contract":
      res = deliverContract(state, proposal.targetId);
      break;
    case "switch_product":
      res = switchProduct(state, proposal.targetId as ProductId);
      break;
    default:
      return { ok: false, reason: "알 수 없는 제안 종류입니다", state };
  }
  if (!res.ok) {
    return { ok: false, reason: res.reason ?? "제안 실행에 실패했습니다", state };
  }
  const draft = cloneState(res.state);
  const entry: AiLogEntry = {
    proposalId: proposal.id,
    kind: proposal.kind,
    employeeId: proposal.employeeId,
    employeeName: proposal.employeeName,
    title: proposal.title,
    status: "approved",
    tick: draft.clock.elapsedTicks,
    day: draft.clock.day,
    message: res.message ?? proposal.title,
    ...(res.cost !== undefined ? { cost: res.cost } : {}),
    ...(proposal.amount !== undefined ? { amount: proposal.amount } : {}),
  };
  draft.aiLogs = [entry, ...draft.aiLogs].slice(0, AI_BRIEFING.logCap);
  appendLog(draft, "system", `AI 제안 승인 — ${proposal.employeeName} · ${proposal.title}`, res.cost !== undefined && res.cost > 0 ? -res.cost : undefined);
  return { ok: true, state: draft, message: res.message ?? proposal.title, cost: res.cost };
}

/** 제안 보류(무시) — 오늘은 같은 제안을 다시 표시하지 않는다. 게임 상태(자금·재고 등)는 변하지 않는다. */
export function dismissProposal(state: FactoryEmpireState, proposalId: string): AiActionResult {
  const proposal = generateProposals(state).find((p) => p.id === proposalId);
  if (!proposal) {
    return { ok: false, reason: "이미 처리되었거나 현재 상태에서 유효하지 않은 제안입니다", state };
  }
  const draft = cloneState(state);
  draft.dismissedProposals = [proposal.id, ...draft.dismissedProposals].slice(0, AI_BRIEFING.dismissedCap);
  const entry: AiLogEntry = {
    proposalId: proposal.id,
    kind: proposal.kind,
    employeeId: proposal.employeeId,
    employeeName: proposal.employeeName,
    title: proposal.title,
    status: "dismissed",
    tick: draft.clock.elapsedTicks,
    day: draft.clock.day,
    message: `제안 보류 — ${proposal.title}`,
    ...(proposal.amount !== undefined ? { amount: proposal.amount } : {}),
  };
  draft.aiLogs = [entry, ...draft.aiLogs].slice(0, AI_BRIEFING.logCap);
  appendLog(draft, "info", `AI 제안 보류 — ${proposal.employeeName} · ${proposal.title}`);
  return { ok: true, state: draft, message: "제안을 보류했습니다 — 오늘은 다시 표시되지 않습니다" };
}

/* ────────────────────────── LLM 대화용 실제 상태 요약 ────────────────────────── */

/** LLM 시스템 프롬프트에 주입할 실제 현재 상태 JSON (모두 상태에서 그대로 읽은 값) */
export interface AiStateSummary {
  day: number;
  timeLabel: string;
  company: { cash: number; totalRevenue: number; totalExpenses: number; netProfit: number };
  economy: { cycle: MarketCycle; cycleLabel: string; materialPrice: number; demandMultiplier: number; qualityGrade: QualityGrade; gradeLabel: string; inspectedInWindow: number; defectsInWindow: number };
  production: { productId: ProductId; code: string; name: string; unitPrice: number; rawPerUnit: number; batchSize: number };
  inventory: { rawMaterial: number; cutParts: number; finishedGoods: number; autoOrder: boolean; productStock: Record<string, number> };
  machines: { id: string; name: string; kind: string; level: number; durability: number; broken: boolean; enabled: boolean; assignedEmployees: string[] }[];
  employees: {
    id: string;
    name: string;
    rank: string;
    role: string;
    roleLabel: string;
    department: string;
    departmentLabel: string;
    personality: string;
    experienceMonths: number;
    skill: number;
    satisfaction: number;
    fatigue: number;
    efficiency: number;
    status: string;
    shift: string;
    payType: string;
    salary: number;
    dailyPay: number;
    expectedDailyPay: number;
    assignedMachine: string | null;
    dangerHours: number;
  }[];
  contracts: {
    active: { id: string; clientName: string; productCode: string; quantity: number; requiredQuality: QualityGrade; amount: number; dueDay: number; daysLeft: number; stock: number; shortfall: number }[];
    offers: { id: string; clientName: string; productCode: string; quantity: number; requiredQuality: QualityGrade; deadlineDays: number; baseAmount: number }[];
    completedTotal: number;
    failedTotal: number;
    avgTrust: number;
  };
  finance: { creditScore: number; loanBalance: number };
  /** Phase 10: 연구개발 상태 (RP · 완료 기술 · 진행 중 연구) */
  research: {
    rp: number;
    unlockedCount: number;
    unlockedTechs: string[];
    totalTechs: number;
    researchExpense: number;
    active: { techId: string; name: string; remainingHours: number; totalHours: number } | null;
  };
  /** Phase 11: 물류 · 창고 · 운송 상태 */
  logistics: {
    warehouseLevel: number;
    warehouseCapacity: number;
    warehouseUsed: number;
    warehouseUsagePct: number;
    safetyStock: number;
    truckCount: number;
    expressMode: boolean;
    logisticsExpense: number;
    inTransit: number;
    recentShipments: { kind: string; typeLabel: string; label: string; qty: number; departTick: number; arriveTick: number; cost: number; express: boolean; completed: boolean }[];
  };
  /** Phase 12: 재무 · 회계 · 투자 상태 (기업가치 · 순자산 · 비율 · 일별 스냅샷 · 보유 상품) */
  accounting: {
    dailyDays: number[];
    latestDailyProfit: number;
    totalAssets: number;
    totalLiabilities: number;
    equity: number;
    enterpriseValue: number;
    trustBonus: number;
    netProfitMarginPct: number;
    debtRatioPct: number | null;
    roePct: number | null;
    roaPct: number | null;
    totalInvested: number;
    totalWithdrawn: number;
    totalInvestmentIncome: number;
    unrealizedIncome: number;
    deposits: { id: string; product: string; principal: number; currentValue: number; accrued: number; openedDay: number; maturityDay: number | null }[];
  };
  /** Phase 13: 시장 점유율 · 경쟁 순위 · 돌발 이벤트 상태 */
  market: {
    playerShare: number;
    playerRank: number;
    totalCompetitors: number;
    competitors: { id: string; name: string; style: string; share: number; priceIndex: number; qualityScore: number; growthDelta: number }[];
    activeEvent: { id: string; name: string; kind: string; startDay: number; endDay: number; response: string | null; effectText: string } | null;
    totalSubsidy: number;
    eventHistoryCount: number;
  };
  /** Phase 14: 기업 그룹 (기업 등급 · 다중 공장 · 엔딩) */
  group: {
    tier: number;
    tierName: string;
    plantCount: number;
    activeBranchCount: number;
    plants: { id: string; name: string; active: boolean; level: number; establishedDay: number; dailyRevenue: number }[];
    dailyPlantRevenue: number;
    totalPlantRevenue: number;
    endingAchieved: boolean;
    nextTierName: string | null;
    progressPct: number;
  };
  pendingProposals: { id: string; kind: AiProposalKind; title: string; evidence: string }[];
}

export function buildAiStateSummary(s: FactoryEmpireState): AiStateSummary {
  const prod = getActiveProduct(s);
  const cycle = CYCLE_META[s.economy.cycle as MarketCycle] ?? CYCLE_META.stable;
  const cs = getContractsSummary(s);
  const unit = getEffectiveUnitPrice(s, prod.id);
  const usage = getWarehouseUsage(s);
  const acct = getAccountingSummary(s);
  const grpSum = getGroupSummary(s, acct.valuation.enterpriseValue);
  return {
    day: s.clock.day,
    timeLabel: aiTimeLabel(s),
    company: {
      cash: s.company.cash,
      totalRevenue: s.company.totalRevenue,
      totalExpenses: s.company.totalExpenses,
      netProfit: s.company.totalRevenue - s.company.totalExpenses,
    },
    economy: {
      cycle: s.economy.cycle,
      cycleLabel: cycle.label,
      materialPrice: s.economy.materialPrice,
      demandMultiplier: s.economy.demandMultiplier,
      qualityGrade: s.economy.qualityGrade,
      gradeLabel: QUALITY_GRADE_LABEL[s.economy.qualityGrade],
      inspectedInWindow: s.economy.qWindowInspected,
      defectsInWindow: s.economy.qWindowDefects,
    },
    production: {
      productId: prod.id as ProductId,
      code: prod.code,
      name: prod.name,
      unitPrice: unit.unitPrice,
      rawPerUnit: prod.rawPerUnit,
      batchSize: prod.batchSize,
    },
    inventory: {
      rawMaterial: s.inventory.rawMaterial,
      cutParts: s.inventory.cutParts,
      finishedGoods: s.inventory.finishedGoods,
      autoOrder: s.inventory.autoOrder,
      productStock: { ...s.productStock },
    },
    machines: s.machines.map((m) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      level: m.level,
      durability: Math.round(m.durability * 10) / 10,
      broken: m.broken,
      enabled: m.enabled,
      assignedEmployees: s.employees.filter((e) => e.assignedMachineId === m.id).map((e) => e.name),
    })),
    employees: s.employees.map((e) => ({
      id: e.id,
      name: e.name,
      rank: e.rank,
      role: e.role,
      roleLabel: roleLabel(e.role),
      department: e.department,
      departmentLabel: departmentLabel(e.department),
      personality: e.personality,
      experienceMonths: e.experience,
      skill: e.skill,
      satisfaction: e.satisfaction,
      fatigue: e.fatigue,
      efficiency: e.efficiency,
      status: e.status,
      shift: e.shift,
      payType: e.payType,
      salary: e.salary,
      dailyPay: getEmployeeDailyPay(e),
      expectedDailyPay: getExpectedDailyPay(e),
      assignedMachine: e.assignedMachineId ? s.machines.find((m) => m.id === e.assignedMachineId)?.name ?? null : null,
      dangerHours: e.dangerHours,
    })),
    contracts: {
      active: s.contracts.active.map((c) => {
        const stock = getProductFinishedStock(s, c.productId);
        return {
          id: c.id,
          clientName: s.clients.find((cl) => cl.id === c.clientId)?.name ?? c.clientId,
          productCode: getProduct(c.productId)?.code ?? c.productId,
          quantity: c.quantity,
          requiredQuality: c.requiredQuality,
          amount: c.amount,
          dueDay: c.dueDay,
          daysLeft: c.dueDay - s.clock.day,
          stock,
          shortfall: Math.max(0, c.quantity - stock),
        };
      }),
      offers: s.contracts.offers.map((o) => ({
        id: o.id,
        clientName: s.clients.find((cl) => cl.id === o.clientId)?.name ?? o.clientId,
        productCode: getProduct(o.productId)?.code ?? o.productId,
        quantity: o.quantity,
        requiredQuality: o.requiredQuality,
        deadlineDays: o.deadlineDays,
        baseAmount: o.baseAmount,
      })),
      completedTotal: cs.completedTotal,
      failedTotal: cs.failedTotal,
      avgTrust: Math.round(cs.avgTrust * 10) / 10,
    },
    finance: { creditScore: s.finance.creditScore, loanBalance: s.finance.loanBalance },
    research: {
      rp: s.research.rp,
      unlockedCount: s.research.unlockedTechs.length,
      unlockedTechs: s.research.unlockedTechs.slice(),
      totalTechs: TECH_COUNT,
      researchExpense: s.company.expenseBreakdown.research,
      active: s.research.activeResearch
        ? {
            techId: s.research.activeResearch.techId,
            name: TECH_BY_ID[s.research.activeResearch.techId]?.name ?? s.research.activeResearch.techId,
            remainingHours: Math.round(s.research.activeResearch.remainingHours * 100) / 100,
            totalHours: s.research.activeResearch.totalHours,
          }
        : null,
    },
    logistics: {
      warehouseLevel: s.logistics.warehouseLevel,
      warehouseCapacity: usage.capacity,
      warehouseUsed: usage.total,
      warehouseUsagePct: usage.usagePct,
      safetyStock: s.logistics.safetyStock,
      truckCount: s.logistics.truckCount,
      expressMode: s.logistics.expressMode,
      logisticsExpense: s.company.expenseBreakdown.logistics,
      inTransit: getInTransitCount(s),
      recentShipments: s.logistics.shipmentLogs.slice(0, 5).map((e) => ({
        kind: e.kind,
        typeLabel: e.typeLabel,
        label: e.label,
        qty: e.qty,
        departTick: e.departTick,
        arriveTick: e.arriveTick,
        cost: e.cost,
        express: e.express,
        completed: e.completed,
      })),
    },
    accounting: {
      dailyDays: acct.snapshots.map((d) => d.day),
      latestDailyProfit: acct.valuation.latestDailyProfit,
      totalAssets: acct.valuation.totalAssets,
      totalLiabilities: acct.valuation.liabilities,
      equity: acct.valuation.equity,
      enterpriseValue: acct.valuation.enterpriseValue,
      trustBonus: acct.valuation.trustBonus,
      netProfitMarginPct: acct.ratios.netProfitMarginPct,
      debtRatioPct: acct.ratios.debtRatioPct,
      roePct: acct.ratios.roePct,
      roaPct: acct.ratios.roaPct,
      totalInvested: acct.totalInvested,
      totalWithdrawn: acct.totalWithdrawn,
      totalInvestmentIncome: acct.totalInvestmentIncome,
      unrealizedIncome: acct.unrealizedIncome,
      deposits: acct.deposits.map((d) => ({
        id: d.id,
        product: d.product,
        principal: d.principal,
        currentValue: d.currentValue,
        accrued: d.accrued,
        openedDay: d.openedDay,
        maturityDay: d.maturityDay,
      })),
    },
    market: {
      playerShare: s.market.playerShare,
      playerRank: getPlayerMarketRank(s),
      totalCompetitors: s.market.competitors.length,
      competitors: s.market.competitors.map((c) => ({
        id: c.id,
        name: c.name,
        style: c.style,
        share: c.share,
        priceIndex: c.priceIndex,
        qualityScore: c.qualityScore,
        growthDelta: c.growthDelta,
      })),
      activeEvent: s.market.activeEvent
        ? {
            id: s.market.activeEvent.id,
            name: MARKET_EVENT_BY_ID[s.market.activeEvent.id]?.name ?? s.market.activeEvent.id,
            kind: MARKET_EVENT_BY_ID[s.market.activeEvent.id]?.kind ?? "crisis",
            startDay: s.market.activeEvent.startDay,
            endDay: s.market.activeEvent.endDay,
            response: s.market.activeEvent.response,
            effectText: MARKET_EVENT_BY_ID[s.market.activeEvent.id]?.effectText ?? "",
          }
        : null,
      totalSubsidy: s.market.totalSubsidy,
      eventHistoryCount: s.market.eventHistory.length,
    },
    group: {
      tier: grpSum.tier,
      tierName: grpSum.tierName,
      plantCount: grpSum.plantCount,
      activeBranchCount: grpSum.activeBranchCount,
      plants: s.group.plants.map((p) => ({
        id: p.id,
        name: p.name,
        active: p.active,
        level: p.level,
        establishedDay: p.establishedDay,
        dailyRevenue: p.active ? (grpSum.plants.find((v) => v.id === p.id)?.dailyRevenue ?? 0) : 0,
      })),
      dailyPlantRevenue: grpSum.dailyPlantRevenue,
      totalPlantRevenue: grpSum.totalPlantRevenue,
      endingAchieved: grpSum.endingAchieved,
      nextTierName: grpSum.nextTierName,
      progressPct: grpSum.progressPct,
    },
    pendingProposals: generateProposals(s).map((p) => ({ id: p.id, kind: p.kind, title: p.title, evidence: p.evidence })),
  };
}
