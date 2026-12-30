"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AI_BRIEFING,
  aiTimeLabel,
  buildAiBriefing,
  buildAiStateSummary,
  type AiProposal,
  type AiStaffReport,
} from "@/lib/sim/aiBriefing";
import { departmentLabel, roleLabel } from "@/lib/sim/employees";
import { formatWon } from "@/lib/sim/format";
import type { FactoryEmpireState, Tone } from "@/lib/sim/types";
import { Icon } from "./Icons";

/** Phase 9: AI 보고 모달 2탭 — 업무 보고·제안 / 직원 대화 */
export type AiTab = "proposals" | "chat";

const TONE_TEXT: Record<Tone, string> = {
  good: "text-[var(--good)]",
  warn: "text-[var(--amber)]",
  bad: "text-[var(--bad)]",
  info: "text-[var(--cyan)]",
  neutral: "text-[var(--text)]",
};

const TONE_BORDER: Record<Tone, string> = {
  good: "border-[var(--good)]/35",
  warn: "border-[var(--amber)]/35",
  bad: "border-[var(--bad)]/45",
  info: "border-[var(--cyan)]/30",
  neutral: "border-white/10",
};

const STAT_TONE: Record<string, string> = {
  good: "text-[var(--good)]",
  bad: "text-[var(--bad)]",
  amber: "text-[var(--amber-strong)]",
  cyan: "text-[var(--cyan)]",
  plain: "text-[var(--text)]",
};

interface ChatMsg {
  id: number;
  role: "user" | "assistant";
  text: string;
  source: "deterministic" | "llm" | "user";
}

let chatSeq = 1;
function nextChatId(): number {
  chatSeq += 1;
  return chatSeq;
}

function deterministicReply(r: AiStaffReport): ChatMsg {
  return {
    id: nextChatId(),
    role: "assistant",
    source: "deterministic",
    text: `[결정적 업무 보고]\n${r.name} ${r.rank} · ${r.department} · ${r.headline}\n${r.lines.map((l) => `· ${l.label}: ${l.value}`).join("\n")}`,
  };
}

export default function AiBriefingPanel({
  state,
  tab,
  onTab,
  onApprove,
  onDismiss,
}: {
  state: FactoryEmpireState;
  tab: AiTab;
  onTab: (tab: AiTab) => void;
  onApprove: (proposalId: string) => void;
  onDismiss: (proposalId: string) => void;
}) {
  const briefing = useMemo(() => buildAiBriefing(state), [state]);
  const proposals = briefing.proposals;

  return (
    <div className="space-y-3" data-testid="ai-content">
      <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="AI 보고 탭">
        <button
          role="tab"
          aria-selected={tab === "proposals"}
          data-testid="ai-tab-proposals"
          onClick={() => onTab("proposals")}
          className={`hud-btn relative flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-[12px] font-bold ${
            tab === "proposals"
              ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.3)]"
              : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
          }`}
        >
          업무 보고·제안
          <span
            data-testid="ai-tab-proposals-count"
            className={`font-num rounded px-1 text-[10px] font-extrabold ${
              tab === "proposals" ? "bg-[#14181d]/15 text-[#14181d]" : "bg-white/8 text-[var(--dim)]"
            }`}
          >
            {proposals.length}
          </span>
        </button>
        <button
          role="tab"
          aria-selected={tab === "chat"}
          data-testid="ai-tab-chat"
          onClick={() => onTab("chat")}
          className={`hud-btn flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-[12px] font-bold ${
            tab === "chat"
              ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d] shadow-[0_0_14px_rgba(245,185,59,0.3)]"
              : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
          }`}
        >
          직원 대화
        </button>
      </div>

      {tab === "proposals" && (
        <ProposalsTab briefing={briefing} state={state} onApprove={onApprove} onDismiss={onDismiss} onOpenChat={() => onTab("chat")} />
      )}
      {tab === "chat" && <ChatTab state={state} briefing={briefing} onViewReport={() => onTab("proposals")} />}
    </div>
  );
}

/* ────────────────────────── 업무 보고·제안 탭 ────────────────────────── */

function ProposalsTab({
  briefing,
  state,
  onApprove,
  onDismiss,
  onOpenChat,
}: {
  briefing: ReturnType<typeof buildAiBriefing>;
  state: FactoryEmpireState;
  onApprove: (id: string) => void;
  onDismiss: (id: string) => void;
  onOpenChat: () => void;
}) {
  const { proposals, alerts, stats, staff } = briefing;
  const logs = state.aiLogs.slice(0, 12);
  return (
    <div className="space-y-3" data-testid="ai-proposals-panel">
      {/* 결정적 경영 보고 헤드라인 — 전부 실제 상태 수치 */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5" data-testid="ai-headline">
        <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[var(--amber)]">
          <Icon name="ai" size={13} />
          결정적 경영 보고 · LLM 0회 · 실제 상태 수치만 사용
          <span className="ml-auto font-num text-[10px] font-semibold text-[var(--dim)]">
            {briefing.day}일차 {briefing.timeLabel}
          </span>
        </div>
        <div className="mt-1 text-[11.5px] font-semibold leading-relaxed text-[var(--text)]">{briefing.headline}</div>
      </div>

      {/* 경영 요약 스탯 */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3" data-testid="ai-stats">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] font-semibold text-[var(--muted)]">{s.label}</div>
            <div className={`font-num mt-0.5 text-[13px] font-extrabold leading-tight ${STAT_TONE[s.tone ?? "plain"]}`}>{s.value}</div>
            {s.sub && <div className="mt-0.5 text-[9.5px] leading-snug text-[var(--dim)]">{s.sub}</div>}
          </div>
        ))}
      </div>

      {/* 실제 상태 경고 */}
      {alerts.length > 0 && (
        <div className="space-y-1.5" data-testid="ai-alerts">
          {alerts.map((a, i) => (
            <div
              key={i}
              className={`flex items-start gap-2 rounded-lg border bg-black/25 px-2.5 py-1.5 text-[11px] font-semibold leading-snug ${TONE_BORDER[a.tone]} ${TONE_TEXT[a.tone]}`}
            >
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
              <span>{a.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* 승인 대기 제안 카드 */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="text-[11.5px] font-bold tracking-wide text-[var(--muted)]">승인 대기 제안 ({proposals.length}건)</h3>
          <button
            data-testid="ai-open-chat"
            onClick={onOpenChat}
            className="hud-btn flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[10.5px] font-bold text-[var(--muted)] hover:text-white"
          >
            <Icon name="staff" size={12} />
            직원과 대화
          </button>
        </div>
        {proposals.length === 0 && (
          <div
            data-testid="ai-no-proposals"
            className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-5 text-center text-[11.5px] leading-relaxed text-[var(--dim)]"
          >
            지금 승인할 제안이 없습니다.
            <br />
            실제 상태에 조치가 필요한 항목이 없거나, 오늘 제안을 모두 처리했습니다.
          </div>
        )}
        <div className="space-y-2">
          {proposals.map((p) => (
            <ProposalCard key={p.id} p={p} onApprove={onApprove} onDismiss={onDismiss} />
          ))}
        </div>
      </div>

      {/* 직원별 역할 맞춤 보고 */}
      <div>
        <h3 className="mb-1.5 text-[11.5px] font-bold tracking-wide text-[var(--muted)]">직원별 업무 보고 ({staff.length}명)</h3>
        <div className="space-y-2">
          {staff.map((r) => (
            <StaffReportCard key={r.employeeId ?? "none"} r={r} />
          ))}
        </div>
      </div>

      {/* 처리 이력 */}
      <div>
        <h3 className="mb-1.5 text-[11.5px] font-bold tracking-wide text-[var(--muted)]">
          처리 이력 <span className="font-num text-[10px] text-[var(--dim)]">최근 {logs.length}건 / 최대 {AI_BRIEFING.logCap}건 보관</span>
        </h3>
        {logs.length === 0 ? (
          <div data-testid="ai-log-empty" className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-4 text-center text-[11px] text-[var(--dim)]">
            아직 승인·보류한 제안이 없습니다.
          </div>
        ) : (
          <div className="space-y-1" data-testid="ai-log-list">
            {logs.map((l, i) => (
              <div key={`${l.proposalId}-${i}`} data-testid={`ai-log-${i}`} className="flex items-start gap-2 rounded-lg bg-black/25 px-2.5 py-1.5">
                <span
                  className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                    l.status === "approved"
                      ? "border border-[var(--good)]/45 bg-[var(--good)]/12 text-[var(--good)]"
                      : "border border-white/15 bg-white/5 text-[var(--muted)]"
                  }`}
                >
                  {l.status === "approved" ? "승인" : "보류"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold leading-snug text-[var(--text)]">
                    {l.employeeName} · {l.title}
                  </div>
                  <div className="truncate text-[10px] leading-snug text-[var(--dim)]">{l.message}</div>
                </div>
                <span className="font-num shrink-0 text-[9.5px] text-[var(--dim)]">
                  {l.day}일차{l.cost !== undefined ? ` · ${formatWon(l.cost)}` : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ProposalCard({
  p,
  onApprove,
  onDismiss,
}: {
  p: AiProposal;
  onApprove: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      data-testid={`ai-proposal-card-${p.id}`}
      data-kind={p.kind}
      data-target={p.targetId}
      className={`rounded-xl border bg-black/25 p-3 ${TONE_BORDER[p.tone]}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-md border border-white/12 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold ${TONE_TEXT[p.tone]}`}>{p.kindLabel}</span>
        <span
          data-testid={`ai-owner-${p.id}`}
          className="rounded-md border border-white/12 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]"
        >
          담당 {p.employeeName} {p.employeeRank} · {p.employeeDept} · {p.employeeRole}
        </span>
        <span className="font-num ml-auto text-[12px] font-extrabold text-[var(--amber-strong)]">
          {p.cost > 0 ? `비용 ${formatWon(p.cost)}` : p.amount && p.amount > 0 ? `${formatWon(p.amount)}` : "즉시 비용 없음"}
        </span>
      </div>

      <div className="mt-1.5 text-[13px] font-extrabold leading-snug text-[var(--text)]">{p.title}</div>

      <div className="mt-1.5 space-y-1 text-[10.5px] leading-relaxed">
        <div className="flex gap-1.5">
          <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">근거</span>
          <span data-testid={`ai-evidence-${p.id}`} className="text-[var(--muted)]">
            {p.evidence}
          </span>
        </div>
        <div className="flex gap-1.5">
          <span className="shrink-0 rounded bg-[var(--good)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--good)]">실행</span>
          <span data-testid={`ai-impact-${p.id}`} className="text-[var(--text)]">
            {p.impact}
          </span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          data-testid={`ai-approve-${p.id}`}
          onClick={() => onApprove(p.id)}
          className="hud-btn flex h-11 min-h-[44px] items-center justify-center gap-1 rounded-lg bg-[var(--amber)] px-2 text-[12px] font-bold text-[#14181d] hover:bg-[var(--amber-strong)]"
        >
          <Icon name="check" size={14} />
          승인 실행
        </button>
        <button
          data-testid={`ai-dismiss-${p.id}`}
          onClick={() => onDismiss(p.id)}
          className="hud-btn flex h-11 min-h-[44px] items-center justify-center rounded-lg border border-white/12 bg-white/5 px-2 text-[12px] font-bold text-[var(--muted)] hover:text-white"
        >
          무시
        </button>
      </div>
    </div>
  );
}

function StaffReportCard({ r }: { r: AiStaffReport }) {
  return (
    <div data-testid={`ai-staff-${r.employeeId ?? "none"}`} className={`rounded-xl border bg-black/25 p-3 ${TONE_BORDER[r.tone]}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12.5px] font-extrabold text-[var(--text)]">{r.name}</span>
        <span className="rounded-md border border-white/12 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">
          {r.rank} · {r.department} · {r.role}
        </span>
        {r.proposalCount > 0 && (
          <span className="font-num ml-auto rounded-md border border-[var(--amber)]/45 bg-[var(--amber)]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--amber)]">
            담당 제안 {r.proposalCount}건
          </span>
        )}
      </div>
      <div className="mt-1 text-[11px] font-semibold leading-snug text-[var(--text)]">{r.headline}</div>
      <div className="mt-1.5 space-y-0.5">
        {r.lines.map((l) => (
          <div key={l.label} className="flex items-start justify-between gap-2 border-b border-white/5 py-1 text-[10.5px] last:border-b-0">
            <span className="shrink-0 text-[var(--muted)]">{l.label}</span>
            <span className={`font-num text-right font-semibold ${l.tone ? TONE_TEXT[l.tone] : "text-[var(--text)]"}`}>{l.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ────────────────────────── 직원 대화 탭 ────────────────────────── */

function ChatTab({
  state,
  briefing,
  onViewReport,
}: {
  state: FactoryEmpireState;
  briefing: ReturnType<typeof buildAiBriefing>;
  onViewReport: () => void;
}) {
  const employees = state.employees;
  const [selectedId, setSelectedId] = useState<string | null>(employees[0]?.id ?? null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [model, setModel] = useState("");
  const [chats, setChats] = useState<Record<string, ChatMsg[]>>({});
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  /* 연결 여부 확인 — 키가 없으면 배너만 표시하고 가짜 답장을 만들지 않는다 */
  useEffect(() => {
    let cancelled = false;
    fetch("/api/ai/chat", { method: "GET", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        setConfigured(Boolean(j?.configured));
        setModel(typeof j?.model === "string" ? j.model : "");
      })
      .catch(() => {
        if (!cancelled) setConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* 선택된 직원이 사라지면(퇴사 등) 첫 직원으로 */
  useEffect(() => {
    if (selectedId && employees.some((e) => e.id === selectedId)) return;
    setSelectedId(employees[0]?.id ?? null);
  }, [employees, selectedId]);

  const emp = employees.find((e) => e.id === selectedId) ?? null;
  const staff = emp ? briefing.staff.find((r) => r.employeeId === emp.id) ?? null : briefing.staff.find((r) => r.employeeId === null) ?? briefing.staff[0] ?? null;
  const msgs = emp ? chats[emp.id] ?? [] : [];

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs.length, selectedId]);

  const send = async () => {
    const text = input.trim();
    if (!text || !emp || configured !== true || sending) return;
    setSending(true);
    setError(null);
    setInput("");
    const history = msgs.filter((m) => m.source !== "deterministic").slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setChats((c) => ({ ...c, [emp.id]: [...(c[emp.id] ?? []), { id: nextChatId(), role: "user", source: "user", text }] }));
    try {
      const resp = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          message: text,
          employee: {
            name: emp.name,
            rank: emp.rank,
            role: roleLabel(emp.role),
            department: departmentLabel(emp.department),
            personality: emp.personality,
            experienceMonths: emp.experience,
            skill: emp.skill,
            satisfaction: emp.satisfaction,
            fatigue: emp.fatigue,
          },
          state: buildAiStateSummary(state),
          history,
        }),
      });
      let j: { ok?: boolean; reply?: string; message?: string } | null = null;
      try {
        j = (await resp.json()) as { ok?: boolean; reply?: string; message?: string };
      } catch {
        j = null;
      }
      if (resp.ok && j?.ok && typeof j.reply === "string" && j.reply.trim().length > 0) {
        setChats((c) => ({
          ...c,
          [emp.id]: [...(c[emp.id] ?? []), { id: nextChatId(), role: "assistant", source: "llm", text: j!.reply!.trim() }],
        }));
      } else {
        setError(
          typeof j?.message === "string" && j.message.length > 0
            ? j.message
            : `AI 응답 오류 (HTTP ${resp.status}) — 답장을 지어내지 않았습니다.`,
        );
      }
    } catch {
      setError("AI 서비스에 연결하지 못했습니다 — 답장을 지어내지 않았습니다.");
    } finally {
      setSending(false);
    }
  };

  const offline = configured === false;

  return (
    <div className="space-y-2.5" data-testid="ai-chat-panel">
      {/* 연결 상태 */}
      <div
        data-testid="ai-llm-status"
        data-configured={configured === null ? "checking" : configured ? "true" : "false"}
        className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold ${
          configured === true
            ? "border-[var(--good)]/40 bg-[var(--good)]/[0.07] text-[var(--good)]"
            : configured === false
              ? "border-[var(--amber)]/45 bg-[var(--amber)]/[0.07] text-[var(--amber)]"
              : "border-white/10 bg-white/[0.03] text-[var(--muted)]"
        }`}
      >
        <Icon name="ai" size={13} />
        {configured === null
          ? "LLM 연결 상태 확인 중…"
          : configured
            ? `LLM 연결됨 · Gemini (${model || "gemini-3.5-flash-lite"})`
            : "LLM 미연결 · 결정적 상태 보고만 제공 (가짜 답장 없음)"}
      </div>

      {offline && (
        <div
          data-testid="ai-chat-offline-banner"
          className="rounded-xl border border-[var(--amber)]/50 bg-[var(--amber)]/[0.08] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--amber)]"
        >
          <div className="font-extrabold">AI 대화가 연결되지 않았습니다 — 지어낸 답장을 생성하지 않습니다.</div>
          <div className="mt-1 text-[var(--text)]">
            서버 환경변수 <b>GEMINI_API_KEY</b>가 설정되어 있지 않습니다. 대신 ‘업무 보고·제안’ 탭의 실제 상태 기반 보고와 제안 승인
            실행은 100% 정상 동작합니다.
          </div>
          <button
            data-testid="ai-chat-view-report"
            onClick={onViewReport}
            className="hud-btn mt-2 flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[var(--amber)] px-3 text-[12px] font-bold text-[#14181d] hover:bg-[var(--amber-strong)]"
          >
            <Icon name="check" size={14} />
            결정적 업무 보고·제안 보기
          </button>
        </div>
      )}

      {/* 직원 선택 */}
      {employees.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-5 text-center text-[11.5px] text-[var(--dim)]">
          재직 직원이 없어 대화할 직원이 없습니다.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar" role="group" aria-label="대화할 직원 선택">
            {employees.map((e) => {
              const active = e.id === selectedId;
              return (
                <button
                  key={e.id}
                  data-testid={`ai-emp-${e.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedId(e.id);
                    setError(null);
                  }}
                  className={`hud-btn flex h-11 min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[11.5px] font-bold ${
                    active
                      ? "border-[var(--amber)]/60 bg-[var(--amber)] text-[#14181d]"
                      : "border-white/10 bg-black/25 text-[var(--muted)] hover:text-white"
                  }`}
                >
                  <span>{e.name}</span>
                  <span className={`text-[9.5px] font-semibold ${active ? "text-[#14181d]/70" : "text-[var(--dim)]"}`}>
                    {e.rank} · {departmentLabel(e.department)}
                  </span>
                </button>
              );
            })}
          </div>

          {staff && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2" data-testid="ai-chat-staff-brief">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--text)]">
                <span>
                  {emp?.name ?? staff.name} {emp?.rank ?? staff.rank} · {departmentLabel(emp?.department ?? "office")} · {roleLabel(emp?.role ?? "production")}
                </span>
                <span className="rounded-md border border-white/12 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--muted)]">
                  {emp ? `성격 ${emp.personality} · 경력 ${emp.experience}개월` : "퇴사한 직원"}
                </span>
              </div>
              <div className="mt-0.5 text-[10.5px] text-[var(--muted)]">
                실제 상태 보고: {staff.headline}
              </div>
            </div>
          )}

          {/* 대화 내역 — 첫 말풍선은 결정적 업무 보고 */}
          <div ref={listRef} className="scroll-thin max-h-[170px] min-h-[76px] space-y-1.5 overflow-y-auto rounded-xl border border-white/8 bg-black/25 p-2" data-testid="ai-chat-messages">
            {staff && (
              <div data-testid="ai-chat-deterministic" className="rounded-lg border border-white/8 bg-white/[0.04] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[var(--muted)]">
                <div className="mb-0.5 text-[9.5px] font-bold text-[var(--cyan)]">결정적 업무 보고 · LLM 0회</div>
                <div className="whitespace-pre-line">{deterministicReply(staff).text.replace("[결정적 업무 보고]\n", "")}</div>
              </div>
            )}
            {msgs.map((m) => (
              <div
                key={m.id}
                data-testid={`ai-chat-msg-${m.role}`}
                data-source={m.source}
                className={`max-w-[92%] whitespace-pre-line rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed ${
                  m.role === "user"
                    ? "ml-auto border border-[var(--amber)]/35 bg-[var(--amber)]/10 text-[var(--text)]"
                    : "border border-white/10 bg-white/[0.05] text-[var(--text)]"
                }`}
              >
                {m.role === "assistant" && m.source === "llm" && (
                  <div className="mb-0.5 text-[9.5px] font-bold text-[var(--good)]">Gemini 응답</div>
                )}
                {m.text}
              </div>
            ))}
            {sending && (
              <div data-testid="ai-chat-sending" className="text-[10.5px] font-semibold text-[var(--muted)]">
                {emp?.name ?? "직원"}이(가) 답하는 중…
              </div>
            )}
          </div>

          {error && (
            <div data-testid="ai-chat-error" className="rounded-lg border border-[var(--bad)]/45 bg-[var(--bad)]/10 px-2.5 py-1.5 text-[10.5px] font-semibold leading-snug text-[var(--bad)]">
              {error}
            </div>
          )}

          {/* 질문 입력 */}
          <div className="flex items-center gap-2">
            <input
              data-testid="ai-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void send();
                }
              }}
              disabled={configured !== true || sending}
              placeholder={
                configured === true
                  ? `${emp?.name ?? "직원"}에게 질문 입력 (최대 600자)`
                  : configured === false
                    ? "LLM 미연결 — 결정적 보고만 제공됩니다"
                    : "연결 상태 확인 중…"
              }
              maxLength={600}
              className="h-11 min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/12 bg-black/30 px-3 text-[12px] text-[var(--text)] outline-none placeholder:text-[var(--dim)] disabled:opacity-55"
            />
            <button
              data-testid="ai-chat-send"
              onClick={() => void send()}
              disabled={configured !== true || sending || input.trim().length === 0}
              className="hud-btn flex h-11 min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl bg-[var(--amber)] px-3.5 text-[12px] font-bold text-[#14181d] hover:bg-[var(--amber-strong)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              전송
            </button>
          </div>
          <div className="text-[9.5px] leading-snug text-[var(--dim)]">
            AI 대화는 질문과 위 실제 상태 요약만 서버의 Gemini 모델로 보내며, 답장은 게임 데이터를 변경하지 않습니다. 현재 시각{" "}
            {aiTimeLabel(state)} · 실제 상태만 근거로 답합니다.
          </div>
        </>
      )}
    </div>
  );
}
