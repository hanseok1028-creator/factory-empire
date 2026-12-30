"use client";

import { CAMERA_MODES } from "@/lib/sim/constants";
import type { CameraMode } from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";
import type { LayoutMode } from "./TopBar";

const CAM_ICONS: Record<CameraMode, IconName> = {
  first: "cameraFirst",
  third: "cameraThird",
  manage: "cameraManage",
};

export default function CameraSwitcher({
  mode,
  onChange,
  layout,
}: {
  mode: CameraMode;
  onChange: (mode: CameraMode) => void;
  layout: LayoutMode;
}) {
  const pos =
    layout === "landscape"
      ? "left-1/2 top-[calc(38px+env(safe-area-inset-top))] -translate-x-1/2 gap-0.5 rounded-full p-0.5"
      : layout === "portrait"
        ? "left-1/2 top-[calc(84px+env(safe-area-inset-top))] -translate-x-1/2 gap-0.5 rounded-full p-0.5"
        : "left-1/2 top-[64px] -translate-x-1/2 gap-0.5 rounded-full p-1";
  const btn =
    layout === "desktop"
      ? "h-8 gap-1.5 rounded-full px-3.5 text-[12px]"
      : "h-[30px] gap-1 rounded-full px-2.5 text-[10.5px]";
  return (
    <div
      data-testid="camera-switcher"
      data-layout={layout}
      className={`glass pointer-events-auto absolute z-20 flex items-center ${pos}`}
      role="group"
      aria-label="카메라 전환"
    >
      {CAMERA_MODES.map((m) => {
        const active = mode === m.value;
        return (
          <button
            key={m.value}
            data-testid={`camera-${m.value}`}
            aria-pressed={active}
            title={m.sub}
            onClick={() => onChange(m.value)}
            className={`hud-btn flex shrink-0 items-center whitespace-nowrap font-bold ${btn} ${
              active
                ? "bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.45)]"
                : "text-[var(--muted)] hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon name={CAM_ICONS[m.value]} size={layout === "desktop" ? 14 : 13} className="shrink-0" />
            <span className="whitespace-nowrap">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
