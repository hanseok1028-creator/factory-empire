"use client";

import type { DetailOpType, FacilityDetail, FactoryEmpireState, RuntimeItem, Tone } from "@/lib/sim/types";
import { formatWon } from "@/lib/sim/format";
import { Icon, type IconName } from "./Icons";
import { ToneChip } from "./LeftMenu";
import type { LayoutMode } from "./TopBar";

export interface DetailOp {
  type: DetailOpType;
  targetId?: string;
  qty?: number;
}

interface DetailPanelProps {
  state: FactoryEmpireState;
  detail: FacilityDetail;
  isMobile: boolean;
  layout?: LayoutMode;
  onClose: () => void;
  onAction: (detail: FacilityDetail) => void;
  onOp?: (op: DetailOp) => void;
}

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[var(--good)]",
  warn: "text-[var(--amber)]",
  bad: "text-[var(--bad)]",
  info: "text-[var(--cyan)]",
  neutral: "text-[var(--text)]",
};

const CATEGORY_ICON: Record<string, IconName> = {
  machine: "machine",
  zone: "map",
  room: "company",
  facility: "construct",
  exterior: "logistics",
};

function RuntimeRow({ item, dense }: { item: RuntimeItem; dense?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-3 border-b border-white/5 last:border-b-0 ${dense ? "py-1" : "py-1.5"}`}>
      <span className={`shrink-0 text-[var(--muted)] ${dense ? "text-[10px]" : "text-[11px]"}`}>{item.label}</span>
      <span className={`text-right font-semibold tabular-nums ${item.tone ? TONE_TEXT[item.tone] : "text-[var(--text)]"} ${dense ? "text-[10.5px]" : "text-[11.5px]"}`}>
        {item.value}
      </span>
    </div>
  );
}

/** Phase 5: 44px 터치 규격 2줄 조작 버튼 (제목 + 비용/보조) */
function OpButton({
  testId,
  title,
  sub,
  icon,
  disabled,
  hint,
  variant,
  wide,
  onClick,
}: {
  testId: string;
  title: string;
  sub?: string;
  icon: IconName;
  disabled?: boolean;
  hint?: string;
  variant: "amber" | "good" | "neutral" | "bad" | "cyan";
  wide?: boolean;
  onClick?: () => void;
}) {
  const tone =
    variant === "amber"
      ? "border-[var(--amber)]/55 bg-[var(--amber)]/15 text-[var(--amber-strong)] hover:bg-[var(--amber)]/25"
      : variant === "good"
        ? "border-[var(--good)]/50 bg-[var(--good)]/12 text-[var(--good)] hover:bg-[var(--good)]/20"
        : variant === "bad"
          ? "border-[var(--bad)]/45 bg-[var(--bad)]/10 text-[var(--bad)] hover:bg-[var(--bad)]/18"
          : variant === "cyan"
            ? "border-[var(--cyan)]/45 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
            : "border border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/12";
  return (
    <button
      data-testid={testId}
      disabled={disabled}
      title={hint ?? title}
      aria-label={`${title}${sub ? ` ${sub}` : ""}${disabled && hint ? ` — ${hint}` : ""}`}
      onClick={onClick}
      className={`hud-btn flex h-11 min-h-[44px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 leading-tight ${wide ? "col-span-2" : ""} ${
        disabled ? "border border-white/8 bg-black/25 text-[var(--dim)] opacity-60" : tone
      }`}
    >
      <span className="flex max-w-full items-center gap-1 truncate text-[11px] font-bold">
        <Icon name={icon} size={12} className="shrink-0" />
        <span className="truncate">{title}</span>
      </span>
      {sub && <span className="font-num max-w-full truncate text-[9px] font-semibold opacity-90">{sub}</span>}
    </button>
  );
}

export default function DetailPanel({ state, detail, isMobile, layout = "desktop", onClose, onAction, onOp }: DetailPanelProps) {
  const { def } = detail;
  const isShutter = detail.action?.id === "toggle-shutter";
  const landscape = layout === "landscape";
  const actionTestId = detail.action ? (isShutter ? "shutter-toggle" : "machine-toggle") : undefined;
  const ops = detail.machineOps;
  const proc = detail.procurement;
  const hasFooter = !!(detail.action || detail.demolish || ops || proc);

  const shellClass = landscape
    ? "glass-solid animate-toast pointer-events-auto absolute right-0 z-30 flex w-[248px] flex-col overflow-hidden rounded-l-2xl border-r-0"
    : isMobile
      ? "glass-solid animate-sheet pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex max-h-[54vh] flex-col overflow-hidden rounded-t-2xl border-x-0 border-b-0"
      : "glass-solid animate-slide-right pointer-events-auto absolute bottom-[68px] right-3 top-[68px] z-20 flex w-[334px] flex-col overflow-hidden rounded-2xl";

  return (
    <section
      data-testid="detail-panel"
      data-layout={layout}
      data-selected-id={def.id}
      data-broken={ops?.broken ? "true" : "false"}
      aria-label={`${def.name} 상세 정보`}
      className={shellClass}
      style={
        landscape
          ? {
              top: "calc(38px + env(safe-area-inset-top))",
              bottom: "calc(42px + env(safe-area-inset-bottom))",
              marginRight: "env(safe-area-inset-right)",
            }
          : isMobile
            ? { bottom: "calc(56px + env(safe-area-inset-bottom))" }
            : undefined
      }
    >
      {isMobile && !landscape && (
        <div className="flex shrink-0 justify-center pb-1 pt-2">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>
      )}

      {/* 헤더 */}
      <div className={`flex shrink-0 items-start gap-2 border-b border-white/8 ${landscape ? "px-3 pb-2 pt-2" : "px-4 pb-3 pt-2"}`}>
        <div
          className={`grid shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 ${
            ops?.broken ? "text-[var(--bad)]" : "text-[var(--amber)]"
          } ${landscape ? "h-7 w-7" : "h-9 w-9"}`}
        >
          <Icon name={CATEGORY_ICON[def.category] ?? "map"} size={landscape ? 14 : 18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">
              {def.categoryLabel}
            </span>
            <ToneChip label={detail.statusLabel} tone={detail.statusTone} small />
            {ops && (
              <span
                data-testid="detail-level"
                className="rounded border border-[var(--cyan)]/35 bg-[var(--cyan)]/10 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--cyan)]"
              >
                Lv {ops.level}
              </span>
            )}
          </div>
          <h2 data-testid="detail-name" className={`mt-1 truncate font-extrabold leading-tight text-[var(--text)] ${landscape ? "text-[13px]" : "text-[15px]"}`}>
            {def.name}
          </h2>
        </div>
        <button
          data-testid="detail-close"
          onClick={onClose}
          className="hud-btn grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-white/8 hover:text-white"
          aria-label="상세 패널 닫기"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${landscape ? "px-3 pb-2.5 pt-2" : "px-4 pb-4 pt-3"}`}>
        {/* Phase 5: 고장·내구도 경고 */}
        {detail.warning && (
          <div
            data-testid="detail-warning"
            className={`mb-2 flex items-start gap-1.5 rounded-lg border border-[var(--bad)]/50 bg-[var(--bad)]/12 px-2 py-1.5 font-semibold leading-snug text-[var(--bad)] ${
              landscape ? "text-[10px]" : "text-[11px]"
            }`}
          >
            <Icon name="warning" size={13} className="mt-0.5 shrink-0" />
            <span>{detail.warning}</span>
          </div>
        )}

        <p className={`leading-relaxed text-[var(--muted)] ${landscape ? "text-[10.5px]" : "text-[11.5px]"}`}>{def.description}</p>

        {detail.progress && (
          <div className={`rounded-xl border border-white/8 bg-white/[0.03] p-2.5 ${landscape ? "mt-2" : "mt-3"}`}>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[var(--muted)]">
                {def.category === "machine" ? "현재 사이클 진행률" : "배치 적재 진행률"}
              </span>
              <span className="font-num font-bold text-[var(--amber-strong)]">{detail.progress.label}</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-200 ${
                  ops?.broken ? "bg-[var(--bad)]" : "bg-gradient-to-r from-[var(--amber)] to-[var(--amber-strong)]"
                }`}
                style={{ width: `${Math.min(100, Math.max(0, detail.progress.value * 100))}%` }}
              />
            </div>
          </div>
        )}

        <h3 className={`mb-1 flex items-center gap-1.5 text-[10.5px] font-bold tracking-wide text-[var(--muted)] ${landscape ? "mt-2.5" : "mt-4"}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--good)]" />
          실시간 현황
        </h3>
        <div data-testid="detail-runtime" className="rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-1">
          {detail.runtime.map((item) => (
            <RuntimeRow key={item.label} item={item} dense={landscape} />
          ))}
        </div>

        <h3 className={`mb-1 text-[10.5px] font-bold tracking-wide text-[var(--muted)] ${landscape ? "mt-2.5" : "mt-4"}`}>제원 · 스펙</h3>
        <div data-testid="detail-specs" className="rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-1">
          {def.specs.map((s) => (
            <div key={s.label} className={`flex items-start justify-between gap-3 border-b border-white/5 last:border-b-0 ${landscape ? "py-1" : "py-1.5"}`}>
              <span className={`shrink-0 text-[var(--dim)] ${landscape ? "text-[10px]" : "text-[11px]"}`}>{s.label}</span>
              <span className={`text-right font-medium text-[var(--muted)] ${landscape ? "text-[10px]" : "text-[11px]"}`}>{s.value}</span>
            </div>
          ))}
        </div>

        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--dim)]">
          <Icon name="check" size={11} className="text-[var(--good)]" />
          Phase {def.phase} 구현 완료 · 3D 씬에서 선택됨
          <span className="font-num ml-auto">{state.clock.day}일차</span>
        </div>
      </div>

      {hasFooter && (
        <div className={`shrink-0 border-t border-white/8 bg-black/25 ${landscape ? "px-3 py-2" : "px-4 py-3"}`}>
          {/* Phase 5: 기계 — 수리 · 업그레이드 · 가동/중지 · 철거 (2×2, 44px 터치 규격) */}
          {ops && detail.action && (
            <div className="grid grid-cols-2 gap-1.5" data-testid="machine-ops">
              <OpButton
                testId="repair-btn"
                title={ops.broken ? "수리" : "정비"}
                sub={ops.repairDisabled && !ops.broken && ops.durability >= 100 ? "정비 불필요" : formatWon(ops.repairCost)}
                icon="construct"
                variant="good"
                disabled={ops.repairDisabled}
                hint={ops.repairReason}
                onClick={() => onOp?.({ type: "repair", targetId: ops.machineId })}
              />
              <OpButton
                testId="upgrade-btn"
                title={ops.upgradeCost === null ? "최대 레벨" : `업그레이드 Lv${ops.nextLevel ?? 3}`}
                sub={ops.upgradeCost === null ? "Lv 3 완료" : formatWon(ops.upgradeCost)}
                icon="research"
                variant="amber"
                disabled={ops.upgradeDisabled}
                hint={ops.upgradeReason}
                onClick={() => onOp?.({ type: "upgrade", targetId: ops.machineId })}
              />
              <OpButton
                testId={actionTestId ?? "machine-toggle"}
                title={detail.action.label}
                sub={ops.broken ? "고장 — 수리 필요" : `내구도 ${Math.round(ops.durability)}% · Lv ${ops.level}`}
                icon={detail.action.label === "가동 중지" ? "pause" : "play"}
                variant="neutral"
                wide={!detail.demolish}
                disabled={detail.action.disabled}
                hint={detail.action.reason}
                onClick={() => onAction(detail)}
              />
              {detail.demolish && (
                <OpButton
                  testId="demolish-btn"
                  title="철거"
                  sub={`50% 환급 ${formatWon(detail.demolish.refund)}`}
                  icon="trash"
                  variant="bad"
                  onClick={() => onAction({ ...detail, action: undefined })}
                />
              )}
            </div>
          )}

          {/* Phase 5: 원자재 입고 존 — 수동 발주 50/100개 · 자동 발주 토글 */}
          {proc && (
            <div className="space-y-1.5" data-testid="procurement-ops">
              <div className="grid grid-cols-2 gap-1.5">
                <OpButton
                  testId="buy-raw-50"
                  title="원자재 50개"
                  sub={formatWon(proc.buy50.cost)}
                  icon="download"
                  variant="cyan"
                  disabled={proc.buy50.disabled}
                  hint={proc.buy50.reason}
                  onClick={() => onOp?.({ type: "buy-raw", qty: proc.buy50.qty })}
                />
                <OpButton
                  testId="buy-raw-100"
                  title="원자재 100개"
                  sub={formatWon(proc.buy100.cost)}
                  icon="download"
                  variant="cyan"
                  disabled={proc.buy100.disabled}
                  hint={proc.buy100.reason}
                  onClick={() => onOp?.({ type: "buy-raw", qty: proc.buy100.qty })}
                />
              </div>
              <OpButton
                testId="auto-order-toggle"
                title={proc.autoOrder ? "자동 발주 켜짐" : "자동 발주 꺼짐"}
                sub={proc.autoOrder ? "누르면 끄기 · 20개 이하 → 100개" : "누르면 켜기 · 현재 수동 발주만"}
                icon="reset"
                variant={proc.autoOrder ? "good" : "neutral"}
                onClick={() => onOp?.({ type: "toggle-auto-order" })}
              />
            </div>
          )}

          {/* 기존(Phase 2~4) 셔터·시설 액션 및 철거 */}
          {!ops && (detail.action || detail.demolish) && (
            <div className="space-y-1.5">
              {detail.action && (
                <button
                  data-testid={actionTestId}
                  disabled={detail.action.disabled}
                  onClick={() => onAction(detail)}
                  className={`hud-btn flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[12.5px] font-bold ${
                    detail.action.disabled
                      ? "border border-white/10 bg-black/25 text-[var(--dim)] opacity-60"
                      : isShutter
                        ? state.facilities.shutterOpen
                          ? "border border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/12"
                          : "bg-[var(--amber)] text-[#14181d] shadow-[0_0_18px_rgba(245,185,59,0.3)] hover:bg-[var(--amber-strong)]"
                        : "border border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/12"
                  }`}
                >
                  <Icon name={isShutter ? (state.facilities.shutterOpen ? "close" : "construct") : detail.action.label === "가동 중지" ? "pause" : "play"} size={14} />
                  {detail.action.label}
                </button>
              )}
              {detail.demolish && (
                <button
                  data-testid="demolish-btn"
                  onClick={() => onAction({ ...detail, action: undefined })}
                  className="hud-btn flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--bad)]/45 bg-[var(--bad)]/10 text-[11.5px] font-bold text-[var(--bad)] hover:bg-[var(--bad)]/18"
                >
                  <Icon name="trash" size={13} />
                  {detail.demolish.label}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
