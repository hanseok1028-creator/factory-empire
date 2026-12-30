"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SceneManager, type GhostInfo } from "@/game/SceneManager";
import { SoundManager } from "@/game/sound";
import { buyRawMaterial, repairMachine, setAutoOrder, toggleMachine, toggleShutter, upgradeMachine } from "@/lib/sim/actions";
import { applyFinanceOp, isBankruptcyRisk, switchProduct } from "@/lib/sim/economy";
import { applyContractsOp, getDueSoonContracts } from "@/lib/sim/clients";
import { approveProposal, dismissProposal, getPendingProposalCount } from "@/lib/sim/aiBriefing";
import { applyResearchOp, TECH_BY_ID } from "@/lib/sim/research";
import { applyLogisticsOp } from "@/lib/sim/logistics";
import { applyAccountingOp } from "@/lib/sim/accounting";
import { applyMarketOp, getActiveCrisisEvent } from "@/lib/sim/marketActions";
import { applyGroupOp, getGroupTierName } from "@/lib/sim/group";
import { demolishStructure, placeStructure, purchaseExpansion } from "@/lib/sim/construction";
import { GAME_MINUTES_PER_REAL_SECOND, PLACEABLES } from "@/lib/sim/constants";
import { applyStaffOp, getEmployeeDetail } from "@/lib/sim/employees";
import { advance } from "@/lib/sim/engine";
import { formatWon } from "@/lib/sim/format";
import { createInitialState } from "@/lib/sim/initialState";
import { getBrokenMachines, getFacilityDetail, getMachineStatus } from "@/lib/sim/selectors";
import type {
  AccountingOp,
  CameraMode,
  ContractsOp,
  ExpansionSide,
  FacilityDetail,
  FactoryEmpireState,
  FinanceOp,
  GameSpeed,
  GroupOp,
  LogisticsOp,
  MarketOp,
  PlaceableKind,
  ProductId,
  ResearchOp,
  SettingsState,
  StaffOp,
} from "@/lib/sim/types";
import { LocalStorageAdapter, SaveManager, type SlotMeta } from "@/lib/save/index";
import BottomBar, { type BottomMenuId } from "./ui/BottomBar";
import BuildBar from "./ui/BuildBar";
import CameraSwitcher from "./ui/CameraSwitcher";
import DetailPanel, { type DetailOp } from "./ui/DetailPanel";
import EmployeeDetail from "./ui/EmployeeDetail";
import { Icon } from "./ui/Icons";
import Joystick from "./ui/Joystick";
import CategoryPanel, { LeftRail, MobileMenuButton, type LeftMenuId } from "./ui/LeftMenu";
import ModalHost, { type ContactsTab, type FinanceTab, type LogisticsTab } from "./ui/Modals";
import type { AiTab } from "./ui/AiBriefingPanel";
import TopBar, { type LayoutMode } from "./ui/TopBar";

type ToastTone = "info" | "good" | "warn" | "bad";

interface ToastState {
  key: number;
  msg: string;
  tone: ToastTone;
}

const TOAST_STYLE: Record<ToastTone, string> = {
  info: "border-white/15 text-[var(--text)]",
  good: "border-[var(--good)]/45 text-[var(--good)]",
  warn: "border-[var(--amber)]/45 text-[var(--amber)]",
  bad: "border-[var(--bad)]/50 text-[var(--bad)]",
};

/**
 * 반응형 레이아웃 모드
 * - landscape: 모바일 가로(844×390 등, 높이 < 520) — 최우선 최적화
 * - portrait: 모바일 세로(390×844 등)
 * - desktop: PC(1280×800 등)
 */
function computeLayout(w: number, h: number): LayoutMode {
  if (w >= 768 && h >= 520) return "desktop";
  return w > h ? "landscape" : "portrait";
}

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<FactoryEmpireState | null>(null);
  const sceneRef = useRef<SceneManager | null>(null);
  const saveRef = useRef<SaveManager | null>(null);
  const soundRef = useRef<SoundManager | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const selectedEmpIdRef = useRef<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const isMobileRef = useRef(false);
  const hydratedRef = useRef(false);
  const readyRef = useRef(false);
  const modalRef = useRef<BottomMenuId | null>(null);
  const aiTabRef = useRef<AiTab>("proposals");
  const menuRef = useRef<LeftMenuId | null>(null);
  const lastSaveAtRef = useRef(0);
  const saveWarnAtRef = useRef(0);
  const buildKindRef = useRef<PlaceableKind | null>(null);
  /** Phase 10: 직전에 확인한 완료 기술 수 — 증가 시 연구 완료 토스트 */
  const unlockedCountRef = useRef(0);
  /** Phase 14: 직전에 확인한 기업 등급 — 상승 시 승급 축하 토스트 */
  const tierRef = useRef(1);

  const [hydrated, setHydrated] = useState(false);
  const [snap, setSnap] = useState<FactoryEmpireState | null>(null);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<LeftMenuId | null>(null);
  const [activeModal, setActiveModal] = useState<BottomMenuId | null>(null);
  const [financeTab, setFinanceTab] = useState<FinanceTab>("summary");
  const [contactsTab, setContactsTab] = useState<ContactsTab>("offers");
  const [aiTab, setAiTab] = useState<AiTab>("proposals");
  const [logisticsTab, setLogisticsTab] = useState<LogisticsTab>("warehouse");
  const [toast, setToast] = useState<ToastState | null>(null);
  const [layout, setLayout] = useState<LayoutMode>("desktop");
  const [runToggle, setRunToggle] = useState(false);
  const [slots, setSlots] = useState<SlotMeta[]>([]);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [buildMode, setBuildMode] = useState<{ kind: PlaceableKind; rot: number } | null>(null);
  const [ghost, setGhost] = useState<GhostInfo | null>(null);
  /** Phase 14: 엔딩(글로벌 제조 제국) 축하 배너 닫기 */
  const [endingDismissed, setEndingDismissed] = useState(false);

  const isMobile = layout !== "desktop";

  const getSound = useCallback((): SoundManager => {
    if (!soundRef.current) soundRef.current = new SoundManager();
    return soundRef.current;
  }, []);

  const showToast = useCallback((msg: string, tone: ToastTone = "info") => {
    setToast({ key: Date.now() + Math.random(), msg, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  /* ─────────────── 자동 저장 (스로틀 + 화면 이탈 즉시 저장 + 실패 안전처리) ─────────────── */
  const doSave = useCallback((force = false) => {
    const st = stateRef.current;
    const mgr = saveRef.current;
    if (!st || !mgr || !st.settings.autosave) return null;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!force && now - lastSaveAtRef.current < 800) return null;
    lastSaveAtRef.current = now;
    const file = mgr.saveAutosave(st);
    if (!file) {
      const t = Date.now();
      if (t - saveWarnAtRef.current > 20000) {
        saveWarnAtRef.current = t;
        showToast("자동 저장 실패 — 브라우저 저장 공간을 확인하세요", "warn");
      }
    }
    return file;
  }, [showToast]);

  const replaceState = useCallback(
    (st: FactoryEmpireState) => {
      stateRef.current = st;
      setSnap(st);
      selectedIdRef.current = null;
      setSelectedId(null);
      selectedEmpIdRef.current = null;
      setSelectedEmpId(null);
      buildKindRef.current = null;
      setBuildMode(null);
      setGhost(null);
      unlockedCountRef.current = st.research.unlockedTechs.length;
      tierRef.current = st.group.tier;
      setEndingDismissed(false);
      sceneRef.current?.onStateReplaced();
      try {
        setSlots(saveRef.current?.listSlots() ?? []);
        lastSaveAtRef.current = 0;
        if (st.settings.autosave) saveRef.current?.saveAutosave(st);
      } catch {
        // ignore
      }
    },
    [],
  );

  /* ─────────────── 1. 초기 상태 복원 (자동 저장 → 없으면 새 게임) ─────────────── */
  useEffect(() => {
    let mgr: SaveManager | null = null;
    try {
      mgr = new SaveManager(new LocalStorageAdapter(window.localStorage));
      saveRef.current = mgr;
      const loaded = mgr.loadAutosave();
      const initial = loaded ?? createInitialState();
      stateRef.current = initial;
      unlockedCountRef.current = initial.research.unlockedTechs.length;
      tierRef.current = initial.group.tier;
      setSnap(initial);
      setSlots(mgr.listSlots());
    } catch {
      const initial = createInitialState();
      stateRef.current = initial;
      unlockedCountRef.current = 0;
      setSnap(initial);
    }
    hydratedRef.current = true;
    setHydrated(true);
  }, []);

  /* ─────────────── 2. 반응형 레이아웃 감지 (가로 우선 · 세로 · PC) ─────────────── */
  useEffect(() => {
    const apply = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const m = computeLayout(w, h);
      isMobileRef.current = m !== "desktop";
      setLayout(m);
    };
    apply();
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    return () => {
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
    };
  }, []);

  useEffect(() => {
    hydratedRef.current = hydrated;
  }, [hydrated]);
  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);
  useEffect(() => {
    modalRef.current = activeModal;
  }, [activeModal]);
  useEffect(() => {
    aiTabRef.current = aiTab;
  }, [aiTab]);
  useEffect(() => {
    menuRef.current = activeMenu;
  }, [activeMenu]);

  /* ─────────────── 3. 시뮬레이션 루프 (틱 엔진 진행 + UI 스냅샷) ─────────────── */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let uiAcc = 0;
    let soundAcc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      // 백그라운드 탭에서는 시뮬레이션도 멈춰 배터리를 아낀다 (복귀 시 이어서 진행)
      if (document.hidden) return;
      const st = stateRef.current;
      if (!st) return;
      const speed = st.clock.speed;
      if (speed > 0) {
        stateRef.current = advance(st, dt * speed * GAME_MINUTES_PER_REAL_SECOND);
      }
      uiAcc += dt;
      soundAcc += dt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        const cur = stateRef.current;
        if (cur) {
          // Phase 10: 연구 완료 감지 → 토스트 + 효과음 (틱 엔진이 완료를 반영한 순간 1회)
          const doneCount = cur.research.unlockedTechs.length;
          if (doneCount > unlockedCountRef.current) {
            const techId = cur.research.unlockedTechs[doneCount - 1];
            const tech = TECH_BY_ID[techId];
            if (tech) showToast(`연구 완료 — ${tech.name} · ${tech.effectLabel}`, "good");
            getSound().playSuccess();
          }
          unlockedCountRef.current = doneCount;
          // Phase 14: 기업 등급 승급 감지 → 축하 토스트 + 효과음 (틱 엔진이 승급을 반영한 순간 1회)
          if (cur.group.tier > tierRef.current) {
            const name = getGroupTierName(cur.group.tier);
            showToast(
              cur.group.endingAchieved
                ? `🏆 기업 승급 — ${name} · 글로벌 제조 제국 엔딩 달성!`
                : `🏆 기업 승급 — ${cur.group.tier}단계 ${name}`,
              "good",
            );
            getSound().playSuccess();
          }
          tierRef.current = cur.group.tier;
          setSnap(cur);
        }
      }
      if (soundAcc >= 0.5) {
        soundAcc = 0;
        const s = stateRef.current;
        const sound = soundRef.current;
        if (s && sound && sound.started) {
          const running = s.machines.reduce((n, m) => n + (getMachineStatus(s, m).status === "running" ? 1 : 0), 0);
          sound.setRunningMachines(running);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [showToast, getSound]);

  /* ─────────────── 4. 3D 씬 초기화 ─────────────── */
  useEffect(() => {
    if (!hydrated) return;
    const el = containerRef.current;
    if (!el || !stateRef.current) return;
    let cancelled = false;
    const sound = getSound();
    if (!stateRef.current.settings.sound) sound.setEnabled(false);

    const sm = new SceneManager(el, {
      getState: () => stateRef.current!,
      onSelect: (id) => {
        // Phase 6: 직원(3D 작업자, 'emp-N') 선택 → 직원 상세 시트 / 그 외 → 시설 상세
        if (id && id.startsWith("emp-")) {
          selectedEmpIdRef.current = id;
          setSelectedEmpId(id);
          selectedIdRef.current = null;
          setSelectedId(null);
          if (isMobileRef.current) setActiveMenu(null);
        } else {
          selectedEmpIdRef.current = null;
          setSelectedEmpId(null);
          selectedIdRef.current = id;
          setSelectedId(id);
        }
        if (id) getSound().playSelect();
      },
      onUserGesture: () => {
        getSound().ensureStarted();
      },
      onGhostChange: (g) => {
        setGhost(g);
      },
    });
    sceneRef.current = sm;
    sm.init()
      .then(() => {
        if (cancelled) return;
        const st = stateRef.current!;
        sm.applySettings(st.settings);
        sm.setCameraMode(st.settings.cameraMode);
        setReady(true);
        setSnap(stateRef.current);
      })
      .catch((err) => {
        console.error("3D scene init failed", err);
        setSceneError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
      sm.dispose();
      if (sceneRef.current === sm) sceneRef.current = null;
    };
  }, [hydrated, getSound]);

  /* ─────────────── 5. React 상태 → 씬 동기화 ─────────────── */
  const cameraMode = snap?.settings.cameraMode;
  useEffect(() => {
    if (!ready || !cameraMode) return;
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode, ready]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setSelected(selectedEmpId ?? selectedId);
  }, [selectedId, selectedEmpId, ready]);

  useEffect(() => {
    sceneRef.current?.setRunToggle(runToggle);
  }, [runToggle]);

  /* ─────────────── 6. 자동 저장 (8초 주기 + 화면 이탈·백그라운드 즉시 저장 + 복귀 복원) ─────────────── */
  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => doSave(false), 8000);
    const onVis = () => {
      if (document.visibilityState === "hidden" || document.hidden) {
        doSave(true); // 백그라운드 진입 즉시 저장
      } else {
        // 탭 복귀: 상태 스냅샷을 최신으로 맞추고 씬 확장/배치 동기화
        if (stateRef.current) {
          setSnap(stateRef.current);
          sceneRef.current?.onStateReplaced();
        }
      }
    };
    const onPageHide = () => doSave(true);
    const onBeforeUnload = () => doSave(true);
    const onPageShow = () => {
      if (stateRef.current) setSnap(stateRef.current);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [hydrated, doSave]);

  /* ─────────────── 7. 첫 사용자 제스처에 오디오 시작 ─────────────── */
  useEffect(() => {
    if (!hydrated) return;
    const onGesture = () => {
      getSound().ensureStarted();
    };
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [hydrated, getSound]);

  /* ─────────────── 8. 자동화·검증용 디버그 핸들 ─────────────── */
  useEffect(() => {
    const w = window as unknown as { __FACTORY_EMPIRE__?: Record<string, unknown> };
    w.__FACTORY_EMPIRE__ = {
      version: "1.0.0",
      getState: () => stateRef.current,
      getScene: () => sceneRef.current?.getDebug() ?? null,
      getSound: () => soundRef.current?.getDebug() ?? null,
      projectFacility: (id: string) => sceneRef.current?.projectFacility(id) ?? null,
      projectPoint: (x: number, y: number, z: number) => sceneRef.current?.projectPoint(x, y, z) ?? null,
      debugSetManage: (yaw: number, pitch: number, dist: number, tx: number, tz: number) =>
        sceneRef.current?.debugSetManage(yaw, pitch, dist, tx, tz),
      debugPauseRender: (paused: boolean) => sceneRef.current?.debugPauseRender(paused),
      debugSetGhost: (x: number, z: number) => sceneRef.current?.debugSetGhost(x, z),
      flushSave: () => {
        const f = doSave(true);
        return { saved: !!f, status: saveRef.current?.getStatus() ?? null };
      },
      getSave: () => saveRef.current?.getStatus() ?? null,
      getUi: () => ({
        hydrated: hydratedRef.current,
        ready: readyRef.current,
        selectedId: selectedIdRef.current,
        selectedEmployeeId: selectedEmpIdRef.current,
        isMobile: isMobileRef.current,
        layout,
        modal: modalRef.current,
        aiTab: aiTabRef.current,
        logisticsTab,
        menu: menuRef.current,
        runToggle,
        hintDismissed,
        buildMode: buildKindRef.current ? { kind: buildKindRef.current } : null,
      }),
    };
    return () => {
      delete w.__FACTORY_EMPIRE__;
    };
  }, [runToggle, layout, hintDismissed, doSave, logisticsTab]);

  /* ─────────────── 9. 핸들러 ─────────────── */
  const commit = useCallback((updater: (s: FactoryEmpireState) => FactoryEmpireState): FactoryEmpireState | null => {
    const cur = stateRef.current;
    if (!cur) return null;
    const next = updater(cur);
    stateRef.current = next;
    setSnap(next);
    return next;
  }, []);

  const handleSpeed = useCallback(
    (speed: GameSpeed) => {
      commit((s) => ({ ...s, clock: { ...s.clock, speed } }));
      getSound().playClick();
    },
    [commit, getSound],
  );

  const handleCameraChange = useCallback(
    (mode: CameraMode) => {
      const cur = stateRef.current;
      if (!cur || cur.settings.cameraMode === mode) return;
      sceneRef.current?.setCameraMode(mode);
      commit((s) => ({ ...s, settings: { ...s.settings, cameraMode: mode } }));
      getSound().playClick();
    },
    [commit, getSound],
  );

  const handleSelectFacility = useCallback(
    (id: string | null) => {
      if (id && id.startsWith("emp-")) {
        // Phase 6: 직원 선택 → 직원 상세 시트
        selectedEmpIdRef.current = id;
        setSelectedEmpId(id);
        selectedIdRef.current = null;
        setSelectedId(null);
        getSound().playSelect();
        if (isMobileRef.current) setActiveMenu(null);
        return;
      }
      selectedEmpIdRef.current = null;
      setSelectedEmpId(null);
      selectedIdRef.current = id;
      setSelectedId(id);
      if (id) {
        getSound().playSelect();
        if (isMobileRef.current) setActiveMenu(null);
      }
    },
    [getSound],
  );

  const handleSelectFromPanel = useCallback(
    (id: string) => {
      handleSelectFacility(id);
    },
    [handleSelectFacility],
  );

  const handleFacilityAction = useCallback(
    (detail: FacilityDetail) => {
      const act = detail.action;
      if (detail.demolish && act === undefined) {
        // 철거 (50% 환급)
        const targetId = detail.demolish.targetId;
        const cur = stateRef.current;
        if (!cur) return;
        const res = demolishStructure(cur, targetId);
        if (!res.ok) {
          showToast(res.reason ?? "철거에 실패했습니다", "bad");
          getSound().playError();
          return;
        }
        commit(() => res.state);
        if (selectedIdRef.current === targetId) {
          selectedIdRef.current = null;
          setSelectedId(null);
        }
        sceneRef.current?.onStateReplaced();
        showToast(`${res.name ?? "시설"} 철거 완료 — 50% 환급 ${formatWon(Math.abs(res.cost ?? 0))}`, "info");
        getSound().playSuccess();
        return;
      }
      if (!act) return;
      if (act.disabled) {
        if (act.reason) showToast(act.reason, "warn");
        getSound().playError();
        return;
      }
      if (act.id === "toggle-shutter") {
        const next = commit(toggleShutter);
        if (next) {
          showToast(next.facilities.shutterOpen ? "셔터를 열었습니다 — 상하차 도크 통행 개방" : "셔터를 닫았습니다 — 통행 차단", "good");
          getSound().playSelect();
        }
      } else if (act.id === "toggle-machine" && act.targetId) {
        const next = commit((s) => toggleMachine(s, act.targetId!));
        if (next) {
          const m = next.machines.find((x) => x.id === act.targetId);
          showToast(m?.enabled ? `${m.name} 가동을 재개했습니다` : `${m?.name ?? "기계"} 가동을 중지했습니다`, m?.enabled ? "good" : "warn");
          getSound().playClick();
        }
      }
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 5: 설비 정비·업그레이드·원자재 발주 핸들러 ─────────────── */
  const handleDetailOp = useCallback(
    (op: DetailOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      if (op.type === "repair" && op.targetId) {
        const res = repairMachine(cur, op.targetId);
        if (!res.ok) {
          showToast(res.reason ?? "수리에 실패했습니다", "warn");
          getSound().playError();
          return;
        }
        commit(() => res.state!);
        showToast(res.message ?? "수리 완료", "good");
        getSound().playSuccess();
      } else if (op.type === "upgrade" && op.targetId) {
        const res = upgradeMachine(cur, op.targetId);
        if (!res.ok) {
          showToast(res.reason ?? "업그레이드에 실패했습니다", "warn");
          getSound().playError();
          return;
        }
        commit(() => res.state!);
        showToast(res.message ?? "업그레이드 완료", "good");
        getSound().playSuccess();
      } else if (op.type === "buy-raw" && op.qty) {
        const res = buyRawMaterial(cur, op.qty);
        if (!res.ok) {
          showToast(res.reason ?? "발주에 실패했습니다", "warn");
          getSound().playError();
          return;
        }
        commit(() => res.state!);
        showToast(res.message ?? "원자재 발주 완료", "good");
        getSound().playSuccess();
      } else if (op.type === "toggle-auto-order") {
        const nextOn = !cur.inventory.autoOrder;
        commit((s) => setAutoOrder(s, nextOn));
        showToast(nextOn ? "원자재 자동 발주를 켰습니다" : "원자재 자동 발주를 껐습니다 — 수동 발주만 사용", nextOn ? "good" : "warn");
        getSound().playClick();
      }
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 7: 재무(대출·상환) · 생산품 전환 핸들러 ─────────────── */
  const handleFinanceOp = useCallback(
    (op: FinanceOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyFinanceOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "재무 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "완료", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 8: 거래처 계약(수락 · 납품 · 취소) 핸들러 ─────────────── */
  const handleContractsOp = useCallback(
    (op: ContractsOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyContractsOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "계약 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "완료", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 9: AI 제안 승인·보류 핸들러 ─────────────── */
  const handleAiApprove = useCallback(
    (proposalId: string) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = approveProposal(cur, proposalId);
      if (!res.ok) {
        showToast(res.reason ?? "제안을 실행할 수 없습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "제안 승인 실행 완료", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  const handleAiDismiss = useCallback(
    (proposalId: string) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = dismissProposal(cur, proposalId);
      if (!res.ok) {
        showToast(res.reason ?? "제안을 보류할 수 없습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "제안을 보류했습니다", "info");
      getSound().playClick();
    },
    [commit, getSound, showToast],
  );

  const handleSwitchProduct = useCallback(
    (productId: ProductId) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = switchProduct(cur, productId);
      if (!res.ok) {
        showToast(res.reason ?? "생산품을 전환할 수 없습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "생산품을 전환했습니다", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 10: 연구 시작·취소 핸들러 ─────────────── */
  const handleResearchOp = useCallback(
    (op: ResearchOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyResearchOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "연구 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? (op.type === "start" ? "연구를 시작했습니다" : "연구를 취소했습니다"), "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 11: 물류(창고 확장 · 트럭 구매 · 안전재고 · 급행 운송) 핸들러 ─────────────── */
  const handleLogisticsOp = useCallback(
    (op: LogisticsOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyLogisticsOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "물류 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      if (res.message) showToast(res.message, op.type === "set-safety-stock" ? "info" : "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 12: 재무·투자(투자 상품 가입 · 해지) 핸들러 ─────────────── */
  const handleAccountingOp = useCallback(
    (op: AccountingOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyAccountingOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "재무 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "완료", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 13: 돌발 시장 이벤트 위기 대응 조치 핸들러 ─────────────── */
  const handleMarketOp = useCallback(
    (op: MarketOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyMarketOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "시장 대응 조치에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast(res.message ?? "대응 조치를 실행했습니다", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 14: 기업 그룹(공장 설립 · 자동화 업그레이드 · 가동 토글) 핸들러 ─────────────── */
  const handleGroupOp = useCallback(
    (op: GroupOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyGroupOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "공장 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      tierRef.current = res.state.group.tier;
      commit(() => res.state);
      showToast(res.message ?? "완료", res.promotion ? "good" : op.type === "toggle" ? "info" : "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 6: 직원(인사) 조작 핸들러 ─────────────── */
  const handleStaffOp = useCallback(
    (op: StaffOp) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = applyStaffOp(cur, op);
      if (!res.ok) {
        showToast(res.reason ?? "인사 조작에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      if (op.type === "fire" && selectedEmpIdRef.current === op.employeeId) {
        selectedEmpIdRef.current = null;
        setSelectedEmpId(null);
      }
      showToast(res.message ?? "완료", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  /* ─────────────── Phase 4: 건설·배치·부지 확장 핸들러 ─────────────── */
  const handleStartBuild = useCallback(
    (kind: PlaceableKind) => {
      const cur = stateRef.current;
      if (!cur) return;
      const def = PLACEABLES[kind];
      if (cur.company.cash < def.price) {
        showToast(`자금이 부족합니다 (필요 ${formatWon(def.price)})`, "warn");
        getSound().playError();
        return;
      }
      // 배치 모드에서는 조감(관리) 카메라로 전환해 바닥 전체를 보며 터치 배치하도록 한다
      if (cur.settings.cameraMode !== "manage") {
        sceneRef.current?.setCameraMode("manage");
        commit((s) => ({ ...s, settings: { ...s.settings, cameraMode: "manage" } }));
      }
      buildKindRef.current = kind;
      setBuildMode({ kind, rot: 0 });
      setActiveMenu(null);
      selectedIdRef.current = null;
      setSelectedId(null);
      sceneRef.current?.setBuildMode(kind, 0);
      showToast(`${def.name} 배치 모드 — 바닥을 터치/드래그해 위치를 정하세요`, "info");
      getSound().playClick();
    },
    [commit, getSound, showToast],
  );

  const handleRotateBuild = useCallback(() => {
    if (!buildMode) return;
    const nextRot = (buildMode.rot + 1) % 4;
    setBuildMode({ ...buildMode, rot: nextRot });
    sceneRef.current?.setBuildRotation(nextRot);
    getSound().playClick();
  }, [buildMode, getSound]);

  const handleCancelBuild = useCallback(() => {
    buildKindRef.current = null;
    setBuildMode(null);
    setGhost(null);
    sceneRef.current?.setBuildMode(null);
    getSound().playClick();
  }, [getSound]);

  const handleConfirmBuild = useCallback(() => {
    const cur = stateRef.current;
    const bm = buildMode;
    if (!cur || !bm) return;
    const g = sceneRef.current?.getGhostInfo() ?? ghost;
    if (!g || !g.active) {
      showToast("배치 위치를 먼저 지정하세요", "warn");
      return;
    }
    const res = placeStructure(cur, bm.kind, g.x, g.z, g.rot);
    if (!res.ok) {
      showToast(res.reason ?? "설치할 수 없는 위치입니다", "bad");
      getSound().playError();
      return;
    }
    commit(() => res.state);
    buildKindRef.current = null;
    setBuildMode(null);
    setGhost(null);
    sceneRef.current?.setBuildMode(null);
    // 설치한 시설을 바로 선택해 상세 패널 표시
    if (res.builtId) {
      selectedIdRef.current = res.builtId;
      setSelectedId(res.builtId);
      sceneRef.current?.setSelected(res.builtId);
    }
    showToast(`${res.name ?? "시설"} 설치 완료 — ${formatWon(res.cost ?? 0)}`, "good");
    getSound().playSuccess();
  }, [buildMode, commit, getSound, ghost, showToast]);

  const handlePurchaseExpansion = useCallback(
    (side: ExpansionSide) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = purchaseExpansion(cur, side);
      if (!res.ok) {
        showToast(res.reason ?? "부지 확장에 실패했습니다", "warn");
        getSound().playError();
        return;
      }
      commit(() => res.state);
      showToast("부지 확장 완료 — 공장 외벽·바닥·지붕·조명이 실시간으로 확장되었습니다", "good");
      getSound().playSuccess();
    },
    [commit, getSound, showToast],
  );

  const handleSettingChange = useCallback(
    (partial: Partial<SettingsState>) => {
      const next = commit((s) => ({ ...s, settings: { ...s.settings, ...partial } }));
      if (!next) return;
      if ("graphics" in partial || "shadows" in partial || "fov" in partial || "lookSensitivity" in partial) {
        sceneRef.current?.applySettings(next.settings);
      }
      if ("sound" in partial) {
        const sound = getSound();
        sound.setEnabled(next.settings.sound);
        if (next.settings.sound) {
          sound.ensureStarted();
          sound.playClick();
        }
      } else {
        getSound().playClick();
      }
      if ("autosave" in partial) {
        showToast(next.settings.autosave ? "자동 저장을 켰습니다 (8초 주기 + 화면 이탈 시)" : "자동 저장을 껐습니다", "info");
      }
      if ("graphics" in partial) {
        showToast(`그래픽 프리셋: ${partial.graphics === "saver" ? "절전 (30fps · 그림자 끔)" : partial.graphics === "quality" ? "고품질 (60fps · 그림자 2048)" : "균형 (60fps · 그림자 1024)"}`, "info");
      }
    },
    [commit, getSound, showToast],
  );

  const handleSaveSlot = useCallback(
    (slot: number) => {
      const st = stateRef.current;
      if (!st || !saveRef.current) return;
      try {
        saveRef.current.saveToSlot(slot, st);
        setSlots(saveRef.current.listSlots());
        showToast(`슬롯 ${slot}에 저장했습니다`, "good");
        getSound().playSuccess();
      } catch (e) {
        showToast(e instanceof Error ? e.message : "저장에 실패했습니다", "bad");
        getSound().playError();
      }
    },
    [getSound, showToast],
  );

  const handleLoadSlot = useCallback(
    (slot: number) => {
      try {
        const st = saveRef.current?.loadFromSlot(slot) ?? null;
        if (!st) {
          showToast("빈 슬롯입니다", "warn");
          return;
        }
        replaceState(st);
        showToast(`슬롯 ${slot}을(를) 불러왔습니다`, "good");
        getSound().playSuccess();
      } catch (e) {
        showToast(e instanceof Error ? e.message : "불러오기에 실패했습니다", "bad");
        getSound().playError();
      }
    },
    [getSound, replaceState, showToast],
  );

  const handleDeleteSlot = useCallback(
    (slot: number) => {
      try {
        saveRef.current?.deleteSlot(slot);
        setSlots(saveRef.current?.listSlots() ?? []);
        showToast(`슬롯 ${slot}을(를) 삭제했습니다`, "info");
        getSound().playClick();
      } catch {
        showToast("삭제에 실패했습니다", "bad");
      }
    },
    [getSound, showToast],
  );

  const handleExport = useCallback(() => {
    const st = stateRef.current;
    if (!st || !saveRef.current) return;
    try {
      const json = saveRef.current.exportJSON(st);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `factory-empire-save-day${st.clock.day}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("저장 파일(.json)을 내보냈습니다", "good");
      getSound().playSuccess();
    } catch {
      showToast("내보내기에 실패했습니다", "bad");
    }
  }, [getSound, showToast]);

  const handleImportFile = useCallback(
    (file: File) => {
      file
        .text()
        .then((text) => {
          try {
            const st = saveRef.current!.importJSON(text);
            replaceState(st);
            setActiveModal(null);
            showToast("JSON 저장 파일을 불러왔습니다", "good");
            getSound().playSuccess();
          } catch (e) {
            showToast(e instanceof Error ? e.message : "불러오기에 실패했습니다", "bad");
            getSound().playError();
          }
        })
        .catch(() => showToast("파일을 읽을 수 없습니다", "bad"));
    },
    [getSound, replaceState, showToast],
  );

  const handleResetGame = useCallback(() => {
    const st = createInitialState();
    stateRef.current = st;
    setSnap(st);
    selectedIdRef.current = null;
    setSelectedId(null);
    selectedEmpIdRef.current = null;
    setSelectedEmpId(null);
    buildKindRef.current = null;
    setBuildMode(null);
    setGhost(null);
    unlockedCountRef.current = 0;
    tierRef.current = 1;
    setEndingDismissed(false);
    sceneRef.current?.onStateReplaced();
    try {
      saveRef.current?.clearAutosave();
      lastSaveAtRef.current = 0;
      saveRef.current?.saveAutosave(st);
      setSlots(saveRef.current?.listSlots() ?? []);
    } catch {
      // ignore
    }
    showToast("새 게임을 시작했습니다 — 한빛정밀 제1공장 1일차 08:00", "info");
    getSound().playClick();
  }, [getSound, showToast]);

  const handleJoystick = useCallback((x: number, y: number) => {
    sceneRef.current?.setJoystick(x, y);
  }, []);

  const handleToggleRun = useCallback(() => {
    const next = !runToggle;
    setRunToggle(next);
    sceneRef.current?.setRunToggle(next);
    getSound().playClick();
  }, [runToggle, getSound]);

  const openModal = useCallback(
    (id: BottomMenuId) => {
      setActiveModal((prev) => (prev === id ? null : id));
      if (id === "finance") setFinanceTab("summary");
      if (id === "ai") setAiTab("proposals");
      if (id === "logistics") setLogisticsTab("warehouse");
      if (id === "settings" && saveRef.current) setSlots(saveRef.current.listSlots());
      getSound().playClick();
    },
    [getSound],
  );

  const closeModal = useCallback(() => {
    setActiveModal(null);
    getSound().playClick();
  }, [getSound]);

  /* ─────────────── 10. ESC 키로 닫기 ─────────────── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      if (buildKindRef.current) {
        buildKindRef.current = null;
        setBuildMode(null);
        setGhost(null);
        sceneRef.current?.setBuildMode(null);
      } else if (modalRef.current) setActiveModal(null);
      else if (menuRef.current) setActiveMenu(null);
      else if (selectedEmpIdRef.current) {
        selectedEmpIdRef.current = null;
        setSelectedEmpId(null);
      } else if (selectedIdRef.current) {
        selectedIdRef.current = null;
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const detail = snap && selectedId ? getFacilityDetail(snap, selectedId) : null;
  const empView = snap && selectedEmpId ? getEmployeeDetail(snap, selectedEmpId) : null;
  const brokenMachines = snap ? getBrokenMachines(snap) : [];
  const bankruptcyRisk = snap ? isBankruptcyRisk(snap) : false;
  const dueSoonContracts = snap ? getDueSoonContracts(snap) : [];
  const pendingProposalCount = snap ? getPendingProposalCount(snap) : 0;
  const marketCrisis = snap ? getActiveCrisisEvent(snap) : null;
  const landscape = layout === "landscape";
  const portrait = layout === "portrait";

  return (
    <div className="fixed inset-0 h-full w-full overflow-hidden bg-[#0b1017]" data-testid="game-root" data-layout={layout}>
      {/* 3D 캔버스 컨테이너 */}
      <div ref={containerRef} className="absolute inset-0 z-0" />

      {/* 로딩 / 오류 오버레이 */}
      {!ready && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b1017]" data-testid="scene-loading">
          <div className="glass flex w-[300px] flex-col items-center gap-3 rounded-2xl px-6 py-7 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--amber)] text-lg font-black text-[#14181d]">FE</div>
            <div className="text-[14px] font-extrabold tracking-wide">FACTORY EMPIRE</div>
            {sceneError ? (
              <>
                <div className="text-[11.5px] font-semibold text-[var(--bad)]">3D 씬을 불러오지 못했습니다</div>
                <div className="text-[10.5px] leading-relaxed text-[var(--muted)]">{sceneError}</div>
              </>
            ) : (
              <>
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="animate-blink h-full w-2/3 rounded-full bg-[var(--amber)]" />
                </div>
                <div className="text-[11px] text-[var(--muted)]">한빛정밀 제1공장 · 3D 씬을 준비하는 중…</div>
              </>
            )}
          </div>
        </div>
      )}

      {/* UI 오버레이 */}
      {snap && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <TopBar state={snap} layout={layout} onSpeed={handleSpeed} />

          {/* Phase 14: 엔딩(글로벌 제조 제국) 달성 축하 배너 — 닫아도 계속 플레이 가능 */}
          {snap.group.endingAchieved && !endingDismissed && !activeModal && (
            <div
              data-testid="ending-banner"
              className="glass pointer-events-auto absolute left-1/2 z-[55] flex max-w-[96vw] -translate-x-1/2 items-center gap-2 rounded-2xl border border-[var(--good)]/55 bg-[var(--good)]/[0.12] py-1 pl-3 pr-1 shadow-[0_0_24px_rgba(74,222,128,0.25)]"
              style={
                landscape
                  ? { top: "calc(44px + env(safe-area-inset-top))" }
                  : portrait
                    ? { top: "calc(96px + env(safe-area-inset-top))" }
                    : { top: "66px" }
              }
            >
              <span className="text-[16px] leading-none">🏆</span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-extrabold leading-tight text-[var(--good)]">글로벌 제조 제국 달성 — FACTORY EMPIRE 엔딩!</div>
                <div className="text-[9.5px] leading-tight text-[var(--muted)]">보유 공장 {snap.group.plants.length + 1}곳 · 계속 플레이 가능</div>
              </div>
              <button
                data-testid="ending-banner-open"
                onClick={() => {
                  setActiveMenu(null);
                  setActiveModal("company");
                  getSound().playClick();
                }}
                className="hud-btn h-11 min-h-[44px] shrink-0 rounded-xl border border-[var(--good)]/45 bg-[var(--good)]/15 px-2.5 text-[10.5px] font-bold text-[var(--good)]"
              >
                기업 관리
              </button>
              <button
                data-testid="ending-banner-close"
                onClick={() => {
                  setEndingDismissed(true);
                  getSound().playClick();
                }}
                aria-label="엔딩 배너 닫기"
                className="hud-btn grid h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl text-[var(--muted)] hover:bg-white/8 hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {!buildMode && <CameraSwitcher mode={snap.settings.cameraMode} onChange={handleCameraChange} layout={layout} />}

          {/* Phase 5: 고장 설비 경고 배지 (탭하면 해당 기계 상세 열기) */}
          {brokenMachines.length > 0 && (
            <button
              data-testid="broken-alert"
              onClick={() => {
                const bm = brokenMachines[0];
                setActiveMenu(null);
                selectedEmpIdRef.current = null;
                setSelectedEmpId(null);
                selectedIdRef.current = bm.facilityId;
                setSelectedId(bm.facilityId);
                getSound().playError();
              }}
              className="glass hud-btn pointer-events-auto absolute z-30 flex items-center gap-1.5 rounded-full border border-[var(--bad)]/55 bg-[var(--bad)]/15 px-2.5 text-[10.5px] font-bold text-[var(--bad)]"
              style={
                landscape
                  ? { left: "calc(8px + env(safe-area-inset-left))", top: "calc(84px + env(safe-area-inset-top))", height: 30 }
                  : portrait
                    ? { left: "8px", top: "calc(160px + env(safe-area-inset-top))", height: 30 }
                    : { left: "84px", top: "70px", height: 32 }
              }
            >
              <span className="animate-blink h-2 w-2 rounded-full bg-[var(--bad)]" />
              <span className="whitespace-nowrap">설비 고장 {brokenMachines.length}대 · 수리 필요</span>
            </button>
          )}

          {/* Phase 7: 파산 위험 경고 배지 (강제 게임오버 없음 — 탭하면 재무 대출·신용 탭 열기) */}
          {bankruptcyRisk && (
            <button
              data-testid="bankruptcy-alert"
              onClick={() => {
                setActiveMenu(null);
                setFinanceTab("loan");
                setActiveModal("finance");
                getSound().playError();
              }}
              className="glass hud-btn pointer-events-auto absolute z-30 flex items-center gap-1.5 rounded-full border border-[var(--bad)]/60 bg-[var(--bad)]/20 px-2.5 text-[10.5px] font-bold text-[var(--bad)]"
              style={
                landscape
                  ? { left: "calc(8px + env(safe-area-inset-left))", top: `calc(${brokenMachines.length > 0 ? 118 : 84}px + env(safe-area-inset-top))`, height: 30 }
                  : portrait
                    ? { left: "8px", top: `calc(${brokenMachines.length > 0 ? 194 : 160}px + env(safe-area-inset-top))`, height: 30 }
                    : { left: "84px", top: brokenMachines.length > 0 ? "106px" : "70px", height: 32 }
              }
            >
              <span className="animate-blink h-2 w-2 rounded-full bg-[var(--bad)]" />
              <span className="whitespace-nowrap">⚠ 파산 위험 · 자금 {formatWon(snap ? snap.company.cash : 0)} — 대출·구조조정</span>
            </button>
          )}

          {/* Phase 8: 납품 기한 임박(D-1 이하) 계약 경고 배지 — 탭하면 거래처 진행 계약 탭 열기 */}
          {dueSoonContracts.length > 0 && (
            <button
              data-testid="contract-due-alert"
              onClick={() => {
                setActiveMenu(null);
                setContactsTab("active");
                setActiveModal("contacts");
                getSound().playClick();
              }}
              className="glass hud-btn pointer-events-auto absolute z-30 flex items-center gap-1.5 rounded-full border border-[var(--amber)]/60 bg-[var(--amber)]/15 px-2.5 text-[10.5px] font-bold text-[var(--amber)]"
              style={
                landscape
                  ? { left: "calc(8px + env(safe-area-inset-left))", top: `calc(${84 + (brokenMachines.length > 0 ? 34 : 0) + (bankruptcyRisk ? 34 : 0)}px + env(safe-area-inset-top))`, height: 30 }
                  : portrait
                    ? { left: "8px", top: `calc(${160 + (brokenMachines.length > 0 ? 34 : 0) + (bankruptcyRisk ? 34 : 0)}px + env(safe-area-inset-top))`, height: 30 }
                    : { left: "84px", top: `${70 + (brokenMachines.length > 0 ? 36 : 0) + (bankruptcyRisk ? 36 : 0)}px`, height: 32 }
              }
            >
              <span className="animate-blink h-2 w-2 rounded-full bg-[var(--amber)]" />
              <span className="whitespace-nowrap">
                ⏰ 납품 임박 {dueSoonContracts.length}건 · {dueSoonContracts[0] ? `D-${Math.max(0, dueSoonContracts[0].dueDay - (snap?.clock.day ?? 1))}` : ""} — 거래처
              </span>
            </button>
          )}

          {/* Phase 13: 돌발 위기 이벤트 경고 배지 — 탭하면 재무·시장·경기 탭 열기 */}
          {marketCrisis && (
            <button
              data-testid="market-event-alert"
              data-event-id={marketCrisis.id}
              data-responded={marketCrisis.responded ? "true" : "false"}
              onClick={() => {
                setActiveMenu(null);
                setFinanceTab("market");
                setActiveModal("finance");
                getSound().playClick();
              }}
              className={`glass hud-btn pointer-events-auto absolute z-30 flex items-center gap-1.5 rounded-full border px-2.5 text-[10.5px] font-bold ${
                marketCrisis.responded
                  ? "border-[var(--amber)]/55 bg-[var(--amber)]/15 text-[var(--amber)]"
                  : "border-[var(--bad)]/60 bg-[var(--bad)]/20 text-[var(--bad)]"
              }`}
              style={
                landscape
                  ? {
                      left: "calc(8px + env(safe-area-inset-left))",
                      top: `calc(${84 + (brokenMachines.length > 0 ? 34 : 0) + (bankruptcyRisk ? 34 : 0) + (dueSoonContracts.length > 0 ? 34 : 0)}px + env(safe-area-inset-top))`,
                      height: 30,
                    }
                  : portrait
                    ? {
                        left: "8px",
                        top: `calc(${160 + (brokenMachines.length > 0 ? 34 : 0) + (bankruptcyRisk ? 34 : 0) + (dueSoonContracts.length > 0 ? 34 : 0)}px + env(safe-area-inset-top))`,
                        height: 30,
                      }
                    : {
                        left: "84px",
                        top: `${70 + (brokenMachines.length > 0 ? 36 : 0) + (bankruptcyRisk ? 36 : 0) + (dueSoonContracts.length > 0 ? 36 : 0)}px`,
                        height: 32,
                      }
              }
            >
              <span className={`animate-blink h-2 w-2 rounded-full ${marketCrisis.responded ? "bg-[var(--amber)]" : "bg-[var(--bad)]"}`} />
              <span className="whitespace-nowrap">
                ⚠ 돌발 {marketCrisis.name} · {marketCrisis.responded ? "대응 완료" : `${marketCrisis.endDay}일차까지 · 대응 필요`}
              </span>
            </button>
          )}

          {/* 세로 화면: 가볍고 비강제적인 가로 화면 권장 칩 (닫기 가능) */}
          {portrait && !hintDismissed && (
            <div
              data-testid="portrait-hint"
              className="glass pointer-events-auto absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[var(--text)]"
              style={{ top: "calc(122px + env(safe-area-inset-top))" }}
            >
              <span className="text-[13px] leading-none">📱</span>
              <span className="whitespace-nowrap">가로 화면을 권장합니다</span>
              <button
                data-testid="portrait-hint-close"
                onClick={() => setHintDismissed(true)}
                aria-label="가로 화면 권장 안내 닫기"
                className="hud-btn grid h-7 w-7 place-items-center rounded-full bg-white/10 text-[var(--muted)] hover:text-white"
              >
                <Icon name="close" size={13} />
              </button>
            </div>
          )}

          {/* 1인칭 조준점 */}
          {ready && snap.settings.cameraMode === "first" && !buildMode && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2" data-testid="crosshair">
              <div className="h-5 w-5 rounded-full border border-white/55 shadow-[0_0_6px_rgba(0,0,0,0.6)]">
                <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90" />
              </div>
            </div>
          )}

          {isMobile ? (
            <>
              {!activeMenu && !buildMode && (
                <MobileMenuButton layout={layout} onOpen={() => setActiveMenu((m) => m ?? "machine")} />
              )}
              {!buildMode && (
                <BottomBar isMobile layout={layout} activeModal={activeModal} contactsAlert={dueSoonContracts.length > 0} aiProposalCount={pendingProposalCount} onOpen={openModal} />
              )}
              {ready && !activeMenu && !activeModal && !buildMode && (
                <Joystick layout={layout} onChange={handleJoystick} runToggle={runToggle} onToggleRun={handleToggleRun} />
              )}
            </>
          ) : (
            <>
              <LeftRail activeMenu={activeMenu} onSelectMenu={setActiveMenu} />
              <BottomBar
                isMobile={false}
                layout="desktop"
                activeModal={activeModal}
                contactsAlert={dueSoonContracts.length > 0}
                aiProposalCount={pendingProposalCount}
                onOpen={openModal}
              />
              {!detail && activeMenu === null && !buildMode && (
                <div className="glass pointer-events-none absolute right-3 top-[68px] z-10 flex max-w-[230px] items-center gap-2 rounded-xl px-3 py-2 text-[11px] leading-snug text-[var(--muted)]">
                  <Icon name="target" size={15} className="shrink-0 text-[var(--amber)]" />
                  <span>
                    3D 공장의 시설·기계를 클릭하거나 왼쪽 <b className="text-[var(--text)]">메뉴</b>에서 선택하면 상세 정보가 표시됩니다.
                  </span>
                </div>
              )}
            </>
          )}

          {activeMenu && (
            <CategoryPanel
              state={snap}
              isMobile={isMobile}
              layout={layout}
              menu={activeMenu}
              selectedId={selectedId}
              onSelectMenu={setActiveMenu}
              onClose={() => setActiveMenu(null)}
              onSelectFacility={handleSelectFromPanel}
              onStartBuild={handleStartBuild}
              onPurchaseExpansion={handlePurchaseExpansion}
              onDetailOp={handleDetailOp}
              onStaffOp={handleStaffOp}
              onSwitchProduct={handleSwitchProduct}
              onResearchOp={handleResearchOp}
            />
          )}

          {detail && !buildMode && !empView && (
            <DetailPanel
              state={snap}
              detail={detail}
              isMobile={isMobile}
              layout={layout}
              onClose={() => handleSelectFacility(null)}
              onAction={handleFacilityAction}
              onOp={handleDetailOp}
            />
          )}

          {empView && !buildMode && (
            <EmployeeDetail
              state={snap}
              view={empView}
              isMobile={isMobile}
              layout={layout}
              onClose={() => handleSelectFacility(null)}
              onOp={handleStaffOp}
            />
          )}

          {buildMode && (
            <BuildBar
              buildKind={buildMode.kind}
              rot={buildMode.rot}
              ghost={ghost}
              layout={layout}
              onRotate={handleRotateBuild}
              onConfirm={handleConfirmBuild}
              onCancel={handleCancelBuild}
            />
          )}

          {/* 토스트 */}
          {toast && (
            <div
              key={toast.key}
              className="pointer-events-none absolute inset-x-0 z-[60] flex justify-center px-4"
              style={{
                bottom: landscape
                  ? "calc(96px + env(safe-area-inset-bottom))"
                  : portrait
                    ? "calc(190px + env(safe-area-inset-bottom))"
                    : "76px",
              }}
            >
              <div
                data-testid="toast"
                className={`glass animate-toast flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold ${TOAST_STYLE[toast.tone]}`}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                {toast.msg}
              </div>
            </div>
          )}

          {/* 모달 */}
          {activeModal && (
            <ModalHost
              modal={activeModal}
              state={snap}
              isMobile={isMobile}
              layout={layout}
              slots={slots}
              onClose={closeModal}
              onSaveSlot={handleSaveSlot}
              onLoadSlot={handleLoadSlot}
              onDeleteSlot={handleDeleteSlot}
              onExport={handleExport}
              onImportFile={handleImportFile}
              onSettingChange={handleSettingChange}
              onResetGame={handleResetGame}
              financeTab={financeTab}
              onFinanceTab={setFinanceTab}
              onFinanceOp={handleFinanceOp}
              onAccountingOp={handleAccountingOp}
              onMarketOp={handleMarketOp}
              onGroupOp={handleGroupOp}
              contactsTab={contactsTab}
              onContactsTab={setContactsTab}
              onContractsOp={handleContractsOp}
              aiTab={aiTab}
              onAiTab={setAiTab}
              onAiApprove={handleAiApprove}
              onAiDismiss={handleAiDismiss}
              logisticsTab={logisticsTab}
              onLogisticsTab={setLogisticsTab}
              onLogisticsOp={handleLogisticsOp}
            />
          )}
        </div>
      )}
    </div>
  );
}
