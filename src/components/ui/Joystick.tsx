"use client";

import { useCallback, useRef, useState } from "react";
import { Icon } from "./Icons";
import type { LayoutMode } from "./TopBar";

interface JoystickProps {
  onChange: (x: number, y: number) => void;
  runToggle: boolean;
  onToggleRun: () => void;
  layout?: LayoutMode;
}

/**
 * 모바일 가상 조이스틱 + 달리기 토글
 * - 포인터 ID를 분리(activeId)해 한 손가락은 이동, 다른 손가락은 3D 화면 드래그(카메라 회전)를
 *   동시에 조작할 수 있다. 조이스틱 요소가 포인터를 캡처하므로 캔버스로 이벤트가 새지 않는다.
 */
export default function Joystick({ onChange, runToggle, onToggleRun, layout = "portrait" }: JoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const applyFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = rect.width / 2;
      let dx = (clientX - cx) / radius;
      let dy = (clientY - cy) / radius;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      const dead = 0.12;
      const mag = Math.hypot(dx, dy);
      if (mag < dead) {
        dx = 0;
        dy = 0;
      } else {
        const scaled = (mag - dead) / (1 - dead) / mag;
        dx *= scaled;
        dy *= scaled;
      }
      setKnob({ x: dx, y: dy });
      onChange(dx, -dy);
    },
    [onChange],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activeId.current !== null) return; // 이미 다른 손가락이 조이스틱을 잡고 있으면 무시
    activeId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    applyFromEvent(e.clientX, e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeId.current !== e.pointerId) return;
    e.preventDefault();
    applyFromEvent(e.clientX, e.clientY);
  };
  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  const knobPx = 25;
  const landscape = layout === "landscape";
  return (
    <div
      data-testid="joystick-wrap"
      data-layout={layout}
      className="pointer-events-none absolute z-30 flex items-end gap-2.5"
      style={
        landscape
          ? {
              left: "calc(10px + env(safe-area-inset-left))",
              bottom: "calc(44px + env(safe-area-inset-bottom))",
            }
          : { left: "12px", bottom: "calc(64px + env(safe-area-inset-bottom))" }
      }
    >
      <div
        ref={baseRef}
        data-testid="joystick"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        className={`glass pointer-events-auto relative touch-none rounded-full border-white/15 ${
          landscape ? "h-[100px] w-[100px]" : "h-[118px] w-[118px]"
        }`}
        aria-label="이동 조이스틱"
      >
        <div className="absolute inset-[9px] rounded-full border border-dashed border-white/10" />
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 text-[9px] font-bold text-white/25">앞</div>
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] font-bold text-white/25">뒤</div>
        <div
          data-testid="joystick-knob"
          className="pointer-events-none absolute left-1/2 top-1/2 flex h-[48px] w-[48px] items-center justify-center rounded-full border border-white/25 bg-gradient-to-b from-[var(--amber-strong)] to-[#d99a1d] shadow-[0_6px_16px_rgba(0,0,0,0.45)]"
          style={{ transform: `translate(calc(-50% + ${knob.x * knobPx}px), calc(-50% + ${knob.y * knobPx}px))` }}
        >
          <div className="h-3 w-3 rounded-full bg-[#1a212a]/70" />
        </div>
      </div>
      <button
        data-testid="run-toggle"
        aria-pressed={runToggle}
        onClick={onToggleRun}
        className={`glass hud-btn pointer-events-auto flex flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-bold ${
          landscape ? "h-[56px] w-[56px]" : "h-[60px] w-[60px]"
        } ${
          runToggle
            ? "border-[var(--amber)]/70 bg-[var(--amber)]/20 text-[var(--amber-strong)] shadow-[0_0_18px_rgba(245,185,59,0.35)]"
            : "text-[var(--muted)]"
        }`}
        title="달리기 토글"
      >
        <Icon name="run" size={22} />
        <span>달리기</span>
      </button>
    </div>
  );
}
