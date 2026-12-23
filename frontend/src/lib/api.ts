import type {
  AgentWorkflowResult,
  HealthResponse,
  HitlDraft,
  TextToIslResponse,
  TranslationLanguageCode,
} from "./types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export async function fetchHealth(): Promise<HealthResponse> {
  const url = API_BASE_URL ? `${API_BASE_URL}/health` : "/api/health";
  const res = await fetch(url, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Health check failed with status ${res.status}`);
  }
  return res.json() as Promise<HealthResponse>;
}

export async function translateTextToIsl(
  text: string,
  language: TranslationLanguageCode = "auto"
): Promise<TextToIslResponse> {
  const res = await fetch(`${API_BASE_URL}/api/text-to-isl`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      typeof err.detail === "string"
        ? err.detail
        : `Translation failed with status ${res.status}`
    );
  }
  return res.json() as Promise<TextToIslResponse>;
}

export async function askCopilot(
  glosses: string[],
  targetLanguage: "en" | "hi" = "en",
  sessionId?: string
): Promise<AgentWorkflowResult> {
  const res = await fetch(`${API_BASE_URL}/api/copilot/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      glosses,
      target_language: targetLanguage,
      session_id: sessionId,
    }),
  });
  if (!res.ok) {
    throw new Error(`Copilot request failed with status ${res.status}`);
  }
  return res.json() as Promise<AgentWorkflowResult>;
}

export async function createHitlDraft(payload: {
  session_id: string;
  service_type: string;
  description: string;
  required_documents: string[];
  policy_evidence: Record<string, unknown>[];
}): Promise<HitlDraft> {
  const res = await fetch(`${API_BASE_URL}/api/drafts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Draft creation failed with status ${res.status}`);
  }
  return res.json() as Promise<HitlDraft>;
}

export async function fetchDrafts(staffId: string, staffRole: string): Promise<HitlDraft[]> {
  const res = await fetch(`${API_BASE_URL}/api/drafts`, {
    cache: "no-store",
    headers: {
      "X-Staff-Id": staffId,
      "X-Staff-Role": staffRole,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.detail === "string" ? err.detail : `HTTP ${res.status}`);
  }
  return res.json() as Promise<HitlDraft[]>;
}

export async function decideDraft(
  draftId: string,
  action: "approve" | "edit" | "reject",
  staffId: string,
  staffRole: string,
  body: { comment?: string; edited_content?: Record<string, unknown> }
): Promise<HitlDraft> {
  const res = await fetch(`${API_BASE_URL}/api/drafts/${draftId}/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Staff-Id": staffId,
      "X-Staff-Role": staffRole,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.detail === "string" ? err.detail : `HTTP ${res.status}`);
  }
  return res.json() as Promise<HitlDraft>;
}

export { API_BASE_URL };
