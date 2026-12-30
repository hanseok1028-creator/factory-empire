"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SceneManager } from "@/game/SceneManager";
import { SoundManager } from "@/game/sound";
import { toggleMachine, toggleShutter } from "@/lib/sim/actions";
import { GAME_MINUTES_PER_REAL_SECOND } from "@/lib/sim/constants";
import { advance } from "@/lib/sim/engine";
import { createInitialState } from "@/lib/sim/initialState";
import { getFacilityDetail, getMachineStatus } from "@/lib/sim/selectors";
import type { CameraMode, FacilityDetail, FactoryEmpireState, GameSpeed, SettingsState } from "@/lib/sim/types";
import { LocalStorageAdapter, SaveManager, type SlotMeta } from "@/lib/save/index";
import BottomBar, { type BottomMenuId } from "./ui/BottomBar";
import CameraSwitcher from "./ui/CameraSwitcher";
import DetailPanel from "./ui/DetailPanel";
import { Icon } from "./ui/Icons";
import Joystick from "./ui/Joystick";
import CategoryPanel, { LeftRail, MobileMenuButton, type LeftMenuId } from "./ui/LeftMenu";
import ModalHost from "./ui/Modals";
import TopBar from "./ui/TopBar";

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

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<FactoryEmpireState | null>(null);
  const sceneRef = useRef<SceneManager | null>(null);
  const saveRef = useRef<SaveManager | null>(null);
  const soundRef = useRef<SoundManager | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const isMobileRef = useRef(false);
  const hydratedRef = useRef(false);
  const readyRef = useRef(false);
  const modalRef = useRef<BottomMenuId | null>(null);
  const menuRef = useRef<LeftMenuId | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [snap, setSnap] = useState<FactoryEmpireState | null>(null);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<LeftMenuId | null>(null);
  const [activeModal, setActiveModal] = useState<BottomMenuId | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [runToggle, setRunToggle] = useState(false);
  const [slots, setSlots] = useState<SlotMeta[]>([]);
  const [sceneError, setSceneError] = useState<string | null>(null);

  const getSound = useCallback((): SoundManager => {
    if (!soundRef.current) soundRef.current = new SoundManager();
    return soundRef.current;
  }, []);

  const showToast = useCallback((msg: string, tone: ToastTone = "info") => {
    setToast({ key: Date.now() + Math.random(), msg, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const replaceState = useCallback(
    (st: FactoryEmpireState) => {
      stateRef.current = st;
      setSnap(st);
      selectedIdRef.current = null;
      setSelectedId(null);
      sceneRef.current?.onStateReplaced();
      try {
        setSlots(saveRef.current?.listSlots() ?? []);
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
      setSnap(initial);
      setSlots(mgr.listSlots());
    } catch {
      const initial = createInitialState();
      stateRef.current = initial;
      setSnap(initial);
    }
    hydratedRef.current = true;
    setHydrated(true);
  }, []);

  /* ─────────────── 2. 모바일 감지 ─────────────── */
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => {
      isMobileRef.current = mq.matches;
      setIsMobile(mq.matches);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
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
        if (stateRef.current) setSnap(stateRef.current);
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
  }, []);

  /* ─────────────── 4. 3D 씬 초기화 ─────────────── */
  useEffect(() => {
    if (!hydrated) return;
    const el = containerRef.current;
    if (!el || !stateRef.current) return;
    let cancelled = false;
    const sound = getSound();
    // 사운드가 꺼진 설정이면 AudioContext를 만들지 않는다 (첫 제스처에서도 no-op)
    if (!stateRef.current.settings.sound) sound.setEnabled(false);

    const sm = new SceneManager(el, {
      getState: () => stateRef.current!,
      onSelect: (id) => {
        selectedIdRef.current = id;
        setSelectedId(id);
        if (id) getSound().playSelect();
      },
      onUserGesture: () => {
        getSound().ensureStarted();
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
    sceneRef.current?.setSelected(selectedId);
  }, [selectedId, ready]);

  useEffect(() => {
    sceneRef.current?.setRunToggle(runToggle);
  }, [runToggle]);

  /* ─────────────── 6. 자동 저장 (8초 주기 + 화면 이탈) ─────────────── */
  useEffect(() => {
    if (!hydrated) return;
    const doSave = () => {
      const st = stateRef.current;
      if (st && st.settings.autosave && saveRef.current) {
        try {
          saveRef.current.saveAutosave(st);
        } catch {
          // 저장 공간 부족 등은 조용히 무시
        }
      }
    };
    const id = window.setInterval(doSave, 8000);
    const onVis = () => {
      if (document.visibilityState === "hidden") doSave();
    };
    const onPageHide = () => doSave();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [hydrated]);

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
      version: "0.3.0",
      getState: () => stateRef.current,
      getScene: () => sceneRef.current?.getDebug() ?? null,
      getSound: () => soundRef.current?.getDebug() ?? null,
      projectFacility: (id: string) => sceneRef.current?.projectFacility(id) ?? null,
      debugSetManage: (yaw: number, pitch: number, dist: number, tx: number, tz: number) =>
        sceneRef.current?.debugSetManage(yaw, pitch, dist, tx, tz),
      debugPauseRender: (paused: boolean) => sceneRef.current?.debugPauseRender(paused),
      getUi: () => ({
        hydrated: hydratedRef.current,
        ready: readyRef.current,
        selectedId: selectedIdRef.current,
        isMobile: isMobileRef.current,
        modal: modalRef.current,
        menu: menuRef.current,
        runToggle,
      }),
    };
    return () => {
      delete w.__FACTORY_EMPIRE__;
    };
  }, [runToggle]);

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
      selectedIdRef.current = id;
      setSelectedId(id);
      getSound().playSelect();
      // 모바일에서는 시설을 고르면 드로어를 닫아 상세 시트가 보이게 한다
      if (isMobileRef.current) setActiveMenu(null);
    },
    [getSound],
  );

  const handleFacilityAction = useCallback(
    (detail: FacilityDetail) => {
      const act = detail.action;
      if (!act) return;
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

  const handleSettingChange = useCallback(
    (partial: Partial<SettingsState>) => {
      const next = commit((s) => ({ ...s, settings: { ...s.settings, ...partial } }));
      if (!next) return;
      if ("shadows" in partial || "fov" in partial || "lookSensitivity" in partial) {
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
    sceneRef.current?.onStateReplaced();
    try {
      saveRef.current?.clearAutosave();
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
      if (modalRef.current) setActiveModal(null);
      else if (menuRef.current) setActiveMenu(null);
      else if (selectedIdRef.current) {
        selectedIdRef.current = null;
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const detail = snap && selectedId ? getFacilityDetail(snap, selectedId) : null;

  return (
    <div className="fixed inset-0 h-full w-full overflow-hidden bg-[#0b1017]" data-testid="game-root">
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
          <TopBar state={snap} isMobile={isMobile} onSpeed={handleSpeed} />

          <CameraSwitcher mode={snap.settings.cameraMode} onChange={handleCameraChange} />

          {/* 1인칭 조준점 */}
          {ready && snap.settings.cameraMode === "first" && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2" data-testid="crosshair">
              <div className="h-5 w-5 rounded-full border border-white/55 shadow-[0_0_6px_rgba(0,0,0,0.6)]">
                <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90" />
              </div>
            </div>
          )}

          {isMobile ? (
            <>
              {!activeMenu && <MobileMenuButton onOpen={() => setActiveMenu((m) => m ?? "machine")} />}
              <BottomBar isMobile activeModal={activeModal} onOpen={openModal} />
              {ready && !activeMenu && !activeModal && (
                <Joystick onChange={handleJoystick} runToggle={runToggle} onToggleRun={handleToggleRun} />
              )}
            </>
          ) : (
            <>
              <LeftRail activeMenu={activeMenu} onSelectMenu={setActiveMenu} />
              <BottomBar isMobile={false} activeModal={activeModal} onOpen={openModal} />
              {!detail && activeMenu === null && (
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
              menu={activeMenu}
              selectedId={selectedId}
              onSelectMenu={setActiveMenu}
              onClose={() => setActiveMenu(null)}
              onSelectFacility={handleSelectFromPanel}
            />
          )}

          {detail && (
            <DetailPanel state={snap} detail={detail} isMobile={isMobile} onClose={() => handleSelectFacility(null)} onAction={handleFacilityAction} />
          )}

          {/* 토스트 */}
          {toast && (
            <div key={toast.key} className="pointer-events-none absolute inset-x-0 bottom-[124px] z-[60] flex justify-center px-4 md:bottom-[76px]">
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
              slots={slots}
              onClose={closeModal}
              onSaveSlot={handleSaveSlot}
              onLoadSlot={handleLoadSlot}
              onDeleteSlot={handleDeleteSlot}
              onExport={handleExport}
              onImportFile={handleImportFile}
              onSettingChange={handleSettingChange}
              onResetGame={handleResetGame}
            />
          )}
        </div>
      )}
    </div>
  );
}
