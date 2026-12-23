export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  stage: string;
  timestamp: string;
}

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export interface LandmarkFrame {
  left_hand: LandmarkPoint[] | null;
  right_hand: LandmarkPoint[] | null;
  pose: LandmarkPoint[] | null;
  auto_fix_handedness?: boolean;
}

export interface SignCandidate {
  label: string;
  confidence: number;
}

export interface ShapFactor {
  feature: string;
  value: number;
  shap_impact: number;
}

export interface ReliabilityAudit {
  reliability_status: "reliable" | "uncertain";
  unreliable_probability: number;
  repeat_recommended: boolean;
  explanation: string;
  top_factors: ShapFactor[];
  auditor_source: string;
}

export interface SignPredictionMessage {
  type: "prediction";
  session_id?: string | null;
  predicted_sign: string;
  confidence: number;
  top_k: SignCandidate[];
  reliability: ReliabilityAudit;
  stabilized_label: string | null;
  token_accepted: boolean;
  gloss_sequence: string[];
  latency_ms: {
    preprocess: number;
    inference: number;
    total: number;
  };
  stats: Record<string, number>;
  model_loaded: boolean;
}

export type SignMatchType = "exact" | "synonym" | "fingerspell" | "unavailable";

export interface SignItem {
  gloss: string;
  original_token: string;
  match_type: SignMatchType;
  source: string | null;
  video_url: string | null;
  asset_available: boolean;
  letters: string[];
}

export type TranslationLanguageCode =
  | "auto"
  | "en"
  | "hi"
  | "bn"
  | "ta"
  | "te"
  | "mr"
  | "gu"
  | "kn"
  | "ml"
  | "pa"
  | "ur"
  | "es"
  | "fr";

export interface TextToIslResponse {
  source_text: string;
  detected_language: string;
  detected_language_name?: string;
  normalized_text: string;
  gloss_sequence: string[];
  sign_items: SignItem[];
  nlp_engine: string;
  disclaimer: string;
}

export interface CitationRef {
  ref_id: string;
  title: string;
  source_type: "graph" | "vector";
  source: string;
  section?: string | null;
  excerpt: string;
}

export interface TicketDraftResult {
  draft_created: boolean;
  draft_id?: string | null;
  status: "pending_review" | "not_required" | "blocked_no_evidence";
  service_type?: string | null;
  description?: string | null;
  required_documents: string[];
  missing_fields: string[];
  policy_reference_ids: string[];
  human_approval_required: boolean;
  reason: string;
}

export interface AgentWorkflowResult {
  workflow_id: string;
  session_id: string;
  status: "completed" | "needs_clarification" | "refused" | "failed";
  models_routed: Record<string, string>;
  normalization: {
    original_glosses: string[];
    cleaned_glosses: string[];
    normalized_sentence: string;
    detected_intent: string;
    target_language: "en" | "hi";
    missing_information: string[];
    clarification_required: boolean;
    clarification_question?: string | null;
  };
  policy?: {
    query: string;
    identified_service?: string | null;
    evidence_completeness: string;
    refusal_status: boolean;
    grounded_answer: string;
    source_references: CitationRef[];
    required_documents: string[];
    missing_information: string[];
    retrieval_mode: string;
  } | null;
  ticket_draft?: TicketDraftResult | null;
  final_answer: string;
  citations: CitationRef[];
  trace_duration_ms: number;
  errors: string[];
}

export type HitlDraftStatus =
  | "pending_review"
  | "approved"
  | "edited"
  | "rejected"
  | "executed"
  | "failed"
  | "expired";

export interface HitlDraft {
  id: string;
  session_id: string;
  draft_type: string;
  draft_content: {
    service_type?: string;
    description?: string;
    required_documents?: string[];
    [key: string]: unknown;
  };
  policy_evidence: Record<string, unknown>[];
  status: HitlDraftStatus;
  created_at: string;
  updated_at: string;
  expires_at: string;
  audit_events: {
    id: string;
    event_type: string;
    actor: string;
    resource_id: string;
    metadata: Record<string, unknown>;
    timestamp: string;
  }[];
}
