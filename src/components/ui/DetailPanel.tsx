"use client";

import type { FacilityDetail, FactoryEmpireState, RuntimeItem, Tone } from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";
import { ToneChip } from "./LeftMenu";

interface DetailPanelProps {
  state: FactoryEmpireState;
  detail: FacilityDetail;
  isMobile: boolean;
  onClose: () => void;
  onAction: (detail: FacilityDetail) => void;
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

function RuntimeRow({ item }: { item: RuntimeItem }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 py-1.5 last:border-b-0">
      <span className="shrink-0 text-[11px] text-[var(--muted)]">{item.label}</span>
      <span className={`text-right text-[11.5px] font-semibold tabular-nums ${item.tone ? TONE_TEXT[item.tone] : "text-[var(--text)]"}`}>
        {item.value}
      </span>
    </div>
  );
}

export default function DetailPanel({ state, detail, isMobile, onClose, onAction }: DetailPanelProps) {
  const { def } = detail;
  const isShutter = detail.action?.id === "toggle-shutter";
  const actionTestId = detail.action ? (isShutter ? "shutter-toggle" : "machine-toggle") : undefined;

  return (
    <section
      data-testid="detail-panel"
      data-selected-id={def.id}
      aria-label={`${def.name} 상세 정보`}
      className={
        isMobile
          ? "glass-solid animate-sheet pointer-events-auto absolute inset-x-0 bottom-[56px] z-30 flex max-h-[54vh] flex-col overflow-hidden rounded-t-2xl border-x-0 border-b-0"
          : "glass-solid animate-slide-right pointer-events-auto absolute bottom-[68px] right-3 top-[68px] z-20 flex w-[334px] flex-col overflow-hidden rounded-2xl"
      }
    >
      {isMobile && (
        <div className="flex shrink-0 justify-center pb-1 pt-2">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>
      )}

      {/* 헤더 */}
      <div className="flex shrink-0 items-start gap-2 border-b border-white/8 px-4 pb-3 pt-2">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 text-[var(--amber)]">
          <Icon name={CATEGORY_ICON[def.category] ?? "map"} size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">
              {def.categoryLabel}
            </span>
            <ToneChip label={detail.statusLabel} tone={detail.statusTone} small />
          </div>
          <h2 data-testid="detail-name" className="mt-1 truncate text-[15px] font-extrabold leading-tight text-[var(--text)]">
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

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
        <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">{def.description}</p>

        {/* 진행률 (기계 사이클 / 출하 배치) */}
        {detail.progress && (
          <div className="mt-3 rounded-xl border border-white/8 bg-white/[0.03] p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[var(--muted)]">
                {def.category === "machine" ? "현재 사이클 진행률" : "배치 적재 진행률"}
              </span>
              <span className="font-num font-bold text-[var(--amber-strong)]">{detail.progress.label}</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--amber)] to-[var(--amber-strong)] transition-[width] duration-200"
                style={{ width: `${Math.min(100, Math.max(0, detail.progress.value * 100))}%` }}
              />
            </div>
          </div>
        )}

        {/* 실시간 현황 */}
        <h3 className="mb-1 mt-4 flex items-center gap-1.5 text-[10.5px] font-bold tracking-wide text-[var(--muted)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--good)]" />
          실시간 현황
        </h3>
        <div data-testid="detail-runtime" className="rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-1">
          {detail.runtime.map((item) => (
            <RuntimeRow key={item.label} item={item} />
          ))}
        </div>

        {/* 제원 · 스펙 */}
        <h3 className="mb-1 mt-4 text-[10.5px] font-bold tracking-wide text-[var(--muted)]">제원 · 스펙</h3>
        <div data-testid="detail-specs" className="rounded-xl border border-white/8 bg-white/[0.025] px-2.5 py-1">
          {def.specs.map((s) => (
            <div key={s.label} className="flex items-start justify-between gap-3 border-b border-white/5 py-1.5 last:border-b-0">
              <span className="shrink-0 text-[11px] text-[var(--dim)]">{s.label}</span>
              <span className="text-right text-[11px] font-medium text-[var(--muted)]">{s.value}</span>
            </div>
          ))}
        </div>

        {/* 구현 단계 */}
        <div className="mt-3 flex items-center gap-1.5 text-[10px] text-[var(--dim)]">
          <Icon name="check" size={11} className="text-[var(--good)]" />
          Phase {def.phase} 구현 완료 · 3D 씬에서 선택됨
          <span className="ml-auto font-num">1일차 기준 {state.clock.day}일차</span>
        </div>
      </div>

      {/* 액션 */}
      {detail.action && (
        <div className="shrink-0 border-t border-white/8 bg-black/25 px-4 py-3">
          <button
            data-testid={actionTestId}
            onClick={() => onAction(detail)}
            className={`hud-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl text-[12.5px] font-bold ${
              isShutter
                ? state.facilities.shutterOpen
                  ? "border border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/12"
                  : "bg-[var(--amber)] text-[#14181d] shadow-[0_0_18px_rgba(245,185,59,0.3)] hover:bg-[var(--amber-strong)]"
                : "border border-white/15 bg-white/8 text-[var(--text)] hover:bg-white/12"
            }`}
          >
            <Icon name={isShutter ? (state.facilities.shutterOpen ? "close" : "construct") : detail.action.label === "가동 중지" ? "pause" : "play"} size={14} />
            {detail.action.label}
          </button>
        </div>
      )}
    </section>
  );
}
