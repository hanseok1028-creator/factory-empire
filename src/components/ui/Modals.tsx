"use client";

import { useEffect, useRef, useState } from "react";
import { COMPANY_INITIAL, ECONOMY, getGraphicsProfile, GRAPHICS_PRESETS, GROUP_TIERS, PRODUCTS, ROADMAP, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE } from "@/lib/sim/constants";
import {
  FINANCE,
  getActiveProduct,
  getCreditLabel,
  getDailyInterest,
  getEffectiveUnitPrice,
  getInterestRate,
  getLoanOffers,
  getMarketSummary,
  getProductMargin,
  getRepayPlan,
  isBankruptcyRisk,
  MARKET,
  QUALITY_GRADE_LABEL,
  QUALITY_WINDOW,
} from "@/lib/sim/economy";
import {
  CLIENT_SCALE_LABEL,
  CONTRACTS,
  getContractDaysLeft,
  getContractsSummary,
  getOfferAmount,
  getProductFinishedStock,
  meetsRequiredQuality,
} from "@/lib/sim/clients";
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
import { getDailyResearchRp, getResearchModifiers, TECH_COUNT, TECH_DEFS } from "@/lib/sim/research";
import { getLogisticsSummary, getTransportQuote, LOGISTICS } from "@/lib/sim/logistics";
import {
  ACCOUNTING,
  getAccountingSummary,
  INVESTMENT_PRODUCTS,
} from "@/lib/sim/accounting";
import { MARKET_ENGINE, MARKET_RESPONSES, PLAYER_MARKET_NAME } from "@/lib/sim/market";
import { getMarketEventView } from "@/lib/sim/marketActions";
import { getGroupSummary } from "@/lib/sim/group";
import type { AccountingOp, CameraMode, ContractsOp, DailySnapshot, FactoryEmpireState, FinanceOp, GraphicsPreset, GroupOp, LogisticsOp, MarketOp, SettingsState, Tone } from "@/lib/sim/types";
import type { SlotMeta } from "@/lib/save/saveManager";
import { Icon, type IconName } from "./Icons";
import { ToneChip } from "./LeftMenu";
import AiBriefingPanel, { type AiTab } from "./AiBriefingPanel";

export type ModalId = "company" | "finance" | "contacts" | "ai" | "logistics" | "stats" | "settings";

/** Phase 7: 재무 모달 탭 — Phase 12: 투자·자산 탭 추가(4탭) */
export type FinanceTab = "summary" | "loan" | "market" | "invest";

/** Phase 8: 거래처 모달 탭 */
export type ContactsTab = "offers" | "active" | "clients";

/** Phase 11: 물류 모달 탭 */
export type LogisticsTab = "warehouse" | "fleet";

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
  /** Phase 7: 재무 모달 탭 상태 · 대출/상환 조작 · Phase 12: 투자 가입/해지 조작 */
  financeTab?: FinanceTab;
  onFinanceTab?: (tab: FinanceTab) => void;
  onFinanceOp?: (op: FinanceOp) => void;
  onAccountingOp?: (op: AccountingOp) => void;
  /** Phase 13: 돌발 이벤트 위기 대응 조치 */
  onMarketOp?: (op: MarketOp) => void;
  /** Phase 14: 기업 그룹 (지점 공장 설립 · 업그레이드 · 가동 토글) */
  onGroupOp?: (op: GroupOp) => void;
  /** Phase 8: 거래처 모달 탭 상태 · 계약 수락/납품/취소 조작 */
  contactsTab?: ContactsTab;
  onContactsTab?: (tab: ContactsTab) => void;
  onContractsOp?: (op: ContractsOp) => void;
  /** Phase 9: AI 보고 모달 탭 상태 · 제안 승인/보류 */
  aiTab?: AiTab;
  onAiTab?: (tab: AiTab) => void;
  onAiApprove?: (proposalId: string) => void;
  onAiDismiss?: (proposalId: string) => void;
  /** Phase 11: 물류 모달 탭 상태 · 창고/트럭/안전재고/급행 조작 */
  logisticsTab?: LogisticsTab;
  onLogisticsTab?: (tab: LogisticsTab) => void;
  onLogisticsOp?: (op: LogisticsOp) => void;
}

const MODAL_META: Record<ModalId, { title: string; subtitle: string; icon: IconName }> = {
  company: { title: "기업 관리", subtitle: "한빛정밀 · 기업 등급 승급·다중 공장·14단계 로드맵 (Phase 1~14 전 단계 완료 · v1.0.0)", icon: "company" },
  finance: { title: "재무", subtitle: "손익·현금흐름 · 대출·신용 · 시장·경기(경쟁·돌발 이벤트) · 투자·자산 (4탭)", icon: "finance" },
  contacts: { title: "거래처", subtitle: "거래처 5곳 · 수주 제안 · 진행 계약 · 납품 (3탭)", icon: "contacts" },
  ai: { title: "AI 보고", subtitle: "실제 상태 기반 결정적 업무 보고·제안 승인 · 직원 대화 (2탭)", icon: "ai" },
  logistics: { title: "물류", subtitle: "통합 창고·안전재고 · 트럭 배차·운송비 · 운송 이력 (2탭)", icon: "logistics" },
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

function KV({ k, v, tone, testId }: { k: string; v: string; tone?: Tone; testId?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 py-1.5 last:border-b-0">
      <span className="shrink-0 text-[11.5px] text-[var(--muted)]">{k}</span>
      <span data-testid={testId} className={`font-num text-right text-[12px] font-semibold ${tone ? TONE_TEXT[tone] : "text-[var(--text)]"}`}>{v}</span>
    </div>
  );
}

/* ────────────────────────── 모달 묶음 ────────────────────────── */
export default function ModalHost(props: ModalHostProps) {
  const { modal, state, isMobile, onClose } = props;
  const meta = MODAL_META[modal];
  return (
    <Modal meta={meta} onClose={onClose} isMobile={isMobile}>
      {modal === "company" && <CompanyContent state={state} onGroupOp={props.onGroupOp} />}
      {modal === "finance" && (
        <FinanceContent
          state={state}
          tab={props.financeTab ?? "summary"}
          onTab={props.onFinanceTab ?? (() => undefined)}
          onFinanceOp={props.onFinanceOp}
          onAccountingOp={props.onAccountingOp}
          onMarketOp={props.onMarketOp}
        />
      )}
      {modal === "contacts" && (
        <ContactsContent
          state={state}
          tab={props.contactsTab ?? "offers"}
          onTab={props.onContactsTab ?? (() => undefined)}
          onContractsOp={props.onContractsOp}
        />
      )}
      {modal === "ai" && (
        <AiBriefingPanel
          state={state}
          tab={props.aiTab ?? "proposals"}
          onTab={props.onAiTab ?? (() => undefined)}
          onApprove={props.onAiApprove ?? (() => undefined)}
          onDismiss={props.onAiDismiss ?? (() => undefined)}
        />
      )}
      {modal === "logistics" && (
        <LogisticsContent
          state={state}
          tab={props.logisticsTab ?? "warehouse"}
          onTab={props.onLogisticsTab ?? (() => undefined)}
          onLogisticsOp={props.onLogisticsOp}
        />
      )}
      {modal === "stats" && <StatsContent state={state} />}
      {modal === "settings" && <SettingsContent {...props} />}
    </Modal>
  );
}

/* ────────────────────────── 기업 관리 ────────────────────────── */
function CompanyContent({ state, onGroupOp }: { state: FactoryEmpireState; onGroupOp?: (op: GroupOp) => void }) {
  const clock = getClockView(state);
  const profit = getNetProfit(state);
  const g = getGroupSummary(state);
  return (
    <div className="space-y-3" data-testid="company-content">
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-gradient-to-br from-[#1a2a3f] to-[#101a26] p-4 md:flex-row md:items-center">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--amber)] text-xl font-black text-[#14181d] shadow-[0_0_22px_rgba(245,185,59,0.3)]">
          HB
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[18px] font-extrabold">한빛정밀</h3>
            <span
              data-testid="group-tier-badge"
              className="rounded-md border border-[var(--amber)]/45 bg-[var(--amber)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--amber-strong)]"
            >
              {g.tier}단계 · {g.tierName}
            </span>
            {g.endingAchieved ? (
              <span
                data-testid="group-ending-badge"
                className="rounded-md border border-[var(--good)]/50 bg-[var(--good)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--good)]"
              >
                🏆 엔딩 달성 · 글로벌 제조 제국
              </span>
            ) : (
              <span className="rounded-md border border-[var(--good)]/40 bg-[var(--good)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--good)]">
                정상 가동 · 보유 공장 {g.plantCount}곳
              </span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[var(--muted)]">{COMPANY_INITIAL.address}</div>
          <div className="mt-0.5 text-[11px] text-[var(--dim)]">
            창업일 {COMPANY_INITIAL.foundedDate} · 현재 {clock.dateLabel} {clock.timeLabel} ({state.clock.day}일차)
          </div>
        </div>
      </div>

      {g.endingAchieved && (
        <div
          data-testid="group-ending-card"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--good)]/40 bg-[var(--good)]/[0.08] px-3.5 py-3"
        >
          <span className="text-[18px] leading-none">🏆</span>
          <div className="min-w-0">
            <div className="text-[13px] font-extrabold text-[var(--good)]">글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩!</div>
            <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
              기업가치 {formatWon(g.enterpriseValue)} · 보유 공장 {g.plantCount}곳(가동 지점 {g.activeBranchCount}곳) · 시장 점유율 {g.marketShare.toFixed(1)}% ·
              제2·3공장을 모두 세우고 최종 등급에 도달했습니다. 축하합니다! 엔딩 이후에도 계속 플레이할 수 있습니다.
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="보유 자금" value={formatWon(state.company.cash)} tone="amber" />
        <Stat label="누적 매출" value={formatWon(state.company.totalRevenue)} tone="cyan" />
        <Stat label="누적 비용" value={formatWon(state.company.totalExpenses)} />
        <Stat label="순이익" value={`${profit >= 0 ? "+" : "-"}${formatWon(Math.abs(profit))}`} tone={profit >= 0 ? "good" : "bad"} />
      </div>

      {/* Phase 14: 기업 그룹 핵심 지표 */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="group-stats">
        <Stat
          label="기업가치 (EV)"
          value={formatWon(g.enterpriseValue)}
          tone="amber"
          sub={`등급 판정 기준 · 완료 계약 ${g.completedContracts}건 · 완료 기술 ${g.techCount}개`}
          testId="group-stat-ev"
        />
        <Stat
          label="시장 점유율"
          value={`${g.marketShare.toFixed(1)}%`}
          tone="cyan"
          sub="경쟁사 3곳과 합계 100.0% · 자정 재계산"
          testId="group-stat-share"
        />
        <Stat
          label="보유 공장"
          value={`${g.plantCount} / ${g.maxPlants}곳`}
          sub={`가동 지점 ${g.activeBranchCount}곳 · 지점 일일 수익 ${formatWon(g.dailyPlantRevenue)}`}
          testId="group-stat-plants"
        />
        <Stat
          label="누적 지점 수익"
          value={formatWon(g.totalPlantRevenue)}
          tone="good"
          sub={`공장 투자 누적(capital) ${formatWon(g.capital)}`}
          testId="group-plant-total-revenue"
        />
      </div>

      {/* Phase 14: 기업 등급 승급 진행 바 (5단계) */}
      <Card
        title="기업 등급 승급 진행 — 5단계 (스타트업 공방 → 글로벌 제조 제국)"
        right={
          <span className="font-num text-[10px] text-[var(--dim)]" data-testid="tier-progress-pct">
            {g.nextTierDef ? `다음 등급까지 ${g.progressPct}%` : "최종 등급 달성"}
          </span>
        }
      >
        <div data-testid="group-tier-bar" data-tier={g.tier} data-step-pct={g.tierStepPct} className="relative">
          <div className="absolute left-[10%] right-[10%] top-[13px] h-[3px] rounded-full bg-white/10" />
          <div
            className="absolute left-[10%] top-[13px] h-[3px] rounded-full bg-gradient-to-r from-[var(--good)] to-[var(--amber)]"
            style={{ width: `${(g.tierStepPct / 100) * 80}%` }}
          />
          <div className="relative grid grid-cols-5 gap-1">
            {GROUP_TIERS.map((t) => {
              const done = t.tier < g.tier;
              const current = t.tier === g.tier;
              const stateAttr = current ? "current" : done ? "done" : "locked";
              return (
                <div
                  key={t.tier}
                  data-testid={`tier-step-${t.tier}`}
                  data-state={stateAttr}
                  className="flex flex-col items-center text-center"
                >
                  <span
                    className={`grid h-7 w-7 place-items-center rounded-full border text-[11px] font-extrabold ${
                      current
                        ? "border-[var(--amber)] bg-[var(--amber)] text-[#14181d] shadow-[0_0_12px_rgba(245,185,59,0.45)]"
                        : done
                          ? "border-[var(--good)]/60 bg-[var(--good)]/20 text-[var(--good)]"
                          : "border-white/15 bg-black/30 text-[var(--dim)]"
                    }`}
                  >
                    {done ? <Icon name="check" size={13} /> : t.tier}
                  </span>
                  <span
                    className={`mt-1 text-[9.5px] font-bold leading-tight ${
                      current ? "text-[var(--amber-strong)]" : done ? "text-[var(--text)]" : "text-[var(--dim)]"
                    }`}
                  >
                    {t.name}
                  </span>
                  {t.tier === 5 && <span className="text-[8.5px] font-bold text-[var(--good)]">엔딩</span>}
                </div>
              );
            })}
          </div>
        </div>

        {g.nextTierDef ? (
          <div className="mt-3 rounded-lg border border-white/8 bg-black/20 p-2.5" data-testid="tier-next">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="text-[11.5px] font-bold text-[var(--text)]">
                다음 등급: <span data-testid="tier-next-name" className="text-[var(--amber-strong)]">{g.nextTierName}</span>
              </div>
              <span
                data-testid="tier-next-ready"
                className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold ${
                  g.nextTierReady
                    ? "border-[var(--good)]/50 bg-[var(--good)]/12 text-[var(--good)]"
                    : "border-white/10 bg-white/5 text-[var(--dim)]"
                }`}
              >
                {g.nextTierReady ? "조건 충족 — 다음 자정 자동 승급!" : `조건 충족 ${g.progressPct}%`}
              </span>
            </div>
            <div className="mt-1 text-[10px] leading-relaxed text-[var(--dim)]">{g.nextTierDef.description}</div>
            <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-2">
              {g.requirements.map((r) => (
                <div key={r.key} data-testid={`tier-req-${r.key}`} data-met={r.met ? "true" : "false"}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[var(--muted)]">
                      {r.met ? "✓ " : ""}
                      {r.label}
                    </span>
                    <span className={`font-num font-bold ${r.met ? "text-[var(--good)]" : "text-[var(--text)]"}`}>
                      {r.currentLabel} / {r.requiredLabel}
                    </span>
                  </div>
                  <Bar pct={r.ratio * 100} tone={r.met ? "good" : "amber"} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div data-testid="tier-max" className="mt-3 rounded-lg border border-[var(--good)]/35 bg-[var(--good)]/[0.07] p-2.5 text-[11.5px] font-bold text-[var(--good)]">
            🏆 최종 등급 <span className="text-[var(--text)]">글로벌 제조 제국</span> 달성 — 엔딩을 봤습니다. 이후에도 자유롭게 경영을 이어갈 수 있습니다.
          </div>
        )}
      </Card>

      {/* Phase 14: 다중 공장 (제1·2·3공장) */}
      <Card
        title="다중 공장 (기업 그룹) — 제1·2·3공장"
        right={
          <span className="text-[10px] text-[var(--dim)]">
            가동 지점 일일 수익 <b data-testid="group-daily-plant-revenue" className="font-num text-[var(--good)]">{formatWon(g.dailyPlantRevenue)}</b>
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3" data-testid="group-plants">
          {g.plants.map((p) => {
            const statusLabel = p.isHome ? "가동 중 · 본사 3D 공장" : p.established ? (p.active ? "가동 중" : "일시중지") : "미설립";
            const statusTone = p.isHome || (p.established && p.active) ? "good" : p.established ? "warn" : "neutral";
            return (
              <div
                key={p.key}
                data-testid={`plant-card-${p.key}`}
                data-established={p.established ? "true" : "false"}
                data-active={p.active && p.established ? "true" : "false"}
                data-level={p.isHome ? 1 : p.level}
                className={`flex flex-col rounded-xl border p-2.5 ${
                  p.established ? "border-white/10 bg-white/[0.03]" : "border-white/8 bg-black/20"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-extrabold leading-tight text-[var(--text)]">{p.name}</div>
                    <div className="mt-0.5 text-[9.5px] text-[var(--dim)]">{p.location}</div>
                  </div>
                  <span
                    data-testid={`plant-status-${p.key}`}
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${
                      statusTone === "good"
                        ? "border-[var(--good)]/45 bg-[var(--good)]/12 text-[var(--good)]"
                        : statusTone === "warn"
                          ? "border-[var(--amber)]/45 bg-[var(--amber)]/12 text-[var(--amber)]"
                          : "border-white/10 bg-white/5 text-[var(--dim)]"
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="mt-1.5 flex-1 text-[10px] leading-relaxed text-[var(--dim)]">{p.description}</div>

                <div className="mt-1.5 rounded-lg bg-white/[0.04] px-2 py-1.5 text-[10.5px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--dim)]">자동화</span>
                    <span data-testid={`plant-level-${p.key}`} className="font-num font-bold text-[var(--text)]">
                      {p.isHome ? "본사" : `Lv${p.level}`}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between">
                    <span className="text-[var(--dim)]">일일 순매출</span>
                    <span data-testid={`plant-daily-rev-${p.key}`} className="font-num font-bold text-[var(--amber-strong)]">
                      {p.isHome
                        ? "직접 생산·판매"
                        : p.established
                          ? `${formatWon(p.dailyRevenue)}/일`
                          : `${formatWon(p.potentialDailyRevenue)}/일 예정`}
                    </span>
                  </div>
                  {!p.isHome && (
                    <div className="mt-0.5 flex items-center justify-between">
                      <span className="text-[var(--dim)]">장부가 (고정자산)</span>
                      <span data-testid={`plant-book-${p.key}`} className="font-num font-semibold text-[var(--text)]">
                        {formatWon(p.bookValue)}
                      </span>
                    </div>
                  )}
                  {!p.isHome && p.established && p.establishedDay !== null && (
                    <div className="mt-0.5 flex items-center justify-between">
                      <span className="text-[var(--dim)]">설립일</span>
                      <span className="font-num font-semibold text-[var(--text)]">{p.establishedDay}일차</span>
                    </div>
                  )}
                </div>

                {p.isHome ? (
                  <div className="mt-2 rounded-lg border border-white/8 bg-black/20 px-2 py-2 text-center text-[10px] font-semibold text-[var(--muted)]">
                    현재 3D 공장 · 항상 가동 · 업그레이드는 좌측 설비 메뉴에서
                  </div>
                ) : !p.established ? (
                  <>
                    <button
                      data-testid={`plant-establish-${p.key}`}
                      disabled={!p.canEstablish || !onGroupOp}
                      onClick={() => p.id && onGroupOp?.({ type: "establish", plantId: p.id })}
                      className={`hud-btn mt-2 h-11 min-h-[44px] w-full rounded-lg text-[11.5px] font-bold ${
                        p.canEstablish && onGroupOp
                          ? "bg-[var(--amber)] text-[#14181d] hover:bg-[var(--amber-strong)]"
                          : "border border-white/8 bg-white/5 text-[var(--dim)] opacity-60"
                      }`}
                    >
                      {p.locked ? `🔒 ${p.shortName} — ${p.lockedReason ?? "선행 공장 필요"}` : `${p.shortName} 설립 · ${formatWon(p.establishCost)}`}
                    </button>
                    {p.establishReason && (
                      <div data-testid={`plant-reason-${p.key}`} className="mt-1 text-[9.5px] text-[var(--amber)]">
                        {p.establishReason}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        data-testid={`plant-upgrade-${p.key}`}
                        disabled={p.upgradeDisabled || !onGroupOp}
                        onClick={() => p.id && onGroupOp?.({ type: "upgrade", plantId: p.id })}
                        className={`hud-btn h-11 min-h-[44px] rounded-lg px-1 text-[10.5px] font-bold leading-tight ${
                          !p.upgradeDisabled && onGroupOp
                            ? "bg-[var(--amber)] text-[#14181d] hover:bg-[var(--amber-strong)]"
                            : "border border-white/8 bg-white/5 text-[var(--dim)] opacity-60"
                        }`}
                      >
                        {p.nextUpgradeCost !== null && p.nextLevel !== null
                          ? `자동화 Lv${p.nextLevel} · ${formatWon(p.nextUpgradeCost)}`
                          : "최고 레벨 Lv3"}
                      </button>
                      <button
                        data-testid={`plant-toggle-${p.key}`}
                        disabled={p.toggleDisabled || !onGroupOp}
                        onClick={() => p.id && onGroupOp?.({ type: "toggle", plantId: p.id })}
                        className={`hud-btn h-11 min-h-[44px] rounded-lg px-1 text-[10.5px] font-bold leading-tight ${
                          p.active
                            ? "border border-[var(--amber)]/45 bg-[var(--amber)]/10 text-[var(--amber)]"
                            : "border border-[var(--good)]/45 bg-[var(--good)]/12 text-[var(--good)]"
                        }`}
                      >
                        {p.active ? "가동 일시정지" : "가동 재개"}
                      </button>
                    </div>
                    {p.upgradeDisabled && p.upgradeReason && p.nextUpgradeCost !== null && (
                      <div data-testid={`plant-reason-${p.key}`} className="mt-1 text-[9.5px] text-[var(--amber)]">
                        {p.upgradeReason}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]">
          지점 공장은 매일 자정 가동 중일 때 일일 순매출이 기업 수익(매출)으로 자동 입금됩니다 · 설립비·업그레이드비는 고정자산(지점 공장 장부가)으로 대차대조표·EV에 반영됩니다 ·
          제3공장은 제2공장 설립 후 해금됩니다.
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card title="공장 제원">
          <KV k="공장명" v="한빛정밀 제1공장 (본사)" />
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
          <KV k="야드" v={`주차장 4면 · 상하차 도크 · 5톤 트럭 ${state.logistics.truckCount}대`} />
          <KV k="지점 공장" v={`${g.plantCount - 1}곳 설립 (${g.plants.filter((p) => !p.isHome && p.established).map((p) => p.shortName).join(" · ") || "없음"})`} testId="company-branch-plants" />
        </Card>
        <Card title="운영 요약">
          <KV k="생산 제품" v={`${getActiveProduct(state).code} ${getActiveProduct(state).shortName} (전체 ${PRODUCTS.length}종 중 활성)`} />
          <KV k="누적 생산 / 출하" v={`${formatNumber(state.production.unitsProduced)}개 / ${formatNumber(state.production.unitsShipped)}개`} />
          <KV k="원자재 자동 발주" v={`${state.production.deliveriesReceived}회 (100개 단위) · ${state.inventory.autoOrder ? "켜짐" : "꺼짐(수동)"}`} />
          <KV k="셔터 출입문" v={state.facilities.shutterOpen ? "열림" : "닫힘"} tone={state.facilities.shutterOpen ? "good" : "neutral"} />
          <KV k="기업 등급" v={`${g.tier}단계 · ${g.tierName}`} tone="info" testId="company-tier-kv" />
        </Card>
      </div>

      <Card
        title="개발 로드맵 — 14단계 (Phase 1~14 전 단계 완료 · 14/14)"
        right={
          <span data-testid="roadmap-progress" data-completed={ROADMAP.filter((p) => p.status === "done").length} className="rounded-md border border-[var(--good)]/40 bg-[var(--good)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--good)]">
            14 / 14 완료 · v1.0.0
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {ROADMAP.map((p) => {
            const done = p.status === "done";
            return (
              <div
                key={p.phase}
                data-testid={`roadmap-phase-${p.phase}`}
                data-status={done ? "done" : "planned"}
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
                    {done && <span className="ml-1.5 text-[9px] font-semibold text-[var(--good)]">완료</span>}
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

/* ────────────────────────── 재무 (Phase 7 요약 / 대출·신용 / 시장·경기 + Phase 12 투자·자산 = 4탭) ────────────────────────── */
const FINANCE_TABS: { id: FinanceTab; label: string; testId: string }[] = [
  { id: "summary", label: "요약", testId: "finance-tab-summary" },
  { id: "loan", label: "대출·신용", testId: "finance-tab-loan" },
  { id: "market", label: "시장·경기", testId: "finance-tab-market" },
  { id: "invest", label: "투자·자산", testId: "finance-tab-invest" },
];

function Bar({ pct, tone = "cyan" }: { pct: number; tone?: "cyan" | "amber" | "good" | "bad" }) {
  const cls =
    tone === "amber"
      ? "from-[var(--amber)]/70 to-[var(--amber)]"
      : tone === "good"
        ? "from-[var(--good)]/70 to-[var(--good)]"
        : tone === "bad"
          ? "from-[var(--bad)]/70 to-[var(--bad)]"
          : "from-[var(--cyan)]/70 to-[var(--cyan)]";
  return (
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
      <div className={`h-full rounded-full bg-gradient-to-r ${cls}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

function FinanceContent({
  state,
  tab,
  onTab,
  onFinanceOp,
  onAccountingOp,
  onMarketOp,
}: {
  state: FactoryEmpireState;
  tab: FinanceTab;
  onTab: (tab: FinanceTab) => void;
  onFinanceOp?: (op: FinanceOp) => void;
  onAccountingOp?: (op: AccountingOp) => void;
  onMarketOp?: (op: MarketOp) => void;
}) {
  return (
    <div className="space-y-3" data-testid="finance-content">
      <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="재무 탭">
        {FINANCE_TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              data-testid={t.testId}
              onClick={() => onTab(t.id)}
              className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-xl border text-[12px] font-bold ${
                active
                  ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.3)]"
                  : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === "summary" && <FinanceSummaryTab state={state} />}
      {tab === "loan" && <FinanceLoanTab state={state} onFinanceOp={onFinanceOp} />}
      {tab === "market" && <FinanceMarketTab state={state} onMarketOp={onMarketOp} />}
      {tab === "invest" && <FinanceInvestTab state={state} onAccountingOp={onAccountingOp} />}
    </div>
  );
}

function FinanceSummaryTab({ state }: { state: FactoryEmpireState }) {
  const fin = getFinanceSummary(state);
  const acct = getAccountingSummary(state);
  const prod = getActiveProduct(state);
  const margin = getProductMargin(state, prod.id);
  const risk = isBankruptcyRisk(state);
  const maxRow = Math.max(...fin.rows.map((r) => r.amount), 1);
  const finEvents = state.eventLog.filter((e) => e.amount !== undefined).slice(0, 14);
  return (
    <div className="space-y-3" data-testid="finance-tab-panel-summary">
      {risk && (
        <div
          data-testid="finance-bankruptcy-warning"
          className="rounded-xl border border-[var(--bad)]/55 bg-[var(--bad)]/12 px-3 py-2.5 text-[11.5px] font-semibold leading-relaxed text-[var(--bad)]"
        >
          ⚠ 파산 위험 — 자금 {formatWon(state.company.cash)} (기준 {formatWon(FINANCE.bankruptcyThreshold)} 이하). ‘대출·신용’ 탭에서
          대출을 받거나 비용을 줄여 구조조정하세요.
        </div>
      )}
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

      {/* Phase 12: 재무 비율 · 기업가치 */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3" data-testid="finance-ratios">
        <Stat
          label="순이익률 (누적)"
          value={`${acct.ratios.netProfitMarginPct.toFixed(1)}%`}
          tone={acct.ratios.netProfitMarginPct >= 0 ? "good" : "bad"}
          sub={`순이익 ${formatSignedWon(fin.profit)} ÷ 매출 ${formatWon(fin.revenue)}`}
          testId="finance-net-margin"
        />
        <Stat
          label="부채비율 (부채 ÷ 자본)"
          value={acct.ratios.debtRatioPct === null ? "—" : `${acct.ratios.debtRatioPct.toFixed(1)}%`}
          tone={acct.ratios.debtRatioPct === null ? "bad" : acct.ratios.debtRatioPct > 200 ? "bad" : acct.ratios.debtRatioPct > 100 ? "amber" : "cyan"}
          sub={`대출 ${formatWon(acct.valuation.liabilities)} ÷ 순자산 ${formatWon(acct.valuation.equity)}${acct.ratios.debtRatioPct === null ? " · 자본잠식" : ""}`}
          testId="finance-debt-ratio"
        />
        <Stat
          label="ROE · ROA"
          value={`${acct.ratios.roePct === null ? "—" : `${acct.ratios.roePct.toFixed(1)}%`} · ${acct.ratios.roaPct === null ? "—" : `${acct.ratios.roaPct.toFixed(1)}%`}`}
          tone={(acct.ratios.roePct ?? 0) >= 0 ? "cyan" : "bad"}
          sub={`자기자본이익률 · 총자산이익률 (총자산 ${formatWon(acct.valuation.totalAssets)})`}
          testId="finance-roe-roa"
        />
        <Stat
          label="순자산 (자본)"
          value={formatWon(acct.valuation.equity)}
          tone={acct.valuation.equity >= 0 ? "good" : "bad"}
          sub={`자산 ${formatWon(acct.valuation.totalAssets)} − 부채 ${formatWon(acct.valuation.liabilities)}`}
          testId="finance-equity"
        />
        <Stat
          label="기업가치 (EV)"
          value={formatWon(acct.valuation.enterpriseValue)}
          tone="amber"
          sub={`순자산 + 최근 일이익×${ACCOUNTING.evProfitMultiple}(${formatSignedWon(acct.valuation.latestDailyProfit * ACCOUNTING.evProfitMultiple)}) + 신뢰도 보너스 ${formatSignedWon(acct.valuation.trustBonus)}`}
          testId="finance-enterprise-value"
        />
        <Stat
          label="투자 상품 평가액"
          value={formatWon(acct.depositValue)}
          tone="cyan"
          sub={`원금 ${formatWon(acct.depositPrincipal)} · 평가손익 ${formatSignedWon(acct.unrealizedIncome)} · 보유 ${acct.deposits.length}건`}
          testId="finance-investment-value"
        />
      </div>

      {/* Phase 12: 일별 매출·비용·순이익 SVG 추이 그래프 */}
      <Card
        title="일별 매출 · 비용 · 순이익 추이"
        right={<span className="text-[10px] text-[var(--dim)]" data-testid="finance-daily-count">최근 {acct.snapshots.length}일 / 최대 {ACCOUNTING.snapshotCap}일</span>}
      >
        <FinanceDailyChart snapshots={acct.snapshots} />
      </Card>

      <Card title="현금 흐름 · 손익표 (누적)" right={<span className="text-[10px] text-[var(--dim)]">기초 + 영업 + 재무 + 투자 = 기말</span>}>
        <div data-testid="cash-flow" className="grid grid-cols-1 gap-x-5 md:grid-cols-2">
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-wide text-[var(--cyan)]">영업 활동</div>
            <KV k="제품 판매 매출" v={formatSignedWon(fin.revenue)} tone="info" />
            <KV k="비용 합계 (원자재·인건비·임대·이자·세금 등)" v={formatSignedWon(-fin.expenses)} tone="bad" />
            <KV k="영업 순이익" v={formatSignedWon(fin.profit)} tone={fin.profit >= 0 ? "good" : "bad"} />
          </div>
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-wide text-[var(--amber)]">재무 활동</div>
            <KV k="은행 대출 실행" v={formatSignedWon(fin.financing.borrowed)} tone={fin.financing.borrowed > 0 ? "info" : undefined} />
            <KV k="대출 원금 상환" v={formatSignedWon(-fin.financing.repaid)} tone={fin.financing.repaid > 0 ? "warn" : undefined} />
            <div className="mb-1 mt-1.5 text-[10px] font-bold tracking-wide text-[var(--good)]">투자 활동 (Phase 12)</div>
            <KV k="투자 상품 가입" v={formatSignedWon(-fin.investing.invested)} tone={fin.investing.invested > 0 ? "warn" : undefined} />
            <KV k="투자 해지 · 만기 상환" v={formatSignedWon(fin.investing.withdrawn)} tone={fin.investing.withdrawn > 0 ? "good" : undefined} />
            <div className="mt-2 border-t border-white/10 pt-1">
              <KV k="순현금흐름 (영업 + 재무 + 투자)" v={formatSignedWon(fin.netCashFlow)} tone={fin.netCashFlow >= 0 ? "good" : "bad"} />
              <KV k="기초 자금" v={formatWon(fin.openingCash)} />
              <KV k="기말 자금 (현재 보유)" v={formatWon(fin.closingCash)} tone="warn" />
              <div
                data-testid="cash-flow-balanced"
                className={`mt-1 text-right text-[10px] font-semibold ${fin.cashBalanced ? "text-[var(--good)]" : "text-[var(--bad)]"}`}
              >
                {fin.cashBalanced ? "✓ 현금 불변식 일치 (기초 + 순현금흐름 = 기말)" : "✗ 현금 불변식 불일치"}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card title={`개당 수익성 (${prod.code} ${prod.shortName})`} right={<span className="text-[10px] text-[var(--dim)]">오늘 시세·품질 반영</span>}>
          <KV k="기준 판매 단가" v={formatWon(margin.basePrice)} />
          <KV k="적용 출하 단가" v={`${formatWon(margin.unitPrice)} (수요 ×${margin.demandMult.toFixed(2)} · 품질 ${margin.grade} ×${QUALITY_GRADE_LABEL[margin.grade].includes("+12") ? "1.12" : margin.grade === "B" ? "0.92" : "1.00"}${margin.researchPriceMult !== 1 ? ` · 기술 ×${margin.researchPriceMult.toFixed(2)}` : ""})`} tone="info" />
          <KV k={`원자재비 (${margin.rawPerUnit}개 × ${formatWon(state.economy.materialPrice)})`} v={formatWon(margin.materialCost)} />
          <KV k="가공비 (1공정)" v={formatWon(margin.processingCost)} />
          <KV k="조립비 (2공정)" v={formatWon(margin.assemblyCost)} />
          <KV k="개당 마진" v={`${formatWon(margin.margin)} (${Math.round(margin.rate * 100)}%)`} tone={margin.margin >= 0 ? "good" : "bad"} />
          <KV k="고정비" v={`임대 ${formatWon(ECONOMY.rentPerDay)}/일 · 관리·전기 ${formatWon(ECONOMY.utilitiesPerHour)}/시간`} />
          <KV
            k="설비 전력·유지보수 (실측)"
            v={`전력 ${formatWon(state.company.expenseBreakdown.power)} · 정비 ${formatWon(state.company.expenseBreakdown.maintenance)} · 일 유지보수 ${formatWon(getDailyMaintenanceCost(state))}`}
          />
          <KV
            k="인건비 (급여·채용·교육)"
            v={`누적 ${formatWon(state.company.expenseBreakdown.payroll)} · 일 급여 ${formatWon(getDailyPayrollTotal(state))}/일`}
          />
          <KV
            k="대출 이자 · 법인세 · 계약 위약금"
            v={`이자 ${formatWon(state.company.expenseBreakdown.interest)} · 세금 ${formatWon(state.company.expenseBreakdown.tax)} · 위약금 ${formatWon(state.company.expenseBreakdown.penalty)}`}
            tone={state.company.expenseBreakdown.penalty > 0 ? "bad" : undefined}
          />
          <KV
            k="연구개발비 · 기술 (Phase 10)"
            v={`누적 ${formatWon(state.company.expenseBreakdown.research)} · RP ${formatNumber(state.research.rp)} · 완료 기술 ${state.research.unlockedTechs.length}/${TECH_COUNT}`}
            tone={state.research.unlockedTechs.length > 0 ? "good" : undefined}
          />
          <KV
            k="물류·창고 (Phase 11)"
            v={`운송비 ${formatWon(state.company.expenseBreakdown.logistics)} · 창고 ${getLogisticsSummary(state).usage.usagePct}% (${formatNumber(getLogisticsSummary(state).usage.total)}/${formatNumber(getLogisticsSummary(state).usage.capacity)}개) · 트럭 ${state.logistics.truckCount}대`}
            tone={state.logistics.truckCount > 1 ? "good" : undefined}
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
                <Bar pct={r.amount > 0 ? Math.max(3, (r.amount / maxRow) * 100) : 0} />
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────── Phase 12: 일별 재무 추이 SVG 그래프 ────────────────────────── */
function formatCompactWon(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 100_000_000) return `${sign}${(abs / 100_000_000).toFixed(abs >= 1_000_000_000 ? 0 : 1)}억`;
  if (abs >= 10_000) return `${sign}${Math.round(abs / 10_000).toLocaleString("en-US")}만`;
  return `${sign}${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
}

function FinanceDailyChart({ snapshots }: { snapshots: DailySnapshot[] }) {
  if (snapshots.length === 0) {
    return (
      <div
        data-testid="finance-daily-empty"
        className="flex h-[150px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/10 bg-black/20 px-4 text-center"
      >
        <span className="text-[11.5px] font-semibold text-[var(--muted)]">아직 일별 재무 기록이 없습니다</span>
        <span className="text-[10px] leading-relaxed text-[var(--dim)]">
          자정 정산이 지나면 그날의 매출·비용·순이익·기업가치가 기록됩니다 (최근 {ACCOUNTING.snapshotCap}일 보관)
        </span>
      </div>
    );
  }
  const W = 640;
  const H = 168;
  const padL = 54;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const n = snapshots.length;
  const values = snapshots.flatMap((s) => [s.revenue, s.expenses, s.netProfit, 0]);
  let minV = Math.min(...values);
  let maxV = Math.max(...values);
  if (minV === maxV) maxV = minV + 1;
  const span = maxV - minV;
  maxV += span * 0.1;
  minV -= span * 0.1;
  const x = (i: number) => padL + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => padT + (1 - (v - minV) / (maxV - minV)) * innerH;
  const linePath = (key: "revenue" | "expenses" | "netProfit") =>
    snapshots.map((s, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(" ");
  const areaPath = `${linePath("revenue")} L${x(n - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const barW = Math.max(4, Math.min(14, (innerW / Math.max(n, 1)) * 0.42));
  const zeroY = y(0);
  const gridVals = [minV + (maxV - minV) * 0.9, (maxV + minV) / 2, minV + (maxV - minV) * 0.1];
  const labelEvery = n <= 10 ? 1 : Math.ceil(n / 6);
  const latest = snapshots[n - 1];
  return (
    <div data-testid="finance-daily-chart" data-days={n} data-first-day={snapshots[0].day} data-last-day={latest.day}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="일별 매출·비용·순이익 추이 그래프">
        <defs>
          <linearGradient id="feRevGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5b93b" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#f5b93b" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {gridVals.map((gv, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(gv)} y2={y(gv)} stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
            <text x={padL - 6} y={y(gv) + 3} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.42)">
              {formatCompactWon(gv)}
            </text>
          </g>
        ))}
        <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="rgba(255,255,255,0.24)" strokeWidth="1" strokeDasharray="3 3" />
        <path d={areaPath} fill="url(#feRevGrad)" />
        {snapshots.map((s, i) => {
          const yRev = y(s.revenue);
          const top = Math.min(yRev, zeroY);
          const h = Math.max(1, Math.abs(zeroY - yRev));
          return <rect key={s.day} x={x(i) - barW / 2} y={top} width={barW} height={h} rx={1.5} fill="#f5b93b" fillOpacity="0.5" />;
        })}
        <path data-testid="finance-chart-revenue" d={linePath("revenue")} fill="none" stroke="#f5b93b" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <path data-testid="finance-chart-expenses" d={linePath("expenses")} fill="none" stroke="#f2645a" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
        <path data-testid="finance-chart-profit" d={linePath("netProfit")} fill="none" stroke="#54d38a" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {snapshots.map((s, i) => (
          <g key={`pt-${s.day}`}>
            <circle cx={x(i)} cy={y(s.netProfit)} r="2.4" fill="#54d38a" />
            {(i % labelEvery === 0 || i === n - 1) && (
              <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.48)">
                {s.day}일
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-3 rounded-sm bg-[#f5b93b]" />매출
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-3 rounded-sm bg-[#f2645a]" />비용
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-3 rounded-sm bg-[#54d38a]" />순이익
        </span>
        <span className="ml-auto font-num text-[var(--dim)]" data-testid="finance-daily-latest">
          {latest.day}일차 · 매출 {formatWon(latest.revenue)} · 비용 {formatWon(latest.expenses)} · 순이익 {formatSignedWon(latest.netProfit)} · 기업가치 {formatWon(latest.enterpriseValue)}
        </span>
      </div>
    </div>
  );
}

/* ────────────────────────── Phase 12: 투자·자산 탭 (대차대조표 · 투자 상품 3종) ────────────────────────── */
function FinanceInvestTab({ state, onAccountingOp }: { state: FactoryEmpireState; onAccountingOp?: (op: AccountingOp) => void }) {
  const acct = getAccountingSummary(state);
  const v = acct.valuation;
  const r = acct.ratios;
  const cash = state.company.cash;
  const full = acct.deposits.length >= acct.maxDeposits;
  return (
    <div className="space-y-3" data-testid="finance-tab-panel-invest">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat
          label="투자 상품 평가액"
          value={formatWon(acct.depositValue)}
          tone="cyan"
          sub={`원금 ${formatWon(acct.depositPrincipal)} · 평가손익 ${formatSignedWon(acct.unrealizedIncome)}`}
          testId="invest-total-value"
        />
        <Stat
          label="누적 실현 손익"
          value={formatSignedWon(acct.totalInvestmentIncome)}
          tone={acct.totalInvestmentIncome >= 0 ? "good" : "bad"}
          sub={`누적 가입 ${formatWon(acct.totalInvested)} · 해지·만기 ${formatWon(acct.totalWithdrawn)}`}
          testId="invest-realized-income"
        />
        <Stat
          label="보유 상품"
          value={`${acct.deposits.length} / ${acct.maxDeposits}건`}
          sub={`예상 일일 이자 ${formatWon(acct.estimatedDailyInterest)} · 인덱스 펀드 제외`}
          testId="invest-deposit-count"
        />
        <Stat
          label="투자 가능 현금"
          value={formatWon(cash)}
          tone="amber"
          sub={`가입 단위 ₩100만 / ₩500만 · 자정 정산`}
          testId="invest-available-cash"
        />
      </div>

      <Card
        title="대차대조표 · 기업가치 평가"
        right={
          <span className="text-[10px] text-[var(--dim)]" data-testid="balance-cash-balanced">
            {acct.cashBalanced ? "현금 불변식 일치" : "현금 불변식 불일치"}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-x-5 md:grid-cols-2" data-testid="balance-sheet">
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-wide text-[var(--cyan)]">유동자산</div>
            <KV k="현금 (보유 자금)" v={formatWon(v.cash)} testId="balance-cash" />
            <KV
              k="재고 시가 (원자재·반제품·완제품)"
              v={formatWon(v.inventoryValue)}
              testId="balance-inventory"
            />
            <KV k="투자 상품 (예금·펀드 평가액)" v={formatWon(v.depositValue)} testId="balance-deposits" />
            <KV k="유동자산 합계" v={formatWon(v.currentAssets)} tone="info" testId="balance-current-assets" />
          </div>
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-wide text-[var(--amber)]">고정자산</div>
            <KV k="설비 (기계 장부가·비품)" v={formatWon(v.machineValue)} testId="balance-machines" />
            <KV k="창고 (확장 투자 누적)" v={formatWon(v.warehouseValue)} testId="balance-warehouse" />
            <KV k="트럭 (5톤 × 대수)" v={formatWon(v.truckValue)} testId="balance-trucks" />
            <KV k="부지 (기본 + 동·북 확장)" v={formatWon(v.landValue)} testId="balance-land" />
            <KV k="지점 공장 (제2·3공장 장부가)" v={formatWon(v.plantValue)} testId="balance-plants" />
            <KV k="고정자산 합계" v={formatWon(v.fixedAssets)} tone="info" testId="balance-fixed-assets" />
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">자산 합계</div>
            <div data-testid="balance-total-assets" className="font-num mt-0.5 text-[13px] font-bold">{formatWon(v.totalAssets)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">부채 (대출 잔액)</div>
            <div data-testid="balance-liabilities" className={`font-num mt-0.5 text-[13px] font-bold ${v.liabilities > 0 ? "text-[var(--bad)]" : ""}`}>{formatWon(v.liabilities)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">자본 (순자산 = 자산 − 부채)</div>
            <div data-testid="balance-equity" className={`font-num mt-0.5 text-[13px] font-bold ${v.equity >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>{formatWon(v.equity)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">기업가치 (EV)</div>
            <div data-testid="balance-enterprise-value" className="font-num mt-0.5 text-[13px] font-bold text-[var(--amber-strong)]">{formatWon(v.enterpriseValue)}</div>
          </div>
        </div>
        <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]">
          EV = 순자산 {formatWon(v.equity)} + 최근 일이익×{ACCOUNTING.evProfitMultiple} ({formatSignedWon(v.latestDailyProfit * ACCOUNTING.evProfitMultiple)}) + 거래처 신뢰도 보너스 {formatSignedWon(v.trustBonus)} (평균 신뢰도 50 기준 1점당 ₩200,000) = <b className="text-[var(--amber-strong)]">{formatWon(v.enterpriseValue)}</b> · 부채비율 {r.debtRatioPct === null ? "— (자본잠식)" : `${r.debtRatioPct.toFixed(1)}%`} · ROE {r.roePct === null ? "—" : `${r.roePct.toFixed(1)}%`} · ROA {r.roaPct === null ? "—" : `${r.roaPct.toFixed(1)}%`}
        </div>
      </Card>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[11.5px] font-bold tracking-wide text-[var(--muted)]">기업 투자 상품 3종 — 가입 (₩100만 / ₩500만)</h3>
          <span className="text-[10px] text-[var(--dim)]">자정 정산 시 이자·평가손익 반영</span>
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          {INVESTMENT_PRODUCTS.map((p) => {
            const mine = acct.deposits.filter((d) => d.product === p.id);
            const value = mine.reduce((n, d) => n + d.currentValue, 0);
            const principal = mine.reduce((n, d) => n + d.principal, 0);
            const accrued = mine.reduce((n, d) => n + d.accrued, 0);
            return (
              <div key={p.id} className="flex flex-col rounded-xl border border-white/8 bg-black/25 p-2.5" data-testid={`invest-product-${p.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12.5px] font-extrabold text-[var(--text)]">{p.name}</span>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${
                      p.riskLabel === "높음"
                        ? "border-[var(--bad)]/40 bg-[var(--bad)]/10 text-[var(--bad)]"
                        : "border-[var(--good)]/40 bg-[var(--good)]/10 text-[var(--good)]"
                    }`}
                  >
                    위험 {p.riskLabel}
                  </span>
                </div>
                <div className="font-num mt-0.5 text-[11px] font-bold text-[var(--amber-strong)]">{p.rateLabel}</div>
                <div className="mt-1 flex-1 text-[10px] leading-relaxed text-[var(--dim)]">{p.description}</div>
                <div className="mt-1.5 rounded-lg bg-white/[0.04] px-2 py-1.5 text-[10.5px]" data-testid={`invest-product-status-${p.id}`}>
                  <div className="flex justify-between">
                    <span className="text-[var(--dim)]">보유 {mine.length}건</span>
                    <span className="font-num font-bold">{formatWon(value)}</span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-[var(--dim)]">
                    <span>원금 {formatWon(principal)}</span>
                    <span className={`font-num font-semibold ${accrued >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>{formatSignedWon(accrued)}</span>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {ACCOUNTING.investTiers.map((amount) => {
                    const disabled = cash < amount || full || !onAccountingOp;
                    return (
                      <button
                        key={amount}
                        data-testid={`invest-${p.id}-${amount}`}
                        disabled={disabled}
                        onClick={() => onAccountingOp?.({ type: "invest", product: p.id, amount })}
                        className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg text-[11.5px] font-bold ${
                          disabled
                            ? "border border-white/8 bg-white/5 text-[var(--dim)] opacity-60"
                            : "bg-[var(--amber)] text-[#14181d] hover:bg-[var(--amber-strong)]"
                        }`}
                      >
                        {amount === 1_000_000 ? "₩100만 가입" : "₩500만 가입"}
                      </button>
                    );
                  })}
                </div>
                {full && <div className="mt-1 text-[9.5px] text-[var(--amber)]">보유 상품 최대 {acct.maxDeposits}건 — 해지 후 가입하세요</div>}
                {!full && cash < 1_000_000 && <div className="mt-1 text-[9.5px] text-[var(--amber)]">자금 부족 (보유 {formatWon(cash)})</div>}
              </div>
            );
          })}
        </div>
      </div>

      <Card
        title="보유 투자 상품"
        right={<span className="text-[10px] text-[var(--dim)]">평가액 = 원금 + 누적 이자·평가손익</span>}
      >
        {acct.deposits.length === 0 ? (
          <div data-testid="deposits-empty" className="py-4 text-center text-[11.5px] text-[var(--dim)]">
            보유 중인 투자 상품이 없습니다 — 위에서 ₩100만 / ₩500만을 가입해 보세요.
          </div>
        ) : (
          <div className="space-y-1.5" data-testid="deposit-list">
            {acct.deposits.map((d) => (
              <div
                key={d.id}
                data-testid={`deposit-row-${d.id}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11.5px] font-bold text-[var(--text)]">{d.productName}</span>
                    <span className="font-num rounded-md bg-white/8 px-1.5 py-0.5 text-[9.5px] text-[var(--muted)]">{d.id}</span>
                    {d.product === "bond" && d.maturityDay !== null && (
                      <span className="rounded-md border border-[var(--cyan)]/35 bg-[var(--cyan)]/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--cyan)]">
                        만기 {d.maturityDay}일차 (D-{d.maturityLeftDays ?? 0})
                      </span>
                    )}
                  </div>
                  <div className="font-num mt-0.5 text-[10.5px] text-[var(--muted)]">
                    원금 {formatWon(d.principal)} → 평가액 <b className="text-[var(--text)]">{formatWon(d.currentValue)}</b>{" "}
                    <span className={d.unrealized >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                      ({formatSignedWon(d.unrealized)})
                    </span>{" "}
                    · {d.openedDay}일차 가입
                  </div>
                </div>
                <button
                  data-testid={`withdraw-${d.id}`}
                  disabled={!onAccountingOp}
                  onClick={() => onAccountingOp?.({ type: "withdraw", depositId: d.id })}
                  className="hud-btn flex h-11 min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--amber)]/45 bg-[var(--amber)]/10 px-3 text-[11px] font-bold text-[var(--amber)] hover:bg-[var(--amber)]/18"
                >
                  {d.product === "bond" ? `중도 해지 · ${formatWon(d.principal)}` : `해지 · ${formatWon(d.currentValue)}`}
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function FinanceLoanTab({ state, onFinanceOp }: { state: FactoryEmpireState; onFinanceOp?: (op: FinanceOp) => void }) {
  const f = state.finance;
  const rate = getInterestRate(f.creditScore);
  const dailyInterest = getDailyInterest(state);
  const credit = getCreditLabel(f.creditScore);
  const offers = getLoanOffers(state);
  const repay = getRepayPlan(state);
  const creditTone = credit.tone === "good" ? "good" : credit.tone === "info" ? "cyan" : credit.tone === "bad" ? "bad" : "amber";
  return (
    <div className="space-y-3" data-testid="finance-tab-panel-loan">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="기업 신용도" value={`${f.creditScore.toFixed(1)} / 100`} tone={creditTone} sub={`${credit.label} · 기본 70`} testId="loan-credit" />
        <Stat label="현재 적용 연이율" value={`${rate.toFixed(1)}%`} tone="amber" sub="신용도별 4.5% ~ 8.5%" testId="loan-rate" />
        <Stat
          label="대출 잔액"
          value={formatWon(f.loanBalance)}
          tone={f.loanBalance > 0 ? "bad" : "plain"}
          sub={`누적 실행 ${formatWon(f.totalBorrowed)} · 상환 ${formatWon(f.totalRepaid)}`}
          testId="loan-balance"
        />
        <Stat
          label="일일 이자 (자정 자동 납부)"
          value={formatWon(dailyInterest)}
          tone={dailyInterest > 0 ? "bad" : "plain"}
          sub={`누적 이자 ${formatWon(state.company.expenseBreakdown.interest)}`}
          testId="loan-daily-interest"
        />
      </div>

      <Card title="기업 신용도 (0 ~ 100)" right={<ToneChip label={`${credit.label} · ${f.creditScore.toFixed(1)}`} tone={credit.tone} small />}>
        <Bar pct={f.creditScore} tone={credit.tone === "good" ? "good" : credit.tone === "bad" ? "bad" : "amber"} />
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10.5px] text-[var(--muted)]">
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">신용도 ↑</span> · 대출 정상 이자 납부 (+0.2/일) · 원금 ₩100만 상환 (+0.5) · 무대출 정상 운영 (+0.1/일)
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">신용도 ↓</span> · 대출 실행 (−0.2/₩100만) · 자정 시 자금 마이너스(연체) (−2.5/일)
          </div>
        </div>
      </Card>

      <Card title={`대출 실행 — 총 한도 ${formatWon(FINANCE.maxLoanBalance)}`} right={<span className="text-[10px] text-[var(--dim)]">잔액 {formatWon(f.loanBalance)}</span>}>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          {offers.map((o) => (
            <div key={o.id} className="rounded-xl border border-white/8 bg-black/25 p-2.5" data-testid={`loan-offer-row-${o.amount}`}>
              <div className="flex items-center justify-between">
                <span className="font-num text-[13.5px] font-extrabold text-[var(--text)]">{formatWon(o.amount)}</span>
                <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] text-[var(--dim)]">신용도 {o.minCredit}+</span>
              </div>
              <div className="mt-1 text-[10.5px] text-[var(--muted)]">
                연이율 <b className="text-[var(--amber-strong)]">{o.rate.toFixed(1)}%</b> · 일 이자 {formatWon(o.dailyInterest)}
              </div>
              <button
                data-testid={`take-loan-${o.amount}`}
                disabled={!o.enabled || !onFinanceOp}
                onClick={() => onFinanceOp?.({ type: "take-loan", amount: o.amount })}
                className={`hud-btn mt-2 flex h-11 min-h-[44px] w-full items-center justify-center rounded-lg text-[11.5px] font-bold ${
                  o.enabled
                    ? "bg-[var(--amber)] text-[#14181d] hover:bg-[var(--amber-strong)]"
                    : "border border-white/8 bg-white/5 text-[var(--dim)] opacity-60"
                }`}
              >
                대출 실행
              </button>
              {!o.enabled && o.reason && <div className="mt-1 text-[9.5px] leading-snug text-[var(--amber)]">{o.reason}</div>}
            </div>
          ))}
        </div>
      </Card>

      <Card title="원금 상환" right={<span className="text-[10px] text-[var(--dim)]">잔액 {formatWon(repay.balance)}</span>}>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <button
            data-testid="repay-partial"
            disabled={!repay.partialEnabled || !onFinanceOp}
            onClick={() => onFinanceOp?.({ type: "repay-loan", amount: repay.partialAmount })}
            className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-xl border text-[11.5px] font-bold ${
              repay.partialEnabled
                ? "border-[var(--cyan)]/45 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            부분 상환 {formatWon(repay.partialAmount)}
          </button>
          <button
            data-testid="repay-full"
            disabled={!repay.fullEnabled || !onFinanceOp}
            onClick={() => onFinanceOp?.({ type: "repay-loan", amount: "full" })}
            className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-xl border text-[11.5px] font-bold ${
              repay.fullEnabled
                ? "border-[var(--good)]/45 bg-[var(--good)]/10 text-[var(--good)] hover:bg-[var(--good)]/18"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            전액 상환 {formatWon(repay.fullAmount)}
          </button>
        </div>
        {(!repay.partialEnabled || !repay.fullEnabled) && (
          <div className="mt-2 text-[10px] leading-relaxed text-[var(--amber)]">
            {repay.partialReason ?? repay.fullReason} · 자금이 부족하면 원금 상환은 자정 이자 납부 후 다시 시도하세요.
          </div>
        )}
        <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] md:grid-cols-3">
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">누적 대출 실행 ({f.loanCount}회)</div>
            <div className="font-num mt-0.5 font-bold text-[var(--cyan)]">{formatWon(f.totalBorrowed)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">누적 원금 상환</div>
            <div className="font-num mt-0.5 font-bold text-[var(--good)]">{formatWon(f.totalRepaid)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">누적 이자 납부</div>
            <div className="font-num mt-0.5 font-bold text-[var(--amber-strong)]">{formatWon(state.company.expenseBreakdown.interest)}</div>
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────── Phase 13: 돌발 시장 이벤트 배너 (위기 대응 버튼 44px) ────────────────────────── */
function MarketEventBanner({ state, onMarketOp }: { state: FactoryEmpireState; onMarketOp?: (op: MarketOp) => void }) {
  const ev = getMarketEventView(state);
  const mk = state.market;
  if (!ev) {
    return (
      <Card title="돌발 시장 이벤트">
        <div
          data-testid="market-event-none"
          className="rounded-xl border border-dashed border-white/12 bg-black/20 px-3 py-3 text-[11.5px] leading-relaxed text-[var(--muted)]"
        >
          현재 활성 돌발 이벤트가 없습니다. 자정마다 결정적 시드로 긍정·위기 이벤트 6종이 돌발 발생합니다 (1건씩 · 지속 1~2일).
          <span className="mt-1 block text-[10.5px] text-[var(--dim)]">
            다음 이벤트는 최소 {MARKET_ENGINE.minGapDays}일 휴식 뒤 최대 45% 확률로 발생 · 누적 이벤트 {mk.eventHistory.length}건 · 누적 보조금 {formatWon(mk.totalSubsidy)}
          </span>
        </div>
      </Card>
    );
  }
  const crisis = ev.kind === "crisis";
  const accent = crisis ? "var(--bad)" : "var(--good)";
  return (
    <Card
      title="돌발 시장 이벤트 — 현재 활성"
      right={
        <ToneChip
          label={`${ev.kindLabel} · ${ev.startDay}~${ev.endDay}일차 · D-${ev.daysLeft}`}
          tone={crisis ? "bad" : "good"}
          small
        />
      }
    >
      <div
        data-testid="market-event-banner"
        data-event-id={ev.id}
        data-event-kind={ev.kind}
        data-response={ev.response ?? ""}
        className={`rounded-xl border px-3 py-2.5 ${crisis ? "border-[var(--bad)]/45 bg-[var(--bad)]/[0.08]" : "border-[var(--good)]/40 bg-[var(--good)]/[0.07]"}`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold ${crisis ? "border-[var(--bad)]/50 bg-[var(--bad)]/15 text-[var(--bad)]" : "border-[var(--good)]/50 bg-[var(--good)]/15 text-[var(--good)]"}`}
          >
            {crisis ? "⚠ 위기 이벤트" : "★ 긍정 이벤트"}
          </span>
          <span data-testid="market-event-name" className="text-[14px] font-extrabold text-[var(--text)]">
            {ev.name}
          </span>
          <span data-testid="market-event-period" className="font-num ml-auto text-[10.5px] font-semibold text-[var(--muted)]">
            {ev.startDay}~{ev.endDay}일차 · D-{ev.daysLeft}
          </span>
        </div>
        <div data-testid="market-event-effect" className="font-num mt-1 text-[12.5px] font-bold" style={{ color: accent }}>
          {ev.effectText}
        </div>
        <div className="mt-1 text-[10.5px] leading-relaxed text-[var(--muted)]">{ev.description}</div>

        {ev.response ? (
          <div
            data-testid="market-event-response"
            className="mt-2 flex items-center gap-1.5 rounded-lg border border-[var(--cyan)]/35 bg-[var(--cyan)]/[0.08] px-2.5 py-2 text-[11px] font-semibold text-[var(--cyan)]"
          >
            <Icon name="check" size={13} />
            <span>대응 완료 — {ev.responseLabel}</span>
          </div>
        ) : ev.options.length > 0 ? (
          <div className="mt-2 space-y-1.5" data-testid="market-event-options">
            <div className="text-[10px] font-bold text-[var(--muted)]">위기 대응 선택 (이벤트당 1회 · 즉시 반영)</div>
            <div className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
              {ev.options.map((op) => (
                <button
                  key={op.type}
                  data-testid={`market-response-${op.type}`}
                  disabled={op.disabled || !onMarketOp}
                  onClick={() => onMarketOp?.({ type: "respond", response: op.type })}
                  className={`hud-btn flex h-11 min-h-[44px] flex-col items-start justify-center rounded-xl border px-2.5 text-left ${
                    op.disabled
                      ? "cursor-not-allowed border-white/8 bg-black/20 text-[var(--dim)]"
                      : op.type === "hold"
                        ? "border-white/15 bg-white/[0.04] text-[var(--muted)] hover:text-white"
                        : "border-[var(--bad)]/50 bg-[var(--bad)]/12 text-[var(--bad)] hover:bg-[var(--bad)]/20"
                  }`}
                >
                  <span className="text-[11.5px] font-extrabold leading-tight">{op.label}</span>
                  <span className="font-num text-[9.5px] font-semibold opacity-80">
                    {op.cost > 0 ? `${formatWon(op.cost)}` : "비용 없음"}
                  </span>
                </button>
              ))}
            </div>
            <div data-testid="market-event-option-hints" className="space-y-0.5 text-[9.5px] leading-snug text-[var(--dim)]">
              {ev.options.map((op) => (
                <div key={op.type} data-testid={`market-response-hint-${op.type}`}>
                  <b className="text-[var(--muted)]">{op.label}</b> — {op.disabled && op.reason ? op.reason : op.description}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div data-testid="market-event-no-response" className="mt-2 text-[10.5px] text-[var(--dim)]">
            이 이벤트는 별도 대응 없이 기간 동안 효과가 적용됩니다.
          </div>
        )}
      </div>
    </Card>
  );
}

function FinanceMarketTab({ state, onMarketOp }: { state: FactoryEmpireState; onMarketOp?: (op: MarketOp) => void }) {
  const m = getMarketSummary(state);
  const matPct = ((m.materialPrice - MARKET.materialMin) / (MARKET.materialMax - MARKET.materialMin)) * 100;
  const demPct = ((m.demandMultiplier - MARKET.demandMin) / (MARKET.demandMax - MARKET.demandMin)) * 100;
  const cycleTone: "good" | "bad" | "cyan" = m.cycle === "boom" ? "good" : m.cycle === "recession" ? "bad" : "cyan";
  const shareSum = Math.round(m.ranking.reduce((n, r) => n + r.share, 0) * 10) / 10;
  const completedContracts = state.clients.reduce((n, c) => n + c.completedContracts, 0);
  const techCount = state.research.unlockedTechs.length;
  return (
    <div className="space-y-3" data-testid="finance-tab-panel-market">
      <MarketEventBanner state={state} onMarketOp={onMarketOp} />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="경기 사이클" value={m.cycleLabel} tone={cycleTone} sub={`${m.cycleStartDay}~${m.cycleEndDay}일차 · D-${m.daysLeft}`} testId="market-cycle" />
        <Stat
          label="원자재 시세 (오늘)"
          value={`${formatWon(m.effectiveMaterialPrice)}/개`}
          tone={m.effectiveMaterialPrice > MARKET.materialBase ? "bad" : m.effectiveMaterialPrice < MARKET.materialBase ? "good" : "plain"}
          sub={m.eventMaterialMult !== 1 ? `돌발 이벤트 반영 — 기본 ${formatWon(m.materialPrice)} ×${m.eventMaterialMult}` : `기준 ₩4,500 · 범위 ₩3,800~₩5,400`}
          testId="market-material-price"
        />
        <Stat
          label="완제품 수요 배율"
          value={`×${m.effectiveDemandMultiplier.toFixed(3)}`}
          tone={m.effectiveDemandMultiplier >= 1 ? "good" : "bad"}
          sub={m.eventDemandMult !== 1 ? `돌발 이벤트 반영 — 기본 ×${m.demandMultiplier.toFixed(3)} ×${m.eventDemandMult}` : "범위 ×0.90 ~ ×1.15"}
          testId="market-demand-multiplier"
        />
        <Stat
          label="품질 등급"
          value={`${m.qualityGrade} 등급`}
          tone={m.qualityGrade === "S" ? "good" : m.qualityGrade === "B" ? "bad" : "cyan"}
          sub={`출하 단가 ×${m.gradeMult.toFixed(2)} · 다음 판정까지 ${m.windowRemaining}개`}
          testId="market-quality-grade"
        />
      </div>

      {/* Phase 13: 경쟁기업 3곳 + 한빛정밀 시장 점유율 랭킹 (합계 100.0%) */}
      <Card
        title="경쟁기업 3곳 · 시장 점유율 랭킹 (합계 100.0%)"
        right={<ToneChip label={`${PLAYER_MARKET_NAME} ${m.playerShare.toFixed(1)}% · ${m.playerRank}위 / 4`} tone={m.playerRank === 1 ? "good" : "info"} small />}
      >
        <div data-testid="market-competitors" data-share-sum={shareSum.toFixed(1)} className="space-y-1.5">
          {m.ranking.map((r) => (
            <div
              key={r.id}
              data-testid={`market-rank-${r.id}`}
              data-rank={r.rank}
              data-share={r.share.toFixed(1)}
              className={`rounded-lg border px-2.5 py-2 ${
                r.isPlayer ? "border-[var(--amber)]/45 bg-[var(--amber)]/[0.07]" : "border-white/8 bg-black/20"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-num grid h-5 w-5 shrink-0 place-items-center rounded bg-white/8 text-[10px] font-extrabold text-[var(--text)]">
                  {r.rank}
                </span>
                <span className="text-[12.5px] font-extrabold text-[var(--text)]">{r.name}</span>
                {r.isPlayer && (
                  <span className="rounded bg-[var(--amber)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--amber)]">내 기업</span>
                )}
                <ToneChip label={r.styleLabel} tone={r.isPlayer ? "info" : "neutral"} small />
                <span data-testid={`market-share-${r.id}`} className="font-num ml-auto text-[13.5px] font-extrabold text-[var(--cyan)]">
                  {r.share.toFixed(1)}%
                </span>
              </div>
              <Bar pct={r.share} tone={r.isPlayer ? "amber" : "cyan"} />
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[9.5px] text-[var(--dim)]">
                {r.isPlayer ? (
                  <span>
                    기업가치 · 품질 {m.qualityGrade} · 완료 계약 {completedContracts}건 · 완료 기술 {techCount}개 반영
                  </span>
                ) : (
                  <>
                    <span>가격 지수 {r.priceIndex.toFixed(1)}</span>
                    <span>품질 점수 {r.qualityScore.toFixed(1)}</span>
                    <span
                      data-testid={`market-delta-${r.id}`}
                      className={r.growthDelta > 0 ? "text-[var(--bad)]" : r.growthDelta < 0 ? "text-[var(--good)]" : ""}
                    >
                      전일 {r.growthDelta > 0 ? "+" : ""}
                      {r.growthDelta.toFixed(1)}%p
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <div data-testid="market-share-sum" className="mt-2 text-right text-[10.5px] font-semibold text-[var(--muted)]">
          점유율 합계 {shareSum.toFixed(1)}% · 0.1% 단위 최대잉여법 배분 (자정마다 재계산)
        </div>
        <div className="mt-1 text-[10px] leading-relaxed text-[var(--dim)]">
          한빛정밀 점수 = 기본 {MARKET_ENGINE.playerBaseScore} + √(기업가치÷100만)×{MARKET_ENGINE.evWeight} + 품질 보너스(S +{MARKET_ENGINE.qualityBonus.S} / B {MARKET_ENGINE.qualityBonus.B}) + 완료 계약×{MARKET_ENGINE.contractWeight} + 완료 기술×{MARKET_ENGINE.techWeight}. 경쟁사는 스타일별 성장률(가격 공세형 · 고품질 프리미엄형 · 기술 혁신형)로 매일 성장합니다.
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card title="경기 사이클 (3일 / 5일 주기 · 결정적 시드)">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[var(--muted)]">현재 사이클</span>
            <span className="font-bold">{m.cycleLabel} ({m.cycle === "boom" ? "호황" : m.cycle === "recession" ? "침체" : "안정"}) · {m.cycleStartDay}~{m.cycleEndDay}일차</span>
          </div>
          <div className="mt-1.5 text-[10.5px] leading-relaxed text-[var(--dim)]">
            {m.cycle === "boom"
              ? "호황: 원자재 가격과 완제품 수요가 함께 상승 — 판매 단가 ×1.10, 시세 약 +10%"
              : m.cycle === "recession"
                ? "침체: 수요가 줄어 판매 단가 ×0.94, 원자재 시세는 약 −10%로 하락"
                : "안정: 시세·수요 모두 기준값 부근에서 소폭 변동"}
          </div>
          <div className="mt-2.5 text-[11.5px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">원자재 시세</span>
              <span className="font-num font-bold">{formatWon(m.materialPrice)} / 개</span>
            </div>
            <Bar pct={matPct} tone={m.materialPrice > MARKET.materialBase ? "bad" : m.materialPrice < MARKET.materialBase ? "good" : "cyan"} />
            <div className="mt-0.5 flex justify-between text-[9.5px] text-[var(--dim)]"><span>₩3,800</span><span>₩4,500</span><span>₩5,400</span></div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[var(--muted)]">완제품 수요 배율</span>
              <span className="font-num font-bold">×{m.demandMultiplier.toFixed(3)}</span>
            </div>
            <Bar pct={demPct} tone={m.demandMultiplier >= 1 ? "good" : "bad"} />
            <div className="mt-0.5 flex justify-between text-[9.5px] text-[var(--dim)]"><span>×0.90</span><span>×1.00</span><span>×1.15</span></div>
          </div>
          <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]">
            매일 자정 시세와 수요가 결정적 시드로 갱신됩니다. 원자재 자동·수동 발주 모두 오늘 시세로 결제되고, 출하는 오늘 수요 배율과 품질 등급이 적용됩니다.
            {m.eventMaterialMult !== 1 || m.eventDemandMult !== 1 ? (
              <span className="mt-1 block font-semibold text-[var(--amber-strong)]">
                돌발 이벤트 적용 중 — 유효 원자재 시세 {formatWon(m.effectiveMaterialPrice)}/개 (기본 ×{m.eventMaterialMult}) · 유효 수요 ×{m.effectiveDemandMultiplier.toFixed(3)} (기본 ×{m.eventDemandMult})
              </span>
            ) : null}
            {m.marketCostMult !== 1 ? (
              <span className="mt-1 block font-semibold text-[var(--bad)]">
                전력·관리·유지비 배율 ×{m.marketCostMult.toFixed(2)} 적용 중 (전력 피크 요금 ×1.25 · 긴급 절감 모드 ×0.80)
              </span>
            ) : null}
          </div>
        </Card>

        <Card title="품질 등급 (S / A / B)" right={<ToneChip label={QUALITY_GRADE_LABEL[m.qualityGrade]} tone={m.qualityGrade === "S" ? "good" : m.qualityGrade === "B" ? "bad" : "info"} small />}>
          <KV k="현재 등급" v={`${m.qualityGrade} · 출하 단가 ×${m.gradeMult.toFixed(2)}`} tone={m.qualityGrade === "S" ? "good" : m.qualityGrade === "B" ? "bad" : "info"} />
          <KV k="등급별 보너스" v="S +12% · A 기준 · B −8%" />
          <KV k="최근 검사 구간" v={`${m.windowInspected} / ${QUALITY_WINDOW}개 · 불량 ${m.windowDefects}개 (${m.windowInspected > 0 ? ((m.windowDefects / m.windowInspected) * 100).toFixed(1) : "0.0"}%)`} />
          <KV k="품질검사 직원 평균 숙련도" v={`${m.qualitySkill.toFixed(0)} / 100`} tone={m.qualitySkill >= 60 ? "good" : "warn"} />
          <KV k="판정 기준" v="숙련도 보정 후 불량률 ≤2.0% S · ≤4.5% A · 초과 B" />
          <div className="mt-1.5">
            <Bar pct={(m.windowInspected / QUALITY_WINDOW) * 100} tone="amber" />
            <div className="mt-1 text-[10px] text-[var(--dim)]">다음 품질 판정까지 검사 {m.windowRemaining}개 남음 (구간이 차면 최근 불량률로 등급 재판정)</div>
          </div>
          <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]">
            불량률이 낮을수록, 품질관리부 직원의 숙련도가 높을수록 좋은 등급이 나옵니다. 설비 업그레이드(Lv2·3)와 품질 직원 교육·배치가 S등급의 지름길입니다.
          </div>
        </Card>
      </div>

      <Card title="제품별 적용 단가 · 마진 (오늘 시세·수요·품질 반영)">
        <div className="scroll-thin overflow-x-auto rounded-lg border border-white/8">
          <table className="w-full min-w-[430px] text-[11.5px]">
            <thead className="bg-white/[0.04] text-[10.5px] text-[var(--muted)]">
              <tr>
                <th className="px-2.5 py-2 text-left font-semibold">제품</th>
                <th className="px-2 py-2 text-right font-semibold">투입 자재</th>
                <th className="px-2 py-2 text-right font-semibold">기준 단가</th>
                <th className="px-2 py-2 text-right font-semibold">적용 단가</th>
                <th className="px-2 py-2 text-right font-semibold">원가</th>
                <th className="px-2.5 py-2 text-right font-semibold">개당 마진</th>
              </tr>
            </thead>
            <tbody>
              {PRODUCTS.map((p) => {
                const mg = getProductMargin(state, p.id);
                const active = p.id === state.production.productId;
                return (
                  <tr key={p.id} data-testid={`market-product-row-${p.id}`} className={`border-t border-white/5 ${active ? "bg-[var(--amber)]/[0.06]" : ""}`}>
                    <td className="px-2.5 py-2 font-semibold">
                      {p.code} {active ? <span className="ml-1 rounded bg-[var(--amber)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--amber)]">생산 중</span> : null}
                    </td>
                    <td className="font-num px-2 py-2 text-right">{mg.rawPerUnit}개</td>
                    <td className="font-num px-2 py-2 text-right">{formatWon(mg.basePrice)}</td>
                    <td className="font-num px-2 py-2 text-right font-bold text-[var(--cyan)]">{formatWon(mg.unitPrice)}</td>
                    <td className="font-num px-2 py-2 text-right">{formatWon(mg.unitCost)}</td>
                    <td className={`font-num px-2.5 py-2 text-right font-bold ${mg.margin >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
                      {formatWon(mg.margin)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="세금 정산 (주간 간이 법인세 10%)">
        <div className="grid grid-cols-2 gap-2 text-[11px] md:grid-cols-4">
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">다음 정산일</div>
            <div className="font-num mt-0.5 font-bold">{m.nextTaxDay}일차 자정</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">지난 정산 법인세</div>
            <div className="font-num mt-0.5 font-bold text-[var(--amber-strong)]">{formatWon(m.lastTaxAmount)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">누적 법인세</div>
            <div className="font-num mt-0.5 font-bold">{formatWon(state.company.expenseBreakdown.tax)}</div>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-2">
            <div className="text-[10px] text-[var(--dim)]">정산 횟수</div>
            <div className="font-num mt-0.5 font-bold">{m.taxSettlements}회</div>
          </div>
        </div>
        <div className="mt-2 text-[10px] leading-relaxed text-[var(--dim)]">
          7일마다 자정에 주간 매출 − 주간 비용(세금 제외)의 흑자분에 간이 세율 10%를 부과합니다. 결손이면 0원이며, 세금과 대출 이자는 모두 손익표의 비용에 포함됩니다.
        </div>
      </Card>

      {/* Phase 13: 최근 돌발 이벤트 이력 */}
      <Card
        title="최근 돌발 이벤트 이력"
        right={
          <span data-testid="market-event-history-count" className="text-[10px] text-[var(--dim)]">
            최신 {m.eventHistory.length}건 / 최대 {MARKET_ENGINE.maxHistory}건 · 누적 보조금 {formatWon(m.totalSubsidy)}
          </span>
        }
      >
        {m.eventHistory.length === 0 ? (
          <div data-testid="market-event-history-empty" className="rounded-lg border border-dashed border-white/10 bg-black/20 px-3 py-3 text-center text-[11px] text-[var(--dim)]">
            아직 발생한 돌발 이벤트가 없습니다. 첫 이벤트는 빠르면 3일차 자정에 발생합니다.
          </div>
        ) : (
          <div data-testid="market-event-history" className="space-y-1">
            {m.eventHistory.map((e) => (
              <div key={e.id} data-testid={`market-history-${e.id}`} className="flex items-start gap-2 rounded-lg bg-black/20 px-2.5 py-1.5">
                <span
                  className={`mt-0.5 shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${
                    e.kind === "crisis" ? "bg-[var(--bad)]/15 text-[var(--bad)]" : "bg-[var(--good)]/15 text-[var(--good)]"
                  }`}
                >
                  {e.kind === "crisis" ? "위기" : "긍정"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-bold text-[var(--text)]">
                    {e.name}{" "}
                    <span className="font-num text-[10px] font-normal text-[var(--muted)]">
                      {e.startDay}~{e.endDay}일차{e.amount ? ` · +${formatWon(e.amount)}` : ""}
                    </span>
                  </div>
                  <div className="text-[10px] leading-snug text-[var(--dim)]">
                    {e.effectSummary} · 대응 {e.response ? MARKET_RESPONSES[e.response].label : "없음"}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ────────────────────────── 거래처 (Phase 8: 수주 제안 / 진행 계약 / 거래처 목록 3탭) ────────────────────────── */
const CONTACTS_TABS: { id: ContactsTab; label: string; testId: string }[] = [
  { id: "offers", label: "수주 제안", testId: "contacts-tab-offers" },
  { id: "active", label: "진행 계약", testId: "contacts-tab-active" },
  { id: "clients", label: "거래처 목록", testId: "contacts-tab-clients" },
];

function contractDueLabel(left: number): string {
  if (left < 0) return `기한 초과 D+${-left}`;
  if (left === 0) return "D-0 오늘 마감";
  return `D-${left}`;
}

function ContactsContent({
  state,
  tab,
  onTab,
  onContractsOp,
}: {
  state: FactoryEmpireState;
  tab: ContactsTab;
  onTab: (tab: ContactsTab) => void;
  onContractsOp?: (op: ContractsOp) => void;
}) {
  const summary = getContractsSummary(state);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmCancel) return;
    const t = window.setTimeout(() => setConfirmCancel(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmCancel]);

  const counts: Record<ContactsTab, number> = {
    offers: summary.offerCount,
    active: summary.activeCount,
    clients: state.clients.length,
  };
  const full = state.contracts.active.length >= CONTRACTS.maxActive;
  const currentGrade = state.economy.qualityGrade;

  return (
    <div className="space-y-3" data-testid="contacts-content">
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="거래처 탭">
        {CONTACTS_TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              data-testid={t.testId}
              onClick={() => onTab(t.id)}
              className={`hud-btn relative flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-[12px] font-bold ${
                active
                  ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.3)]"
                  : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
              }`}
            >
              {t.label}
              <span
                className={`font-num rounded px-1 text-[10px] font-extrabold ${
                  active ? "bg-[#14181d]/15 text-[#14181d]" : "bg-white/8 text-[var(--dim)]"
                }`}
              >
                {counts[t.id]}
              </span>
              {t.id === "active" && summary.dueSoonCount > 0 && (
                <span className="animate-blink absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--bad)]" />
              )}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="contacts-summary">
        <Stat
          label="진행 계약"
          value={`${summary.activeCount} / ${summary.maxActive}건`}
          tone={summary.activeCount >= summary.maxActive ? "amber" : "cyan"}
          sub={`수주 제안 ${summary.offerCount}건 대기`}
          testId="contacts-active-count"
        />
        <Stat
          label="완료 계약"
          value={`${formatNumber(summary.completedTotal)}건`}
          sub={`기한 초과 실패 ${summary.failedTotal}건`}
          tone={summary.failedTotal > 0 ? "amber" : "plain"}
          testId="contacts-completed-count"
        />
        <Stat
          label="평균 거래처 신뢰도"
          value={`${summary.avgTrust.toFixed(1)} / 100`}
          sub={`장기 거래처 ${summary.longTermCount}곳 · 신뢰도 80+ 단가 +8%`}
          testId="contacts-avg-trust"
        />
        <Stat
          label="누적 위약금"
          value={formatWon(summary.penaltyPaid)}
          tone={summary.penaltyPaid > 0 ? "bad" : "plain"}
          sub={`기한 초과 시 계약금의 ${Math.round(CONTRACTS.penaltyRate * 100)}%`}
          testId="contacts-penalty"
        />
      </div>

      {tab === "offers" && (
        <div className="space-y-2" data-testid="contacts-tab-panel-offers">
          {full && (
            <div
              data-testid="contacts-full-notice"
              className="rounded-xl border border-[var(--amber)]/45 bg-[var(--amber)]/[0.08] px-3 py-2 text-[11px] font-semibold text-[var(--amber)]"
            >
              진행 계약이 최대 {CONTRACTS.maxActive}건입니다 — ‘진행 계약’ 탭에서 납품하거나 취소한 뒤 새 제안을 수락하세요.
            </div>
          )}
          {state.contracts.offers.length === 0 && (
            <div className="py-6 text-center text-[11.5px] text-[var(--dim)]">대기 중인 수주 제안이 없습니다.</div>
          )}
          {state.contracts.offers.map((o) => {
            const client = state.clients.find((c) => c.id === o.clientId);
            const prod = PRODUCTS.find((p) => p.id === o.productId);
            const amount = getOfferAmount(state, o);
            const qualityOk = meetsRequiredQuality(currentGrade, o.requiredQuality);
            const stock = getProductFinishedStock(state, o.productId);
            return (
              <div key={o.id} data-testid={`offer-card-${o.id}`} className="rounded-xl border border-white/8 bg-black/25 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-extrabold text-[var(--text)]">{client?.name ?? o.clientId}</span>
                  <ToneChip label={`${client?.industry ?? ""} · ${CLIENT_SCALE_LABEL[client?.scale ?? "중"]}`} tone="neutral" small />
                  {client?.isLongTerm && (
                    <span
                      data-testid={`offer-longterm-${o.id}`}
                      className="rounded-md border border-[var(--good)]/45 bg-[var(--good)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--good)]"
                    >
                      장기 거래처 +8%
                    </span>
                  )}
                  {getResearchModifiers(state).contractBonus > 0 && (
                    <span
                      data-testid={`offer-erp-${o.id}`}
                      className="rounded-md border border-[var(--cyan)]/45 bg-[var(--cyan)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--cyan)]"
                    >
                      ERP 동기화 +{Math.round(getResearchModifiers(state).contractBonus * 100)}%
                    </span>
                  )}
                  <span className="font-num ml-auto text-[15px] font-extrabold text-[var(--cyan)]">{formatWon(amount)}</span>
                </div>
                <div className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                  <b className="text-[var(--text)]">{prod?.code} {prod?.shortName}</b> {o.quantity}개 · 요구 품질{" "}
                  <b className="text-[var(--text)]">{o.requiredQuality}</b> · 납품 기한 <b className="text-[var(--text)]">D-{o.deadlineDays}</b> (
                  수락일로부터 {o.deadlineDays}일) · 위약금 <b className="text-[var(--amber-strong)]">{formatWon(o.penalty)}</b>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px]">
                  <span className={qualityOk ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                    현재 품질 {currentGrade} — {qualityOk ? `요구 ${o.requiredQuality} 충족 ✓` : `요구 ${o.requiredQuality} 미달 (−15%·신뢰도 −6)`}
                  </span>
                  <span className="text-[var(--dim)]">완제품 재고 {formatNumber(stock)}/{o.quantity}개</span>
                </div>
                <button
                  data-testid={`offer-accept-${o.id}`}
                  disabled={full || !onContractsOp}
                  onClick={() => onContractsOp?.({ type: "accept", offerId: o.id })}
                  className={`hud-btn mt-2 flex h-11 min-h-[44px] w-full items-center justify-center rounded-lg text-[12px] font-bold ${
                    !full
                      ? "bg-[var(--amber)] text-[#14181d] hover:bg-[var(--amber-strong)]"
                      : "border border-white/8 bg-white/5 text-[var(--dim)] opacity-60"
                  }`}
                >
                  {full ? "최대 3건 진행 중 — 수락 불가" : "계약 수락"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === "active" && (
        <div className="space-y-2" data-testid="contacts-tab-panel-active">
          {state.contracts.active.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-6 text-center text-[11.5px] text-[var(--dim)]">
              진행 중인 계약이 없습니다. ‘수주 제안’ 탭에서 계약을 수락하세요. (최대 {CONTRACTS.maxActive}건 동시 진행)
            </div>
          )}
          {state.contracts.active.map((c) => {
            const client = state.clients.find((cl) => cl.id === c.clientId);
            const prod = PRODUCTS.find((p) => p.id === c.productId);
            const left = getContractDaysLeft(state, c);
            const urgent = left <= 1;
            const qualityOk = meetsRequiredQuality(currentGrade, c.requiredQuality);
            const stock = getProductFinishedStock(state, c.productId);
            const enough = stock >= c.quantity;
            const early = state.clock.day < c.dueDay;
            const payout = qualityOk ? c.amount : Math.round(c.amount * CONTRACTS.shortfallAmountFactor);
            const confirming = confirmCancel === c.id;
            return (
              <div
                key={c.id}
                data-testid={`contract-card-${c.id}`}
                className={`rounded-xl border p-3 ${
                  urgent ? "border-[var(--bad)]/45 bg-[var(--bad)]/[0.06]" : "border-white/8 bg-black/25"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-extrabold text-[var(--text)]">{client?.name ?? c.clientId}</span>
                  <span
                    data-testid={`contract-due-${c.id}`}
                    className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold ${
                      urgent
                        ? "border-[var(--bad)]/55 bg-[var(--bad)]/15 text-[var(--bad)]"
                        : "border-white/12 bg-white/5 text-[var(--muted)]"
                    }`}
                  >
                    {contractDueLabel(left)} · 기한 {c.dueDay}일차
                  </span>
                  {client?.isLongTerm && (
                    <span className="rounded-md border border-[var(--good)]/45 bg-[var(--good)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--good)]">
                      장기 거래처 +8%
                    </span>
                  )}
                  <span className="font-num ml-auto text-[15px] font-extrabold text-[var(--cyan)]">{formatWon(c.amount)}</span>
                </div>
                <div className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                  <b className="text-[var(--text)]">{prod?.code} {prod?.shortName}</b> {c.quantity}개 · 요구 품질{" "}
                  <b className="text-[var(--text)]">{c.requiredQuality}</b> · 위약금 {formatWon(c.penalty)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px]">
                  <span data-testid={`contract-stock-${c.id}`} className={enough ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                    완제품 재고 {formatNumber(stock)}/{c.quantity}개 {enough ? "✓ 납품 가능" : "— 재고 부족"}
                  </span>
                  <span className={qualityOk ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                    품질 {currentGrade}/{c.requiredQuality} {qualityOk ? "충족" : "미달"}
                  </span>
                  <span className="text-[var(--dim)]">
                    납품 시 {formatWon(payout)} 입금{qualityOk ? ` · 신뢰도 +${CONTRACTS.deliverTrustGain}${early ? ` (+조기 +${CONTRACTS.earlyTrustBonus})` : ""} · 신용도 +${CONTRACTS.deliverCreditGain}` : ` · −15% 감액 · 신뢰도 −${CONTRACTS.shortfallTrustLoss}`}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    data-testid={`contract-deliver-${c.id}`}
                    disabled={!onContractsOp}
                    onClick={() => onContractsOp?.({ type: "deliver", contractId: c.id })}
                    className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg text-[12px] font-bold ${
                      enough
                        ? "bg-[var(--good)] text-[#14181d] hover:brightness-110"
                        : "border border-[var(--good)]/30 bg-[var(--good)]/10 text-[var(--good)]"
                    }`}
                  >
                    납품하기
                  </button>
                  <button
                    data-testid={`contract-cancel-${c.id}`}
                    disabled={!onContractsOp}
                    onClick={() => {
                      if (!confirming) {
                        setConfirmCancel(c.id);
                        return;
                      }
                      setConfirmCancel(null);
                      onContractsOp?.({ type: "cancel", contractId: c.id });
                    }}
                    className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg border text-[12px] font-bold ${
                      confirming
                        ? "border-[var(--bad)]/60 bg-[var(--bad)]/15 text-[var(--bad)]"
                        : "border-white/12 bg-white/5 text-[var(--muted)] hover:text-white"
                    }`}
                  >
                    {confirming ? "한 번 더 누르면 취소" : "계약 취소"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "clients" && (
        <div className="space-y-2" data-testid="contacts-tab-panel-clients">
          {state.clients.map((c) => {
            const toLongTerm = Math.max(0, CONTRACTS.longTermTrust - c.trust);
            return (
              <div key={c.id} data-testid={`client-card-${c.id}`} className="rounded-xl border border-white/8 bg-black/25 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-extrabold text-[var(--text)]">{c.name}</span>
                  <ToneChip label={`${c.industry} · ${CLIENT_SCALE_LABEL[c.scale]}`} tone="neutral" small />
                  <ToneChip label={`요구 품질 ${c.requiredQuality}`} tone={c.requiredQuality === "S" ? "warn" : "info"} small />
                  {c.isLongTerm ? (
                    <span
                      data-testid={`client-longterm-${c.id}`}
                      className="ml-auto rounded-md border border-[var(--good)]/45 bg-[var(--good)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--good)]"
                    >
                      장기 거래처 · 단가 +8%
                    </span>
                  ) : (
                    <span className="ml-auto text-[10px] text-[var(--dim)]">장기 거래처까지 신뢰도 {toLongTerm.toFixed(0)} 남음</span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-[var(--muted)]">
                  선호 제품 {c.preferredProducts.map((id) => PRODUCTS.find((p) => p.id === id)?.code ?? id).join(" · ")} · 완료 {c.completedContracts}건 · 실패 {c.failedContracts}건
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <Bar pct={c.trust} tone={c.isLongTerm ? "good" : c.trust >= 60 ? "cyan" : "amber"} />
                  </div>
                  <span
                    data-testid={`client-trust-${c.id}`}
                    className={`font-num w-[74px] shrink-0 text-right text-[11.5px] font-bold ${
                      c.isLongTerm ? "text-[var(--good)]" : "text-[var(--text)]"
                    }`}
                  >
                    {c.trust.toFixed(1)} / 100
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ────────────────────────── 물류 (Phase 11: 창고·재고 / 배차·운송 2탭) ────────────────────────── */
const LOGISTICS_TABS: { id: LogisticsTab; label: string; testId: string }[] = [
  { id: "warehouse", label: "창고·재고", testId: "logistics-tab-warehouse" },
  { id: "fleet", label: "배차·운송", testId: "logistics-tab-fleet" },
];

function LogisticsContent({
  state,
  tab,
  onTab,
  onLogisticsOp,
}: {
  state: FactoryEmpireState;
  tab: LogisticsTab;
  onTab: (tab: LogisticsTab) => void;
  onLogisticsOp?: (op: LogisticsOp) => void;
}) {
  return (
    <div className="space-y-3" data-testid="logistics-content">
      <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="물류 탭">
        {LOGISTICS_TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              data-testid={t.testId}
              onClick={() => onTab(t.id)}
              className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-xl border text-[12px] font-bold ${
                active
                  ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.3)]"
                  : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === "warehouse" && <LogisticsWarehouseTab state={state} onLogisticsOp={onLogisticsOp} />}
      {tab === "fleet" && <LogisticsFleetTab state={state} onLogisticsOp={onLogisticsOp} />}
    </div>
  );
}

function LogisticsWarehouseTab({
  state,
  onLogisticsOp,
}: {
  state: FactoryEmpireState;
  onLogisticsOp?: (op: LogisticsOp) => void;
}) {
  const sm = getLogisticsSummary(state);
  const u = sm.usage;
  const prod = getActiveProduct(state);
  const matPrice = state.economy.materialPrice;
  const usageTone = u.full ? "bad" : u.ratio >= 0.85 ? "amber" : "good";
  const pctClamped = Math.min(100, u.usagePct);
  const decDisabled = sm.safetyStock <= sm.safetyMin;
  const incDisabled = sm.safetyStock >= sm.safetyMax;
  return (
    <div className="space-y-3" data-testid="logistics-tab-panel-warehouse">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat
          label="창고 사용률"
          value={`${u.usagePct}%`}
          tone={usageTone}
          sub={`${formatNumber(u.total)} / ${formatNumber(u.capacity)}개 · 잔여 ${formatNumber(u.remaining)}개`}
          testId="logistics-usage-pct"
        />
        <Stat
          label="창고 등급"
          value={`Lv${sm.warehouseLevel} · ${formatNumber(sm.capacity)}개`}
          tone="cyan"
          sub={sm.nextLevel ? `다음 Lv${sm.nextLevel} ${formatNumber(sm.nextCapacity ?? 0)}개` : "최대 등급 (Lv4)"}
          testId="logistics-warehouse-level"
        />
        <Stat
          label={`원자재 (안전재고 ${sm.safetyStock})`}
          value={`${formatNumber(u.raw)}개`}
          tone={u.raw < sm.safetyStock ? "amber" : "plain"}
          sub={`자동 발주 ${sm.autoOrder ? "켜짐" : "꺼짐"} · 미달 시 ${sm.autoOrderQty}개 발주`}
          testId="logistics-raw"
        />
        <Stat
          label={`완제품 (배치 ${prod.batchSize})`}
          value={`${formatNumber(u.finishedGoods)}개`}
          tone="good"
          sub={`${prod.code} · 반제품 ${u.cutParts} · 보관 ${u.storedProducts}개`}
          testId="logistics-finished"
        />
      </div>

      <Card title="통합 창고 — 원자재 · 반제품 · 완제품" right={<span className="text-[10px] text-[var(--dim)]">Lv1 300 → Lv2 600 → Lv3 1,000 → Lv4 1,600개</span>}>
        <div data-testid="logistics-usage-bar">
          <div className="mb-1 flex items-center justify-between text-[11px]" data-testid="logistics-usage-label">
            <span className="text-[var(--muted)]">
              사용량 {formatNumber(u.total)}개 / {formatNumber(u.capacity)}개
            </span>
            <span className={`font-num font-bold ${u.full ? "text-[var(--bad)]" : "text-[var(--text)]"}`}>{u.usagePct}%</span>
          </div>
          <Bar pct={pctClamped} tone={u.full ? "bad" : u.ratio >= 0.85 ? "amber" : "cyan"} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10.5px] md:grid-cols-4">
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">원자재 </span>
            <span className="font-num font-bold">{formatNumber(u.raw)}개</span>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">반제품 </span>
            <span className="font-num font-bold">{formatNumber(u.cutParts)}개</span>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">완제품 </span>
            <span className="font-num font-bold">{formatNumber(u.finishedGoods)}개</span>
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            <span className="text-[var(--dim)]">보관 제품 </span>
            <span className="font-num font-bold">{formatNumber(u.storedProducts)}개</span>
          </div>
        </div>
        {u.full && (
          <div
            data-testid="logistics-warehouse-full"
            className="mt-2 rounded-lg border border-[var(--bad)]/50 bg-[var(--bad)]/12 px-2.5 py-2 text-[11px] font-semibold text-[var(--bad)]"
          >
            ⚠ 창고 만재 ({formatNumber(u.total)}/{formatNumber(u.capacity)}개) — 자동 발주가 보류됩니다. 창고를 확장하거나 재고를 줄이세요.
          </div>
        )}
        <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
          <div className="min-w-0 flex-1 text-[11px] leading-relaxed text-[var(--muted)]">
            {sm.nextLevel ? (
              <>
                창고 확장 <b className="text-[var(--text)]">Lv{sm.warehouseLevel} → Lv{sm.nextLevel}</b> · 수용 {formatNumber(sm.capacity)}개 → {formatNumber(sm.nextCapacity ?? 0)}개 · 투자비 {formatWon(sm.upgradeCost ?? 0)}
              </>
            ) : (
              <>최대 창고 등급(Lv4 · 1,600개)입니다.</>
            )}
            {sm.upgradeReason && <span className="ml-1 text-[var(--dim)]">— {sm.upgradeReason}</span>}
          </div>
          <button
            data-testid="logistics-upgrade-warehouse"
            disabled={!sm.upgradeEnabled}
            onClick={() => onLogisticsOp?.({ type: "upgrade-warehouse" })}
            className={`hud-btn flex h-11 min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-[12px] font-bold ${
              sm.upgradeEnabled
                ? "border-[var(--amber)]/55 bg-[var(--amber)]/15 text-[var(--amber-strong)] hover:bg-[var(--amber)]/25"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            <Icon name="logistics" size={14} />
            {sm.nextLevel ? `창고 확장 (Lv${sm.nextLevel}) · ${formatWon(sm.upgradeCost ?? 0)}` : "최대 레벨 (Lv4)"}
          </button>
        </div>
      </Card>

      <Card
        title="안전재고 설정 — 원자재 자동 발주 기준"
        right={<span className="text-[10px] text-[var(--dim)]">{sm.autoOrder ? "자동 발주 켜짐" : "자동 발주 꺼짐 (생산 메뉴에서 켜기)"}</span>}
      >
        <div className="flex items-center gap-2">
          <button
            data-testid="logistics-safety-dec"
            disabled={decDisabled}
            onClick={() => onLogisticsOp?.({ type: "set-safety-stock", value: sm.safetyStock - sm.safetyStep })}
            className={`hud-btn grid h-11 min-h-[44px] w-11 min-w-[44px] place-items-center rounded-xl border text-[12px] font-extrabold ${
              decDisabled
                ? "border-white/8 bg-black/25 text-[var(--dim)] opacity-50"
                : "border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/15"
            }`}
            aria-label="안전재고 10개 감소"
          >
            −10
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div data-testid="logistics-safety-value" className="font-num text-[20px] font-extrabold leading-tight text-[var(--amber-strong)]">
              {sm.safetyStock}개
            </div>
            <div className="text-[10px] text-[var(--dim)]">
              목표 범위 {sm.safetyMin}~{sm.safetyMax}개 · 10개 단위
            </div>
          </div>
          <button
            data-testid="logistics-safety-inc"
            disabled={incDisabled}
            onClick={() => onLogisticsOp?.({ type: "set-safety-stock", value: sm.safetyStock + sm.safetyStep })}
            className={`hud-btn grid h-11 min-h-[44px] w-11 min-w-[44px] place-items-center rounded-xl border text-[12px] font-extrabold ${
              incDisabled
                ? "border-white/8 bg-black/25 text-[var(--dim)] opacity-50"
                : "border-[var(--amber)]/50 bg-[var(--amber)]/12 text-[var(--amber-strong)] hover:bg-[var(--amber)]/22"
            }`}
            aria-label="안전재고 10개 증가"
          >
            +10
          </button>
        </div>
        <input
          data-testid="logistics-safety-range"
          type="range"
          min={sm.safetyMin}
          max={sm.safetyMax}
          step={sm.safetyStep}
          value={sm.safetyStock}
          onChange={(e) => onLogisticsOp?.({ type: "set-safety-stock", value: Number(e.target.value) })}
          className="mt-2 h-11 w-full accent-[var(--amber)]"
          aria-label="원자재 안전재고 목표"
        />
        <div className="mt-1 grid grid-cols-1 gap-1.5 text-[10.5px] text-[var(--muted)] md:grid-cols-2">
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            현재 원자재 <b className="font-num text-[var(--text)]">{formatNumber(u.raw)}개</b>{" "}
            {u.raw < sm.safetyStock ? (
              <span className="text-[var(--amber)]">— 안전재고 미달 · 다음 자동 발주 {sm.autoOrderQty}개</span>
            ) : (
              <span className="text-[var(--good)]">— 안전재고 충족</span>
            )}
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            규칙: 자동 발주 켜짐 · 원자재 &lt; {sm.safetyStock}개 → {ECONOMY.deliverySize}개 단위로 채움 (오늘 시세 {formatWon(matPrice)}/개 · 100개 {
              formatWon(ECONOMY.deliverySize * matPrice)
            })
          </div>
        </div>
      </Card>
    </div>
  );
}

function LogisticsFleetTab({
  state,
  onLogisticsOp,
}: {
  state: FactoryEmpireState;
  onLogisticsOp?: (op: LogisticsOp) => void;
}) {
  const sm = getLogisticsSummary(state);
  const prod = getActiveProduct(state);
  const rawQuote = getTransportQuote(state, "raw_delivery", ECONOMY.deliverySize);
  const rawStandard = getTransportQuote(state, "raw_delivery", ECONOMY.deliverySize, false);
  const batchQuote = getTransportQuote(state, "batch_shipment", prod.batchSize);
  const contractQuote = getTransportQuote(state, "contract_delivery", 10);
  return (
    <div className="space-y-3" data-testid="logistics-tab-panel-fleet">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat
          label="보유 트럭 (5톤)"
          value={`${sm.truckCount}대 / ${sm.maxTrucks}대`}
          tone="cyan"
          sub={`배차 슬롯 ${sm.slots} · 운송 중 ${sm.inTransit}건`}
          testId="logistics-truck-count"
        />
        <Stat
          label="물류·운송비 (누적)"
          value={formatWon(sm.logisticsExpense)}
          tone="amber"
          sub={`트럭 일일 유류·유지비 ${formatWon(sm.dailyUpkeep)}/일`}
          testId="logistics-expense"
        />
        <Stat
          label="운송 옵션"
          value={sm.expressMode ? "급행" : "일반"}
          tone={sm.expressMode ? "amber" : "plain"}
          sub={sm.expressMode ? `운송비 ×${sm.expressMult} · 5게임분 · 신뢰도 +1` : "기준 운송비 · 15게임분"}
          testId="logistics-mode"
        />
        <Stat
          label={`예상 운송비 (원자재 ${ECONOMY.deliverySize}개)`}
          value={formatWon(rawQuote.cost)}
          sub={`일반 ${formatWon(rawStandard.cost)} · 배치 ${prod.batchSize}개 ${formatWon(batchQuote.cost)}`}
          testId="logistics-quote-raw"
        />
      </div>

      <Card title="트럭 배차 · 차량 관리" right={<span className="text-[10px] text-[var(--dim)]">5톤 1대 1회 적재 {LOGISTICS.truck.capacityPerTrip}개 · 최대 {sm.maxTrucks}대</span>}>
        <KV k="보유 차량" v={`5톤 박스 트럭 ${sm.truckCount}대 · 1회 적재 ${sm.truckCount * LOGISTICS.truck.capacityPerTrip}개`} />
        <KV
          k="배차 슬롯"
          v={`${sm.slots}슬롯 · 운송 중 ${sm.inTransit}건`}
          tone={sm.inTransit >= sm.slots ? "warn" : "good"}
        />
        <KV k="일일 유류·유지비" v={`${formatWon(sm.dailyUpkeep)}/일 (대당 ${formatWon(LOGISTICS.truck.upkeepPerDay)})`} />
        <KV k="운송비 계산" v={`기본료 × 배차 횟수(ceil(수량 ÷ ${LOGISTICS.truck.capacityPerTrip * sm.truckCount})) + 개당 취급료${sm.expressMode ? " · 급행 ×" + sm.expressMult : ""}`} />
        <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
          <div className="min-w-0 flex-1 text-[11px] leading-relaxed text-[var(--muted)]">
            {sm.truckCount < sm.maxTrucks ? (
              <>
                트럭 추가 구매 <b className="text-[var(--text)]">5톤 트럭 1대 · {formatWon(sm.truckPrice)}</b> — 적재 효율이 좋아져 배차 횟수·운송비가 줄고 배차 슬롯이 늘어납니다.
              </>
            ) : (
              <>최대 보유 대수(4대)입니다.</>
            )}
            {sm.truckReason && <span className="ml-1 text-[var(--dim)]">— {sm.truckReason}</span>}
          </div>
          <button
            data-testid="logistics-buy-truck"
            disabled={!sm.truckEnabled}
            onClick={() => onLogisticsOp?.({ type: "buy-truck" })}
            className={`hud-btn flex h-11 min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-[12px] font-bold ${
              sm.truckEnabled
                ? "border-[var(--amber)]/55 bg-[var(--amber)]/15 text-[var(--amber-strong)] hover:bg-[var(--amber)]/25"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            <Icon name="logistics" size={14} />
            {sm.truckCount < sm.maxTrucks ? `트럭 추가 구매 · ${formatWon(sm.truckPrice)}` : "최대 4대"}
          </button>
        </div>
      </Card>

      <Card title="운송 옵션 (2종)" right={<span className="text-[10px] text-[var(--dim)]">급행은 운송비 ×{sm.expressMult} · 소요 1/3 · 계약 신뢰도 +1</span>}>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <button
            data-testid="logistics-mode-standard"
            aria-pressed={!sm.expressMode}
            onClick={() => onLogisticsOp?.({ type: "set-express", enabled: false })}
            className={`hud-btn flex h-11 min-h-[44px] flex-col items-center justify-center rounded-xl border px-2 text-[11.5px] font-bold ${
              !sm.expressMode
                ? "border-[var(--amber)]/60 bg-[var(--amber)]/18 text-[var(--amber-strong)]"
                : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
            }`}
          >
            <span>일반 운송</span>
            <span className="text-[9.5px] font-medium opacity-80">기준 운송비 · 15게임분 도착</span>
          </button>
          <button
            data-testid="logistics-mode-express"
            aria-pressed={sm.expressMode}
            onClick={() => onLogisticsOp?.({ type: "set-express", enabled: true })}
            className={`hud-btn flex h-11 min-h-[44px] flex-col items-center justify-center rounded-xl border px-2 text-[11.5px] font-bold ${
              sm.expressMode
                ? "border-[var(--amber)]/60 bg-[var(--amber)]/18 text-[var(--amber-strong)]"
                : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
            }`}
          >
            <span>급행 운송 ×{sm.expressMult}</span>
            <span className="text-[9.5px] font-medium opacity-80">운송비 ×{sm.expressMult} · 5게임분 · 계약 신뢰도 +1</span>
          </button>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 text-[10.5px] text-[var(--muted)] md:grid-cols-3" data-testid="logistics-quotes">
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            원자재 {ECONOMY.deliverySize}개 · {formatWon(rawQuote.cost)}
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">
            배치 {prod.batchSize}개 출하 · {formatWon(batchQuote.cost)}
          </div>
          <div className="rounded-lg bg-black/20 px-2.5 py-1.5">계약 10개 납품 · {formatWon(contractQuote.cost)}</div>
        </div>
      </Card>

      <Card
        title="최근 운송 이력"
        right={<span className="text-[10px] text-[var(--dim)]">최신 {sm.logs.length}/{LOGISTICS.transport.logCap}건 · 출발 시각 · 품목 · 수량 · 유형 · 운송비 · 완료 여부</span>}
      >
        {sm.logs.length === 0 ? (
          <div data-testid="shipment-empty" className="py-4 text-center text-[11.5px] text-[var(--dim)]">
            아직 운송 이력이 없습니다 — 출하·납품·원자재 발주 시 자동으로 기록됩니다.
          </div>
        ) : (
          <div className="space-y-1.5" data-testid="shipment-list">
            {sm.logs.map((e, i) => (
              <div
                key={`${e.departTick}-${i}`}
                data-testid={`shipment-row-${i}`}
                data-completed={e.completed ? "true" : "false"}
                data-kind={e.kind}
                className="flex items-center gap-2 rounded-lg border border-white/6 bg-black/20 px-2.5 py-1.5"
              >
                <span className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-[var(--muted)]">
                  {e.typeLabel}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-semibold text-[var(--text)]">
                    {e.label}
                    {e.express && <span className="ml-1 text-[9px] font-bold text-[var(--amber)]">급행</span>}
                  </div>
                  <div className="font-num text-[9.5px] text-[var(--dim)]">
                    출발 {formatEventTime(e.departTick)} · 수량 {formatNumber(e.qty)}개 · 운송비 {formatWon(e.cost)}
                  </div>
                </div>
                <span
                  data-testid={`shipment-status-${i}`}
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                    e.completed ? "bg-[var(--good)]/15 text-[var(--good)]" : "bg-[var(--amber)]/15 text-[var(--amber)]"
                  }`}
                >
                  {e.completed ? "완료" : "운송 중"}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ────────────────────────── 통계 ────────────────────────── */
function StatsContent({ state }: { state: FactoryEmpireState }) {
  const acct = getAccountingSummary(state);
  const groupSum = getGroupSummary(state);
  const mkt = getMarketSummary(state);
  const evView = getMarketEventView(state);
  const marketLeader = mkt.ranking[0];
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
    contract: "bg-[var(--amber-strong)]",
    market: "bg-[var(--bad)]",
    group: "bg-[var(--good)]",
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
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase8">
        <Stat
          label="완료 계약 / 실패"
          value={`${formatNumber(getContractsSummary(state).completedTotal)}건 / ${formatNumber(getContractsSummary(state).failedTotal)}건`}
          sub={`진행 ${getContractsSummary(state).activeCount}/${getContractsSummary(state).maxActive}건 · 수주 제안 ${getContractsSummary(state).offerCount}건`}
          tone="cyan"
          testId="stats-contracts"
        />
        <Stat
          label="평균 거래처 신뢰도"
          value={`${getContractsSummary(state).avgTrust.toFixed(1)} / 100`}
          sub={`거래처 ${state.clients.length}곳 · 장기 거래처 ${getContractsSummary(state).longTermCount}곳`}
          testId="stats-avg-trust"
        />
        <Stat
          label="계약 위약금 (누적)"
          value={formatWon(state.company.expenseBreakdown.penalty)}
          sub={`기한 초과 ${getContractsSummary(state).failedTotal}건 · 계약금의 ${Math.round(CONTRACTS.penaltyRate * 100)}%`}
          tone={state.company.expenseBreakdown.penalty > 0 ? "bad" : "plain"}
          testId="stats-penalty"
        />
        <Stat
          label="납품 임박 계약 (D-1 이하)"
          value={`${getContractsSummary(state).dueSoonCount}건`}
          sub="자정 넘기면 위약금·신뢰도 −12"
          tone={getContractsSummary(state).dueSoonCount > 0 ? "bad" : "plain"}
          testId="stats-due-soon"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase10">
        <Stat
          label="연구개발 · 완료 기술"
          value={`${state.research.unlockedTechs.length}/${TECH_COUNT}`}
          sub={
            state.research.activeResearch
              ? `연구 중 ${TECH_DEFS.find((t) => t.id === state.research.activeResearch!.techId)?.name ?? state.research.activeResearch.techId} · 남은 ${state.research.activeResearch.remainingHours.toFixed(1)}h`
              : "3트랙 9기술 · 진행 중 연구 없음"
          }
          tone={state.research.unlockedTechs.length > 0 ? "good" : "plain"}
          testId="stats-research-done"
        />
        <Stat
          label="연구 포인트 (RP)"
          value={`${formatNumber(state.research.rp)} RP`}
          sub={`자정 적립 +${getDailyResearchRp(state).total} RP · 기본 ${getDailyResearchRp(state).base} + 숙련 ${getDailyResearchRp(state).staffBonus} + 설비 ${getDailyResearchRp(state).machineBonus}`}
          tone="cyan"
          testId="stats-research-rp"
        />
        <Stat
          label="연구개발비 (누적)"
          value={formatWon(state.company.expenseBreakdown.research)}
          sub={`기술 효과 ${getResearchModifiers(state).unlockedCount}종 적용 중`}
          tone="amber"
          testId="stats-research-cost"
        />
        <Stat
          label="기술 효과 (속도 · 단가)"
          value={`×${getResearchModifiers(state).speedMult.toFixed(2)} · ×${getResearchModifiers(state).priceMult.toFixed(2)}`}
          sub={`마모 ×${getResearchModifiers(state).wearMult.toFixed(2)} · 불량 ×${getResearchModifiers(state).defectMult.toFixed(2)} · 고장 ×${getResearchModifiers(state).failureMult.toFixed(2)}`}
          testId="stats-research-mods"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase11">
        <Stat
          label="물류·운송비 (누적)"
          value={formatWon(state.company.expenseBreakdown.logistics)}
          sub={`트럭 일일 유류·유지비 ${formatWon(getLogisticsSummary(state).dailyUpkeep)}/일 · ${state.logistics.expressMode ? "급행 운송" : "일반 운송"}`}
          tone="amber"
          testId="stats-logistics-cost"
        />
        <Stat
          label="창고 사용률"
          value={`${getLogisticsSummary(state).usage.usagePct}%`}
          sub={`${formatNumber(getLogisticsSummary(state).usage.total)}/${formatNumber(getLogisticsSummary(state).usage.capacity)}개 · Lv${state.logistics.warehouseLevel}`}
          tone={getLogisticsSummary(state).usage.full ? "bad" : "cyan"}
          testId="stats-warehouse-usage"
        />
        <Stat
          label="보유 트럭 (5톤)"
          value={`${state.logistics.truckCount}대`}
          sub={`배차 슬롯 ${state.logistics.truckCount} · 운송 중 ${getLogisticsSummary(state).inTransit}건`}
          testId="stats-truck-count"
        />
        <Stat
          label="원자재 안전재고"
          value={`${state.logistics.safetyStock}개`}
          sub={`자동 발주 ${state.inventory.autoOrder ? "켜짐" : "꺼짐"} · 미달 시 ${getLogisticsSummary(state).autoOrderQty}개 발주`}
          testId="stats-safety-stock"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase12">
        <Stat
          label="기업가치 (EV)"
          value={formatWon(acct.valuation.enterpriseValue)}
          sub={`순자산 + 최근 일이익×${ACCOUNTING.evProfitMultiple} (${formatSignedWon(acct.valuation.latestDailyProfit * ACCOUNTING.evProfitMultiple)}) + 신뢰도 ${formatSignedWon(acct.valuation.trustBonus)}`}
          tone="amber"
          testId="stats-enterprise-value"
        />
        <Stat
          label="순자산 (자본)"
          value={formatWon(acct.valuation.equity)}
          sub={`자산 ${formatWon(acct.valuation.totalAssets)} − 부채 ${formatWon(acct.valuation.liabilities)}`}
          tone={acct.valuation.equity >= 0 ? "good" : "bad"}
          testId="stats-equity"
        />
        <Stat
          label="부채비율 · 순이익률"
          value={`${acct.ratios.debtRatioPct === null ? "—" : `${acct.ratios.debtRatioPct.toFixed(1)}%`} · ${acct.ratios.netProfitMarginPct.toFixed(1)}%`}
          sub={`ROE ${acct.ratios.roePct === null ? "—" : `${acct.ratios.roePct.toFixed(1)}%`} · ROA ${acct.ratios.roaPct === null ? "—" : `${acct.ratios.roaPct.toFixed(1)}%`}`}
          tone="cyan"
          testId="stats-debt-ratio"
        />
        <Stat
          label="투자 상품 평가액"
          value={formatWon(acct.depositValue)}
          sub={`보유 ${acct.deposits.length}건 · 평가손익 ${formatSignedWon(acct.unrealizedIncome)} · 누적 실현 ${formatSignedWon(acct.totalInvestmentIncome)} · 일별 스냅샷 ${acct.snapshots.length}일`}
          testId="stats-investment-value"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase13">
        <Stat
          label="시장 점유율 · 순위"
          value={`${mkt.playerShare.toFixed(1)}% · ${mkt.playerRank}위/4`}
          sub={`경쟁기업 3곳 · 점유율 합계 ${mkt.ranking.reduce((n, r) => n + r.share, 0).toFixed(1)}%`}
          tone={mkt.playerRank === 1 ? "good" : "cyan"}
          testId="stats-market-share"
        />
        <Stat
          label="시장 1위 기업"
          value={`${marketLeader ? marketLeader.name : "—"} ${marketLeader ? marketLeader.share.toFixed(1) : "0.0"}%`}
          sub={marketLeader && !marketLeader.isPlayer ? `${marketLeader.styleLabel} · 가격 지수 ${marketLeader.priceIndex.toFixed(1)} · 품질 ${marketLeader.qualityScore.toFixed(1)}` : "한빛정밀 1위"}
          tone={marketLeader && marketLeader.isPlayer ? "good" : "plain"}
          testId="stats-market-leader"
        />
        <Stat
          label="돌발 시장 이벤트"
          value={evView ? evView.name : "없음"}
          sub={evView ? `${evView.kindLabel} · ${evView.effectText} · ${evView.endDay}일차까지${evView.response ? ` · 대응 완료 — ${evView.responseLabel}` : ""}` : `누적 돌발 이벤트 ${mkt.eventHistory.length}건 · 1~2일 지속`}
          tone={evView ? (evView.kind === "crisis" ? (evView.response ? "amber" : "bad") : "good") : "plain"}
          testId="stats-market-event"
        />
        <Stat
          label="누적 정부 보조금"
          value={formatWon(mkt.totalSubsidy)}
          sub={`이력 ${mkt.eventHistory.length}건 / 최대 ${MARKET_ENGINE.maxHistory}건 · 이벤트 기간 1~2일`}
          tone={mkt.totalSubsidy > 0 ? "good" : "plain"}
          testId="stats-market-subsidy"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="stats-phase14">
        <Stat
          label="기업 등급"
          value={`${groupSum.tier}단계 · ${groupSum.tierName}`}
          sub={groupSum.endingAchieved ? "🏆 글로벌 제조 제국 — 엔딩 달성" : groupSum.nextTierName ? `다음 등급 ${groupSum.nextTierName} (${groupSum.progressPct}%)` : "최종 등급"}
          tone={groupSum.endingAchieved ? "good" : "amber"}
          testId="stats-group-tier"
        />
        <Stat
          label="보유 공장 (기업 그룹)"
          value={`${groupSum.plantCount}곳 · 가동 지점 ${groupSum.activeBranchCount}곳`}
          sub={`제1공장(본사) + 지점 ${groupSum.plantCount - 1}곳 · 최대 ${groupSum.maxPlants}곳 · 공장 투자 ${formatWon(groupSum.capital)}`}
          tone="cyan"
          testId="stats-group-plants"
        />
        <Stat
          label="지점 공장 일일 수익"
          value={`${formatWon(groupSum.dailyPlantRevenue)}/일`}
          sub={`누적 지점 수익 ${formatWon(groupSum.totalPlantRevenue)} · 매일 자정 자동 입금`}
          tone={groupSum.dailyPlantRevenue > 0 ? "good" : "plain"}
          testId="stats-group-daily"
        />
        <Stat
          label="엔딩 · 승급 진행"
          value={groupSum.endingAchieved ? "🏆 엔딩 달성" : `${groupSum.progressPct}%`}
          sub={`EV ${formatWon(groupSum.enterpriseValue)} · 점유율 ${groupSum.marketShare.toFixed(1)}% · 완료 계약 ${groupSum.completedContracts}건 · 기술 ${groupSum.techCount}개`}
          tone={groupSum.endingAchieved ? "good" : "plain"}
          testId="stats-group-ending"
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
          FACTORY EMPIRE v1.0.0 — Phase 1~14 전 단계 완성 (모바일 우선 가로 UI · 터치 건설·배치 · 부지 확장 · 설비 내구도·고장·정비·업그레이드 · 생산라인·품질·수동 발주 · 직원 채용·교육·승진·배치·급여·해고 · 3D 작업자 NPC · 다품종 3종·품질 등급(S/A/B)·원자재 시세·경기 사이클·은행 대출·신용도·법인세·현금흐름표·파산 위험 경고 · 거래처 5곳·수주 계약·납품·신뢰도·장기 거래처·위약금 · AI 경영 비서(실제 상태 기반 결정적 보고·제안 승인 실행·선택형 Gemini 직원 대화) · 연구개발·기술 트리(3트랙 9기술 · RP 자정 적립 · 연구비/게임 시간 · 실제 효과 반영) · 물류·창고·운송(통합 창고 Lv1~4 · 안전재고 · 트럭 배차 · 급행 운송) · 재무·회계·투자(일별 재무 스냅샷 30일 · 재무 비율 · 대차대조표·기업가치 · 투자 상품 3종 MMF/채권형/산업 인덱스 펀드) · 시장·경쟁·돌발 이벤트(경쟁기업 3곳 시장 점유율 랭킹 · 돌발 이벤트 6종 · 위기 대응 조치) · 다중 공장·기업 그룹·승급(기업 등급 5단계 자동 승급 · 안산 자동화 제2공장·평택 스마트 제3공장 설립 · 자동화 Lv1~3 · 가동/일시중지 · 자정 지점 수익 반영 · 글로벌 제조 제국 엔딩)).<br />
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
