import {
  COMPANY_INITIAL,
  DEMOLISH_REFUND_RATE,
  ECONOMY,
  FACILITIES,
  getMachineStage,
  MACHINE_DEFS,
  PLACEABLES,
  PRODUCT,
  START_DATE,
  TICKS_PER_HOUR,
  TICKS_PER_MINUTE,
  WEEKDAYS_KR,
} from "./constants";
import { getFacilityDef } from "./construction";
import { evaluateMachine } from "./engine";
import { formatDurationMinutes, formatNumber, formatPercent, formatWon } from "./format";
import type {
  FacilityDef,
  FacilityDetail,
  FactoryEmpireState,
  MachineState,
  RuntimeItem,
  Tone,
} from "./types";

/* ────────────────────────── 시계 · 날짜 ────────────────────────── */
export interface ClockView {
  year: number;
  month: number;
  dayOfMonth: number;
  weekday: string;
  dateLabel: string;
  hour: number;
  minute: number;
  timeLabel: string;
  minuteOfDay: number;
  day: number;
}

export function getClockView(s: Pick<FactoryEmpireState, "clock">): ClockView {
  const tickOfDay = s.clock.tickOfDay;
  const minuteOfDay = tickOfDay / TICKS_PER_MINUTE;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = Math.floor(minuteOfDay % 60);
  const d = new Date(Date.UTC(START_DATE.year, START_DATE.month - 1, START_DATE.day + (s.clock.day - 1)));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const dayOfMonth = d.getUTCDate();
  const weekday = WEEKDAYS_KR[d.getUTCDay()];
  return {
    year,
    month,
    dayOfMonth,
    weekday,
    dateLabel: `${year}년 ${month}월 ${dayOfMonth}일 (${weekday})`,
    hour,
    minute,
    timeLabel: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minuteOfDay,
    day: s.clock.day,
  };
}

/* ────────────────────────── 재무 ────────────────────────── */
export function getNetProfit(s: Pick<FactoryEmpireState, "company">): number {
  return s.company.totalRevenue - s.company.totalExpenses;
}

export function getProfitMargin(s: Pick<FactoryEmpireState, "company">): number {
  if (s.company.totalRevenue <= 0) return 0;
  return getNetProfit(s) / s.company.totalRevenue;
}

export function getUnitMargin(): { revenue: number; cost: number; margin: number; rate: number } {
  const cost = PRODUCT.materialCost + PRODUCT.processingCost + PRODUCT.assemblyCost;
  const margin = PRODUCT.unitPrice - cost;
  return { revenue: PRODUCT.unitPrice, cost, margin, rate: margin / PRODUCT.unitPrice };
}

/* ────────────────────────── 기계 ────────────────────────── */
export function getMachineByFacility(s: FactoryEmpireState, facilityId: string): MachineState | undefined {
  return s.machines.find((m) => m.facilityId === facilityId);
}

export function getMachineByKind(s: FactoryEmpireState, kind: MachineState["kind"]): MachineState | undefined {
  return s.machines.find((m) => m.kind === kind);
}

export function getMachineStatus(
  s: FactoryEmpireState,
  m: MachineState,
): { status: "running" | "starved" | "blocked" | "off"; label: string; tone: Tone } {
  const ev = evaluateMachine(s, m);
  switch (ev.status) {
    case "running":
      return { status: "running", label: "가동 중", tone: "good" };
    case "starved":
      return {
        status: "starved",
        label: getMachineStage(m.kind) === "cut" ? "자재 부족" : "반제품 대기",
        tone: "warn",
      };
    case "blocked":
      return {
        status: "blocked",
        label: getMachineStage(m.kind) === "cut" ? "반제품 적재 초과" : "출하 대기",
        tone: "warn",
      };
    default:
      return { status: "off", label: "정지", tone: "neutral" };
  }
}

export function getMachineProgress(m: MachineState): number {
  return m.cycleTicks > 0 ? m.progressTicks / m.cycleTicks : 0;
}

/** 최근 1게임 시간(240틱)당 생산량 추정 — 최소 경과 시간으로 보정 */
export function getUnitsPerHour(s: FactoryEmpireState): number {
  const elapsedMinutes = s.clock.elapsedTicks / TICKS_PER_MINUTE;
  if (elapsedMinutes <= 0) return 0;
  const hours = Math.max(elapsedMinutes / 60, 1 / 60);
  return s.production.unitsProduced / Math.min(hours, elapsedMinutes / 60 || 1);
}

/** 시간당 생산량(최근 구간 평균) — 경과 1시간 미만이면 경과 시간 기준 */
export function getThroughputPerHour(s: FactoryEmpireState): number {
  const elapsedMinutes = s.clock.elapsedTicks / TICKS_PER_MINUTE;
  if (elapsedMinutes <= 0) return 0;
  const hours = Math.max(elapsedMinutes, 1) / 60;
  return s.production.unitsProduced / hours;
}

/* ────────────────────────── 시설 상세 ────────────────────────── */
function statusChip(label: string, tone: Tone): { label: string; tone: Tone } {
  return { label, tone };
}

function getPlacedDetail(s: FactoryEmpireState, builtId: string, def: FacilityDef): FacilityDetail | null {
  const obj = s.built.find((b) => b.id === builtId);
  if (!obj) return null;
  const pd = PLACEABLES[obj.kind];
  const refund = Math.floor(obj.purchasePrice * DEMOLISH_REFUND_RATE);
  const base = { def, placed: true };
  const demolish = {
    id: "demolish" as const,
    label: `철거 · 50% 환급 ${formatWon(refund)}`,
    targetId: obj.id,
    refund,
  };
  if (obj.machineId) {
    const m = s.machines.find((x) => x.id === obj.machineId);
    if (!m) return null;
    const mood = getMachineStatus(s, m);
    const progress = getMachineProgress(m);
    const isCut = getMachineStage(m.kind) === "cut";
    const runtime: RuntimeItem[] = [
      { label: "현재 사이클", value: `${m.progressTicks} / ${m.cycleTicks} 틱 (${formatPercent(progress)})` },
      { label: "누적 생산", value: `${formatNumber(m.unitsDone)}개` },
      { label: "누적 가동", value: formatDurationMinutes(m.runtimeTicks / TICKS_PER_MINUTE) },
      {
        label: isCut ? "투입 자재 / 산출 반제품" : "투입 반제품 / 산출 완제품",
        value: isCut
          ? `자재 ${formatNumber(s.inventory.rawMaterial)}개 → 반제품 ${formatNumber(s.inventory.cutParts)}개`
          : `반제품 ${formatNumber(s.inventory.cutParts)}개 → 완제품 ${formatNumber(s.inventory.finishedGoods)}개`,
      },
      { label: "사이클 타임", value: `${(m.cycleTicks / TICKS_PER_MINUTE).toFixed(2)}분 / 개` },
      { label: "설치 위치", value: `X ${obj.x.toFixed(1)}m · Z ${obj.z.toFixed(1)}m · ${obj.rot * 90}°` },
      { label: "구매가 · 예상 환급", value: `${formatWon(obj.purchasePrice)} · ${formatWon(refund)}` },
    ];
    return {
      ...base,
      statusLabel: mood.label,
      statusTone: mood.tone,
      runtime,
      progress: { value: progress, label: `${Math.round(progress * 100)}%` },
      action: { id: "toggle-machine", label: m.enabled ? "가동 중지" : "가동 재개", targetId: m.id },
      demolish,
    };
  }
  return {
    ...base,
    statusLabel: "정상",
    statusTone: "good",
    runtime: [
      { label: "설치 항목", value: pd.name },
      { label: "설치 위치", value: `X ${obj.x.toFixed(1)}m · Z ${obj.z.toFixed(1)}m · ${obj.rot * 90}°` },
      { label: "설치일", value: `${obj.installedDay}일차` },
      { label: "구매가", value: formatWon(obj.purchasePrice) },
      { label: "철거 환급 (50%)", value: formatWon(refund) },
    ],
    demolish,
  };
}

export function getFacilityDetail(s: FactoryEmpireState, id: string): FacilityDetail | null {
  const def = getFacilityDef(s, id);
  if (!def) return null;
  if (s.built.some((b) => b.id === id)) return getPlacedDetail(s, id, def);

  const base = { def };
  switch (id) {
    case "machine-cutter-1":
    case "machine-assembler-1": {
      const m = s.machines.find((x) => x.facilityId === id);
      if (!m) return null;
      const mood = getMachineStatus(s, m);
      const def2 = MACHINE_DEFS[m.kind as "cutter" | "assembler"];
      const progress = getMachineProgress(m);
      const runtime: RuntimeItem[] = [
        { label: "현재 사이클", value: `${m.progressTicks} / ${m.cycleTicks} 틱 (${formatPercent(progress)})` },
        { label: "누적 생산", value: `${formatNumber(m.unitsDone)}개` },
        { label: "누적 가동", value: formatDurationMinutes(m.runtimeTicks / TICKS_PER_MINUTE) },
        {
          label: m.kind === "cutter" ? "투입 자재 / 산출 반제품" : "투입 반제품 / 산출 완제품",
          value:
            m.kind === "cutter"
              ? `자재 ${formatNumber(s.inventory.rawMaterial)}개 → 반제품 ${formatNumber(s.inventory.cutParts)}개`
              : `반제품 ${formatNumber(s.inventory.cutParts)}개 → 완제품 ${formatNumber(s.inventory.finishedGoods)}개`,
        },
        { label: "사이클 타임", value: `${def2.cycleMinutes.toFixed(1)}분 / 개` },
      ];
      return {
        ...base,
        statusLabel: mood.label,
        statusTone: mood.tone,
        runtime,
        progress: { value: progress, label: `${Math.round(progress * 100)}%` },
        action: {
          id: "toggle-machine",
          label: m.enabled ? "가동 중지" : "가동 재개",
          targetId: m.id,
        },
      };
    }
    case "zone-receiving": {
      const raw = s.inventory.rawMaterial;
      const chip =
        raw <= ECONOMY.reorderThreshold
          ? statusChip("발주 임박", "warn")
          : raw <= ECONOMY.reorderThreshold + 20
            ? statusChip("재고 주의", "warn")
            : statusChip("정상", "good");
      return {
        ...base,
        statusLabel: chip.label,
        statusTone: chip.tone,
        runtime: [
          { label: "원자재 재고", value: `${formatNumber(raw)}개 / ${ECONOMY.rawCapacity}개`, tone: chip.tone },
          { label: "자동 발주 기준", value: `${ECONOMY.reorderThreshold}개 이하` },
          { label: "입고 단위", value: `${ECONOMY.deliverySize}개 · ${formatWon(ECONOMY.deliverySize * PRODUCT.materialCost)}` },
          { label: "누적 입고", value: `${s.production.deliveriesReceived}회` },
          { label: "자재 단가", value: `${formatWon(PRODUCT.materialCost)} / 개` },
        ],
      };
    }
    case "zone-shipping": {
      const fin = s.inventory.finishedGoods;
      const remain = PRODUCT.batchSize - fin;
      const full = fin >= PRODUCT.batchSize;
      const chip = full ? statusChip("출하 가능", "good") : statusChip("배치 적재 중", "info");
      return {
        ...base,
        statusLabel: chip.label,
        statusTone: chip.tone,
        runtime: [
          { label: "완제품 재고", value: `${fin}개 / 배치 ${PRODUCT.batchSize}개` },
          { label: "다음 출하까지", value: `${remain}개 남음` },
          { label: "누적 출하", value: `${formatNumber(s.production.unitsShipped)}개 (${s.production.batchesShipped}배치)` },
          { label: "배치당 매출", value: formatWon(PRODUCT.batchSize * PRODUCT.unitPrice) },
          { label: "최근 배치 매출", value: formatWon(s.production.lastBatchRevenue) },
        ],
        progress: { value: fin / PRODUCT.batchSize, label: `${fin}/${PRODUCT.batchSize}` },
      };
    }
    case "room-office":
      return {
        ...base,
        statusLabel: "정상",
        statusTone: "good",
        runtime: [
          { label: "사용 인원", value: COMPANY_INITIAL.representative },
          { label: "경과 일수", value: `${s.clock.day}일차 (${getClockView(s).dateLabel})` },
          { label: "집기", value: "책상 · 의자 · 모니터 · 서류함 · 화이트보드" },
          { label: "현재 상태", value: "대표 재실" },
        ],
      };
    case "room-break":
      return {
        ...base,
        statusLabel: "정상",
        statusTone: "good",
        runtime: [
          { label: "사용 인원", value: "현장 작업자 2명" },
          { label: "가구", value: "테이블 1 · 의자 4 · 사물함 4칸" },
          { label: "비품", value: "자판기 1 · 정수기 1 · 벽시계" },
          { label: "정리 상태", value: "양호" },
        ],
      };
    case "workbench-1":
      return {
        ...base,
        statusLabel: "정리됨",
        statusTone: "good",
        runtime: [
          { label: "비치 공구", value: "바이스 1 · 공구함 1 · 부품함 4" },
          { label: "정리 상태", value: "공구 제자리" },
          { label: "용도", value: "소형 부품 수작업 · 게이지 측정" },
        ],
      };
    case "door-shutter": {
      const open = s.facilities.shutterOpen;
      return {
        ...base,
        statusLabel: open ? "열림" : "닫힘",
        statusTone: open ? "good" : "neutral",
        runtime: [
          { label: "셔터 상태", value: open ? "열림 — 차량·보행자 통행 가능" : "닫힘 — 통행 차단", tone: open ? "good" : "neutral" },
          { label: "개방 높이", value: open ? "4.6 m (전개)" : "0 m" },
          { label: "최근 조작", value: "수동 스위치 (상세 패널)" },
        ],
        action: {
          id: "toggle-shutter",
          label: open ? "셔터 닫기" : "셔터 열기",
        },
      };
    }
    case "zone-dock": {
      const open = s.facilities.shutterOpen;
      return {
        ...base,
        statusLabel: open ? "상하차 가능" : "대기",
        statusTone: open ? "good" : "info",
        runtime: [
          { label: "상차 트럭", value: "5톤 박스 트럭 1대 정차 중" },
          { label: "셔터 상태", value: open ? "열림" : "닫힘", tone: open ? "good" : "neutral" },
          { label: "연결 셔터", value: "대형 셔터 출입문 (폭 5.0 m)" },
          { label: "누적 출하 배치", value: `${s.production.batchesShipped}배치 (${formatNumber(s.production.unitsShipped)}개)` },
        ],
      };
    }
    case "zone-parking":
      return {
        ...base,
        statusLabel: "여유",
        statusTone: "good",
        runtime: [
          { label: "주차 차량", value: "2대 / 4면 (점유율 50%)" },
          { label: "주차 차량 정보", value: "승용 세단 2대 (임직원)" },
          { label: "출입", value: "남측 정문 게이트 경유" },
        ],
      };
    default:
      return null;
  }
}

/* ────────────────────────── 목록 · 요약 ────────────────────────── */
export function getMachinesByFacility(s: FactoryEmpireState) {
  return s.machines
    .map((m) => {
      const def = getFacilityDef(s, m.facilityId);
      return def ? { def, machine: m, status: getMachineStatus(s, m) } : null;
    })
    .filter((x): x is { def: FacilityDef; machine: MachineState; status: ReturnType<typeof getMachineStatus> } => !!x);
}

export function getFinanceSummary(s: FactoryEmpireState) {
  const b = s.company.expenseBreakdown;
  const revenue = s.company.totalRevenue;
  const expenses = s.company.totalExpenses;
  const profit = revenue - expenses;
  const rows = [
    { key: "material", label: "원자재비", amount: b.material },
    { key: "processing", label: "가공비 (전력·소모품)", amount: b.processing },
    { key: "assembly", label: "조립비 (직무·공압)", amount: b.assembly },
    { key: "utilities", label: "관리·전기료", amount: b.utilities },
    { key: "rent", label: "임대료", amount: b.rent },
    { key: "capital", label: "시설·기계 투자", amount: b.capital ?? 0 },
  ];
  return { revenue, expenses, profit, rows, margin: revenue > 0 ? profit / revenue : 0 };
}

/** 경과 시간(게임 분) */
export function getElapsedMinutes(s: FactoryEmpireState): number {
  return s.clock.elapsedTicks / TICKS_PER_MINUTE;
}

/** 경과 게임 시간(시) */
export function getElapsedHours(s: FactoryEmpireState): number {
  return s.clock.elapsedTicks / TICKS_PER_HOUR;
}
