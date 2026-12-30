"use client";

import { useState } from "react";
import { DEPARTMENTS, EMPLOYEE_ECONOMY, EMPLOYEE_ROLES, SHIFT_OPTIONS } from "@/lib/sim/constants";
import { formatWon } from "@/lib/sim/format";
import type {
  DepartmentId,
  EmployeeDetailView,
  EmployeeShift,
  FactoryEmpireState,
  StaffOp,
  Tone,
} from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";
import { ToneChip } from "./LeftMenu";
import type { LayoutMode } from "./TopBar";

interface EmployeeDetailProps {
  state: FactoryEmpireState;
  view: EmployeeDetailView;
  isMobile: boolean;
  layout?: LayoutMode;
  onClose: () => void;
  onOp: (op: StaffOp) => void;
}

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[var(--good)]",
  warn: "text-[var(--amber)]",
  bad: "text-[var(--bad)]",
  info: "text-[var(--cyan)]",
  neutral: "text-[var(--text)]",
};

function Bar({ label, value, color, suffix, dense }: { label: string; value: number; color: string; suffix?: string; dense?: boolean }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className={`flex items-center justify-between ${dense ? "text-[10px]" : "text-[10.5px]"}`}>
        <span className="text-[var(--muted)]">{label}</span>
        <span className="font-num font-bold text-[var(--text)]">
          {Math.round(pct)}
          {suffix ?? "%"}
        </span>
      </div>
      <div className={`${dense ? "mt-0.5 h-1.5" : "mt-1 h-1.5"} w-full overflow-hidden rounded-full bg-white/10`}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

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

export default function EmployeeDetail({ state, view, isMobile, layout = "desktop", onClose, onOp }: EmployeeDetailProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const e = view.employee;
  const landscape = layout === "landscape";
  const roleInfo = EMPLOYEE_ROLES.find((r) => r.id === e.role) ?? EMPLOYEE_ROLES[0];
  const hatCss = `#${roleInfo.hatHex.toString(16).padStart(6, "0")}`;
  const dens = landscape;

  const shellClass = landscape
    ? "glass-solid animate-toast pointer-events-auto absolute right-0 z-30 flex w-[266px] flex-col overflow-hidden rounded-l-2xl border-r-0"
    : isMobile
      ? "glass-solid animate-sheet pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex max-h-[58vh] flex-col overflow-hidden rounded-t-2xl border-x-0 border-b-0"
      : "glass-solid animate-slide-right pointer-events-auto absolute bottom-[68px] right-3 top-[68px] z-20 flex w-[334px] flex-col overflow-hidden rounded-2xl";

  return (
    <section
      data-testid="employee-sheet"
      data-layout={layout}
      data-employee-id={e.id}
      aria-label={`${e.name} 직원 상세`}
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
      <div className={`flex shrink-0 items-start gap-2 border-b border-white/8 ${landscape ? "px-3 pb-1.5 pt-1.5" : "px-4 pb-3 pt-2"}`}>
        <div
          className={`grid shrink-0 place-items-center rounded-lg border border-white/10 ${landscape ? "h-7 w-7" : "h-9 w-9"}`}
          style={{ background: `${hatCss}22`, color: hatCss }}
        >
          <Icon name="staff" size={landscape ? 14 : 18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              data-testid="emp-rank-chip"
              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]"
            >
              {view.roleLabel} · {e.rank}
            </span>
            <ToneChip label={view.statusLabel} tone={view.statusTone} small />
          </div>
          <h2 data-testid="emp-name" className={`mt-1 truncate font-extrabold leading-tight text-[var(--text)] ${landscape ? "text-[13px]" : "text-[15px]"}`}>
            {e.name}
          </h2>
        </div>
        <button
          data-testid="employee-close"
          onClick={onClose}
          className="hud-btn grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-white/8 hover:text-white"
          aria-label="직원 상세 닫기"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${landscape ? "px-3 pb-1.5 pt-1.5" : "px-4 pb-3 pt-3"}`}>
        {view.warning && (
          <div
            data-testid="emp-warning"
            className={`mb-2 flex items-start gap-1.5 rounded-lg border border-[var(--bad)]/50 bg-[var(--bad)]/12 px-2 py-1.5 font-semibold leading-snug text-[var(--bad)] ${
              landscape ? "text-[10px]" : "text-[11px]"
            }`}
          >
            <Icon name="warning" size={13} className="mt-0.5 shrink-0" />
            <span>{view.warning}</span>
          </div>
        )}

        {/* 능력치 바 */}
        <div className={`grid grid-cols-1 rounded-xl border border-white/8 bg-white/[0.03] ${landscape ? "gap-1.5 p-2" : "gap-2 p-2.5"}`} data-testid="emp-stats">
          <Bar dense={dens} label="숙련도" value={e.skill} color="bg-gradient-to-r from-[var(--cyan)]/70 to-[var(--cyan)]" />
          <Bar dense={dens} label="만족도" value={e.satisfaction} color="bg-gradient-to-r from-[var(--good)]/70 to-[var(--good)]" />
          <Bar dense={dens} label="피로도" value={e.fatigue} color="bg-gradient-to-r from-[var(--amber)]/70 to-[var(--bad)]" />
          <div className={`flex items-center justify-between ${dens ? "text-[10px]" : "text-[10.5px]"}`}>
            <span className="text-[var(--muted)]">업무 능력 (효율)</span>
            <span data-testid="emp-efficiency" className="font-num font-bold text-[var(--amber-strong)]">
              ×{e.efficiency.toFixed(2)}
            </span>
          </div>
        </div>

        {/* 실시간 현황 */}
        <div className="mt-2 rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-1" data-testid="emp-runtime">
          {[
            { k: "성격 · 나이", v: `${e.personality} · ${e.age}세` },
            { k: "소속 부서", v: view.departmentLabel },
            { k: "경력", v: `${e.experience}개월` },
            { k: "입사", v: `${e.hiredDay}일차` },
            {
              k: "급여",
              v:
                e.payType === "daily"
                  ? `일급 ${formatWon(e.salary)} · 일 정산 ${formatWon(view.dailyPay)}`
                  : `월급 ${formatWon(e.salary)} · 일 정산 ${formatWon(view.dailyPay)}`,
            },
            {
              k: "담당 기계",
              v: view.assignedMachineName ? `${view.assignedMachineName}` : "미배정 (대기)",
            },
            { k: "교대", v: e.shift === "day" ? "주간 (08–20시)" : e.shift === "night" ? "야간 (20–08시)" : "휴식" },
            ...(e.dangerHours > 0 ? [{ k: "퇴사 위험 누적", v: `${e.dangerHours} / ${EMPLOYEE_ECONOMY.quitHours}시간` }] : []),
          ].map((r) => (
            <div key={r.k} className={`flex items-start justify-between gap-3 border-b border-white/5 last:border-b-0 ${dens ? "py-1" : "py-1.5"}`}>
              <span className={`shrink-0 text-[var(--muted)] ${dens ? "text-[10px]" : "text-[11px]"}`}>{r.k}</span>
              <span className={`text-right font-semibold text-[var(--text)] ${dens ? "text-[10.5px]" : "text-[11.5px]"}`}>{r.v}</span>
            </div>
          ))}
        </div>

        {/* 승진 조건 */}
        {view.nextRank && (
          <div className="mt-2 rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-2 text-[10.5px]" data-testid="emp-promote-condition">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--muted)]">다음 직급 · {view.nextRank}</span>
              <span className={view.promoteReady ? "font-bold text-[var(--good)]" : "font-bold text-[var(--amber)]"}>
                {view.promoteReady ? "승진 가능" : "조건 미충족"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[var(--muted)]">
              <span>
                숙련도 {Math.round(e.skill)} / {view.promoteSkillNeed}
              </span>
              <span>
                경력 {e.experience} / {view.promoteExpNeed}개월
              </span>
            </div>
          </div>
        )}

        {/* 교대 (주간/야간/휴식) */}
        <div className="mt-2" data-testid="emp-shift-row">
          <div className="mb-1 text-[10px] font-bold tracking-wide text-[var(--muted)]">교대 근무</div>
          <div className="grid grid-cols-3 gap-1.5">
            {SHIFT_OPTIONS.map((s) => {
              const active = e.shift === s.id;
              return (
                <button
                  key={s.id}
                  data-testid={`emp-shift-${s.id}`}
                  aria-pressed={active}
                  onClick={() => onOp({ type: "set-shift", employeeId: e.id, shift: s.id as EmployeeShift })}
                  className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg border text-[11px] font-bold ${
                    active
                      ? "border-[var(--amber)]/55 bg-[var(--amber)]/15 text-[var(--amber-strong)]"
                      : "border-white/10 bg-white/[0.03] text-[var(--muted)]"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 배치 패널: 기계 · 부서 */}
        {assignOpen && (
          <div className="mt-2 space-y-1.5" data-testid="emp-assign-panel">
            <div className="text-[10px] font-bold tracking-wide text-[var(--muted)]">기계 배치</div>
            <div className="grid grid-cols-1 gap-1.5">
              {state.machines.map((m) => {
                const active = e.assignedMachineId === m.id;
                return (
                  <button
                    key={m.id}
                    data-testid={`assign-machine-${m.id}`}
                    onClick={() => onOp({ type: "assign-machine", employeeId: e.id, machineId: m.id })}
                    className={`hud-btn flex h-11 min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-[11px] font-bold ${
                      active
                        ? "border-[var(--good)]/55 bg-[var(--good)]/12 text-[var(--good)]"
                        : "border-white/10 bg-white/[0.03] text-[var(--text)]"
                    }`}
                  >
                    <span className="truncate">{m.name}</span>
                    <span className="shrink-0 text-[9.5px] font-semibold text-[var(--dim)]">{active ? "배정됨" : "배정"}</span>
                  </button>
                );
              })}
              <button
                data-testid="assign-machine-none"
                onClick={() => onOp({ type: "assign-machine", employeeId: e.id, machineId: null })}
                className="hud-btn flex h-11 min-h-[44px] w-full items-center justify-center rounded-lg border border-white/12 bg-black/25 text-[11px] font-bold text-[var(--muted)]"
              >
                배정 해제 (대기)
              </button>
            </div>
            <div className="pt-1 text-[10px] font-bold tracking-wide text-[var(--muted)]">부서 배치</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DEPARTMENTS.map((d) => {
                const active = e.department === d.id;
                return (
                  <button
                    key={d.id}
                    data-testid={`assign-dept-${d.id}`}
                    onClick={() => onOp({ type: "assign-dept", employeeId: e.id, department: d.id as DepartmentId })}
                    className={`hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg border px-1.5 text-[11px] font-bold ${
                      active
                        ? "border-[var(--cyan)]/55 bg-[var(--cyan)]/12 text-[var(--cyan)]"
                        : "border-white/10 bg-white/[0.03] text-[var(--muted)]"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 하단 조작: 교육 · 승진 · 급여 협상 · 배치 · 해고 (모두 44px 터치 규격) */}
      <div className={`shrink-0 border-t border-white/8 bg-black/25 ${landscape ? "px-2.5 py-1.5" : "px-4 py-3"}`}>
        <div className={`grid grid-cols-2 ${landscape ? "gap-1" : "gap-1.5"}`} data-testid="emp-ops">
          <OpButton
            testId="emp-train-btn"
            title="교육"
            sub={view.trainDisabled ? (view.trainReason ?? "불가") : formatWon(view.trainCost)}
            icon="research"
            variant="cyan"
            disabled={view.trainDisabled}
            hint={view.trainReason}
            onClick={() => onOp({ type: "train", employeeId: e.id })}
          />
          <OpButton
            testId="emp-promote-btn"
            title={view.nextRank ? `승진 → ${view.nextRank}` : "승진"}
            sub={view.promoteReady ? "조건 충족" : view.nextRank ? `숙련 ${Math.round(e.skill)}/${view.promoteSkillNeed} · 경력 ${e.experience}/${view.promoteExpNeed}` : "팀장 (최고)"}
            icon="staff"
            variant="amber"
            disabled={!view.promoteReady}
            hint={view.promoteReady ? undefined : "숙련도·경력 조건을 충족해야 승진할 수 있습니다"}
            onClick={() => onOp({ type: "promote", employeeId: e.id })}
          />
          <OpButton
            testId="emp-raise-btn"
            title="급여 협상"
            sub={`+10% → ${e.payType === "daily" ? formatWon(view.raiseTarget) : formatWon(view.raiseTarget)}`}
            icon="finance"
            variant="good"
            onClick={() => onOp({ type: "raise", employeeId: e.id })}
          />
          <OpButton
            testId="emp-assign-btn"
            title={assignOpen ? "배치 닫기" : "배치"}
            sub={view.assignedMachineName ?? view.departmentLabel}
            icon="construct"
            variant="neutral"
            onClick={() => setAssignOpen((v) => !v)}
          />
          <OpButton
            testId="emp-fire-btn"
            title="해고"
            sub={view.fireDisabled ? (view.fireReason ?? "불가") : `퇴직금 ${formatWon(view.fireSeverance)}`}
            icon="trash"
            variant="bad"
            wide
            disabled={view.fireDisabled}
            hint={view.fireReason}
            onClick={() => onOp({ type: "fire", employeeId: e.id })}
          />
        </div>
      </div>
    </section>
  );
}

export function employeeHatCss(role: keyof typeof TONE_TEXT | string): string {
  const info = EMPLOYEE_ROLES.find((r) => r.id === role) ?? EMPLOYEE_ROLES[0];
  return `#${info.hatHex.toString(16).padStart(6, "0")}`;
}

export const EMPLOYEE_TONE_TEXT = TONE_TEXT;
