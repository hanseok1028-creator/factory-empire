"use client";

import { useEffect, useRef, useState } from "react";
import { COMPANY_INITIAL, ECONOMY, getGraphicsProfile, GRAPHICS_PRESETS, PRODUCT, ROADMAP, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE } from "@/lib/sim/constants";
import { getBuildingBounds } from "@/lib/sim/layout";
import type { LayoutMode } from "./TopBar";
import { formatDurationMinutes, formatNumber, formatSignedWon, formatWon } from "@/lib/sim/format";
import {
  getAverageDesignDefectRate,
  getClockView,
  getCurrentPowerKw,
  getDailyMaintenanceCost,
  getElapsedMinutes,
  getFinanceSummary,
  getMachineProgress,
  getMachineStatus,
  getNetProfit,
  getObservedDefectRate,
  getThroughputPerHour,
  getUnitMargin,
  getUtilization,
} from "@/lib/sim/selectors";
import { getDailyPayrollTotal, getStaffSummary } from "@/lib/sim/employees";
import type { CameraMode, FactoryEmpireState, GraphicsPreset, SettingsState, Tone } from "@/lib/sim/types";
import type { SlotMeta } from "@/lib/save/saveManager";
import { Icon, type IconName } from "./Icons";
import { ToneChip } from "./LeftMenu";

export type ModalId = "company" | "finance" | "contacts" | "logistics" | "stats" | "settings";

interface ModalHostProps {
  modal: ModalId;
  state: FactoryEmpireState;
  isMobile: boolean;
  layout?: LayoutMode;
  slots: SlotMeta[];
  onClose: () => void;
  onSaveSlot: (slot: number) => void;
  onLoadSlot: (slot: number) => void;
  onDeleteSlot: (slot: number) => void;
  onExport: () => void;
  onImportFile: (file: File) => void;
  onSettingChange: (partial: Partial<SettingsState>) => void;
  onResetGame: () => void;
}

const MODAL_META: Record<ModalId, { title: string; subtitle: string; icon: IconName }> = {
  company: { title: "기업 관리", subtitle: "한빛정밀 · 기업 현황과 14단계 로드맵 (Phase 1~6 완료)", icon: "company" },
  finance: { title: "재무", subtitle: "매출 · 비용 · 손익 요약 (실시간)", icon: "finance" },
  contacts: { title: "거래처", subtitle: "기본 판로 현황 + Phase 10 예정 안내", icon: "contacts" },
  logistics: { title: "물류", subtitle: "재고 · 도크 현황 + Phase 11 예정 안내", icon: "logistics" },
  stats: { title: "통계", subtitle: "생산 · 설비 · 이벤트 로그", icon: "stats" },
  settings: { title: "설정", subtitle: "카메라 · 저장 슬롯 · 자동 저장 · 그래픽 프리셋 · 소리", icon: "settings" },
};

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[var(--good)]",
  warn: "text-[var(--amber)]",
  bad: "text-[var(--bad)]",
  info: "text-[var(--cyan)]",
  neutral: "text-[var(--text)]",
};

function formatEventTime(tick: number): string {
  const total = 8 * TICKS_PER_HOUR + tick;
  const day = Math.floor(total / TICKS_PER_DAY) + 1;
  const tod = ((total % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;
  const hh = Math.floor(tod / TICKS_PER_HOUR);
  const mm = Math.floor((tod % TICKS_PER_HOUR) / TICKS_PER_MINUTE);
  return `${day}일차 ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function formatSavedAt(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* ────────────────────────── 공용 조각 ────────────────────────── */
function Modal({
  meta,
  onClose,
  isMobile,
  children,
}: {
  meta: { title: string; subtitle: string; icon: IconName };
  onClose: () => void;
  isMobile: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 flex items-end justify-center md:items-center" data-testid="modal-backdrop">
      <div className="animate-fade absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-label={meta.title}
        data-testid="modal"
        data-modal-kind={meta.title}
        className={`glass-solid animate-sheet relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl md:max-h-[84vh] md:w-[min(760px,92vw)] md:animate-toast md:rounded-2xl ${
          isMobile ? "" : ""
        }`}
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-white/8 px-4 md:h-16 md:px-5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-[var(--amber)]">
            <Icon name={meta.icon} size={18} />
          </div>
          <div className="min-w-0 leading-tight">
            <div data-testid="modal-title" className="text-[15px] font-extrabold md:text-[16px]">
              {meta.title}
            </div>
            <div className="truncate text-[10.5px] text-[var(--muted)]">{meta.subtitle}</div>
          </div>
          <button
            data-testid="modal-close"
            onClick={onClose}
            className="hud-btn ml-auto grid h-9 w-9 place-items-center rounded-lg text-[var(--muted)] hover:bg-white/8 hover:text-white"
            aria-label="닫기"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4 md:p-5">{children}</div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  sub,
  testId,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "amber" | "cyan" | "plain";
  sub?: string;
  testId?: string;
}) {
  const color =
    tone === "good"
      ? "text-[var(--good)]"
      : tone === "bad"
        ? "text-[var(--bad)]"
        : tone === "amber"
          ? "text-[var(--amber-strong)]"
          : tone === "cyan"
            ? "text-[var(--cyan)]"
            : "text-[var(--text)]";
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
      <div className="text-[10.5px] font-semibold text-[var(--muted)]">{label}</div>
      <div data-testid={testId} className={`font-num mt-1 text-[17px] font-extrabold leading-tight md:text-[19px] ${color}`}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[10px] text-[var(--dim)]">{sub}</div>}
    </div>
  );
}

function PhaseBanner({ phase, title, desc }: { phase: number; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber)]/[0.07] px-3.5 py-3" data-testid="planned-banner">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--amber)]/40 bg-[var(--amber)]/10 text-[var(--amber)]">
        <Icon name="lock" size={14} />
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-[var(--amber)]/45 bg-[var(--amber)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--amber)]">
            Phase {phase} 예정
          </span>
          <span className="text-[12.5px] font-bold text-[var(--text)]">{title}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">{desc}</p>
      </div>
    </div>
  );
}

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3.5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11.5px] font-bold tracking-wide text-[var(--muted)]">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

function KV({ k, v, tone }: { k: string; v: string; tone?: Tone }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 py-1.5 last:border-b-0">
      <span className="shrink-0 text-[11.5px] text-[var(--muted)]">{k}</span>
      <span className={`font-num text-right text-[12px] font-semibold ${tone ? TONE_TEXT[tone] : "text-[var(--text)]"}`}>{v}</span>
    </div>
  );
}

/* ────────────────────────── 모달 묶음 ────────────────────────── */
export default function ModalHost(props: ModalHostProps) {
  const { modal, state, isMobile, onClose } = props;
  const meta = MODAL_META[modal];
  return (
    <Modal meta={meta} onClose={onClose} isMobile={isMobile}>
      {modal === "company" && <CompanyContent state={state} />}
      {modal === "finance" && <FinanceContent state={state} />}
      {modal === "contacts" && <ContactsContent state={state} />}
      {modal === "logistics" && <LogisticsContent state={state} />}
      {modal === "stats" && <StatsContent state={state} />}
      {modal === "settings" && <SettingsContent {...props} />}
    </Modal>
  );
}

/* ────────────────────────── 기업 관리 ────────────────────────── */
function CompanyContent({ state }: { state: FactoryEmpireState }) {
  const clock = getClockView(state);
  const profit = getNetProfit(state);
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-gradient-to-br from-[#1a2a3f] to-[#101a26] p-4 md:flex-row md:items-center">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--amber)] text-xl font-black text-[#14181d] shadow-[0_0_22px_rgba(245,185,59,0.3)]">
          HB
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[18px] font-extrabold">한빛정밀</h3>
            <span className="rounded-md border border-[var(--cyan)]/40 bg-[var(--cyan)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--cyan)]">
              Tier 1 · 소규모 임대 공장
            </span>
            <span className="rounded-md border border-[var(--good)]/40 bg-[var(--good)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--good)]">
              정상 가동
            </span>
          </div>
          <div className="mt-1 text-[11.5px] text-[var(--muted)]">{COMPANY_INITIAL.address}</div>
          <div className="mt-0.5 text-[11px] text-[var(--dim)]">
            창업일 {COMPANY_INITIAL.foundedDate} · 현재 {clock.dateLabel} {clock.timeLabel} ({state.clock.day}일차)
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="보유 자금" value={formatWon(state.company.cash)} tone="amber" />
        <Stat label="누적 매출" value={formatWon(state.company.totalRevenue)} tone="cyan" />
        <Stat label="누적 비용" value={formatWon(state.company.totalExpenses)} />
        <Stat label="순이익" value={`${profit >= 0 ? "+" : "-"}${formatWon(Math.abs(profit))}`} tone={profit >= 0 ? "good" : "bad"} />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card title="공장 제원">
          <KV k="공장명" v="한빛정밀 제1공장" />
          <KV
            k="임대 면적"
            v={((): string => {
              const b = getBuildingBounds(state.expansion);
              return `${b.width}m × ${b.depth}m · ${b.area}㎡ (1동)${state.expansion.east || state.expansion.north ? " · 증축" : ""}`;
            })()}
          />
          <KV k="설비" v={`기계 ${state.machines.length}대 · 설치 시설 ${state.built.length}개 · 컨베이어 1`} />
          <KV k="직원" v={`${getStaffSummary(state).count}명 (일 급여 ${formatWon(getDailyPayrollTotal(state))}/일) · 3D 작업자 ${getStaffSummary(state).count}명`} />
          <KV k="구역" v="입고 존 · 생산 라인 · 출하 존 · 사무실 · 휴게실" />
          <KV k="야드" v="주차장 4면 · 상하차 도크 · 5톤 트럭 1대" />
        </Card>
        <Card title="운영 요약">
          <KV k="생산 제품" v={`${PRODUCT.code} ${PRODUCT.shortName}`} />
          <KV k="누적 생산 / 출하" v={`${formatNumber(state.production.unitsProduced)}개 / ${formatNumber(state.production.unitsShipped)}개`} />
          <KV k="원자재 자동 발주" v={`${state.production.deliveriesReceived}회 (100개 단위) · ${state.inventory.autoOrder ? "켜짐" : "꺼짐(수동)"}`} />
          <KV k="셔터 출입문" v={state.facilities.shutterOpen ? "열림" : "닫힘"} tone={state.facilities.shutterOpen ? "good" : "neutral"} />
        </Card>
      </div>

      <Card title="개발 로드맵 — 14단계 (Phase 1~6 구현 완료)">
        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {ROADMAP.map((p) => {
            const done = p.status === "done";
            return (
              <div
                key={p.phase}
                className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 ${
                  done ? "border-[var(--good)]/25 bg-[var(--good)]/[0.06]" : "border-white/6 bg-white/[0.02]"
                }`}
              >
                <span
                  className={`font-num mt-0.5 grid h-5 w-9 shrink-0 place-items-center rounded text-[10px] font-bold ${
                    done ? "bg-[var(--good)]/20 text-[var(--good)]" : "bg-white/5 text-[var(--dim)]"
                  }`}
                >
                  P{p.phase}
                </span>
                <div className="min-w-0">
                  <div className={`text-[11.5px] font-bold ${done ? "text-[var(--text)]" : "text-[var(--muted)]"}`}>
                    {p.title}
                    {!done && <span className="ml-1.5 text-[9.5px] font-semibold text-[var(--dim)]">예정</span>}
                  </div>
                  <div className="text-[10px] leading-snug text-[var(--dim)]">{p.summary}</div>
                </div>
                {done && <Icon name="check" size={13} className="ml-auto mt-0.5 shrink-0 text-[var(--good)]" />}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────── 재무 ────────────────────────── */
function FinanceContent({ state }: { state: FactoryEmpireState }) {
  const fin = getFinanceSummary(state);
  const margin = getUnitMargin();
  const maxRow = Math.max(...fin.rows.map((r) => r.amount), 1);
  const finEvents = state.eventLog.filter((e) => e.amount !== undefined).slice(0, 14);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="보유 자금" value={formatWon(state.company.cash)} tone="amber" testId="finance-cash" />
        <Stat label="누적 매출" value={formatWon(fin.revenue)} tone="cyan" testId="finance-revenue" />
        <Stat label="누적 비용" value={formatWon(fin.expenses)} testId="finance-expenses" />
        <Stat
          label="순이익"
          value={`${fin.profit >= 0 ? "+" : "-"}${formatWon(Math.abs(fin.profit))}`}
          tone={fin.profit >= 0 ? "good" : "bad"}
          sub={fin.revenue > 0 ? `이익률 ${(fin.margin * 100).toFixed(1)}%` : "매출 발생 전"}
          testId="finance-profit"
        />
      </div>

      <Card title="비용 구성 (누적)">
        <div className="space-y-2.5">
          {fin.rows.map((r) => {
            const pct = fin.expenses > 0 ? (r.amount / fin.expenses) * 100 : 0;
            return (
              <div key={r.key}>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--muted)]">{r.label}</span>
                  <span className="font-num font-semibold">
                    {formatWon(r.amount)} <span className="text-[10px] text-[var(--dim)]">({pct.toFixed(0)}%)</span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--cyan)]/70 to-[var(--cyan)]"
                    style={{ width: `${Math.max(r.amount > 0 ? 3 : 0, (r.amount / maxRow) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card title="개당 수익성 (HB-100)">
          <KV k="판매 단가" v={formatWon(margin.revenue)} />
          <KV k="원자재비" v={formatWon(PRODUCT.materialCost)} />
          <KV k="가공비 (절단)" v={formatWon(PRODUCT.processingCost)} />
          <KV k="조립비 (조립)" v={formatWon(PRODUCT.assemblyCost)} />
          <KV k="개당 마진" v={`${formatWon(margin.margin)} (${Math.round(margin.rate * 100)}%)`} tone="good" />
          <KV k="고정비" v={`임대 ${formatWon(ECONOMY.rentPerDay)}/일 · 관리·전기 ${formatWon(ECONOMY.utilitiesPerHour)}/시간`} />
          <KV
            k="설비 전력·유지보수 (실측)"
            v={`전력 ${formatWon(state.company.expenseBreakdown.power)} · 정비 ${formatWon(state.company.expenseBreakdown.maintenance)} · 일 유지보수 ${formatWon(getDailyMaintenanceCost(state))}`}
          />
          <KV
            k="인건비 (급여·채용·교육)"
            v={`누적 ${formatWon(state.company.expenseBreakdown.payroll)} · 일 급여 ${formatWon(getDailyPayrollTotal(state))}/일`}
          />
        </Card>
        <Card title="최근 재무 이벤트" right={<span className="text-[10px] text-[var(--dim)]">최신 14건</span>}>
          {finEvents.length === 0 ? (
            <div className="py-4 text-center text-[11.5px] text-[var(--dim)]">아직 기록된 재무 이벤트가 없습니다.</div>
          ) : (
            <div className="scroll-thin max-h-[190px] space-y-1 overflow-y-auto pr-1">
              {finEvents.map((e) => (
                <div key={e.id} className="flex items-start justify-between gap-2 rounded-lg bg-black/20 px-2 py-1.5">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-[var(--muted)]">{e.message}</div>
                    <div className="font-num text-[9.5px] text-[var(--dim)]">{formatEventTime(e.tick)}</div>
                  </div>
                  <span className={`font-num shrink-0 text-[11.5px] font-bold ${(e.amount ?? 0) >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
                    {formatSignedWon(e.amount ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ────────────────────────── 거래처 ────────────────────────── */
function ContactsContent({ state }: { state: FactoryEmpireState }) {
  return (
    <div className="space-y-3">
      <PhaseBanner
        phase={10}
        title="거래처 · 계약 · 수주 시스템"
        desc="거래처별 단가 협상, 납기 계약, 신뢰도·등급, 수주 보드가 추가됩니다. 지금은 기본 판로 1곳으로 자동 출하·정산됩니다."
      />
      <Card title="현재 기본 판로 (Phase 2 구현)">
        <div className="flex flex-col gap-3 rounded-xl bg-black/25 p-3 md:flex-row md:items-center">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--cyan)]/15 text-[var(--cyan)]">
            <Icon name="contacts" size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-bold">한빛기계상사</span>
              <span className="rounded-md border border-white/12 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">기본 거래처</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)]">
              완제품 5개 배치 단위 자동 출하 · 개당 {formatWon(PRODUCT.unitPrice)} · 배치당 {formatWon(PRODUCT.batchSize * PRODUCT.unitPrice)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-[var(--dim)]">누적 출하</div>
            <div className="font-num text-[15px] font-extrabold text-[var(--cyan)]">
              {state.production.batchesShipped}배치 · {formatNumber(state.production.unitsShipped)}개
            </div>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] md:grid-cols-3">
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">최근 배치 매출</div>
            <div className="font-num mt-0.5 font-bold">{formatWon(state.production.lastBatchRevenue)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">출하 대기 완제품</div>
            <div className="font-num mt-0.5 font-bold">{state.inventory.finishedGoods} / {PRODUCT.batchSize}개</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">누적 매출</div>
            <div className="font-num mt-0.5 font-bold text-[var(--cyan)]">{formatWon(state.company.totalRevenue)}</div>
          </div>
        </div>
      </Card>
      <Card title="Phase 10에서 추가될 기능 (예정)">
        <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {["거래처 등급 · 신뢰도 관리", "납기 계약과 위약금", "단가 협상 · 다품종 수주", "신규 거래처 개척", "수주 보드와 생산 계획 연동"].map((t) => (
            <li key={t} className="flex items-center gap-2 rounded-lg border border-dashed border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-[var(--muted)]">
              <Icon name="lock" size={12} className="text-[var(--dim)]" />
              {t}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ────────────────────────── 물류 ────────────────────────── */
function LogisticsContent({ state }: { state: FactoryEmpireState }) {
  return (
    <div className="space-y-3">
      <PhaseBanner
        phase={11}
        title="물류 · 창고 · 운송 관리"
        desc="창고 확장, 배송 스케줄, 트럭 배차와 운송비, 안전재고 설정이 추가됩니다. 지금은 자동 발주(100개)와 자동 출하(5개 배치)로 운영됩니다."
      />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label={`원자재 (정원 ${ECONOMY.rawCapacity})`} value={`${formatNumber(state.inventory.rawMaterial)}개`} tone="amber" sub={`재발주 기준 ${ECONOMY.reorderThreshold}개`} />
        <Stat label={`반제품 (정원 ${ECONOMY.cutPartsCapacity})`} value={`${formatNumber(state.inventory.cutParts)}개`} tone="cyan" sub="절단기 → 조립기" />
        <Stat label={`완제품 (배치 ${PRODUCT.batchSize})`} value={`${state.inventory.finishedGoods}개`} tone="good" sub={`누적 출하 ${formatNumber(state.production.unitsShipped)}개`} />
        <Stat label="자동 입고" value={`${state.production.deliveriesReceived}회`} sub={`${ECONOMY.deliverySize}개 · ${formatWon(ECONOMY.deliverySize * PRODUCT.materialCost)} · 수동 ${state.production.manualOrders}회`} />
      </div>
      <Card title="도크 · 출하 설비 현황 (Phase 2 구현)">
        <KV k="대형 셔터 출입문" v={state.facilities.shutterOpen ? "열림 — 통행 가능" : "닫힘 — 통행 차단"} tone={state.facilities.shutterOpen ? "good" : "neutral"} />
        <KV k="상차 트럭" v="5톤 박스 트럭 1대 정차 중 (상하차 도크)" />
        <KV k="자동 발주 규칙" v={`${state.inventory.autoOrder ? `${ECONOMY.reorderThreshold}개 이하 → ${ECONOMY.deliverySize}개 입고` : "꺼짐 — 생산 메뉴·입고 존에서 수동 발주"}`} />
        <KV k="자동 출하 규칙" v={`완제품 ${PRODUCT.batchSize}개 누적 → ${formatWon(PRODUCT.batchSize * PRODUCT.unitPrice)} 정산`} />
        <KV k="누적 출하 배치" v={`${state.production.batchesShipped}배치 (${formatNumber(state.production.unitsShipped)}개)`} />
      </Card>
      <Card title="Phase 11에서 추가될 기능 (예정)">
        <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {["창고 확장 · 자동 창고 랙", "배송 스케줄 · 트럭 배차", "운송비 · 유류비 관리", "안전재고 · 발주 정책 설정", "입출고 이력 관리"].map((t) => (
            <li key={t} className="flex items-center gap-2 rounded-lg border border-dashed border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-[var(--muted)]">
              <Icon name="lock" size={12} className="text-[var(--dim)]" />
              {t}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ────────────────────────── 통계 ────────────────────────── */
function StatsContent({ state }: { state: FactoryEmpireState }) {
  const elapsedMin = getElapsedMinutes(state);
  const throughput = state.clock.elapsedTicks > 0 ? getThroughputPerHour(state) : 0;
  const utilization = getUtilization(state);
  const observedDefect = getObservedDefectRate(state);
  const designDefect = getAverageDesignDefectRate(state);
  const currentKw = getCurrentPowerKw(state);
  const maintenanceDay = getDailyMaintenanceCost(state);
  const typeColor: Record<string, string> = {
    shipment: "bg-[var(--good)]",
    delivery: "bg-[var(--cyan)]",
    finance: "bg-[var(--amber)]",
    facility: "bg-[var(--amber)]",
    system: "bg-[var(--muted)]",
    info: "bg-[var(--dim)]",
    production: "bg-[var(--good)]",
  };
  const log = state.eventLog.slice(0, 18);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="누적 생산 (양품)" value={`${formatNumber(state.production.unitsProduced)}개`} tone="cyan" />
        <Stat label="누적 출하" value={`${formatNumber(state.production.unitsShipped)}개`} sub={`${state.production.batchesShipped}배치`} tone="good" />
        <Stat label="시간당 생산량" value={`${throughput.toFixed(1)}개/h`} sub={elapsedMin > 0 ? `누적 평균 · 경과 ${formatDurationMinutes(elapsedMin)}` : "가동 대기"} />
        <Stat label="경과 게임 시간" value={`${state.clock.day}일차`} sub={`${formatDurationMinutes(elapsedMin)} 경과`} tone="amber" />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase5">
        <Stat
          label="불량률 (실측 / 설계)"
          value={`${(observedDefect * 100).toFixed(2)}%`}
          sub={`누적 불량 ${formatNumber(state.production.defects)} / 검사 ${formatNumber(state.production.inspected)}개 · 설계 ${(designDefect * 100).toFixed(2)}%`}
          tone={observedDefect > designDefect * 1.5 ? "bad" : "plain"}
          testId="stats-defect-rate"
        />
        <Stat
          label="설비 가동률"
          value={`${(utilization * 100).toFixed(1)}%`}
          sub={`${state.machines.length}대 · 누적 가동 ${formatDurationMinutes(state.machines.reduce((n, m) => n + m.runtimeTicks, 0) / 4)}`}
          tone="cyan"
          testId="stats-utilization"
        />
        <Stat
          label="전력 소비"
          value={`${currentKw.toFixed(1)} kW`}
          sub={`누적 ${state.production.powerKwh.toFixed(1)} kWh · 전력비 ${formatWon(state.company.expenseBreakdown.power)}`}
          tone="amber"
          testId="stats-power"
        />
        <Stat
          label="유지보수·정비비"
          value={formatWon(state.company.expenseBreakdown.maintenance)}
          sub={`일 유지보수 ${formatWon(maintenanceDay)}/일 · 고장 ${state.machines.filter((m) => m.broken).length}대`}
          testId="stats-maintenance"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase6">
        <Stat
          label="재직 직원"
          value={`${getStaffSummary(state).count}명`}
          sub={`근무 ${getStaffSummary(state).workingCount} · 휴식 ${getStaffSummary(state).restingCount} · 위험 ${getStaffSummary(state).riskCount}`}
          tone="cyan"
          testId="stats-staff-count"
        />
        <Stat
          label="인건비 (누적 / 일)"
          value={formatWon(state.company.expenseBreakdown.payroll)}
          sub={`일 급여 ${formatWon(getDailyPayrollTotal(state))}/일 · 일일 정산`}
          tone="amber"
          testId="stats-payroll"
        />
        <Stat
          label="평균 숙련도 · 효율"
          value={`${getStaffSummary(state).avgSkill.toFixed(0)} · ×${getStaffSummary(state).avgEfficiency.toFixed(2)}`}
          sub={`평균 경력·직급 반영`}
          testId="stats-staff-skill"
        />
        <Stat
          label="평균 만족도 · 피로도"
          value={`${getStaffSummary(state).avgSatisfaction.toFixed(0)} / ${getStaffSummary(state).avgFatigue.toFixed(0)}`}
          sub={`위험 기준: 만족도 20 미만 · 피로 100 지속`}
          tone={getStaffSummary(state).riskCount > 0 ? "bad" : "plain"}
          testId="stats-staff-mood"
        />
      </div>
      <Card title="설비별 실적">
        <div className="scroll-thin overflow-x-auto rounded-lg border border-white/8">
          <table className="w-full min-w-[430px] text-[11.5px]">
            <thead className="bg-white/[0.04] text-[10.5px] text-[var(--muted)]">
              <tr>
                <th className="px-2.5 py-2 text-left font-semibold">설비</th>
                <th className="px-2 py-2 text-left font-semibold">상태</th>
                <th className="px-2 py-2 text-right font-semibold">Lv</th>
                <th className="px-2 py-2 text-right font-semibold">생산</th>
                <th className="px-2 py-2 text-right font-semibold">가동 시간</th>
                <th className="px-2.5 py-2 text-right font-semibold">내구도</th>
              </tr>
            </thead>
            <tbody>
              {state.machines.map((m) => {
                const st = getMachineStatus(state, m);
                return (
                  <tr key={m.id} data-testid={`stats-row-${m.id}`} className="border-t border-white/5">
                    <td className="px-2.5 py-2 font-semibold">{m.name}</td>
                    <td className="px-2 py-2">
                      <ToneChip label={st.label} tone={st.tone} small />
                    </td>
                    <td className="font-num px-2 py-2 text-right">{m.level}</td>
                    <td className="font-num px-2 py-2 text-right">{formatNumber(m.unitsDone)}개</td>
                    <td className="font-num px-2 py-2 text-right">{formatDurationMinutes(m.runtimeTicks / 4)}</td>
                    <td
                      className={`font-num px-2.5 py-2 text-right font-bold ${
                        m.broken || m.durability < 30 ? "text-[var(--bad)]" : m.durability < 60 ? "text-[var(--amber)]" : "text-[var(--good)]"
                      }`}
                    >
                      {m.durability.toFixed(0)}%{m.broken ? " · 고장" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="이벤트 로그" right={<span className="text-[10px] text-[var(--dim)]">최신 18건 / 최대 40건 보관</span>}>
        <div className="scroll-thin max-h-[230px] space-y-1 overflow-y-auto pr-1">
          {log.map((e) => (
            <div key={e.id} className="flex items-start gap-2 rounded-lg bg-black/20 px-2.5 py-1.5">
              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${typeColor[e.type] ?? "bg-[var(--dim)]"}`} />
              <div className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--muted)]">{e.message}</div>
              <span className="font-num shrink-0 text-[9.5px] text-[var(--dim)]">{formatEventTime(e.tick)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────── 설정 ────────────────────────── */
function ToggleSwitch({ on, onToggle, testId, label }: { on: boolean; onToggle: () => void; testId: string; label: string }) {
  return (
    <button
      data-testid={testId}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`hud-btn relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
        on ? "border-[var(--amber)]/60 bg-[var(--amber)]/85" : "border-white/15 bg-white/10"
      }`}
    >
      <span
        className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-[left] ${
          on ? "left-[24px]" : "left-[3px]"
        }`}
      />
    </button>
  );
}

function SettingsContent({
  state,
  slots,
  onSettingChange,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExport,
  onImportFile,
  onResetGame,
}: ModalHostProps) {
  const st = state.settings;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const cameraOpts: { value: CameraMode; label: string }[] = [
    { value: "first", label: "1인칭" },
    { value: "third", label: "3인칭" },
    { value: "manage", label: "관리" },
  ];

  return (
    <div className="space-y-4" data-testid="settings-content">
      {/* 카메라 */}
      <section>
        <h3 className="mb-2 flex items-center gap-2 text-[11.5px] font-bold text-[var(--muted)]">
          <Icon name="cameraThird" size={14} className="text-[var(--amber)]" />
          카메라
        </h3>
        <div className="space-y-2.5 rounded-xl border border-white/8 bg-white/[0.025] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold">카메라 모드</span>
            <div className="flex rounded-lg border border-white/10 bg-black/30 p-0.5" role="group" aria-label="카메라 모드 설정">
              {cameraOpts.map((o) => (
                <button
                  key={o.value}
                  data-testid={`settings-camera-${o.value}`}
                  aria-pressed={st.cameraMode === o.value}
                  onClick={() => onSettingChange({ cameraMode: o.value })}
                  className={`hud-btn h-8 rounded-md px-3 text-[11.5px] font-bold ${
                    st.cameraMode === o.value ? "bg-[var(--amber)] text-[#14181d]" : "text-[var(--muted)] hover:text-white"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-[var(--muted)]">시야각 (FOV)</span>
              <span className="font-num font-bold">{st.fov}°</span>
            </div>
            <input
              data-testid="fov-slider"
              type="range"
              min={45}
              max={75}
              step={1}
              value={st.fov}
              onChange={(e) => onSettingChange({ fov: Number(e.target.value) })}
              className="mt-1.5 w-full"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-[var(--muted)]">시점 회전 / 터치 감도</span>
              <span className="font-num font-bold">{st.lookSensitivity.toFixed(2)}x</span>
            </div>
            <input
              data-testid="sens-slider"
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={st.lookSensitivity}
              onChange={(e) => onSettingChange({ lookSensitivity: Number(e.target.value) })}
              className="mt-1.5 w-full"
            />
          </div>
        </div>
      </section>

      {/* 저장 */}
      <section>
        <h3 className="mb-2 flex items-center gap-2 text-[11.5px] font-bold text-[var(--muted)]">
          <Icon name="save" size={14} className="text-[var(--amber)]" />
          저장 슬롯 · 자동 저장
        </h3>
        <div className="space-y-2 rounded-xl border border-white/8 bg-white/[0.025] p-3.5">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2.5">
            <div>
              <div className="text-[12px] font-semibold">자동 저장</div>
              <div className="text-[10px] text-[var(--dim)]">8초마다 + 화면 이탈·백그라운드 전환 시 즉시 저장 · 용량 초과 안전 처리 · 새로고침 시 복원</div>
            </div>
            <ToggleSwitch on={st.autosave} onToggle={() => onSettingChange({ autosave: !st.autosave })} testId="autosave-toggle" label="자동 저장" />
          </div>

          {slots.map((s) => (
            <div key={s.slot} data-testid={`slot-row-${s.slot}`} className="flex flex-col gap-2 rounded-lg border border-white/8 bg-black/20 px-3 py-2.5 md:flex-row md:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-num rounded-md bg-white/8 px-1.5 py-0.5 text-[10px] font-bold text-[var(--text)]">슬롯 {s.slot}</span>
                  {s.exists ? (
                    <span className="text-[10px] text-[var(--dim)]">{s.savedAt ? formatSavedAt(s.savedAt) : "데이터 손상"}</span>
                  ) : (
                    <span className="text-[10px] text-[var(--dim)]">비어 있음</span>
                  )}
                </div>
                <div className="mt-1 truncate text-[11px] text-[var(--muted)]">
                  {s.exists && s.summary
                    ? `${s.summary.day}일차 · ${formatWon(s.summary.cash)} · 매출 ${formatWon(s.summary.revenue)} · 출하 ${s.summary.unitsShipped}개`
                    : "저장된 게임이 없습니다"}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  data-testid={`slot-save-${s.slot}`}
                  onClick={() => onSaveSlot(s.slot)}
                  className="hud-btn flex h-8 items-center gap-1 rounded-lg bg-[var(--amber)] px-2.5 text-[11px] font-bold text-[#14181d] hover:bg-[var(--amber-strong)]"
                >
                  <Icon name="save" size={13} />
                  저장
                </button>
                <button
                  data-testid={`slot-load-${s.slot}`}
                  disabled={!s.exists || !s.summary}
                  onClick={() => onLoadSlot(s.slot)}
                  className="hud-btn flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-bold text-[var(--text)] hover:bg-white/10"
                >
                  <Icon name="upload" size={13} />
                  불러오기
                </button>
                <button
                  data-testid={`slot-delete-${s.slot}`}
                  disabled={!s.exists}
                  onClick={() => onDeleteSlot(s.slot)}
                  className="hud-btn grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-[var(--muted)] hover:bg-[var(--bad)]/15 hover:text-[var(--bad)]"
                  aria-label={`슬롯 ${s.slot} 삭제`}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              data-testid="export-json"
              onClick={onExport}
              className="hud-btn flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11.5px] font-bold hover:bg-white/10"
            >
              <Icon name="download" size={14} />
              JSON 내보내기
            </button>
            <button
              data-testid="import-json"
              onClick={() => fileRef.current?.click()}
              className="hud-btn flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11.5px] font-bold hover:bg-white/10"
            >
              <Icon name="upload" size={14} />
              JSON 불러오기
            </button>
            <input
              ref={fileRef}
              data-testid="import-json-input"
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportFile(f);
                e.target.value = "";
              }}
            />
            <span className="text-[10px] text-[var(--dim)]">파일은 이 기기에만 저장됩니다</span>
          </div>
        </div>
      </section>

      {/* 그래픽 · 사운드 */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3.5 md:col-span-2">
          <h3 className="mb-2 flex items-center gap-2 text-[11.5px] font-bold text-[var(--muted)]">
            <Icon name="target" size={14} className="text-[var(--amber)]" />
            그래픽 프리셋 (모바일 GPU · 발열 · 배터리)
          </h3>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="그래픽 프리셋">
            {GRAPHICS_PRESETS.map((preset) => {
              const prof = getGraphicsProfile(preset);
              const active = (st.graphics ?? "balanced") === preset;
              return (
                <button
                  key={preset}
                  data-testid={`graphics-${preset}`}
                  aria-pressed={active}
                  onClick={() => onSettingChange({ graphics: preset as GraphicsPreset })}
                  className={`hud-btn flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[11.5px] font-bold ${
                    active
                      ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d]"
                      : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
                  }`}
                >
                  <span>{prof.label}</span>
                  <span className={`text-[9px] font-semibold ${active ? "text-[#14181d]/75" : "text-[var(--dim)]"}`}>{prof.maxFps}fps</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]" data-testid="graphics-detail">
            현재: {getGraphicsProfile(st.graphics).label} — {getGraphicsProfile(st.graphics).sub} · pixelRatio 상한 {getGraphicsProfile(st.graphics).pixelRatioCap}× ·
            그림자 {getGraphicsProfile(st.graphics).shadows ? getGraphicsProfile(st.graphics).shadowMapSize : "끔"}
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-[11.5px] font-bold text-[var(--muted)]">
                <Icon name={st.sound ? "sound" : "volumeOff"} size={14} className="text-[var(--amber)]" />
                사운드
              </h3>
              <div className="mt-1 text-[10px] text-[var(--dim)]">기계 가동 험 + UI 효과음 (합성 오디오)</div>
            </div>
            <ToggleSwitch on={st.sound} onToggle={() => onSettingChange({ sound: !st.sound })} testId="sound-toggle" label="사운드" />
          </div>
          <div className="mt-2.5 text-[10.5px] text-[var(--muted)]">
            상태: <span className={st.sound ? "font-semibold text-[var(--good)]" : "font-semibold text-[var(--dim)]"}>{st.sound ? "켜짐" : "꺼짐"}</span> · 첫 터치/클릭 후 재생 시작
          </div>
        </div>
      </section>

      {/* 게임 정보 */}
      <section className="flex flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.025] p-3.5 md:flex-row md:items-center">
        <div className="flex-1 text-[10.5px] leading-relaxed text-[var(--dim)]">
          FACTORY EMPIRE v0.6.0 — Phase 1~6 구현 (모바일 우선 가로 UI · 터치 건설·배치 · 부지 확장 · 설비 내구도·고장·정비·업그레이드 · 생산라인·품질·수동 발주 · 직원 채용·교육·승진·배치·급여·해고 · 3D 작업자 NPC · 그래픽 프리셋).<br />
          저장 스키마 v1 · 저장 데이터는 브라우저 localStorage에만 보관되며 외부로 전송되지 않습니다.
        </div>
        <button
          data-testid="reset-game"
          onClick={() => {
            if (!confirmReset) {
              setConfirmReset(true);
              return;
            }
            setConfirmReset(false);
            onResetGame();
          }}
          className={`hud-btn flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11.5px] font-bold ${
            confirmReset
              ? "border-[var(--bad)]/60 bg-[var(--bad)]/15 text-[var(--bad)]"
              : "border-white/15 bg-white/5 text-[var(--muted)] hover:text-white"
          }`}
        >
          <Icon name="reset" size={14} />
          {confirmReset ? "한 번 더 누르면 초기화" : "새 게임 시작"}
        </button>
      </section>
    </div>
  );
}
