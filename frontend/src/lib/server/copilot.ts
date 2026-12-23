import crypto from "node:crypto";
import type { AgentWorkflowResult, TicketDraftResult } from "@/lib/types";
import { retrievePolicyEvidence } from "./graphrag";

const GLOSS_ALIAS_MAP: Record<string, string> = {
  CERT: "CERTIFICATE",
  BONAFIDE: "BONAFIDE CERTIFICATE",
  ID: "ID CARD",
  ID_CARD: "ID CARD",
  ACC: "ACCESSIBILITY OFFICE",
  ACCESSIBILITY: "ACCESSIBILITY OFFICE",
  DOCS: "DOCUMENT",
  DOC: "DOCUMENT",
  REQ: "REQUEST",
  APP: "APPLICATION",
};

function shortId(prefix: string, bytes = 5): string {
  return `${prefix}-${crypto.randomBytes(bytes).toString("hex").toUpperCase()}`;
}

function normalizeGlosses(glosses: string[]): string[] {
  const out: string[] = [];
  for (const raw of glosses) {
    const tok = raw.trim().toUpperCase();
    if (!tok || tok === "UNKNOWN") continue;
    const expanded = GLOSS_ALIAS_MAP[tok] ?? tok;
    const last = out[out.length - 1];
    if (last && expanded.endsWith(` ${last}`)) {
      out[out.length - 1] = expanded;
    } else if (last && last.endsWith(` ${expanded}`)) {
      continue;
    } else if (last && last === expanded) {
      continue;
    } else {
      out.push(expanded);
    }
  }
  return out;
}

function detectIntent(
  tokens: string[]
): "policy_inquiry" | "service_request" | "complaint" | "unclear" {
  if (tokens.length === 0) return "unclear";
  const joined = tokens.join(" ").toLowerCase();
  if (["complaint", "issue", "problem", "broken", "grievance"].some((w) => joined.includes(w))) {
    return "complaint";
  }
  if (
    ["need", "apply", "request", "replace", "submit", "book", "certificate", "id card", "hostel"].some(
      (w) => joined.includes(w)
    )
  ) {
    return "service_request";
  }
  return "policy_inquiry";
}

export function runCopilotWorkflow(
  glosses: string[],
  targetLanguage: "en" | "hi" = "en",
  sessionId?: string,
  userContext: Record<string, string> = {}
): AgentWorkflowResult {
  const started = performance.now();
  const wfId = shortId("WF", 5);
  const sid = sessionId || shortId("SES", 4);

  const modelsRouted = {
    gloss_normalizer: "local-deterministic-rules",
    policy_graphrag: "local-sample-graphrag",
    ticket_drafter: "local-deterministic-rules",
  };

  const cleaned = normalizeGlosses(glosses);
  if (cleaned.length === 0) {
    const question =
      targetLanguage === "hi"
        ? "कृपया अपना संकेत फिर से स्पष्ट रूप से दिखाएं।"
        : "Please repeat your sign sequence clearly so I can understand your request.";
    return {
      workflow_id: wfId,
      session_id: sid,
      status: "needs_clarification",
      models_routed: modelsRouted,
      normalization: {
        original_glosses: glosses,
        cleaned_glosses: [],
        normalized_sentence: "",
        detected_intent: "unclear",
        target_language: targetLanguage,
        missing_information: ["No valid ISL gloss tokens were received."],
        clarification_required: true,
        clarification_question: question,
      },
      final_answer: question,
      citations: [],
      trace_duration_ms: Number((performance.now() - started).toFixed(2)),
      errors: [],
    };
  }

  const intent = detectIntent(cleaned);
  const phrase = cleaned.map((t) => t.toLowerCase()).join(" ");
  let sentence: string;
  if (targetLanguage === "hi") {
    sentence = `उपयोगकर्ता का अनुरोध: ${phrase}.`;
  } else if (intent === "service_request") {
    sentence = `I would like to request assistance regarding: ${phrase}.`;
  } else if (intent === "complaint") {
    sentence = `I would like to raise a service complaint regarding: ${phrase}.`;
  } else {
    sentence = `Information needed about: ${phrase}.`;
  }

  const missing: string[] = [];
  if (
    cleaned.length === 1 &&
    ["HELP", "PLEASE", "NEED", "REQUEST", "OFFICE"].includes(cleaned[0])
  ) {
    missing.push("Please specify which service or document you need help with.");
  }

  const normalization = {
    original_glosses: glosses,
    cleaned_glosses: cleaned,
    normalized_sentence: sentence,
    detected_intent: intent,
    target_language: targetLanguage,
    missing_information: missing,
    clarification_required: missing.length > 0,
    clarification_question: missing[0] ?? null,
  };

  if (normalization.clarification_required) {
    return {
      workflow_id: wfId,
      session_id: sid,
      status: "needs_clarification",
      models_routed: modelsRouted,
      normalization,
      final_answer: normalization.clarification_question ?? "Please clarify your request.",
      citations: [],
      trace_duration_ms: Number((performance.now() - started).toFixed(2)),
      errors: [],
    };
  }

  const ragRes = retrievePolicyEvidence(sentence || cleaned.join(" "));
  const requiredDocs = ragRes.graph_evidence
    .filter((g) => g.relationship === "REQUIRES_DOCUMENT")
    .map((g) => g.related_to);

  const policy = {
    query: ragRes.query,
    identified_service: ragRes.identified_service,
    evidence_completeness: ragRes.evidence_completeness,
    refusal_status: ragRes.refusal_status,
    grounded_answer: ragRes.grounded_answer,
    source_references: ragRes.source_references,
    required_documents: requiredDocs,
    missing_information: ragRes.missing_information,
    retrieval_mode: ragRes.retrieval_mode,
  };

  let ticketDraft: TicketDraftResult;
  if (policy.refusal_status) {
    ticketDraft = {
      draft_created: false,
      status: "blocked_no_evidence",
      required_documents: [],
      missing_fields: [],
      policy_reference_ids: [],
      human_approval_required: true,
      reason:
        "Ticket drafting blocked because no verified institutional policy evidence was found.",
    };
    return {
      workflow_id: wfId,
      session_id: sid,
      status: "refused",
      models_routed: modelsRouted,
      normalization,
      policy,
      ticket_draft: ticketDraft,
      final_answer: policy.grounded_answer,
      citations: [],
      trace_duration_ms: Number((performance.now() - started).toFixed(2)),
      errors: [],
    };
  }

  if (intent !== "service_request" && intent !== "complaint") {
    ticketDraft = {
      draft_created: false,
      status: "not_required",
      service_type: policy.identified_service,
      required_documents: policy.required_documents,
      missing_fields: [],
      policy_reference_ids: policy.source_references.map((c) => c.ref_id),
      human_approval_required: false,
      reason: "Informational policy inquiry does not require an official ticket draft.",
    };
  } else {
    const missingFields = ["applicant_id", "contact_info"].filter((f) => !userContext[f]);
    ticketDraft = {
      draft_created: true,
      draft_id: shortId("DRF", 5),
      status: "pending_review",
      service_type: policy.identified_service ?? "General Campus Service",
      description: sentence,
      required_documents: policy.required_documents,
      missing_fields: missingFields,
      policy_reference_ids: policy.source_references.map((c) => c.ref_id),
      human_approval_required: true,
      reason:
        "Structured draft prepared. Authorized staff approval is required before execution.",
    };
  }

  return {
    workflow_id: wfId,
    session_id: sid,
    status: "completed",
    models_routed: modelsRouted,
    normalization,
    policy,
    ticket_draft: ticketDraft,
    final_answer: policy.grounded_answer,
    citations: policy.source_references,
    trace_duration_ms: Number((performance.now() - started).toFixed(2)),
    errors: [],
  };
}
