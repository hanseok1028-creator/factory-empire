"use client";

import { getDaylight, getDaylightPhaseLabel } from "@/lib/sim/daylight";
import { SPEED_OPTIONS } from "@/lib/sim/constants";
import { formatWon } from "@/lib/sim/format";
import { getClockView, getNetProfit } from "@/lib/sim/selectors";
import type { FactoryEmpireState, GameSpeed } from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";

interface TopBarProps {
  state: FactoryEmpireState;
  isMobile: boolean;
  onSpeed: (speed: GameSpeed) => void;
}

const SPEED_ICONS: Record<GameSpeed, IconName> = {
  0: "pause",
  1: "play",
  4: "fast",
  10: "fastest",
};

function MoneyChip({
  label,
  value,
  testId,
  tone,
  compact,
}: {
  label: string;
  value: string;
  testId: string;
  tone: "cash" | "revenue" | "profit";
  compact: boolean;
}) {
  const valueClass =
    tone === "revenue"
      ? "text-[var(--cyan)]"
      : tone === "profit"
        ? value.startsWith("-")
          ? "text-[var(--bad)]"
          : "text-[var(--good)]"
        : "text-[var(--text)]";
  return (
    <div
      className={`flex items-center gap-1.5 rounded-lg border border-white/8 bg-black/25 ${
        compact ? "flex-1 min-w-0 px-2 h-7 justify-between" : "px-2.5 h-9 gap-2"
      }`}
    >
      <span className={`text-[var(--muted)] font-semibold shrink-0 ${compact ? "text-[10px]" : "text-[11px]"}`}>{label}</span>
      <span data-testid={testId} className={`font-num font-bold whitespace-nowrap ${valueClass} ${compact ? "text-[11px]" : "text-[13px]"}`}>
        {value}
      </span>
    </div>
  );
}

export default function TopBar({ state, isMobile, onSpeed }: TopBarProps) {
  const clock = getClockView(state);
  const daylight = getDaylight(clock.minuteOfDay);
  const netProfit = getNetProfit(state);
  const speed = state.clock.speed;
  const dateShort = `${clock.month}월 ${clock.dayOfMonth}일 (${clock.weekday})`;
  const profitStr = `${netProfit > 0 ? "+" : netProfit < 0 ? "-" : ""}${formatWon(Math.abs(netProfit))}`;

  if (isMobile) {
    return (
      <header data-testid="topbar" className="glass pointer-events-auto absolute inset-x-0 top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className="flex h-11 items-center gap-2 px-2.5">
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[var(--amber)] text-[10px] font-black text-[#14181d]">
            FE
          </div>
          <div className="flex min-w-0 flex-col leading-none">
            <span data-testid="game-date" className="text-[10px] font-semibold text-[var(--muted)] whitespace-nowrap">
              {dateShort}
            </span>
            <span className="flex items-center gap-1">
              <span data-testid="game-time" className="font-num text-[15px] font-extrabold leading-none text-[var(--amber-strong)]">
                {clock.timeLabel}
              </span>
            </span>
          </div>
          <div className="ml-auto flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/30 p-0.5" role="group" aria-label="시간 배속">
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt.value;
              return (
                <button
                  key={opt.value}
                  data-testid={`speed-${opt.value}`}
                  aria-pressed={active}
                  title={`${opt.sub} (${opt.label})`}
                  onClick={() => onSpeed(opt.value)}
                  className={`hud-btn flex h-8 items-center gap-0.5 rounded-md px-1.5 text-[10px] font-bold ${
                    active ? "bg-[var(--amber)] text-[#14181d]" : "text-[var(--muted)]"
                  }`}
                >
                  <Icon name={SPEED_ICONS[opt.value]} size={11} />
                  {opt.value !== 0 && <span className="font-num">{opt.value}x</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 pb-2">
          <MoneyChip label="자금" value={formatWon(state.company.cash)} testId="cash" tone="cash" compact />
          <MoneyChip label="매출" value={formatWon(state.company.totalRevenue)} testId="revenue" tone="revenue" compact />
          <MoneyChip label="순이익" value={profitStr} testId="net-profit" tone="profit" compact />
        </div>
      </header>
    );
  }

  return (
    <header data-testid="topbar" className="glass pointer-events-auto absolute inset-x-0 top-0 z-30 rounded-none border-x-0 border-t-0">
      <div className="flex h-14 items-center gap-3 px-4">
        {/* 브랜드 */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--amber)] text-sm font-black text-[#14181d] shadow-[0_0_18px_rgba(245,185,59,0.35)]">
            FE
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[10px] font-semibold tracking-[0.2em] text-[var(--muted)]">FACTORY EMPIRE</div>
            <div className="truncate text-[13px] font-bold text-[var(--text)]">{state.company.factoryName}</div>
          </div>
        </div>

        <div className="mx-1 h-7 w-px bg-white/10" />

        {/* 날짜 · 시간 */}
        <div className="flex items-center gap-2">
          <Icon name="clock" size={15} className="text-[var(--dim)]" />
          <span data-testid="game-date" className="text-[13px] font-semibold whitespace-nowrap text-[var(--text)]">
            {clock.dateLabel}
          </span>
          <span className="text-[var(--dim)]">·</span>
          <span data-testid="game-time" className="font-num text-[17px] font-extrabold leading-none text-[var(--amber-strong)]">
            {clock.timeLabel}
          </span>
          <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
            {getDaylightPhaseLabel(daylight.phase)}
          </span>
        </div>

        {/* 시간 배속 */}
        <div className="ml-2 flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/30 p-1" role="group" aria-label="시간 배속">
          {SPEED_OPTIONS.map((opt) => {
            const active = speed === opt.value;
            return (
              <button
                key={opt.value}
                data-testid={`speed-${opt.value}`}
                aria-pressed={active}
                title={`${opt.sub} (${opt.label})`}
                onClick={() => onSpeed(opt.value)}
                className={`hud-btn flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold ${
                  active
                    ? "bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.4)]"
                    : "text-[var(--muted)] hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon name={SPEED_ICONS[opt.value]} size={12} />
                <span className="font-num">{opt.value === 0 ? "정지" : opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* 재무 칩 */}
        <div className="ml-auto flex items-center gap-2">
          <MoneyChip label="자금" value={formatWon(state.company.cash)} testId="cash" tone="cash" compact={false} />
          <MoneyChip label="매출" value={formatWon(state.company.totalRevenue)} testId="revenue" tone="revenue" compact={false} />
          <MoneyChip label="순이익" value={profitStr} testId="net-profit" tone="profit" compact={false} />
        </div>
      </div>
    </header>
  );
}
