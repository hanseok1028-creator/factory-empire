"use client";

import { BOTTOM_MENUS } from "@/lib/sim/constants";
import { Icon, type IconName } from "./Icons";
import type { LayoutMode } from "./TopBar";

export type BottomMenuId = "company" | "finance" | "contacts" | "ai" | "logistics" | "stats" | "settings";

const BOTTOM_ICONS: Record<BottomMenuId, IconName> = {
  company: "company",
  finance: "finance",
  contacts: "contacts",
  ai: "ai",
  logistics: "logistics",
  stats: "stats",
  settings: "settings",
};

export default function BottomBar({
  isMobile,
  layout,
  activeModal,
  contactsAlert = false,
  aiProposalCount = 0,
  onOpen,
}: {
  isMobile: boolean;
  layout?: LayoutMode;
  activeModal: BottomMenuId | null;
  /** Phase 8: D-1 이하 납품 임박 계약이 있으면 거래처 버튼에 점 표시 */
  contactsAlert?: boolean;
  /** Phase 9: 미확인 AI 제안 수 — 'AI 보고' 버튼에 점·숫자 배지 표시 */
  aiProposalCount?: number;
  onOpen: (id: BottomMenuId) => void;
}) {
  /* 모바일 가로(기본): 슬림 1줄 하단 바 + 하단 안전영역 */
  if (layout === "landscape") {
    return (
      <nav
        data-testid="bottom-bar"
        data-layout="landscape"
        className="glass pointer-events-auto absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-none border-x-0 border-b-0"
        style={{
          paddingBottom: "env(safe-area-inset-bottom)",
          paddingLeft: "env(safe-area-inset-left)",
          paddingRight: "env(safe-area-inset-right)",
        }}
        aria-label="하단 메뉴"
      >
        <div className="flex h-[38px] items-stretch">
          {BOTTOM_MENUS.map((m) => {
            const id = m.id as BottomMenuId;
            const active = activeModal === id;
            return (
              <button
                key={id}
                data-testid={`bottom-${id}`}
                onClick={() => onOpen(id)}
                className={`hud-btn relative flex flex-1 flex-row items-center justify-center gap-1 text-[10px] font-semibold ${
                  active ? "text-[var(--amber)]" : "text-[var(--muted)]"
                }`}
              >
                {active && <span className="absolute top-0 h-[2px] w-6 rounded-full bg-[var(--amber)]" />}
                <Icon name={BOTTOM_ICONS[id]} size={15} />
                <span className="leading-none">{m.label}</span>
                {m.plannedPhase && (
                  <span className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-[var(--amber)]/80" title={`Phase ${m.plannedPhase} 예정 기능 포함`} />
                )}
                {id === "contacts" && contactsAlert && (
                  <span
                    data-testid="bottom-contacts-dot"
                    className="animate-blink absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--bad)]"
                    title="납품 기한 임박 계약이 있습니다"
                  />
                )}
                {id === "ai" && aiProposalCount > 0 && (
                  <span
                    data-testid="bottom-ai-badge"
                    className="font-num absolute right-[14%] top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-[var(--bad)] px-1 text-[9px] font-extrabold leading-none text-white"
                    title={`미확인 AI 제안 ${aiProposalCount}건`}
                  >
                    {aiProposalCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  if (isMobile) {
    return (
      <nav
        data-testid="bottom-bar"
        data-layout="portrait"
        className="glass pointer-events-auto absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-none border-x-0 border-b-0"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        aria-label="하단 메뉴"
      >
        <div className="flex h-[56px] items-stretch">
          {BOTTOM_MENUS.map((m) => {
            const id = m.id as BottomMenuId;
            const active = activeModal === id;
            return (
              <button
                key={id}
                data-testid={`bottom-${id}`}
                onClick={() => onOpen(id)}
                className={`hud-btn relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold ${
                  active ? "text-[var(--amber)]" : "text-[var(--muted)]"
                }`}
              >
                {active && <span className="absolute top-0 h-[2px] w-6 rounded-full bg-[var(--amber)]" />}
                <Icon name={BOTTOM_ICONS[id]} size={18} />
                <span className="leading-none">{m.label}</span>
                {m.plannedPhase && (
                  <span className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-[var(--amber)]/80" title={`Phase ${m.plannedPhase} 예정 기능 포함`} />
                )}
                {id === "contacts" && contactsAlert && (
                  <span
                    data-testid="bottom-contacts-dot"
                    className="animate-blink absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--bad)]"
                    title="납품 기한 임박 계약이 있습니다"
                  />
                )}
                {id === "ai" && aiProposalCount > 0 && (
                  <span
                    data-testid="bottom-ai-badge"
                    className="font-num absolute right-[16%] top-1 grid h-[16px] min-w-[16px] place-items-center rounded-full bg-[var(--bad)] px-1 text-[9.5px] font-extrabold leading-none text-white"
                    title={`미확인 AI 제안 ${aiProposalCount}건`}
                  >
                    {aiProposalCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  return (
    <nav
      data-testid="bottom-bar"
      data-layout="desktop"
      className="glass pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex h-[58px] items-center justify-center gap-1 rounded-none border-x-0 border-b-0 px-3"
      aria-label="하단 메뉴"
    >
      <div className="absolute left-4 hidden items-center gap-2 text-[11px] text-[var(--dim)] 2xl:flex">
        <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-semibold text-[var(--muted)]">조작</span>
        <span>WASD 이동 · Shift 달리기 · 드래그 회전 · 휠 줌 · 클릭 선택/이동</span>
      </div>
      <div className="flex items-center gap-1">
        {BOTTOM_MENUS.map((m) => {
          const id = m.id as BottomMenuId;
          const active = activeModal === id;
          return (
            <button
              key={id}
              data-testid={`bottom-${id}`}
              onClick={() => onOpen(id)}
              className={`hud-btn relative flex h-10 items-center gap-2 rounded-xl px-3.5 text-[12.5px] font-bold ${
                active
                  ? "border border-[var(--amber)]/50 bg-[var(--amber)]/15 text-[var(--amber-strong)]"
                  : "border border-transparent text-[var(--muted)] hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon name={BOTTOM_ICONS[id]} size={17} />
              <span>{m.label}</span>
              {m.plannedPhase && (
                <span
                  className="ml-0.5 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-[var(--dim)]"
                  title={`Phase ${m.plannedPhase} 예정 기능 포함`}
                >
                  P{m.plannedPhase}
                </span>
              )}
              {id === "contacts" && contactsAlert && (
                <span
                  data-testid="bottom-contacts-dot"
                  className="animate-blink ml-0.5 h-2 w-2 rounded-full bg-[var(--bad)]"
                  title="납품 기한 임박 계약이 있습니다"
                />
              )}
              {id === "ai" && aiProposalCount > 0 && (
                <span
                  data-testid="bottom-ai-badge"
                  className="font-num ml-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[var(--bad)] px-1 text-[10px] font-extrabold leading-none text-white"
                  title={`미확인 AI 제안 ${aiProposalCount}건`}
                >
                  {aiProposalCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="absolute right-4 hidden items-center gap-2 text-[11px] text-[var(--dim)] xl:flex">
        <span className="h-2 w-2 animate-blink rounded-full bg-[var(--good)]" />
        <span>Phase 1~12 구현 · v0.12.0</span>
      </div>
    </nav>
  );
}
