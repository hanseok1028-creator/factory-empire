import { appendLog, cloneState } from "./engine";
import type { FactoryEmpireState } from "./types";

/** 대형 셔터 출입문 열기/닫기 */
export function toggleShutter(state: FactoryEmpireState): FactoryEmpireState {
  const draft = cloneState(state);
  draft.facilities.shutterOpen = !draft.facilities.shutterOpen;
  appendLog(
    draft,
    "facility",
    draft.facilities.shutterOpen
      ? "대형 셔터 출입문 열림 — 상하차 도크 통행 개방"
      : "대형 셔터 출입문 닫힘 — 통행 차단",
  );
  return draft;
}

/** 기계 가동/정지 */
export function toggleMachine(state: FactoryEmpireState, machineId: string): FactoryEmpireState {
  const draft = cloneState(state);
  const m = draft.machines.find((x) => x.id === machineId);
  if (!m) return state;
  m.enabled = !m.enabled;
  appendLog(draft, "facility", `${m.name} ${m.enabled ? "가동 재개" : "가동 중지"}`);
  return draft;
}
