/**
 * FACTORY EMPIRE — Phase 9: 선택형 LLM 직원 대화 API
 *
 *  GET  /api/ai/chat  → { ok, configured, model, provider }
 *  POST /api/ai/chat  → { ok, reply } (GEMINI_API_KEY 가 서버 환경변수에 있을 때만)
 *
 *  - 키는 process.env.GEMINI_API_KEY 에서만 읽는다 — 파일·로그·응답에 절대 쓰지 않는다.
 *  - 키가 없으면 가짜 AI 답장을 절대 생성하지 않고 503 ai_not_configured 를 돌려준다.
 *  - 시스템 프롬프트에는 클라이언트가 실제 게임 상태에서 뽑아 보낸 요약 JSON 과
 *    직원 성격/직급/경력/기억(상태 요약의 직원 항목)만 주입한다.
 *    없는 수치 지어내기 금지 · 게임 데이터 임의 조작 금지(읽기 전용 자문) 명시.
 */
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "gemini-3.5-flash-lite";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_MESSAGE_LEN = 600;
const MAX_HISTORY_ITEMS = 10;
const MAX_STATE_JSON_LEN = 24_000;
const UPSTREAM_TIMEOUT_MS = 25_000;

const NO_STORE = { "Cache-Control": "no-store" };

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

interface EmployeeBrief {
  name?: string;
  rank?: string;
  role?: string;
  department?: string;
  personality?: string;
  experienceMonths?: number;
  skill?: number;
  satisfaction?: number;
  fatigue?: number;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cleanText(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max).trim() : "";
}

function buildSystemPrompt(employee: EmployeeBrief | null, state: unknown): string {
  const empLines = employee
    ? [
        `[담당 직원]`,
        `- 이름: ${cleanText(employee.name, 24) || "이름 없음"}`,
        `- 직급: ${cleanText(employee.rank, 12) || "미상"} · 직무: ${cleanText(employee.role, 24) || "미상"} · 부서: ${cleanText(employee.department, 24) || "미상"}`,
        `- 성격: ${cleanText(employee.personality, 12) || "미상"} · 경력: ${Number.isFinite(employee.experienceMonths) ? employee.experienceMonths : "미상"}개월`,
        `- 숙련도: ${Number.isFinite(employee.skill) ? employee.skill : "미상"} · 만족도: ${Number.isFinite(employee.satisfaction) ? employee.satisfaction : "미상"} · 피로도: ${Number.isFinite(employee.fatigue) ? employee.fatigue : "미상"}`,
        `- 기억: 위 값과 아래 [현재 게임 상태]의 employees 배열에 있는 이 직원 항목이 네가 아는 전부다. 기억에 없는 과거 일화를 지어내지 않는다.`,
      ]
    : [`[담당 직원] 재직 직원이 지정되지 않았다.`];

  return [
    "너는 제조 공장 경영 시뮬레이션 게임 「FACTORY EMPIRE」의 AI 직원 비서다.",
    "사용자는 공장 대표(플레이어)이고, 너는 실제 직원의 성격·직급·경력·현재 상태를 반영해 한국어로 짧고 실무적으로 답한다.",
    "반드시 지킬 규칙:",
    "1. 아래 [현재 게임 상태] JSON과 [담당 직원] 정보만 근거로 답한다. 거기에 없는 수치·사건·거래처·직원·날짜를 절대 지어내지 않는다.",
    "2. 수치를 말할 때는 JSON의 실제 값을 그대로 인용한다. 추정·반올림 조작·임의 가정 수치를 말하지 않는다.",
    "3. 정보가 JSON에 없으면 '현재 상태 정보에는 없다'고 솔직하게 답한다.",
    "4. 너는 게임 데이터를 직접 조작할 수 없다. 수리·발주·교육·급여 협상·납품·생산품 전환의 실행은 플레이어가 '업무 보고·제안' 탭에서 승인 버튼을 눌러야만 일어난다. 이미 실행된 척하지 않는다.",
    "5. 답변은 2~5문장, 필요한 경우 짧은 목록. 인사·잡담은 최소화하고 용건부터 말한다.",
    "",
    ...empLines,
    "",
    "[현재 게임 상태 JSON]",
    JSON.stringify(state),
  ].join("\n");
}

function parseEmployee(v: unknown): EmployeeBrief | null {
  if (!isObj(v)) return null;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
  return {
    name: cleanText(v.name, 24),
    rank: cleanText(v.rank, 12),
    role: cleanText(v.role, 24),
    department: cleanText(v.department, 24),
    personality: cleanText(v.personality, 12),
    experienceMonths: num(v.experienceMonths),
    skill: num(v.skill),
    satisfaction: num(v.satisfaction),
    fatigue: num(v.fatigue),
  };
}

export async function GET() {
  const configured = Boolean(process.env.GEMINI_API_KEY);
  return NextResponse.json(
    { ok: true, configured, provider: "gemini", model: MODEL },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        code: "ai_not_configured",
        message:
          "AI 대화가 연결되지 않았습니다 — 서버 환경변수 GEMINI_API_KEY가 설정되어 있지 않습니다. 지어낸 답장은 만들지 않습니다. ‘업무 보고·제안’ 탭의 실제 상태 기반 보고와 제안 승인은 그대로 동작합니다.",
      },
      { status: 503, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request", message: "요청 본문이 JSON이 아닙니다." }, { status: 400, headers: NO_STORE });
  }
  if (!isObj(body)) {
    return NextResponse.json({ ok: false, code: "bad_request", message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });
  }

  const message = cleanText(body.message, MAX_MESSAGE_LEN + 1);
  if (!message) {
    return NextResponse.json({ ok: false, code: "bad_request", message: "질문 내용이 비어 있습니다." }, { status: 400, headers: NO_STORE });
  }
  if (message.length > MAX_MESSAGE_LEN) {
    return NextResponse.json({ ok: false, code: "bad_request", message: `질문이 너무 깁니다 (최대 ${MAX_MESSAGE_LEN}자).` }, { status: 400, headers: NO_STORE });
  }

  const state = isObj(body.state) ? body.state : null;
  if (!state) {
    return NextResponse.json({ ok: false, code: "bad_request", message: "게임 상태 요약이 없습니다." }, { status: 400, headers: NO_STORE });
  }
  let stateJson: string;
  try {
    stateJson = JSON.stringify(state);
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request", message: "게임 상태 요약을 읽을 수 없습니다." }, { status: 400, headers: NO_STORE });
  }
  if (stateJson.length > MAX_STATE_JSON_LEN) {
    return NextResponse.json({ ok: false, code: "payload_too_large", message: "게임 상태 요약이 너무 큽니다." }, { status: 413, headers: NO_STORE });
  }

  const history: ChatTurn[] = [];
  if (Array.isArray(body.history)) {
    for (const h of body.history.slice(-MAX_HISTORY_ITEMS)) {
      if (!isObj(h)) continue;
      const text = cleanText(h.text, MAX_MESSAGE_LEN);
      if (!text) continue;
      history.push({ role: h.role === "assistant" ? "assistant" : "user", text });
    }
  }

  const employee = parseEmployee(body.employee);
  const system = buildSystemPrompt(employee, state);

  const contents = [
    ...history.map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: h.text }] })),
    { role: "user", parts: [{ text: message }] },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!upstream.ok) {
      // 키·요청 본문은 기록하지 않는다. 상태 코드와 원인 분류만 남긴다.
      let statusTag = "";
      try {
        const err = (await upstream.json()) as { error?: { status?: string } };
        statusTag = typeof err?.error?.status === "string" ? err.error.status : "";
      } catch {
        // ignore
      }
      return NextResponse.json(
        {
          ok: false,
          code: "ai_upstream_error",
          message: `AI 서비스 호출 실패 (HTTP ${upstream.status}${statusTag ? ` ${statusTag}` : ""}) — 답장을 지어내지 않았습니다.`,
        },
        { status: 502, headers: NO_STORE },
      );
    }
    const data = (await upstream.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const reply = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();
    if (!reply) {
      return NextResponse.json(
        { ok: false, code: "ai_empty_response", message: "AI가 빈 응답을 반환했습니다 — 답장을 지어내지 않았습니다." },
        { status: 502, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { ok: true, configured: true, provider: "gemini", model: MODEL, reply: reply.slice(0, 2000) },
      { status: 200, headers: NO_STORE },
    );
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        code: aborted ? "ai_timeout" : "ai_upstream_error",
        message: aborted
          ? "AI 응답 시간이 초과되었습니다 (25초) — 답장을 지어내지 않았습니다."
          : "AI 서비스에 연결하지 못했습니다 — 답장을 지어내지 않았습니다.",
      },
      { status: 502, headers: NO_STORE },
    );
  } finally {
    clearTimeout(timer);
  }
}
