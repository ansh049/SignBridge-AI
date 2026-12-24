import type {
  AgentWorkflowResult,
  HealthResponse,
  HitlDraft,
  TextToIslResponse,
  TranslationLanguageCode,
} from "./types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export interface StaffAuthStatus {
  configured: boolean;
  setup_required: boolean;
  source: "env" | "database" | "memory" | "unconfigured";
  default_admin_id: string;
}

export interface StaffSession {
  access_token: string;
  token_type: "bearer";
  expires_at: number;
  staff_id: string;
  role: "officer" | "staff" | "admin";
}

// Held strictly in JS module memory — never persisted to localStorage or sessionStorage.
let activeStaffToken: string | null = null;

export function setStaffToken(token: string | null): void {
  activeStaffToken = token;
}

export function getStaffToken(): string | null {
  return activeStaffToken;
}

function bearerHeaders(token?: string | null): HeadersInit {
  const value = token ?? activeStaffToken;
  if (!value) return {};
  return { Authorization: `Bearer ${value}` };
}

export async function fetchHealth(): Promise<HealthResponse> {
  const url = API_BASE_URL ? `${API_BASE_URL}/health` : "/api/health";
  const res = await fetch(url, { cache: "no-store" });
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

export async function fetchStaffAuthStatus(): Promise<StaffAuthStatus> {
  const res = await fetch(`${API_BASE_URL}/api/auth/status`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Auth status failed with status ${res.status}`);
  }
  return res.json() as Promise<StaffAuthStatus>;
}

export async function setupStaffAdmin(
  staffId: string,
  password: string
): Promise<StaffSession> {
  const res = await fetch(`${API_BASE_URL}/api/auth/setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ staff_id: staffId, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.detail === "string" ? err.detail : `HTTP ${res.status}`);
  }
  const session = (await res.json()) as StaffSession;
  setStaffToken(session.access_token);
  return session;
}

export async function loginStaff(
  staffId: string,
  role: "officer" | "staff" | "admin",
  password: string
): Promise<StaffSession> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ staff_id: staffId, role, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.detail === "string" ? err.detail : `HTTP ${res.status}`);
  }
  const session = (await res.json()) as StaffSession;
  setStaffToken(session.access_token);
  return session;
}

export async function logoutStaff(token?: string | null): Promise<void> {
  const value = token ?? activeStaffToken;
  setStaffToken(null);
  if (!value) return;
  await fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: bearerHeaders(value),
  }).catch(() => undefined);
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
    const err = await res.json().catch(() => ({}));
    throw new Error(
      typeof err.detail === "string" ? err.detail : `Draft creation failed with status ${res.status}`
    );
  }
  return res.json() as Promise<HitlDraft>;
}

export async function fetchDrafts(token?: string | null): Promise<HitlDraft[]> {
  const res = await fetch(`${API_BASE_URL}/api/drafts`, {
    cache: "no-store",
    headers: bearerHeaders(token),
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
  body: { comment?: string; edited_content?: Record<string, unknown> },
  token?: string | null
): Promise<HitlDraft> {
  const res = await fetch(`${API_BASE_URL}/api/drafts/${draftId}/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...bearerHeaders(token),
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
