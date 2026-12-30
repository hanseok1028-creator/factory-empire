"use client";

import { PLACEABLES } from "@/lib/sim/constants";
import { formatWon } from "@/lib/sim/format";
import type { PlaceableKind } from "@/lib/sim/types";
import type { GhostInfo } from "@/game/SceneManager";
import { Icon } from "./Icons";
import type { LayoutMode } from "./TopBar";

interface BuildBarProps {
  buildKind: PlaceableKind;
  rot: number;
  ghost: GhostInfo | null;
  layout: LayoutMode;
  onRotate: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Phase 4: 터치 건설·배치 모드 하단 컨트롤 바 (회전 · 취소 · 설치) */
export default function BuildBar({ buildKind, rot, ghost, layout, onRotate, onConfirm, onCancel }: BuildBarProps) {
  const def = PLACEABLES[buildKind];
  const valid = !!ghost && ghost.valid;
  const landscape = layout === "landscape";
  const portrait = layout === "portrait";
  const posClass = landscape
    ? "left-1/2 -translate-x-1/2 bottom-[calc(46px+env(safe-area-inset-bottom))] w-[min(560px,calc(100vw-20px))]"
    : portrait
      ? "inset-x-2 bottom-[calc(64px+env(safe-area-inset-bottom))]"
      : "left-1/2 -translate-x-1/2 bottom-[70px] w-[560px]";

  return (
    <div
      data-testid="build-bar"
      data-layout={layout}
      className={`glass-solid pointer-events-auto absolute z-40 rounded-2xl border border-[var(--amber)]/30 p-2 ${posClass}`}
      style={{ boxShadow: "0 14px 40px rgba(0,0,0,0.55), 0 0 0 1px rgba(245,185,59,0.12)" }}
    >
      <div className="flex items-center gap-2">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--amber)]/15 text-[var(--amber)]">
          <Icon name={def.category === "machine" ? "machine" : "construct"} size={17} />
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[12.5px] font-extrabold text-[var(--text)]">{def.name}</span>
            <span className="font-num shrink-0 text-[11.5px] font-bold text-[var(--amber-strong)]">{formatWon(def.price)}</span>
            <span className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-[var(--muted)]">
              {rot * 90}°
            </span>
          </div>
          <div
            data-testid="build-status"
            data-valid={valid ? "true" : "false"}
            className={`mt-0.5 flex items-center gap-1 truncate text-[10.5px] font-semibold ${valid ? "text-[var(--good)]" : "text-[var(--bad)]"}`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${valid ? "bg-[var(--good)]" : "bg-[var(--bad)]"}`} />
            <span className="truncate">
              {valid
                ? `설치 가능 · (${(ghost?.x ?? 0).toFixed(1)}m, ${(ghost?.z ?? 0).toFixed(1)}m) · 바닥을 터치/드래그해 이동`
                : `${ghost?.reason ?? "바닥을 터치해 위치를 지정하세요"}`}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <button
          data-testid="build-rotate"
          onClick={onRotate}
          className="hud-btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/8 text-[11.5px] font-bold text-[var(--text)] hover:bg-white/14"
        >
          <Icon name="reset" size={15} />
          90° 회전
        </button>
        <button
          data-testid="build-cancel"
          onClick={onCancel}
          className="hud-btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-black/25 text-[11.5px] font-bold text-[var(--muted)] hover:text-white"
        >
          <Icon name="close" size={15} />
          취소
        </button>
        <button
          data-testid="build-confirm"
          disabled={!valid}
          onClick={onConfirm}
          className="hud-btn flex h-11 flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-[var(--amber)] text-[12px] font-extrabold text-[#14181d] shadow-[0_0_18px_rgba(245,185,59,0.3)] hover:bg-[var(--amber-strong)]"
        >
          <Icon name="check" size={15} />
          이 위치에 설치
        </button>
      </div>
    </div>
  );
}
