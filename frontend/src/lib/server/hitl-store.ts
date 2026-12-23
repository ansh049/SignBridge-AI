import crypto from "node:crypto";
import type { HitlDraft } from "@/lib/types";

const FINAL_STATES = new Set([
  "approved",
  "edited",
  "rejected",
  "executed",
  "failed",
  "expired",
]);

const ALLOWED_ROLES = new Set(["officer", "staff", "admin"]);

const globalForDrafts = globalThis as unknown as {
  __signbridgeDrafts?: Map<string, HitlDraft>;
};

const draftsStore: Map<string, HitlDraft> =
  globalForDrafts.__signbridgeDrafts ?? new Map<string, HitlDraft>();
globalForDrafts.__signbridgeDrafts = draftsStore;

function recordAudit(
  draft: HitlDraft,
  eventType: string,
  actor: string,
  metadata: Record<string, unknown>
) {
  draft.audit_events.push({
    id: `AUD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    event_type: eventType,
    actor,
    resource_id: draft.id,
    metadata,
    timestamp: new Date().toISOString(),
  });
}

function checkExpiry(draft: HitlDraft) {
  if (draft.status === "pending_review" && Date.now() > Date.parse(draft.expires_at)) {
    draft.status = "expired";
    draft.updated_at = new Date().toISOString();
    recordAudit(draft, "draft_expired", "system", { reason: "30_min_wait_timeout" });
  }
}

export function verifyStaffHeaders(headers: Headers): string | { error: string; status: number } {
  const staffId = headers.get("x-staff-id")?.trim();
  const staffRole = headers.get("x-staff-role")?.trim().toLowerCase();
  if (!staffId || !staffRole) {
    return { error: "Missing staff authentication headers (X-Staff-Id, X-Staff-Role).", status: 401 };
  }
  if (!ALLOWED_ROLES.has(staffRole)) {
    return { error: "Insufficient role for HITL approval action.", status: 403 };
  }
  return staffId;
}

export function listDrafts(): HitlDraft[] {
  const values = Array.from(draftsStore.values());
  values.forEach(checkExpiry);
  return values;
}

export function getDraft(id: string): HitlDraft | null {
  const draft = draftsStore.get(id);
  if (!draft) return null;
  checkExpiry(draft);
  return draft;
}

export function createDraft(payload: {
  session_id: string;
  draft_type?: string;
  service_type: string;
  description: string;
  required_documents?: string[];
  policy_evidence?: Record<string, unknown>[];
}): HitlDraft {
  const now = new Date();
  const id = `DRF-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  const draft: HitlDraft = {
    id,
    session_id: payload.session_id,
    draft_type: payload.draft_type ?? "service_request",
    draft_content: {
      service_type: payload.service_type,
      description: payload.description,
      required_documents: payload.required_documents ?? [],
    },
    policy_evidence: payload.policy_evidence ?? [],
    status: "pending_review",
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
    audit_events: [],
  };
  recordAudit(draft, "draft_created", "ticket_drafter_agent", {
    session_id: payload.session_id,
  });
  draftsStore.set(id, draft);
  return draft;
}

export function applyDraftDecision(
  id: string,
  decision: "approved" | "edited" | "rejected",
  actor: string,
  comment?: string,
  editedContent?: Record<string, unknown>
): { draft?: HitlDraft; error?: string; status?: number } {
  const draft = getDraft(id);
  if (!draft) {
    return { error: "Draft not found.", status: 404 };
  }
  if (FINAL_STATES.has(draft.status)) {
    return {
      error: `Draft is already in final state '${draft.status}' and cannot be modified.`,
      status: 409,
    };
  }
  if (decision === "edited" && editedContent) {
    draft.draft_content = { ...draft.draft_content, ...editedContent };
  }
  draft.status = decision;
  draft.updated_at = new Date().toISOString();
  recordAudit(draft, `draft_${decision}`, actor, {
    comment: comment ?? null,
    edited: Boolean(editedContent),
  });
  return { draft };
}
