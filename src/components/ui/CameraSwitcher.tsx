"use client";

import { CAMERA_MODES } from "@/lib/sim/constants";
import type { CameraMode } from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";

const CAM_ICONS: Record<CameraMode, IconName> = {
  first: "cameraFirst",
  third: "cameraThird",
  manage: "cameraManage",
};

export default function CameraSwitcher({ mode, onChange }: { mode: CameraMode; onChange: (mode: CameraMode) => void }) {
  return (
    <div
      data-testid="camera-switcher"
      className="glass pointer-events-auto absolute left-1/2 top-[88px] z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full p-1 md:top-[64px]"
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
            className={`hud-btn flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-bold md:gap-1.5 md:px-3.5 md:text-[12px] ${
              active
                ? "bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.45)]"
                : "text-[var(--muted)] hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon name={CAM_ICONS[m.value]} size={14} className="shrink-0" />
            <span className="whitespace-nowrap">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
