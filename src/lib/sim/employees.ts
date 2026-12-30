/**
 * Phase 6 — 직원(인사) 시스템 (순수 함수, React/Three 비의존)
 *  - 개별 직원 데이터·성장: 숙련도(skill) · 효율(efficiency 0.7~1.4) · 만족도 · 피로도 · 경력
 *  - 채용(지원자 풀) · 교육 · 승진 · 부서/기계 배치 · 급여 협상 · 교대 · 해고
 *  - 기계별 인력 효과: 배정 직원의 숙련도/효율/피로도 → 생산 속도 · 불량률 · 내구도 마모
 *  - 일일 급여 정산(자정)과 퇴사 위험(피로 100 지속 / 만족도 20 미만 지속) → 경고 → 자발 퇴사
 *
 * engine.ts(틱 루프)가 이 모듈의 순수 함수를 호출하고, 이 모듈의 액션 함수는
 * engine.ts의 cloneState/appendLog를 사용한다(함수 호출 시점에만 참조 — 순환 의존 안전).
 */
import {
  DEPARTMENTS,
  EMPLOYEE_ECONOMY,
  EMPLOYEE_ROLES,
  getMachineStage,
  MACHINE_ECONOMY,
  PERSONALITIES,
  RANKS,
  TICKS_PER_HOUR,
} from "./constants";
import { appendLog, cloneState } from "./engine";
import { formatWon } from "./format";
import { getDefectRate, hash01 } from "./machines";
import type {
  ApplicantState,
  DepartmentId,
  EmployeeDetailView,
  EmployeePersonality,
  EmployeeRank,
  EmployeeRole,
  EmployeeShift,
  EmployeeState,
  EmployeeStatus,
  FactoryEmpireState,
  MachineState,
  StaffOp,
  Tone,
} from "./types";

/* ────────────────────────── 기본값 · 결정적 생성 ────────────────────────── */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function roleLabel(role: EmployeeRole): string {
  return EMPLOYEE_ROLES.find((r) => r.id === role)?.label ?? role;
}

export function roleHatHex(role: EmployeeRole): number {
  return EMPLOYEE_ROLES.find((r) => r.id === role)?.hatHex ?? 0xf6c71c;
}

export function departmentLabel(dept: DepartmentId): string {
  return DEPARTMENTS.find((d) => d.id === dept)?.label ?? dept;
}

export function departmentOfRole(role: EmployeeRole): DepartmentId {
  return DEPARTMENTS.find((d) => d.role === role)?.id ?? "production";
}

export function roleOfDepartment(dept: DepartmentId): EmployeeRole {
  return DEPARTMENTS.find((d) => d.id === dept)?.role ?? "production";
}

/** 업무 능력(효율) 0.7~1.4 — 숙련도·직급·만족도·피로도·성격 종합 */
export function computeEfficiency(e: {
  skill: number;
  rank: EmployeeRank;
  satisfaction: number;
  fatigue: number;
  personality: EmployeePersonality;
}): number {
  const rankIdx = Math.max(0, RANKS.indexOf(e.rank));
  const skillF = 0.78 + (clamp(e.skill, 0, 100) / 100) * 0.42; // 0.78 ~ 1.20
  const rankF = EMPLOYEE_ECONOMY.rankEfficiency[rankIdx] ?? 1;
  const satF = 0.86 + (clamp(e.satisfaction, 0, 100) / 100) * 0.14; // 0.86 ~ 1.00
  const fatF = 1 - (clamp(e.fatigue, 0, 100) / 100) * 0.22; // 1.00 ~ 0.78
  const persF = EMPLOYEE_ECONOMY.personalityEfficiency[e.personality] ?? 1;
  const raw = skillF * rankF * satF * fatF * persF;
  return round3(clamp(raw, EMPLOYEE_ECONOMY.efficiencyMin, EMPLOYEE_ECONOMY.efficiencyMax));
}

/** 희망 일급 (일급 환산) — 급여가 이보다 낮으면 만족도가 천천히 하락 */
export function getExpectedDailyPay(e: Pick<EmployeeState, "role" | "rank" | "skill">): number {
  const base = EMPLOYEE_ECONOMY.roleBaseDaily[e.role] ?? 115_000;
  const rankIdx = Math.max(0, RANKS.indexOf(e.rank));
  const rankF = EMPLOYEE_ECONOMY.rankBaseFactor[rankIdx] ?? 1;
  return Math.round(base * rankF * (0.92 + clamp(e.skill, 0, 100) / 400) / 1000) * 1000;
}

/** 직원의 하루 급여 (일급은 그대로, 월급은 ÷30) */
export function getEmployeeDailyPay(e: Pick<EmployeeState, "salary" | "payType">): number {
  return e.payType === "daily" ? Math.round(e.salary) : Math.round(e.salary / 30);
}

/** 재직 직원 전체 일일 급여 합계 (자정 정산액) */
export function getDailyPayrollTotal(s: Pick<FactoryEmpireState, "employees">): number {
  return s.employees.reduce((n, e) => n + getEmployeeDailyPay(e), 0);
}

/** 새 직원 객체를 고정 키 순서로 생성 (저장 직렬화 왕복 순서 일치) */
function makeEmployee(init: {
  id: string;
  name: string;
  age: number;
  role: EmployeeRole;
  rank: EmployeeRank;
  department: DepartmentId;
  salary: number;
  payType: "daily" | "monthly";
  experience: number;
  skill: number;
  personality: EmployeePersonality;
  satisfaction: number;
  fatigue: number;
  shift: EmployeeShift;
  assignedMachineId: string | null;
  status: EmployeeStatus;
  onBreak: boolean;
  dangerHours: number;
  hiredDay: number;
}): EmployeeState {
  const efficiency = computeEfficiency(init);
  return {
    id: init.id,
    name: init.name,
    age: init.age,
    role: init.role,
    rank: init.rank,
    department: init.department,
    salary: init.salary,
    payType: init.payType,
    experience: init.experience,
    skill: init.skill,
    efficiency,
    personality: init.personality,
    satisfaction: init.satisfaction,
    fatigue: init.fatigue,
    shift: init.shift,
    assignedMachineId: init.assignedMachineId,
    status: init.status,
    onBreak: init.onBreak,
    dangerHours: init.dangerHours,
    hiredDay: init.hiredDay,
  };
}

/** 초기 직원 2명 — 생산 담당 사원 + 품질/설비 담당 사원 (기계 미배정 상태로 시작 → 플레이어가 배치) */
export function createInitialEmployees(): EmployeeState[] {
  return [
    makeEmployee({
      id: "emp-1",
      name: "김민수",
      age: 34,
      role: "production",
      rank: "사원",
      department: "production",
      salary: 120_000,
      payType: "daily",
      experience: 18,
      skill: 42,
      personality: "성실",
      satisfaction: 72,
      fatigue: 8,
      shift: "day",
      assignedMachineId: null,
      status: "idle",
      onBreak: false,
      dangerHours: 0,
      hiredDay: 1,
    }),
    makeEmployee({
      id: "emp-2",
      name: "박지훈",
      age: 41,
      role: "quality",
      rank: "사원",
      department: "quality",
      salary: 135_000,
      payType: "daily",
      experience: 24,
      skill: 50,
      personality: "신중",
      satisfaction: 70,
      fatigue: 6,
      shift: "day",
      assignedMachineId: null,
      status: "idle",
      onBreak: false,
      dangerHours: 0,
      hiredDay: 1,
    }),
  ];
}

const APPLICANT_NAMES = [
  "이서준",
  "최유진",
  "정도윤",
  "강하은",
  "조현우",
  "윤지아",
  "임재현",
  "한수빈",
  "오세훈",
  "서지우",
  "권민재",
  "황예린",
  "신동하",
  "배수아",
  "문태호",
  "노은지",
  "류건우",
  "전소민",
  "홍시우",
  "고다은",
];

/** 결정적 지원자 1명 생성 (seq만으로 모든 속성이 결정 — 같은 seq면 항상 동일) */
export function generateApplicant(seq: number): ApplicantState {
  const name = APPLICANT_NAMES[(seq * 7 + 3) % APPLICANT_NAMES.length];
  const role = EMPLOYEE_ROLES[Math.floor(hash01(seq, 11, 101) * EMPLOYEE_ROLES.length)].id;
  const department = departmentOfRole(role);
  const rankRoll = hash01(seq, 12, 102);
  const rank: EmployeeRank = rankRoll < 0.6 ? "사원" : rankRoll < 0.9 ? "대리" : "과장";
  const age = 23 + Math.floor(hash01(seq, 13, 103) * 27); // 23 ~ 49세
  const maxExp = Math.max(0, (age - 21) * 8);
  const experience = Math.floor(hash01(seq, 14, 104) * maxExp);
  const rankIdx = RANKS.indexOf(rank);
  const skill = clamp(
    25 + Math.floor(hash01(seq, 15, 105) * 45) + rankIdx * 8,
    20,
    92,
  );
  const personality = PERSONALITIES[Math.floor(hash01(seq, 16, 106) * PERSONALITIES.length)];
  const payType: "daily" | "monthly" = hash01(seq, 17, 107) < 0.5 ? "daily" : "monthly";
  const base = EMPLOYEE_ECONOMY.roleBaseDaily[role] ?? 115_000;
  const rankF = EMPLOYEE_ECONOMY.rankBaseFactor[rankIdx] ?? 1;
  const dailyExpected = Math.round((base * rankF * (0.9 + skill / 250)) / 1000) * 1000;
  const expectedSalary =
    payType === "daily" ? dailyExpected : Math.round((dailyExpected * 30 * 0.92) / 10_000) * 10_000;
  const signingBonus = Math.round((dailyExpected * 1.5) / 10_000) * 10_000;
  return {
    id: `app-${seq}`,
    name,
    age,
    role,
    rank,
    department,
    payType,
    expectedSalary,
    signingBonus,
    skill,
    experience,
    personality,
  };
}

export const INITIAL_APPLICANT_SEQ = EMPLOYEE_ECONOMY.applicantPoolSize;

/** 초기 지원자 풀 (결정적 시드 4명: app-1 ~ app-4) */
export function createInitialApplicants(): ApplicantState[] {
  const list: ApplicantState[] = [];
  for (let seq = 1; seq <= EMPLOYEE_ECONOMY.applicantPoolSize; seq++) list.push(generateApplicant(seq));
  return list;
}

/* ────────────────────────── 근무 · 상태 · 인력 효과 ────────────────────────── */

export function hourOfDay(s: Pick<FactoryEmpireState, "clock">): number {
  return Math.floor(s.clock.tickOfDay / TICKS_PER_HOUR);
}

/** 해당 시각(0~23시)에 이 직원의 교대가 근무 시간인지 */
export function isWorkingHour(shift: EmployeeShift, hour: number): boolean {
  if (shift === "rest") return false;
  if (shift === "night") return hour >= 20 || hour < 8;
  return hour >= 8 && hour < 20; // 주간 08:00 ~ 20:00
}

export function isInDanger(e: Pick<EmployeeState, "fatigue" | "satisfaction">): boolean {
  return e.fatigue >= EMPLOYEE_ECONOMY.dangerFatigue || e.satisfaction < EMPLOYEE_ECONOMY.dangerSatisfaction;
}

/** 현재 상태 재계산: 퇴사위험 > 휴식중 > 근무중(기계 배정) > 대기(미배정) */
export function recomputeStatus(e: EmployeeState, s: Pick<FactoryEmpireState, "machines" | "clock">): EmployeeStatus {
  // 퇴사 위험 상태: 위험 신호가 현재 지속 중이거나, 경고 단계(누적 ≥ warnHours)에 도달
  if (isInDanger(e) || e.dangerHours >= EMPLOYEE_ECONOMY.warnHours) return "resign_risk";
  const hour = hourOfDay(s);
  const workingTime = isWorkingHour(e.shift, hour) && !e.onBreak;
  if (!workingTime) return "resting";
  if (e.assignedMachineId && s.machines.some((m) => m.id === e.assignedMachineId)) return "working";
  return "idle";
}

export function statusLabel(status: EmployeeStatus): string {
  switch (status) {
    case "working":
      return "근무중";
    case "resting":
      return "휴식중";
    case "resign_risk":
      return "퇴사위험";
    default:
      return "대기";
  }
}

export function statusTone(status: EmployeeStatus): Tone {
  switch (status) {
    case "working":
      return "good";
    case "resting":
      return "info";
    case "resign_risk":
      return "bad";
    default:
      return "warn";
  }
}

export interface MachineWorkforce {
  count: number;
  avgSkill: number;
  avgEfficiency: number;
  /** 생산 속도 배율 (배정 없음 = 1) */
  speedFactor: number;
  /** 불량률 배율 (배정 없음 = 1) */
  defectMultiplier: number;
  /** 내구도 마모 배율 (배정 없음 = 1) */
  wearMultiplier: number;
  /** 배정되어 실제 근무 중인 직원 이름 */
  names: string[];
}

/** 기계에 배정되어 근무 중인 직원들의 효과 (배정 없으면 모두 1.0 = 기존 동작 유지) */
export function getMachineWorkforce(
  s: Pick<FactoryEmpireState, "employees" | "machines" | "clock">,
  machineId: string,
): MachineWorkforce {
  const workers = s.employees.filter(
    (e) =>
      e.assignedMachineId === machineId &&
      (e.status === "working" || e.status === "resign_risk") &&
      isWorkingHour(e.shift, hourOfDay(s)) &&
      !e.onBreak,
  );
  if (workers.length === 0) {
    return { count: 0, avgSkill: 0, avgEfficiency: 0, speedFactor: 1, defectMultiplier: 1, wearMultiplier: 1, names: [] };
  }
  const n = workers.length;
  const avgSkill = workers.reduce((a, e) => a + e.skill, 0) / n;
  // 저장된 efficiency 대신 현재 능력치로 즉시 산출 (상태를 직접 수정한 경우에도 일관)
  const avgEfficiency = workers.reduce((a, e) => a + computeEfficiency(e), 0) / n;
  const speedFactor = round3(
    clamp(
      1 + (avgEfficiency - EMPLOYEE_ECONOMY.speedEffBase) * EMPLOYEE_ECONOMY.speedEffWeight,
      EMPLOYEE_ECONOMY.speedMin,
      EMPLOYEE_ECONOMY.speedMax,
    ),
  );
  const defectMultiplier = round3(
    clamp(
      EMPLOYEE_ECONOMY.defectBase - avgSkill * EMPLOYEE_ECONOMY.defectSkillSlope,
      EMPLOYEE_ECONOMY.defectMin,
      EMPLOYEE_ECONOMY.defectMax,
    ),
  );
  const wearMultiplier = round3(
    clamp(
      EMPLOYEE_ECONOMY.wearBase - avgSkill * EMPLOYEE_ECONOMY.wearSkillSlope,
      EMPLOYEE_ECONOMY.wearMin,
      EMPLOYEE_ECONOMY.wearMax,
    ),
  );
  return { count: n, avgSkill, avgEfficiency, speedFactor, defectMultiplier, wearMultiplier, names: workers.map((e) => e.name) };
}

/** 인력 효과를 반영한 실효 불량률 (기본 불량률 × 인력 배율, 상한 0.5) */
export function getEffectiveDefectRate(
  s: Pick<FactoryEmpireState, "employees" | "machines" | "clock">,
  m: Pick<MachineState, "id" | "kind" | "level" | "durability">,
): number {
  const wf = getMachineWorkforce(s, m.id);
  return Math.min(MACHINE_ECONOMY.defectRateCap, getDefectRate(m) * wf.defectMultiplier);
}

/* ────────────────────────── 틱 진행 (engine.tickOnce에서 매 틱 호출) ────────────────────────── */

/**
 * 직원 피로·만족도·효율 갱신 + 매시 정각 상태 판정(휴게실 휴식, 퇴사 위험 누적/경고/자발 퇴사)
 * + 자정 경력 증가. s는 draft(복제된 상태)이며 직접 변경한다.
 */
export function tickEmployees(s: FactoryEmpireState): void {
  if (!s.employees || s.employees.length === 0) return;
  const t = s.clock.tickOfDay;
  const hour = Math.floor(t / TICKS_PER_HOUR);
  const hourBoundary = t % TICKS_PER_HOUR === 0;
  const midnight = t === 0;
  const E = EMPLOYEE_ECONOMY;
  const quitting: EmployeeState[] = [];

  for (const e of s.employees) {
    const workingTime = isWorkingHour(e.shift, hour) && !e.onBreak;
    const assigned = !!e.assignedMachineId && s.machines.some((m) => m.id === e.assignedMachineId);

    // 1) 피로도 (틱당 분수 누적)
    let fatigueRate: number;
    if (!workingTime) fatigueRate = -E.fatiguePerHourRest;
    else if (assigned) fatigueRate = E.fatiguePerHourWork;
    else fatigueRate = E.fatiguePerHourIdle;
    e.fatigue = clamp(e.fatigue + fatigueRate / TICKS_PER_HOUR, 0, 100);

    // 2) 만족도 (시간당 변화량 ÷ 240)
    let drift = 0;
    if (!workingTime) drift += E.satisfactionDriftRest;
    else if (e.fatigue < 60) drift += E.satisfactionDriftWork;
    if (e.fatigue > 85) drift -= E.satisfactionPenaltyHighFatigue;
    if (getEmployeeDailyPay(e) < getExpectedDailyPay(e)) drift -= E.satisfactionPenaltyLowPay;
    e.satisfaction = clamp(e.satisfaction + drift / TICKS_PER_HOUR, 0, 100);

    // 3) 효율 재계산
    e.efficiency = computeEfficiency(e);

    if (hourBoundary) {
      // 3-a) 피로 휴식: 근무 시간 중 피로 85 이상 → 휴게실로, 50 이하로 회복되면 복귀
      //      (단, 피로도 100 이상의 극한 상태는 휴식으로 회복되지 않는 번아웃 — 퇴사 위험 누적으로 이어짐)
      if (
        !e.onBreak &&
        isWorkingHour(e.shift, hour) &&
        e.fatigue >= E.fatigueBreakEnter &&
        e.fatigue < E.dangerFatigue
      ) {
        e.onBreak = true;
        appendLog(s, "info", `${e.name} 피로 누적 (${Math.round(e.fatigue)}%) — 휴게실에서 휴식`);
      } else if (e.onBreak && e.fatigue <= E.fatigueBreakExit) {
        e.onBreak = false;
        appendLog(s, "info", `${e.name} 휴식 완료 — 현장 복귀`);
      }

      // 3-b) 퇴사 위험: 피로 100 지속 또는 만족도 20 미만 지속 → 경고 → 자발 퇴사
      const danger = isInDanger(e);
      if (danger) {
        e.dangerHours += 1;
        if (e.dangerHours === E.warnHours) {
          appendLog(
            s,
            "info",
            `${e.name} 퇴사 위험 경고 — ${e.fatigue >= E.dangerFatigue ? `피로도 ${Math.round(e.fatigue)}%` : `만족도 ${Math.round(e.satisfaction)}`} 지속 (${E.warnHours}시간) · 급여 협상·휴식 필요`,
          );
        }
        if (e.dangerHours >= E.quitHours) {
          quitting.push(e);
        }
      } else {
        e.dangerHours = Math.max(0, e.dangerHours - 1);
      }

      // 3-c) 상태 재계산
      if (!quitting.includes(e)) {
        e.status = recomputeStatus(e, s);
      }

      // 3-d) 자정: 근속 30일마다 경력 +1개월
      if (midnight && (s.clock.day - e.hiredDay) % 30 === 0 && s.clock.day > e.hiredDay) {
        e.experience = Math.min(600, e.experience + 1);
      }
    }
  }

  // 4) 자발 퇴사 처리
  for (const e of quitting) {
    s.employees = s.employees.filter((x) => x.id !== e.id);
    appendLog(
      s,
      "info",
      `${e.name} 자발적 퇴사 — ${e.fatigue >= EMPLOYEE_ECONOMY.dangerFatigue ? "피로도 100 지속" : "만족도 20 미만 지속"} (${EMPLOYEE_ECONOMY.quitHours}시간) · 담당 기계 배정 해제`,
    );
  }
}

/* ────────────────────────── 액션 (상태 복제 후 반환) ────────────────────────── */

export interface EmployeeOpResult {
  ok: boolean;
  reason?: string;
  state: FactoryEmpireState;
  cost?: number;
  message?: string;
}

type ExpenseKey = keyof FactoryEmpireState["company"]["expenseBreakdown"];

function charge(s: FactoryEmpireState, key: ExpenseKey, amount: number): void {
  if (amount <= 0) return;
  s.company.expenseBreakdown[key] += amount;
  s.company.totalExpenses += amount;
  s.company.cash -= amount;
}

function nextEmployeeId(s: FactoryEmpireState): string {
  let n = 1;
  const used = new Set(s.employees.map((e) => e.id));
  while (used.has(`emp-${n}`)) n += 1;
  return `emp-${n}`;
}

function refreshAllStatuses(s: FactoryEmpireState): void {
  for (const e of s.employees) {
    e.efficiency = computeEfficiency(e);
    e.status = recomputeStatus(e, s);
  }
}

/** 채용 — 지원자 풀에서 실제 채용: 계약금(인건비) 차감, 직원 등록, 지원자 풀 자동 충원(결정적) */
export function hireApplicant(state: FactoryEmpireState, applicantId: string): EmployeeOpResult {
  const app = state.applicants.find((a) => a.id === applicantId);
  if (!app) return { ok: false, reason: "지원자를 찾을 수 없습니다 (이미 채용되었거나 없는 지원자)", state };
  const cost = app.signingBonus;
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (채용 계약금 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  charge(draft, "payroll", cost);
  const emp = makeEmployee({
    id: nextEmployeeId(draft),
    name: app.name,
    age: app.age,
    role: app.role,
    rank: app.rank,
    department: app.department,
    salary: app.expectedSalary,
    payType: app.payType,
    experience: app.experience,
    skill: app.skill,
    personality: app.personality,
    satisfaction: 70,
    fatigue: 5,
    shift: "day",
    assignedMachineId: null,
    status: "idle",
    onBreak: false,
    dangerHours: 0,
    hiredDay: draft.clock.day,
  });
  draft.employees.push(emp);
  refreshAllStatuses(draft);
  // 지원자 풀에서 제거 + 결정적 시드로 1명 자동 충원
  draft.applicants = draft.applicants.filter((a) => a.id !== applicantId);
  const seq = draft.applicantSeq + 1;
  draft.applicantSeq = seq;
  draft.applicants.push(generateApplicant(seq));
  const payText = emp.payType === "daily" ? `일급 ${formatWon(emp.salary)}` : `월급 ${formatWon(emp.salary)}`;
  const msg = `${emp.name} 채용 완료 — ${roleLabel(emp.role)} ${emp.rank} · ${payText} · 계약금 ${formatWon(cost)}`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** 교육 — 실제 자금 차감, 숙련도 +12 · 만족도 +5 즉시 상승 */
export function trainEmployee(state: FactoryEmpireState, employeeId: string): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  if (emp.skill >= EMPLOYEE_ECONOMY.skillMax) {
    return { ok: false, reason: "이미 숙련도가 최대(100)입니다", state };
  }
  const cost = EMPLOYEE_ECONOMY.trainingCost;
  if (state.company.cash < cost) {
    return { ok: false, reason: `자금이 부족합니다 (교육비 ${formatWon(cost)})`, state };
  }
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  charge(draft, "payroll", cost);
  const beforeSkill = e.skill;
  e.skill = clamp(e.skill + EMPLOYEE_ECONOMY.trainingSkillGain, 0, EMPLOYEE_ECONOMY.skillMax);
  e.satisfaction = clamp(e.satisfaction + EMPLOYEE_ECONOMY.trainingSatisfactionGain, 0, 100);
  e.efficiency = computeEfficiency(e);
  if (e.dangerHours === 0) e.status = recomputeStatus(e, draft);
  const msg = `${e.name} 직무 교육 완료 — 숙련도 ${Math.round(beforeSkill)} → ${Math.round(e.skill)} · 만족도 +${EMPLOYEE_ECONOMY.trainingSatisfactionGain} (${formatWon(cost)})`;
  appendLog(draft, "facility", msg, -cost);
  return { ok: true, state: draft, cost, message: msg };
}

/** 승진 조건 확인 */
export function getPromotionCheck(e: Pick<EmployeeState, "rank" | "skill" | "experience">): {
  nextRank: EmployeeRank | null;
  skillNeed: number | null;
  expNeed: number | null;
  ready: boolean;
  reason?: string;
} {
  const idx = RANKS.indexOf(e.rank);
  if (idx < 0 || idx >= RANKS.length - 1) {
    return { nextRank: null, skillNeed: null, expNeed: null, ready: false, reason: "이미 최고 직급(팀장)입니다" };
  }
  const skillNeed = EMPLOYEE_ECONOMY.promotionSkill[idx];
  const expNeed = EMPLOYEE_ECONOMY.promotionExpMonths[idx];
  const nextRank = RANKS[idx + 1];
  const okSkill = e.skill >= skillNeed;
  const okExp = e.experience >= expNeed;
  return {
    nextRank,
    skillNeed,
    expNeed,
    ready: okSkill && okExp,
    reason: okSkill && okExp ? undefined : `승진 조건 미충족 (숙련도 ${Math.round(e.skill)}/${skillNeed} · 경력 ${e.experience}/${expNeed}개월)`,
  };
}

/** 승진 — 숙련도·경력 조건 충족 시 직급↑ · 급여↑ · 효율↑ */
export function promoteEmployee(state: FactoryEmpireState, employeeId: string): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  const chk = getPromotionCheck(emp);
  if (!chk.ready || !chk.nextRank) return { ok: false, reason: chk.reason ?? "승진 조건을 충족하지 않습니다", state };
  const idx = RANKS.indexOf(emp.rank);
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  const rate = EMPLOYEE_ECONOMY.promotionSalaryRate[idx] ?? 1.15;
  const beforeSalary = e.salary;
  e.rank = chk.nextRank;
  e.salary = Math.round((e.salary * rate) / 1000) * 1000;
  e.satisfaction = clamp(e.satisfaction + 8, 0, 100);
  e.efficiency = computeEfficiency(e);
  if (e.dangerHours === 0) e.status = recomputeStatus(e, draft);
  const msg = `${e.name} 승진 — ${emp.rank} → ${e.rank} · 급여 ${formatWon(beforeSalary)} → ${formatWon(e.salary)} · 효율 ${e.efficiency.toFixed(2)}`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 급여 협상(인상) — 급여 +10%, 만족도 +14, 퇴사 위험 완화 */
export function negotiateSalary(state: FactoryEmpireState, employeeId: string): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  const before = e.salary;
  const step = Math.max(1000, Math.round((e.salary * EMPLOYEE_ECONOMY.raiseRate) / 1000) * 1000);
  e.salary = e.salary + step;
  e.satisfaction = clamp(e.satisfaction + EMPLOYEE_ECONOMY.raiseSatisfactionGain, 0, 100);
  e.efficiency = computeEfficiency(e);
  if (e.dangerHours === 0) e.status = recomputeStatus(e, draft);
  const payWord = e.payType === "daily" ? "일급" : "월급";
  const msg = `${e.name} 급여 협상 — ${payWord} ${formatWon(before)} → ${formatWon(e.salary)} · 만족도 +${EMPLOYEE_ECONOMY.raiseSatisfactionGain}`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 기계 배치 (machineId=null → 배정 해제) */
export function assignEmployee(state: FactoryEmpireState, employeeId: string, machineId: string | null): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  if (machineId !== null && !state.machines.some((m) => m.id === machineId)) {
    return { ok: false, reason: "배정할 기계를 찾을 수 없습니다", state };
  }
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  e.assignedMachineId = machineId;
  e.status = recomputeStatus(e, draft);
  const machine = machineId ? draft.machines.find((m) => m.id === machineId) : null;
  const msg = machine
    ? `${e.name} → ${machine.name} 배치 (${roleLabel(e.role)})`
    : `${e.name} 기계 배정 해제 — 대기`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 부서 이동 — 부서와 직무(role)가 함께 바뀐다 */
export function transferEmployee(state: FactoryEmpireState, employeeId: string, department: DepartmentId): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  if (!DEPARTMENTS.some((d) => d.id === department)) {
    return { ok: false, reason: "알 수 없는 부서입니다", state };
  }
  if (emp.department === department) {
    return { ok: false, reason: "이미 해당 부서에 소속되어 있습니다", state };
  }
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  const fromLabel = departmentLabel(e.department);
  e.department = department;
  e.role = roleOfDepartment(department);
  e.satisfaction = clamp(e.satisfaction - 3, 0, 100);
  e.efficiency = computeEfficiency(e);
  e.status = recomputeStatus(e, draft);
  const msg = `${e.name} 부서 이동 — ${fromLabel} → ${departmentLabel(department)} (${roleLabel(e.role)})`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 교대 변경 — 주간 / 야간 / 휴식 */
export function setEmployeeShift(state: FactoryEmpireState, employeeId: string, shift: EmployeeShift): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  if (!["day", "night", "rest"].includes(shift)) return { ok: false, reason: "알 수 없는 교대입니다", state };
  if (emp.shift === shift) return { ok: false, reason: "이미 같은 교대입니다", state };
  const draft = cloneState(state);
  const e = draft.employees.find((x) => x.id === employeeId)!;
  const before = e.shift;
  e.shift = shift;
  if (shift === "rest") e.onBreak = false;
  e.status = recomputeStatus(e, draft);
  const label = (s: EmployeeShift) => (s === "day" ? "주간" : s === "night" ? "야간" : "휴식");
  const msg = `${e.name} 교대 변경 — ${label(before)} → ${label(shift)}`;
  appendLog(draft, "facility", msg);
  return { ok: true, state: draft, message: msg };
}

/** 해고 — 퇴직금(일 급여 × 10일) 정산 후 방출 */
export function fireEmployee(state: FactoryEmpireState, employeeId: string): EmployeeOpResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, reason: "직원을 찾을 수 없습니다", state };
  const severance = getEmployeeDailyPay(emp) * EMPLOYEE_ECONOMY.severanceDays;
  if (state.company.cash < severance) {
    return { ok: false, reason: `자금이 부족합니다 (퇴직금 ${formatWon(severance)})`, state };
  }
  const draft = cloneState(state);
  charge(draft, "payroll", severance);
  draft.employees = draft.employees.filter((x) => x.id !== employeeId);
  const msg = `${emp.name} 해고 — ${roleLabel(emp.role)} ${emp.rank} · 퇴직금 ${EMPLOYEE_ECONOMY.severanceDays}일분 ${formatWon(severance)}`;
  appendLog(draft, "facility", msg, -severance);
  return { ok: true, state: draft, cost: severance, message: msg };
}

/** 직원 패널·상세 시트 조작 디스패처 */
export function applyStaffOp(state: FactoryEmpireState, op: StaffOp): EmployeeOpResult {
  switch (op.type) {
    case "hire":
      return hireApplicant(state, op.applicantId);
    case "train":
      return trainEmployee(state, op.employeeId);
    case "promote":
      return promoteEmployee(state, op.employeeId);
    case "raise":
      return negotiateSalary(state, op.employeeId);
    case "fire":
      return fireEmployee(state, op.employeeId);
    case "assign-machine":
      return assignEmployee(state, op.employeeId, op.machineId);
    case "assign-dept":
      return transferEmployee(state, op.employeeId, op.department);
    case "set-shift":
      return setEmployeeShift(state, op.employeeId, op.shift);
    default:
      return { ok: false, reason: "알 수 없는 조작입니다", state };
  }
}

/* ────────────────────────── 상세 시트 · 요약 ────────────────────────── */

export function getEmployeeDetail(s: FactoryEmpireState, employeeId: string): EmployeeDetailView | null {
  const e = s.employees.find((x) => x.id === employeeId);
  if (!e) return null;
  const chk = getPromotionCheck(e);
  const dailyPay = getEmployeeDailyPay(e);
  const expectedDailyPay = getExpectedDailyPay(e);
  const machine = e.assignedMachineId ? s.machines.find((m) => m.id === e.assignedMachineId) : null;
  const trainCost = EMPLOYEE_ECONOMY.trainingCost;
  const trainReason =
    e.skill >= EMPLOYEE_ECONOMY.skillMax
      ? "숙련도 최대 (100)"
      : s.company.cash < trainCost
        ? `자금 부족 (${formatWon(trainCost)})`
        : undefined;
  const substep = Math.max(1000, Math.round((e.salary * EMPLOYEE_ECONOMY.raiseRate) / 1000) * 1000);
  const raiseTarget = e.salary + substep;
  const raiseTargetDaily = e.payType === "daily" ? raiseTarget : Math.round(raiseTarget / 30);
  const severance = dailyPay * EMPLOYEE_ECONOMY.severanceDays;
  const fireReason = s.company.cash < severance ? `자금 부족 (퇴직금 ${formatWon(severance)})` : undefined;
  let warning: string | undefined;
  if (e.dangerHours > 0 || isInDanger(e)) {
    warning =
      e.dangerHours > 0
        ? `퇴사 위험 누적 ${e.dangerHours}시간 / ${EMPLOYEE_ECONOMY.quitHours}시간 — ${e.fatigue >= EMPLOYEE_ECONOMY.dangerFatigue ? "피로도 100 지속" : "만족도 20 미만 지속"}. 급여 협상·휴식으로 해소하세요.`
        : `위험 신호 — ${e.fatigue >= EMPLOYEE_ECONOMY.dangerFatigue ? `피로도 ${Math.round(e.fatigue)}%` : `만족도 ${Math.round(e.satisfaction)}`} (${EMPLOYEE_ECONOMY.warnHours}시간 지속 시 경고)`;
  }
  return {
    employee: e,
    roleLabel: roleLabel(e.role),
    departmentLabel: departmentLabel(e.department),
    statusLabel: statusLabel(e.status),
    statusTone: statusTone(e.status),
    dailyPay,
    expectedDailyPay,
    assignedMachineName: machine ? machine.name : null,
    nextRank: chk.nextRank,
    promoteReady: chk.ready,
    promoteSkillNeed: chk.skillNeed,
    promoteExpNeed: chk.expNeed,
    trainCost,
    trainDisabled: !!trainReason,
    trainReason,
    raiseTarget,
    raiseTargetDaily,
    fireSeverance: severance,
    fireDisabled: !!fireReason,
    fireReason,
    warning,
  };
}

export interface StaffSummary {
  count: number;
  dailyPayroll: number;
  avgSkill: number;
  avgSatisfaction: number;
  avgFatigue: number;
  avgEfficiency: number;
  riskCount: number;
  workingCount: number;
  restingCount: number;
  byDepartment: Record<DepartmentId, number>;
}

export function getStaffSummary(s: Pick<FactoryEmpireState, "employees">): StaffSummary {
  const list = s.employees;
  const n = list.length;
  const sum = (f: (e: EmployeeState) => number) => (n ? list.reduce((a, e) => a + f(e), 0) / n : 0);
  const byDepartment: Record<DepartmentId, number> = { production: 0, quality: 0, maintenance: 0, office: 0 };
  for (const e of list) byDepartment[e.department] += 1;
  return {
    count: n,
    dailyPayroll: getDailyPayrollTotal(s),
    avgSkill: sum((e) => e.skill),
    avgSatisfaction: sum((e) => e.satisfaction),
    avgFatigue: sum((e) => e.fatigue),
    avgEfficiency: sum((e) => e.efficiency),
    riskCount: list.filter((e) => e.status === "resign_risk" || e.dangerHours > 0 || isInDanger(e)).length,
    workingCount: list.filter((e) => e.status === "working").length,
    restingCount: list.filter((e) => e.status === "resting").length,
    byDepartment,
  };
}

/** 기계별 배치 현황 (직원 패널용) */
export function getMachineAssignments(s: FactoryEmpireState): { machine: MachineState; stage: "cut" | "assemble"; employeeNames: string[] }[] {
  return s.machines.map((machine) => ({
    machine,
    stage: getMachineStage(machine.kind),
    employeeNames: s.employees.filter((e) => e.assignedMachineId === machine.id).map((e) => e.name),
  }));
}
