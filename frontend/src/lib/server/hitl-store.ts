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

export function listDrafts(): HitlDraft[] {
  const values = Array.from(draftsStore.values());
  values.forEach(checkExpiry);
  return values.reverse();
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
    session_id: payload.session_id.trim().slice(0, 64),
    draft_type: (payload.draft_type ?? "service_request").trim().slice(0, 64),
    draft_content: {
      service_type: payload.service_type.trim().slice(0, 120),
      description: payload.description.trim().slice(0, 2000),
      required_documents: (payload.required_documents ?? [])
        .map((d) => d.trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 25),
    },
    policy_evidence: (payload.policy_evidence ?? []).slice(0, 25),
    status: "pending_review",
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
    audit_events: [],
  };
  recordAudit(draft, "draft_created", "ticket_drafter_agent", {
    session_id: draft.session_id,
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
    comment: comment ? comment.slice(0, 1000) : null,
    edited: Boolean(editedContent),
  });
  return { draft };
}
