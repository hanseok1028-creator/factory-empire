"use client";

import {
  COMPANY_INITIAL,
  DEPARTMENTS,
  ECONOMY,
  EMPLOYEE_ROLES,
  EXPANSIONS,
  FACILITIES,
  getMachineStage,
  LEFT_MENUS,
  PLACEABLES,
  PLACEABLE_KINDS,
  PRODUCTS,
} from "@/lib/sim/constants";
import {
  getActiveProduct,
  getEffectiveUnitPrice,
  getMarketSummary,
  getProductMargin,
  getProductUnlock,
} from "@/lib/sim/economy";
import { getBuildingBounds } from "@/lib/sim/layout";
import { getFacilityDef } from "@/lib/sim/construction";
import {
  departmentLabel,
  getExpectedDailyPay,
  getMachineAssignments,
  getPromotionCheck,
  getStaffSummary,
  roleLabel,
  statusLabel,
  statusTone,
} from "@/lib/sim/employees";
import { formatDurationMinutes, formatNumber, formatWon } from "@/lib/sim/format";
import {
  getDailyResearchRp,
  getResearchProgress,
  getTechStartBlock,
  RESEARCH,
  RESEARCH_TRACKS,
  TECH_BY_ID,
  TECH_DEFS,
} from "@/lib/sim/research";
import {
  getAverageDesignDefectRate,
  getBrokenMachines,
  getCurrentPowerKw,
  getDailyMaintenanceCost,
  getMachineProgress,
  getMachinesByFacility,
  getObservedDefectRate,
  getPowerCostPerHour,
  getThroughputPerHour,
  getUnitMargin,
  getUtilization,
} from "@/lib/sim/selectors";
import type { ExpansionSide, FactoryEmpireState, PlaceableKind, ProductId, ResearchOp, StaffOp, Tone } from "@/lib/sim/types";
import { Icon, type IconName } from "./Icons";
import type { LayoutMode } from "./TopBar";

export type LeftMenuId = "construct" | "machine" | "production" | "staff" | "research";

const MENU_ICONS: Record<LeftMenuId, IconName> = {
  construct: "construct",
  machine: "machine",
  production: "production",
  staff: "staff",
  research: "research",
};

const MENU_PHASE: Record<LeftMenuId, string> = {
  construct: "Phase 4 구현",
  machine: "Phase 5 구현",
  production: "Phase 5·7 구현",
  staff: "Phase 6 구현",
  research: "Phase 10 구현",
};

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[var(--good)]",
  warn: "text-[var(--amber)]",
  bad: "text-[var(--bad)]",
  info: "text-[var(--cyan)]",
  neutral: "text-[var(--text)]",
};

const TONE_CHIP: Record<Tone, string> = {
  good: "border-[var(--good)]/40 bg-[var(--good)]/10 text-[var(--good)]",
  warn: "border-[var(--amber)]/40 bg-[var(--amber)]/10 text-[var(--amber)]",
  bad: "border-[var(--bad)]/40 bg-[var(--bad)]/10 text-[var(--bad)]",
  info: "border-[var(--cyan)]/40 bg-[var(--cyan)]/10 text-[var(--cyan)]",
  neutral: "border-white/15 bg-white/5 text-[var(--muted)]",
};

export function ToneChip({ label, tone, small }: { label: string; tone: Tone; small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border font-bold ${TONE_CHIP[tone]} ${
        small ? "px-1.5 py-0.5 text-[9.5px]" : "px-2 py-0.5 text-[10.5px]"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

/* ────────────────────────── 좌측 레일 (데스크톱) ────────────────────────── */
export function LeftRail({
  activeMenu,
  onSelectMenu,
}: {
  activeMenu: LeftMenuId | null;
  onSelectMenu: (id: LeftMenuId | null) => void;
}) {
  return (
    <nav
      data-testid="left-rail"
      className="glass pointer-events-auto absolute left-3 top-1/2 z-20 flex w-[62px] -translate-y-1/2 flex-col gap-1 rounded-2xl p-1.5"
      aria-label="좌측 메뉴"
    >
      {LEFT_MENUS.map((m) => {
        const id = m.id as LeftMenuId;
        const active = activeMenu === id;
        return (
          <button
            key={id}
            data-testid={`menu-${id}`}
            aria-pressed={active}
            onClick={() => onSelectMenu(active ? null : id)}
            className={`hud-btn flex flex-col items-center gap-1 rounded-xl py-2.5 text-[10.5px] font-bold ${
              active
                ? "bg-[var(--amber)]/18 text-[var(--amber-strong)] shadow-[inset_0_0_0_1px_rgba(245,185,59,0.45)]"
                : "text-[var(--muted)] hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon name={MENU_ICONS[id]} size={20} />
            <span>{m.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/* ────────────────────────── 모바일 메뉴 버튼 ────────────────────────── */
export function MobileMenuButton({ onOpen, layout = "portrait" }: { onOpen: () => void; layout?: LayoutMode }) {
  const landscape = layout === "landscape";
  return (
    <button
      data-testid="mobile-menu-button"
      data-layout={layout}
      onClick={onOpen}
      className="glass hud-btn pointer-events-auto absolute z-20 flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-bold text-[var(--text)]"
      style={
        landscape
          ? { left: "calc(8px + env(safe-area-inset-left))", top: "calc(38px + env(safe-area-inset-top))" }
          : { left: "8px", top: "calc(122px + env(safe-area-inset-top))" }
      }
    >
      <Icon name="menu" size={15} />
      메뉴
    </button>
  );
}

/* ────────────────────────── 좌측 패널 (카테고리) ────────────────────────── */
interface CategoryPanelProps {
  state: FactoryEmpireState;
  isMobile: boolean;
  layout?: LayoutMode;
  menu: LeftMenuId;
  selectedId: string | null;
  onSelectMenu: (id: LeftMenuId | null) => void;
  onClose: () => void;
  onSelectFacility: (id: string) => void;
  onStartBuild: (kind: PlaceableKind) => void;
  onPurchaseExpansion: (side: ExpansionSide) => void;
  /** Phase 5: 생산 패널의 수동 발주·자동 발주 토글 */
  onDetailOp?: (op: { type: "buy-raw" | "toggle-auto-order"; qty?: number }) => void;
  /** Phase 6: 직원 패널의 채용 등 인사 조작 */
  onStaffOp?: (op: StaffOp) => void;
  /** Phase 7: 생산 패널의 활성 생산품 전환 */
  onSwitchProduct?: (productId: ProductId) => void;
  /** Phase 10: 연구 패널의 연구 시작·취소 */
  onResearchOp?: (op: ResearchOp) => void;
}

export default function CategoryPanel({
  state,
  isMobile,
  layout = isMobile ? "portrait" : "desktop",
  menu,
  selectedId,
  onSelectMenu,
  onClose,
  onSelectFacility,
  onStartBuild,
  onPurchaseExpansion,
  onDetailOp,
  onStaffOp,
  onSwitchProduct,
  onResearchOp,
}: CategoryPanelProps) {
  const menuDef = LEFT_MENUS.find((m) => m.id === menu)!;
  const landscape = layout === "landscape";

  const content = (
    <>
      {menu === "construct" && (
        <ConstructContent
          state={state}
          selectedId={selectedId}
          onSelectFacility={onSelectFacility}
          onStartBuild={onStartBuild}
          onPurchaseExpansion={onPurchaseExpansion}
        />
      )}
      {menu === "machine" && <MachineContent state={state} selectedId={selectedId} onSelectFacility={onSelectFacility} />}
      {menu === "production" && <ProductionContent state={state} onSelectFacility={onSelectFacility} onDetailOp={onDetailOp} onSwitchProduct={onSwitchProduct} />}
      {menu === "staff" && <StaffContent state={state} onSelectFacility={onSelectFacility} onStaffOp={onStaffOp} />}
      {menu === "research" && <ResearchContent state={state} onResearchOp={onResearchOp} />}
    </>
  );

  if (isMobile) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-40" data-testid="category-drawer">
        <div className="animate-fade absolute inset-0 bg-black/60" onClick={onClose} />
        <aside
          className={`glass-solid animate-drawer absolute bottom-0 left-0 top-0 flex flex-col rounded-r-2xl ${
            landscape ? "w-[300px] max-w-[72%]" : "w-[86%] max-w-[330px]"
          }`}
          data-testid="category-panel"
          style={{ paddingLeft: "env(safe-area-inset-left)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex h-13 shrink-0 items-center gap-2 border-b border-white/8 px-3.5 py-3">
            <div className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-[var(--amber)]">
              <Icon name="map" size={17} />
            </div>
            <div className="leading-tight">
              <div className="text-[14px] font-bold">공장 메뉴</div>
              <div className="text-[10px] text-[var(--muted)]">{state.company.factoryName} · Phase 1~10</div>
            </div>
            <button
              data-testid="category-close"
              onClick={onClose}
              className="hud-btn ml-auto grid h-9 w-9 place-items-center rounded-lg text-[var(--muted)] hover:bg-white/8 hover:text-white"
              aria-label="메뉴 닫기"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="grid shrink-0 grid-cols-5 gap-1 border-b border-white/8 p-2">
            {LEFT_MENUS.map((m) => {
              const id = m.id as LeftMenuId;
              const active = menu === id;
              return (
                <button
                  key={id}
                  data-testid={`menu-${id}`}
                  onClick={() => onSelectMenu(id)}
                  className={`hud-btn flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-bold ${
                    active ? "bg-[var(--amber)]/18 text-[var(--amber-strong)]" : "text-[var(--muted)]"
                  }`}
                >
                  <Icon name={MENU_ICONS[id]} size={17} />
                  {m.label}
                </button>
              );
            })}
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">{content}</div>
        </aside>
      </div>
    );
  }

  return (
    <aside
      data-testid="category-panel"
      data-menu={menu}
      className="glass animate-toast pointer-events-auto absolute bottom-[68px] left-[84px] top-[68px] z-20 flex w-[336px] flex-col overflow-hidden rounded-2xl"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-white/8 px-3.5">
        <div className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/5 text-[var(--amber)]">
          <Icon name={MENU_ICONS[menu]} size={16} />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[13.5px] font-bold">{menuDef.label}</div>
          <div className="truncate text-[10px] text-[var(--muted)]">{menuDef.phaseTitle}</div>
        </div>
        <button
          data-testid="category-close"
          onClick={onClose}
          className="hud-btn ml-auto grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-white/8 hover:text-white"
          aria-label="패널 닫기"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">{content}</div>
    </aside>
  );
}

/* ────────────────────────── 공용: 섹션 제목 ────────────────────────── */
function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 mt-1 flex items-center justify-between">
      <h3 className="text-[11px] font-bold tracking-wide text-[var(--muted)]">{children}</h3>
      {right}
    </div>
  );
}

/* ────────────────────────── 건설 (Phase 4) ────────────────────────── */
function ConstructContent({
  state,
  selectedId,
  onSelectFacility,
  onStartBuild,
  onPurchaseExpansion,
}: {
  state: FactoryEmpireState;
  selectedId: string | null;
  onSelectFacility: (id: string) => void;
  onStartBuild: (kind: PlaceableKind) => void;
  onPurchaseExpansion: (side: ExpansionSide) => void;
}) {
  const bounds = getBuildingBounds(state.expansion);
  const cash = state.company.cash;
  const machineKinds = PLACEABLE_KINDS.filter((k) => PLACEABLES[k].category === "machine");
  const facilityKinds = PLACEABLE_KINDS.filter((k) => PLACEABLES[k].category === "facility");

  const buildRow = (kind: PlaceableKind) => {
    const d = PLACEABLES[kind];
    const affordable = cash >= d.price;
    const stage = d.stage ? (getMachineStage(kind as never) === "cut" ? "1공정" : "2공정") : "시설";
    return (
      <button
        key={kind}
        data-testid={`build-item-${kind}`}
        disabled={!affordable}
        onClick={() => onStartBuild(kind)}
        className={`hud-btn flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${
          affordable
            ? "border-white/10 bg-white/[0.03] hover:border-[var(--amber)]/50 hover:bg-[var(--amber)]/10"
            : "border-white/6 bg-black/20 opacity-60"
        }`}
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-white/5 text-[var(--amber)]">
          <Icon name={d.category === "machine" ? "machine" : "construct"} size={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[12px] font-bold text-[var(--text)]">{d.name}</span>
            <span className="shrink-0 rounded border border-white/10 px-1 py-0.5 text-[9px] font-semibold text-[var(--dim)]">{stage}</span>
          </span>
          <span className="mt-0.5 block truncate text-[10px] text-[var(--muted)]">
            {d.w.toFixed(1)}×{d.d.toFixed(1)}m{d.cycleTicks ? ` · ${(d.cycleTicks / 4).toFixed(2)}분/개` : ""} · 터치 배치
          </span>
        </span>
        <span className={`font-num shrink-0 text-[11.5px] font-bold ${affordable ? "text-[var(--amber-strong)]" : "text-[var(--bad)]"}`}>
          {formatWon(d.price)}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[var(--good)]/25 bg-[var(--good)]/[0.06] px-3 py-2 text-[10.5px] leading-relaxed text-[var(--muted)]" data-testid="construct-intro">
        <span className="mr-1.5 inline-flex items-center gap-1 rounded-md border border-[var(--good)]/40 bg-[var(--good)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--good)]">
          <Icon name="check" size={10} /> Phase 4 구현
        </span>
        항목을 고르면 3D 바닥에 고스트 프리뷰가 나타납니다. 터치로 위치를 옮기고(초록=가능·빨강=불가) 회전 후 설치하세요.
      </div>

      <section>
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">누르면 배치 모드</span>}>기계 추가</SectionTitle>
        <div className="space-y-1.5">{machineKinds.map(buildRow)}</div>
      </section>

      <section>
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">누르면 배치 모드</span>}>시설 추가</SectionTitle>
        <div className="space-y-1.5">{facilityKinds.map(buildRow)}</div>
      </section>

      <section>
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">실시간 3D 확장</span>}>부지 확장 (공장 증축)</SectionTitle>
        <div className="space-y-1.5">
          {(Object.keys(EXPANSIONS) as ExpansionSide[]).map((side) => {
            const ex = EXPANSIONS[side];
            const owned = state.expansion[side];
            const affordable = cash >= ex.cost;
            return (
              <button
                key={side}
                data-testid={`expand-${side}`}
                disabled={owned || !affordable}
                onClick={() => onPurchaseExpansion(side)}
                className={`hud-btn w-full rounded-xl border p-2.5 text-left ${
                  owned
                    ? "border-[var(--good)]/35 bg-[var(--good)]/[0.07]"
                    : affordable
                      ? "border-white/10 bg-white/[0.03] hover:border-[var(--cyan)]/50 hover:bg-[var(--cyan)]/[0.08]"
                      : "border-white/6 bg-black/20 opacity-65"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-white/5 text-[var(--cyan)]">
                    <Icon name={owned ? "check" : "construct"} size={14} />
                  </span>
                  <span className="min-w-0 flex-1 text-[12.5px] font-bold text-[var(--text)]">{ex.name}</span>
                  <span className={`font-num shrink-0 text-[11.5px] font-bold ${owned ? "text-[var(--good)]" : "text-[var(--amber-strong)]"}`}>
                    {owned ? "완료" : formatWon(ex.cost)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[var(--muted)]">
                  <span>
                    {ex.axis === "width" ? "가로" : "세로"} {ex.before}m → <b className="text-[var(--cyan)]">{ex.after}m</b> · {ex.direction}
                  </span>
                  {!owned && !affordable && <span className="text-[var(--bad)]">자금 부족</span>}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
        <SectionTitle>현재 공장</SectionTitle>
        <div className="space-y-1.5 text-[11.5px]">
          <Row k="공장명" v={state.company.factoryName} />
          <Row
            k="규모"
            v={`${bounds.width}m × ${bounds.depth}m (${bounds.area}㎡)${state.expansion.east || state.expansion.north ? " · 증축됨" : ""}`}
          />
          <Row k="증축 상태" v={`동쪽 ${state.expansion.east ? "완료" : "미확장"} · 북쪽 ${state.expansion.north ? "완료" : "미확장"}`} />
          <Row k="일 임대료" v={`${formatWon(ECONOMY.rentPerDay)} / 일 (자정 부과)`} />
          <Row k="설치한 시설·기계" v={`${state.built.length}개`} />
        </div>
      </div>

      {state.built.length > 0 && (
        <div>
          <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">클릭 → 3D 선택</span>}>설치한 시설·기계</SectionTitle>
          <div className="space-y-1">
            {state.built.map((b) => {
              const def = getFacilityDef(state, b.id);
              if (!def) return null;
              const active = selectedId === b.id;
              return (
                <button
                  key={b.id}
                  data-testid={`built-item-${b.id}`}
                  onClick={() => onSelectFacility(b.id)}
                  className={`hud-btn flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${
                    active ? "border-[var(--amber)]/55 bg-[var(--amber)]/12" : "border-white/8 bg-white/[0.025] hover:border-white/20"
                  }`}
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/5 text-[var(--muted)]">
                    <Icon name={def.category === "machine" ? "machine" : "construct"} size={13} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{def.name}</span>
                  <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--dim)]">
                    {def.categoryLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">클릭 → 3D 선택</span>}>기본 시설 (Phase 2)</SectionTitle>
        <div className="space-y-1">
          {FACILITIES.map((f) => {
            const active = selectedId === f.id;
            return (
              <button
                key={f.id}
                data-testid={`facility-item-${f.id}`}
                onClick={() => onSelectFacility(f.id)}
                className={`hud-btn flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${
                  active
                    ? "border-[var(--amber)]/55 bg-[var(--amber)]/12"
                    : "border-white/8 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]"
                }`}
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/5 text-[var(--muted)]">
                  <Icon name={f.category === "machine" ? "machine" : f.category === "exterior" ? "logistics" : "map"} size={13} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{f.name}</span>
                <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--dim)]">
                  {f.categoryLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────── 기계 (Phase 5 심화) ────────────────────────── */
function MachineContent({
  state,
  selectedId,
  onSelectFacility,
}: {
  state: FactoryEmpireState;
  selectedId: string | null;
  onSelectFacility: (id: string) => void;
}) {
  const list = getMachinesByFacility(state);
  const runningCount = list.filter((x) => x.status?.status === "running").length;
  const brokenCount = getBrokenMachines(state).length;
  const avgDurability = list.length ? list.reduce((n, x) => n + x.machine.durability, 0) / list.length : 0;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
        <span className="text-[11.5px] font-semibold text-[var(--muted)]">설치된 기계 · 평균 내구도 {avgDurability.toFixed(0)}%</span>
        <span className="font-num text-[13px] font-bold text-[var(--text)]">
          {list.length}대 <span className="text-[10px] font-semibold text-[var(--dim)]">· 가동 {runningCount}대</span>
          {brokenCount > 0 && <span className="ml-1 text-[10px] font-bold text-[var(--bad)]">· 고장 {brokenCount}대</span>}
        </span>
      </div>
      <div className="space-y-2">
        {list.map(({ def, machine, status }) => {
          if (!machine || !status) return null;
          const active = selectedId === def.id;
          const pct = Math.round(getMachineProgress(machine) * 100);
          const broken = status.status === "broken";
          const durabilityTone = broken || machine.durability < 30 ? "text-[var(--bad)]" : machine.durability < 60 ? "text-[var(--amber)]" : "text-[var(--good)]";
          return (
            <button
              key={machine.id}
              data-testid={`machine-item-${machine.id}`}
              data-broken={broken ? "true" : "false"}
              onClick={() => onSelectFacility(def.id)}
              className={`hud-btn w-full rounded-xl border p-3 text-left ${
                broken
                  ? "border-[var(--bad)]/50 bg-[var(--bad)]/10"
                  : active
                    ? "border-[var(--amber)]/55 bg-[var(--amber)]/10"
                    : "border-white/8 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-bold text-[var(--text)]">{def.name}</span>
                <ToneChip label={status.label} tone={status.tone} small />
                <span className="rounded border border-[var(--cyan)]/35 bg-[var(--cyan)]/10 px-1 py-0.5 text-[9px] font-bold text-[var(--cyan)]">
                  Lv {machine.level}
                </span>
                <Icon name="chevronRight" size={14} className="ml-auto text-[var(--dim)]" />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10.5px] text-[var(--muted)]">
                <span>
                  {(machine.cycleTicks / 4).toFixed(2)}분/개 · {machine.kind.toUpperCase()}
                </span>
                <span className={`font-num font-bold ${durabilityTone}`}>내구도 {machine.durability.toFixed(0)}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    broken
                      ? "bg-[var(--bad)]"
                      : status.status === "running"
                        ? "bg-[var(--good)]"
                        : status.status === "off"
                          ? "bg-[var(--dim)]"
                          : "bg-[var(--amber)]"
                  }`}
                  style={{ width: `${broken ? 100 : pct}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[var(--muted)]">
                <span className="font-num">{broken ? "생산 중단" : `사이클 ${pct}%`}</span>
                <span className="font-num">누적 {formatNumber(machine.unitsDone)}개</span>
                <span className="font-num">가동 {formatDurationMinutes(machine.runtimeTicks / 4)}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="rounded-lg border border-white/6 bg-black/20 px-3 py-2 text-[10.5px] leading-relaxed text-[var(--dim)]">
        기계를 누르면 3D 씬에서 선택됩니다. 오른쪽 상세 패널에서 <b className="text-[var(--good)]">수리·정비</b>,{" "}
        <b className="text-[var(--amber-strong)]">업그레이드(Lv 1→3)</b>, 가동/중지·철거를 실제 자금 차감으로 조작할 수 있습니다.
        가동 중에는 내구도가 감소하며, 내구도가 낮아지면 고장 위험이 커집니다.
      </div>
    </div>
  );
}

/* ────────────────────────── 생산 (Phase 5·7: 생산라인·재고·품질 등급·다품종·시세) ────────────────────────── */
function ProductionContent({
  state,
  onSelectFacility,
  onDetailOp,
  onSwitchProduct,
}: {
  state: FactoryEmpireState;
  onSelectFacility: (id: string) => void;
  onDetailOp?: (op: { type: "buy-raw" | "toggle-auto-order"; qty?: number }) => void;
  onSwitchProduct?: (productId: ProductId) => void;
}) {
  const prod = getActiveProduct(state);
  const margin = getProductMargin(state, prod.id);
  const eff = getEffectiveUnitPrice(state, prod.id);
  const market = getMarketSummary(state);
  const cutMachines = state.machines.filter((m) => getMachineStage(m.kind) === "cut");
  const asmMachines = state.machines.filter((m) => getMachineStage(m.kind) === "assemble");
  const cutDone = cutMachines.reduce((n, m) => n + m.unitsDone, 0);
  const asmDone = asmMachines.reduce((n, m) => n + m.unitsDone, 0);
  const observedDefect = getObservedDefectRate(state);
  const designDefect = getAverageDesignDefectRate(state);
  const utilization = getUtilization(state);
  const currentKw = getCurrentPowerKw(state);
  const powerCostHour = getPowerCostPerHour(state);
  const maintenanceDay = getDailyMaintenanceCost(state);
  const auto = state.inventory.autoOrder;
  const raw = state.inventory.rawMaterial;
  const matPrice = state.economy.materialPrice;
  const raw50 = matPrice * 50;
  const raw100 = matPrice * 100;
  const cash = state.company.cash;
  const gradeTone: Tone = market.qualityGrade === "S" ? "good" : market.qualityGrade === "B" ? "bad" : "info";
  const cycleTone: Tone = market.cycle === "boom" ? "good" : market.cycle === "recession" ? "bad" : "info";
  return (
    <div className="space-y-3" data-testid="production-panel">
      {/* 활성 생산품 */}
      <div className="rounded-xl border border-white/10 bg-gradient-to-br from-[#1a2a3f] to-[#101a26] p-3" data-testid="production-active-product">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[var(--cyan)]/15 px-1.5 py-0.5 font-num text-[10px] font-bold text-[var(--cyan)]">{prod.code}</span>
          <span className="truncate text-[14px] font-bold">{prod.name}</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">{prod.description}</p>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9.5px] text-[var(--dim)]">적용 출하 단가</div>
            <div data-testid="production-unit-price" className="font-num text-[12.5px] font-bold text-[var(--cyan)]">{formatWon(margin.unitPrice)}</div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9.5px] text-[var(--dim)]">변동 원가</div>
            <div className="font-num text-[12.5px] font-bold text-[var(--text)]">{formatWon(margin.unitCost)}</div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9.5px] text-[var(--dim)]">개당 마진</div>
            <div className={`font-num text-[12.5px] font-bold ${margin.margin >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
              {formatWon(margin.margin)} <span className="text-[9.5px]">({Math.round(margin.rate * 100)}%)</span>
            </div>
          </div>
        </div>
        <div className="mt-1.5 text-[9.5px] leading-snug text-[var(--dim)]">
          기준 {formatWon(margin.basePrice)} × 수요 {eff.demandMult.toFixed(2)} × 품질 {eff.grade} {eff.gradeMult.toFixed(2)}{eff.researchPriceMult !== 1 ? ` × 기술 ${eff.researchPriceMult.toFixed(2)}` : ""} = {formatWon(eff.unitPrice)} · 원자재 {margin.rawPerUnit}개({formatWon(margin.materialCost)}) + 가공 {formatWon(margin.processingCost)} + 조립 {formatWon(margin.assemblyCost)}
        </div>
      </div>

      {/* 다품종 생산품 전환 */}
      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-2" data-testid="production-products">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[10.5px] font-bold tracking-wide text-[var(--muted)]">생산품 전환 (3종)</h3>
          <span className="text-[9.5px] text-[var(--dim)]">제품별 재고·단가·투입량</span>
        </div>
        <div className="space-y-1">
          {PRODUCTS.map((p) => {
            const active = p.id === state.production.productId;
            const un = getProductUnlock(state, p.id);
            const mg = getProductMargin(state, p.id);
            const stock = active ? state.inventory.finishedGoods : state.productStock[p.id] ?? 0;
            return (
              <div
                key={p.id}
                data-testid={`product-card-${p.id}`}
                className={`rounded-lg border px-2 py-1.5 ${active ? "border-[var(--amber)]/55 bg-[var(--amber)]/[0.08]" : "border-white/8 bg-black/20"}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="rounded bg-[var(--cyan)]/15 px-1.5 py-0.5 font-num text-[9px] font-bold leading-none text-[var(--cyan)]">{p.code}</span>
                      <span className="truncate text-[11.5px] font-bold leading-tight">{p.shortName}</span>
                      {active && (
                        <span data-testid={`product-active-${p.id}`} className="rounded bg-[var(--amber)]/25 px-1.5 py-0.5 text-[9px] font-bold leading-none text-[var(--amber)]">
                          생산 중
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-1.5 gap-y-0 text-[9.5px] leading-tight text-[var(--muted)]">
                      <span>
                        단가 <b className="font-num text-[var(--text)]">{formatWon(mg.unitPrice)}</b>
                      </span>
                      <span>
                        마진 <b className={`font-num ${mg.margin >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>{formatWon(mg.margin)}</b>
                      </span>
                      <span>자재 {mg.rawPerUnit}개</span>
                      <span>배치 {p.batchSize}개</span>
                      <span>재고 {stock}개</span>
                    </div>
                  </div>
                  {!active && un.unlocked && (
                    <button
                      data-testid={`product-switch-${p.id}`}
                      onClick={() => onSwitchProduct?.(p.id)}
                      className="hud-btn flex h-11 min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-[var(--cyan)]/45 bg-[var(--cyan)]/10 px-2 text-[11px] font-bold text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
                    >
                      전환
                    </button>
                  )}
                </div>
                {!un.unlocked && (
                  <div data-testid={`product-locked-${p.id}`} className="mt-1 flex items-center gap-1 text-[10px] font-semibold leading-tight text-[var(--amber)]">
                    <Icon name="lock" size={11} />
                    {un.reason} — 건설 메뉴에서 설치 후 생산 가능
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 오늘 시장 · 품질 등급 (한 줄 스트립) */}
      <div className="rounded-xl border border-white/8 bg-white/[0.03] px-2.5 py-1.5" data-testid="production-market">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] leading-tight">
          <span className="whitespace-nowrap text-[var(--muted)]">
            원자재{" "}
            <b data-testid="production-material-price" className={`font-num ${matPrice > 4500 ? "text-[var(--bad)]" : matPrice < 4500 ? "text-[var(--good)]" : "text-[var(--text)]"}`}>
              {formatWon(matPrice)}/개
            </b>
          </span>
          <span data-testid="production-cycle-box" className="whitespace-nowrap text-[var(--muted)]">
            경기{" "}
            <b className={`font-num ${cycleTone === "good" ? "text-[var(--good)]" : cycleTone === "bad" ? "text-[var(--bad)]" : "text-[var(--cyan)]"}`}>
              {market.cycleLabel} D-{market.daysLeft}
            </b>{" "}
            · 수요 ×{market.demandMultiplier.toFixed(2)}
          </span>
          <span data-testid="production-quality-box" className="whitespace-nowrap text-[var(--muted)]">
            품질{" "}
            <b data-testid="production-quality-grade" className={`font-num ${gradeTone === "good" ? "text-[var(--good)]" : gradeTone === "bad" ? "text-[var(--bad)]" : "text-[var(--cyan)]"}`}>
              {market.qualityGrade} 등급 ×{market.gradeMult.toFixed(2)}
            </b>{" "}
            · 다음 판정까지 {market.windowRemaining}개
          </span>
        </div>
      </div>

      {/* 생산 흐름: 원자재 → 반제품 → 품질 검사 → 완제품 → 출하 */}
      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3" data-testid="production-flow">
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">실시간</span>}>생산 흐름 · 품질 검사</SectionTitle>
        <div className="space-y-1.5 text-[11.5px]">
          <Row
            k={`원자재 (정원 ${ECONOMY.rawCapacity})`}
            v={`${formatNumber(raw)}개`}
            tone={raw < prod.rawPerUnit ? "bad" : raw <= ECONOMY.reorderThreshold ? "warn" : undefined}
          />
          <Row k={`└ 1공정 절단·프레스·CNC ${cutMachines.length}대 (제품당 자재 ${prod.rawPerUnit}개)`} v={`${formatNumber(cutDone)}개 생산`} />
          <Row k={`반제품 (정원 ${ECONOMY.cutPartsCapacity})`} v={`${formatNumber(state.inventory.cutParts)}개`} />
          <Row
            k="└ 품질 검사 불량품"
            v={`${formatNumber(state.production.defects)} / ${formatNumber(state.production.inspected)}개 (${(observedDefect * 100).toFixed(2)}%)`}
            tone={state.production.defects > 0 ? "warn" : "good"}
          />
          <Row k={`조립·포장 ${asmMachines.length}대 → 완제품`} v={`${formatNumber(asmDone - state.production.defects)}개 양품`} />
          <Row k={`완제품 (배치 ${prod.batchSize}개)`} v={`${state.inventory.finishedGoods}개 · 출하 ${formatNumber(state.production.unitsShipped)}개 (${state.production.batchesShipped}배치)`} />
        </div>
        <div className="mt-2.5 rounded-lg bg-black/25 px-2.5 py-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">현재 설비 기준 불량률 (평균)</span>
            <span data-testid="production-defect-rate" className="font-num font-bold text-[var(--amber-strong)]">
              {(designDefect * 100).toFixed(2)}%
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[var(--muted)]">시간당 생산량 (누적 평균)</span>
            <span className="font-num font-bold text-[var(--text)]">
              {(state.clock.elapsedTicks > 0 ? getThroughputPerHour(state) : 0).toFixed(1)}개 / 시간
            </span>
          </div>
        </div>
      </div>

      {/* Phase 5·7: 원자재 수동 발주(오늘 시세) · 자동 발주 토글 */}
      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3" data-testid="production-procurement">
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">오늘 시세 {formatWon(matPrice)}/개</span>}>원자재 발주</SectionTitle>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            data-testid="production-buy-50"
            disabled={cash < raw50}
            onClick={() => onDetailOp?.({ type: "buy-raw", qty: 50 })}
            className={`hud-btn flex h-11 min-h-[44px] flex-col items-center justify-center rounded-xl border leading-tight ${
              cash >= raw50
                ? "border-[var(--cyan)]/45 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            <span className="text-[11.5px] font-bold">원자재 50개 발주</span>
            <span className="font-num text-[10px] font-semibold opacity-90">{formatWon(raw50)}</span>
          </button>
          <button
            data-testid="production-buy-100"
            disabled={cash < raw100}
            onClick={() => onDetailOp?.({ type: "buy-raw", qty: 100 })}
            className={`hud-btn flex h-11 min-h-[44px] flex-col items-center justify-center rounded-xl border leading-tight ${
              cash >= raw100
                ? "border-[var(--cyan)]/45 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
                : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
            }`}
          >
            <span className="text-[11.5px] font-bold">원자재 100개 발주</span>
            <span className="font-num text-[10px] font-semibold opacity-90">{formatWon(raw100)}</span>
          </button>
        </div>
        <button
          data-testid="production-auto-order"
          aria-pressed={auto}
          onClick={() => onDetailOp?.({ type: "toggle-auto-order" })}
          className={`hud-btn mt-1.5 flex h-11 min-h-[44px] w-full items-center justify-between rounded-xl border px-3 ${
            auto ? "border-[var(--good)]/45 bg-[var(--good)]/10" : "border-white/12 bg-black/25"
          }`}
        >
          <span className="text-left leading-tight">
            <span className={`block text-[11.5px] font-bold ${auto ? "text-[var(--good)]" : "text-[var(--muted)]"}`}>
              자동 발주 {auto ? "켜짐" : "꺼짐"}
            </span>
            <span className="block text-[9.5px] text-[var(--dim)]">
              {auto ? `${ECONOMY.reorderThreshold}개 이하 시 ${ECONOMY.deliverySize}개 자동 입고 (오늘 시세 결제)` : "수동 발주만 사용 중"}
            </span>
          </span>
          <span
            className={`relative h-6 w-11 shrink-0 rounded-full border ${auto ? "border-[var(--good)]/60 bg-[var(--good)]/70" : "border-white/15 bg-white/10"}`}
          >
            <span
              className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-[left] ${auto ? "left-[24px]" : "left-[3px]"}`}
            />
          </span>
        </button>
        {raw < prod.rawPerUnit && (
          <div className="mt-2 rounded-lg border border-[var(--bad)]/45 bg-[var(--bad)]/10 px-2.5 py-1.5 text-[10.5px] font-semibold text-[var(--bad)]">
            원자재 부족 — 1공정(절단·프레스·CNC) 생산이 정지되었습니다. 발주하세요.
          </div>
        )}
        {raw <= ECONOMY.reorderThreshold && auto && (
          <div className="mt-2 text-[10px] leading-relaxed text-[var(--amber)]">
            재고 {ECONOMY.reorderThreshold}개 이하 — 다음 계기 시 {ECONOMY.deliverySize}개 자동 입고 예정 ({formatWon(ECONOMY.deliverySize * matPrice)})
          </div>
        )}
      </div>

      {/* Phase 5: 설비 지표 (전력·유지보수·가동률) */}
      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3" data-testid="production-metrics">
        <SectionTitle>설비 지표</SectionTitle>
        <div className="space-y-1.5 text-[11.5px]">
          <Row k="설비 가동률" v={`${(utilization * 100).toFixed(1)}%`} tone={utilization >= 0.6 ? "good" : utilization > 0 ? "warn" : "neutral"} />
          <Row k="현재 전력 소비" v={`${currentKw.toFixed(1)} kW · ${formatWon(powerCostHour)}/시간`} />
          <Row k="누적 전력 소비" v={`${state.production.powerKwh.toFixed(1)} kWh · ${formatWon(state.company.expenseBreakdown.power)}`} />
          <Row k="일 유지보수비" v={`${formatWon(maintenanceDay)} / 일`} />
          <Row k="누적 정비·수리비" v={formatWon(state.company.expenseBreakdown.maintenance)} />
        </div>
      </div>

      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
        <SectionTitle>설비 바로가기</SectionTitle>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            data-testid="production-goto-cutter"
            onClick={() => onSelectFacility("machine-cutter-1")}
            className="hud-btn rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left text-[11.5px] font-semibold hover:border-white/25"
          >
            <span className="block text-[10px] font-normal text-[var(--dim)]">1공정</span>
            CNC 절단기 #1
          </button>
          <button
            data-testid="production-goto-assembler"
            onClick={() => onSelectFacility("machine-assembler-1")}
            className="hud-btn rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left text-[11.5px] font-semibold hover:border-white/25"
          >
            <span className="block text-[10px] font-normal text-[var(--dim)]">2공정</span>
            자동 조립기 #1
          </button>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────── 직원 (Phase 6: 채용 · 교육 · 승진 · 배치 · 3D 작업자) ────────────────────────── */
function StaffContent({
  state,
  onSelectFacility,
  onStaffOp,
}: {
  state: FactoryEmpireState;
  onSelectFacility: (id: string) => void;
  onStaffOp?: (op: StaffOp) => void;
}) {
  const summary = getStaffSummary(state);
  const assignments = getMachineAssignments(state);
  const cash = state.company.cash;
  return (
    <div className="space-y-3" data-testid="staff-panel">
      {/* 요약 */}
      <div className="rounded-xl border border-[var(--good)]/25 bg-[var(--good)]/[0.06] p-3" data-testid="staff-summary">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-bold text-[var(--text)]">재직 직원 {summary.count}명</span>
          <span className="font-num text-[11.5px] font-bold text-[var(--amber-strong)]">일 급여 {formatWon(summary.dailyPayroll)}/일</span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">평균 숙련도</div>
            <div className="font-num text-[12px] font-bold text-[var(--cyan)]">{summary.avgSkill.toFixed(0)}</div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">평균 만족도</div>
            <div className="font-num text-[12px] font-bold text-[var(--good)]">{summary.avgSatisfaction.toFixed(0)}</div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">평균 피로도</div>
            <div className="font-num text-[12px] font-bold text-[var(--amber)]">{summary.avgFatigue.toFixed(0)}</div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1" data-testid="staff-dept-summary">
          {DEPARTMENTS.map((d) => (
            <span
              key={d.id}
              className="rounded-md border border-white/10 bg-black/25 px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--muted)]"
            >
              {d.label} {summary.byDepartment[d.id]}명
            </span>
          ))}
        </div>
        {summary.riskCount > 0 && (
          <div className="mt-2 rounded-lg border border-[var(--bad)]/45 bg-[var(--bad)]/10 px-2 py-1.5 text-[10px] font-semibold text-[var(--bad)]">
            퇴사 위험 {summary.riskCount}명 — 만족도·피로도를 확인하고 급여 협상·휴식을 시키세요.
          </div>
        )}
      </div>

      {/* 직원 목록 */}
      <section data-testid="employee-list">
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">누르면 상세 시트</span>}>직원 목록</SectionTitle>
        <div className="space-y-1.5">
          {state.employees.length === 0 && (
            <div className="rounded-lg border border-dashed border-white/10 px-2.5 py-3 text-center text-[11px] text-[var(--dim)]">
              재직 직원이 없습니다 — 지원자를 채용하세요.
            </div>
          )}
          {state.employees.map((e) => {
            const role = EMPLOYEE_ROLES.find((r) => r.id === e.role) ?? EMPLOYEE_ROLES[0];
            const hat = `#${role.hatHex.toString(16).padStart(6, "0")}`;
            const machine = e.assignedMachineId ? state.machines.find((m) => m.id === e.assignedMachineId) : null;
            const promo = getPromotionCheck(e);
            let stLabel = statusLabel(e.status);
            if (e.status === "idle" && e.shift === "day" && !e.onBreak) stLabel = "대기";
            return (
              <button
                key={e.id}
                data-testid={`employee-item-${e.id}`}
                onClick={() => onSelectFacility(e.id)}
                className="hud-btn w-full rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-left hover:border-white/20 hover:bg-white/[0.05]"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10"
                    style={{ background: `${hat}22`, color: hat }}
                  >
                    <Icon name="staff" size={14} />
                  </span>
                  <span className="text-[12.5px] font-bold text-[var(--text)]">{e.name}</span>
                  <span className="rounded border border-white/10 bg-white/5 px-1 py-0.5 text-[9px] font-bold text-[var(--muted)]">
                    {role.label} · {e.rank}
                  </span>
                  <ToneChip label={stLabel} tone={statusTone(e.status)} small />
                  {promo.ready && (
                    <span className="rounded border border-[var(--amber)]/40 bg-[var(--amber)]/10 px-1 py-0.5 text-[9px] font-bold text-[var(--amber)]">
                      승진가능
                    </span>
                  )}
                  <Icon name="chevronRight" size={14} className="ml-auto shrink-0 text-[var(--dim)]" />
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-[9.5px] text-[var(--muted)]">
                  <span>숙련 {Math.round(e.skill)}</span>
                  <span>만족 {Math.round(e.satisfaction)}</span>
                  <span>피로 {Math.round(e.fatigue)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--muted)]">
                  <span className="truncate">{machine ? `배치: ${machine.name}` : "배치: 미배정"}</span>
                  <span className="font-num shrink-0 font-semibold text-[var(--dim)]">
                    {departmentLabel(e.department)} · {e.payType === "daily" ? formatWon(e.salary) + "/일" : formatWon(e.salary) + "/월"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 채용 지원자 풀 */}
      <section data-testid="applicant-pool">
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">결정적 시드 · 채용 시 자동 충원</span>}>
          채용 지원자 ({state.applicants.length}명)
        </SectionTitle>
        <div className="space-y-1.5">
          {state.applicants.map((a) => {
            const affordable = cash >= a.signingBonus;
            const role = EMPLOYEE_ROLES.find((r) => r.id === a.role) ?? EMPLOYEE_ROLES[0];
            const hat = `#${role.hatHex.toString(16).padStart(6, "0")}`;
            const expDaily = a.payType === "daily" ? a.expectedSalary : Math.round(a.expectedSalary / 30);
            return (
              <div
                key={a.id}
                data-testid={`applicant-item-${a.id}`}
                className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10"
                    style={{ background: `${hat}22`, color: hat }}
                  >
                    <Icon name="staff" size={14} />
                  </span>
                  <span className="text-[12px] font-bold text-[var(--text)]">{a.name}</span>
                  <span className="text-[10px] text-[var(--muted)]">{a.age}세</span>
                  <span className="rounded border border-white/10 bg-white/5 px-1 py-0.5 text-[9px] font-bold text-[var(--muted)]">
                    {role.label} · {a.rank}
                  </span>
                  <span className="ml-auto text-[9.5px] text-[var(--dim)]">{a.personality}</span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1 text-[9.5px] text-[var(--muted)]">
                  <span>숙련도 {a.skill}</span>
                  <span>경력 {a.experience}개월</span>
                  <span>{departmentLabel(a.department)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-num min-w-0 text-[10px] font-semibold text-[var(--muted)]">
                    희망 <span className="text-[var(--text)]">{a.payType === "daily" ? formatWon(a.expectedSalary) + "/일" : formatWon(a.expectedSalary) + "/월"}</span>
                    <span className="text-[var(--dim)]"> (일 {formatWon(expDaily)}) · 계약금 {formatWon(a.signingBonus)}</span>
                  </span>
                  <button
                    data-testid={`hire-applicant-${a.id}`}
                    disabled={!affordable}
                    onClick={() => onStaffOp?.({ type: "hire", applicantId: a.id })}
                    className={`hud-btn flex h-11 min-h-[44px] shrink-0 items-center gap-1 rounded-xl border px-3 text-[11.5px] font-bold ${
                      affordable
                        ? "border-[var(--good)]/50 bg-[var(--good)]/12 text-[var(--good)] hover:bg-[var(--good)]/20"
                        : "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
                    }`}
                  >
                    <Icon name="staff" size={13} />
                    채용
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 배치 현황 */}
      <section data-testid="assignment-summary">
        <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">배정 직원이 속도·불량·마모 결정</span>}>기계 배치 현황</SectionTitle>
        <div className="space-y-1">
          {assignments.map(({ machine, employeeNames }) => (
            <div
              key={machine.id}
              data-testid={`assignment-${machine.id}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/[0.025] px-2.5 py-2 text-[11px]"
            >
              <span className="truncate font-semibold text-[var(--text)]">{machine.name}</span>
              <span className={`shrink-0 text-right text-[10px] font-semibold ${employeeNames.length ? "text-[var(--good)]" : "text-[var(--dim)]"}`}>
                {employeeNames.length ? employeeNames.join(", ") : "미배정 (자동 운전)"}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-2 rounded-lg border border-white/6 bg-black/20 px-3 py-2 text-[10.5px] leading-relaxed text-[var(--dim)]">
          직원을 누르면 상세 시트에서 <b className="text-[var(--cyan)]">교육·승진·급여 협상·부서/기계 배치·해고</b>를 실제로 실행할 수 있습니다.
          숙련도가 높은 직원을 배치하면 생산 속도가 빨라지고 불량·마모가 줄며, 피로가 쌓이면 효율이 떨어집니다.
          일일 급여는 매일 자정 <b className="text-[var(--amber-strong)]">인건비</b>로 정산됩니다.
        </div>
      </section>
    </div>
  );
}

/* ────────────────────────── 연구 (Phase 10: 연구개발 · 기술 트리 3트랙 9기술) ────────────────────────── */
function ResearchContent({
  state,
  onResearchOp,
}: {
  state: FactoryEmpireState;
  onResearchOp?: (op: ResearchOp) => void;
}) {
  const rs = state.research;
  const daily = getDailyResearchRp(state);
  const active = rs.activeResearch;
  const activeDef = active ? TECH_BY_ID[active.techId] : null;
  const activeProgress = active ? getResearchProgress(active) : 0;
  const doneCount = rs.unlockedTechs.length;
  return (
    <div className="space-y-3" data-testid="research-panel">
      {/* 연구 포인트 · 완료 기술 · 일일 적립 요약 */}
      <div className="rounded-xl border border-[var(--cyan)]/30 bg-[var(--cyan)]/[0.06] p-3" data-testid="research-summary">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-bold text-[var(--text)]">연구 포인트</span>
          <span data-testid="research-rp" className="font-num text-[15px] font-extrabold text-[var(--cyan)]">
            {formatNumber(rs.rp)} RP
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">완료 기술</div>
            <div data-testid="research-unlocked-count" className="font-num text-[12px] font-bold text-[var(--good)]">
              {doneCount}/{TECH_DEFS.length}
            </div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">자정 적립</div>
            <div data-testid="research-daily-rp" className="font-num text-[12px] font-bold text-[var(--cyan)]">
              +{daily.total} RP
            </div>
          </div>
          <div className="rounded-lg bg-black/25 px-1 py-1.5">
            <div className="text-[9px] text-[var(--dim)]">연구개발비</div>
            <div data-testid="research-expense" className="font-num text-[12px] font-bold text-[var(--text)]">
              {formatWon(state.company.expenseBreakdown.research)}
            </div>
          </div>
        </div>
        <div className="mt-1.5 text-[9.5px] leading-snug text-[var(--dim)]">
          자정마다 기본 {daily.base} + 품질·생산 숙련 +{daily.staffBonus} (평균 {daily.staffAvgSkill.toFixed(0)}) + 가동 설비 {daily.runningMachines}대 +{daily.machineBonus} ={" "}
          <b className="text-[var(--cyan)]">+{daily.total} RP</b>
        </div>
        {active && activeDef ? (
          <div data-testid="research-active-summary" className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--amber)]/40 bg-[var(--amber)]/[0.08] px-2.5 py-1.5 text-[10.5px]">
            <span className="min-w-0 truncate font-bold text-[var(--amber)]">연구 중 · {activeDef.name}</span>
            <span className="font-num shrink-0 font-bold text-[var(--amber-strong)]">
              {Math.round(activeProgress * 100)}% · 남은 {active.remainingHours.toFixed(1)}h
            </span>
          </div>
        ) : (
          <div data-testid="research-idle-summary" className="mt-2 text-[10px] leading-snug text-[var(--muted)]">
            진행 중인 연구가 없습니다 — 아래 3트랙에서 기술을 선택해 연구를 시작하세요. 한 번에 1개 기술만 연구할 수 있습니다.
          </div>
        )}
      </div>

      {/* 3트랙 기술 노드 */}
      {RESEARCH_TRACKS.map((track) => (
        <section key={track.id} data-testid={`research-track-${track.key}`} data-track={track.id}>
          <SectionTitle right={<span className="text-[10px] text-[var(--dim)]">{track.desc}</span>}>{track.id}</SectionTitle>
          <div className="space-y-1.5">
            {TECH_DEFS.filter((t) => t.track === track.id).map((tech) => {
              const done = rs.unlockedTechs.includes(tech.id);
              const researching = active?.techId === tech.id;
              const block = done ? null : getTechStartBlock(state, tech.id);
              const prereqMissing = tech.requires.filter((id) => !rs.unlockedTechs.includes(id));
              const locked = !done && prereqMissing.length > 0;
              return (
                <div
                  key={tech.id}
                  data-testid={`tech-card-${tech.id}`}
                  data-state={done ? "done" : researching ? "active" : locked ? "locked" : "available"}
                  className={`rounded-xl border p-2.5 ${
                    done
                      ? "border-[var(--good)]/35 bg-[var(--good)]/[0.06]"
                      : researching
                        ? "border-[var(--amber)]/55 bg-[var(--amber)]/[0.08]"
                        : locked
                          ? "border-white/8 bg-black/20 opacity-80"
                          : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${
                        done ? "bg-[var(--good)]/15 text-[var(--good)]" : researching ? "bg-[var(--amber)]/15 text-[var(--amber)]" : locked ? "bg-white/5 text-[var(--dim)]" : "bg-[var(--cyan)]/12 text-[var(--cyan)]"
                      }`}
                    >
                      <Icon name={done ? "check" : locked ? "lock" : "research"} size={13} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-[var(--text)]">{tech.name}</span>
                    <span className="shrink-0 rounded border border-white/10 px-1 py-0.5 text-[8.5px] font-bold text-[var(--dim)]">T{tech.tier}</span>
                    {done && (
                      <span data-testid={`tech-done-${tech.id}`} className="shrink-0 rounded-md border border-[var(--good)]/45 bg-[var(--good)]/12 px-1.5 py-0.5 text-[9px] font-bold text-[var(--good)]">
                        완료
                      </span>
                    )}
                    {researching && (
                      <span data-testid={`tech-active-${tech.id}`} className="shrink-0 rounded-md border border-[var(--amber)]/45 bg-[var(--amber)]/12 px-1.5 py-0.5 text-[9px] font-bold text-[var(--amber)]">
                        연구 중
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[10px] leading-snug text-[var(--muted)]">{tech.effectLabel}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] text-[var(--dim)]">
                    <span className="font-num">연구비 {formatWon(tech.costCash)}</span>
                    <span className="font-num text-[var(--cyan)]">{tech.costRp} RP</span>
                    <span>게임 {tech.durationHours}시간</span>
                  </div>
                  {tech.requires.length > 0 && (
                    <div className="mt-0.5 text-[9.5px] leading-snug text-[var(--dim)]" data-testid={`tech-requires-${tech.id}`}>
                      선행: {tech.requires.map((id) => `${TECH_BY_ID[id]?.name ?? id}${rs.unlockedTechs.includes(id) ? " ✓" : ""}`).join(", ")}
                    </div>
                  )}

                  {!done && !researching && (
                    <>
                      <button
                        data-testid={`tech-start-${tech.id}`}
                        disabled={!!block}
                        onClick={() => onResearchOp?.({ type: "start", techId: tech.id })}
                        className={`hud-btn mt-2 flex h-11 min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border text-[11.5px] font-bold ${
                          block
                            ? "border-white/8 bg-black/25 text-[var(--dim)] opacity-60"
                            : "border-[var(--cyan)]/50 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/18"
                        }`}
                      >
                        <Icon name="research" size={13} />
                        연구 시작
                      </button>
                      {block && (
                        <div data-testid={`tech-block-${tech.id}`} className="mt-1 text-[9.5px] leading-snug text-[var(--amber)]">
                          {block}
                        </div>
                      )}
                    </>
                  )}

                  {researching && active && (
                    <div className="mt-2" data-testid={`tech-progress-${tech.id}`}>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[var(--amber)]/70 to-[var(--amber)] transition-[width] duration-200"
                          style={{ width: `${Math.min(100, Math.max(2, activeProgress * 100))}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span data-testid={`tech-progress-label-${tech.id}`} className="font-num text-[10px] font-bold text-[var(--amber-strong)]">
                          {Math.round(activeProgress * 100)}% · 남은 {active.remainingHours.toFixed(1)}h / {active.totalHours}h
                        </span>
                      </div>
                      <button
                        data-testid={`tech-cancel-${tech.id}`}
                        onClick={() => onResearchOp?.({ type: "cancel" })}
                        className="hud-btn mt-1.5 flex h-11 min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--bad)]/45 bg-[var(--bad)]/10 text-[11.5px] font-bold text-[var(--bad)] hover:bg-[var(--bad)]/18"
                      >
                        <Icon name="close" size={13} />
                        취소 (50% 환급 {formatWon(Math.floor(tech.costCash * RESEARCH.cancelRefundRate))})
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <div className="rounded-lg border border-white/6 bg-black/20 px-3 py-2 text-[10.5px] leading-relaxed text-[var(--dim)]">
        연구 시작 시 연구비(자금)와 RP가 차감되고 게임 시간이 지나면 완료됩니다. 완료 기술은 생산 속도·마모·고장·불량률·출하 단가·품질 기준·관리비·계약 금액·위약금·전력비·신용도에 즉시 반영됩니다. 진행 중 취소 시 연구비 50% 환급(RP 미환급).
      </div>
    </div>
  );
}

function Row({ k, v, tone }: { k: string; v: string; tone?: Tone }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-[var(--muted)]">{k}</span>
      <span className={`text-right font-semibold ${tone ? TONE_TEXT[tone] : "text-[var(--text)]"}`}>{v}</span>
    </div>
  );
}
