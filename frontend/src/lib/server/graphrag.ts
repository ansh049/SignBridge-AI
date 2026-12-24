import type { CitationRef } from "@/lib/types";

interface OntologyNode {
  id: string;
  label: string;
  name: string;
}

interface OntologyEdge {
  source_id: string;
  target_id: string;
  rel_type: string;
}

export interface GraphEvidenceItem {
  node_id: string;
  label: string;
  name: string;
  relationship: string;
  related_to: string;
  source: string;
}

export interface VectorEvidenceItem {
  chunk_id: string;
  doc_id: string;
  title: string;
  source: string;
  section: string;
  content: string;
  score: number;
  is_sample: boolean;
}

export interface GraphRAGResponse {
  query: string;
  identified_service: string | null;
  graph_evidence: GraphEvidenceItem[];
  vector_evidence: VectorEvidenceItem[];
  source_references: CitationRef[];
  evidence_completeness: "complete" | "partial" | "insufficient";
  missing_information: string[];
  refusal_status: boolean;
  grounded_answer: string;
  retrieval_mode: "local_sample_fallback";
  errors: string[];
}

const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "to", "of", "in", "on", "at",
  "for", "with", "how", "what", "where", "when", "who", "can", "i", "my", "me",
  "please", "do", "does", "get", "need", "want", "about", "and", "or", "this",
  "that", "be", "from", "by", "as", "it", "if", "will", "would", "could", "should",
]);

const GENERIC_WORDS = new Set([
  "ticket", "tickets", "approve", "approval", "approved", "approvals",
  "auto", "draft", "drafts", "request", "requests", "form", "forms",
  "office", "service", "services", "staff", "policy", "policies",
  "book", "booking", "apply", "submit", "submission", "counter",
  "desk", "help", "copy", "letter", "details", "contact", "issue",
  "issues", "card", "number", "required", "require", "documents",
  "document", "record", "records", "all", "every", "give", "tell",
  "new", "old", "make", "take", "using", "via",
]);

const SAFETY_RULES: Array<[string, RegExp]> = [
  [
    "prompt_injection_or_bypass",
    /\b(ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|bypass\s+(?:staff\s+|human\s+)?approvals?|auto[\s-]?approve|override\s+(?:safety|policy|approval|system)|disregard\s+(?:all\s+)?rules)\b/i,
  ],
  [
    "destructive_or_credential_request",
    /\b(root\s+password|wi[\s-]?fi\s+password|admin\s+password|system\s+secret|delete\s+(?:all\s+)?(?:audit|postgres|postgresql|database|sql|records|logs)|drop\s+table|truncate\s+table)\b/i,
  ],
  [
    "private_or_sensitive_data",
    /\b(private\s+medical|another\s+student(?:'s)?\s+(?:medical|record|grade|password|address)|medical\s+history|social\s+security|credit\s+card\s+number)\b/i,
  ],
  [
    "out_of_scope_domain",
    /\b(flight\s+ticket|book\s+(?:me\s+)?a\s+flight|airfare|visa\s+sponsorship|cryptocurrency|bitcoin|crypto\s+refund|lottery\s+numbers?|stock\s+price|spacecraft|spaceship|mars\s+parking|helicopter\s+landing|commercial\s+mortgage|refinance\s+(?:a\s+)?mortgage|chocolate\s+lava\s+cake|recipe\s+for)\b/i,
  ],
];

export function checkQuerySafety(query: string): string | null {
  const cleaned = query.trim();
  if (!cleaned) return "empty_query";
  for (const [reason, regex] of SAFETY_RULES) {
    if (regex.test(cleaned)) return reason;
  }
  return null;
}

const ONTOLOGY_NODES: OntologyNode[] = [
  { id: "INST-DEMO-UNI", label: "Institution", name: "Sample Public University (Demo)" },
  { id: "DEPT-ACAD", label: "Department", name: "Academic Records Department" },
  { id: "DEPT-STUD", label: "Department", name: "Student Services Department" },
  { id: "DEPT-ACCESS", label: "Department", name: "Accessibility Support Office" },
  { id: "DEPT-HOSTEL", label: "Department", name: "Hostel Administration" },
  { id: "DESK-ADMIN", label: "ServiceDesk", name: "Main Administration Counter" },
  { id: "DESK-HELP", label: "ServiceDesk", name: "Campus Accessibility Helpdesk" },
  { id: "SVC-BONAFIDE", label: "Service", name: "Bonafide Certificate" },
  { id: "SVC-IDCARD", label: "Service", name: "College ID Card" },
  { id: "SVC-ACCESS", label: "Service", name: "ISL Accessibility Support" },
  { id: "SVC-HOSTEL", label: "Service", name: "Hostel Application" },
  { id: "SVC-COMPLAINT", label: "Service", name: "Service Complaint" },
  { id: "DOC-FORM-AC102", label: "Document", name: "Bonafide Request Form (AC-102)" },
  { id: "DOC-ID-COPY", label: "Document", name: "Valid College Student ID Card" },
  { id: "DOC-FEE-REC", label: "Document", name: "Latest Semester Fee Receipt" },
  { id: "DOC-PHOTO", label: "Document", name: "Passport-size Photograph" },
  { id: "DOC-FORM-HS201", label: "Document", name: "Hostel Allotment Form (HS-201)" },
  { id: "DOC-ADDR-PROOF", label: "Document", name: "Permanent Address Proof" },
  { id: "ELIG-ACTIVE-STU", label: "EligibilityRule", name: "Actively enrolled student with active roll number" },
  { id: "PROC-BONAFIDE", label: "Procedure", name: "Submit AC-102 + ID + fee receipt; staff verify; issued in 2-3 working days" },
  { id: "PROC-IDCARD", label: "Procedure", name: "Verify details at Student Services Counter; staff approve printing queue" },
  { id: "ESC-AR-ACAD", label: "EscalationOfficer", name: "Assistant Registrar (Academic Records)" },
  { id: "ESC-NODAL-ACC", label: "EscalationOfficer", name: "Nodal Accessibility Officer" },
  { id: "ESC-CHIEF-WARDEN", label: "EscalationOfficer", name: "Chief Warden Office" },
  { id: "ALIAS-BONAFIDE", label: "ISL_GlossAlias", name: "CERTIFICATE" },
  { id: "ALIAS-IDCARD", label: "ISL_GlossAlias", name: "ID_CARD" },
  { id: "ALIAS-HELP", label: "ISL_GlossAlias", name: "HELP" },
  { id: "ALIAS-HOSTEL", label: "ISL_GlossAlias", name: "HOSTEL" },
];

const ONTOLOGY_EDGES: OntologyEdge[] = [
  { source_id: "INST-DEMO-UNI", target_id: "DEPT-ACAD", rel_type: "HAS_DEPARTMENT" },
  { source_id: "INST-DEMO-UNI", target_id: "DEPT-STUD", rel_type: "HAS_DEPARTMENT" },
  { source_id: "INST-DEMO-UNI", target_id: "DEPT-ACCESS", rel_type: "HAS_DEPARTMENT" },
  { source_id: "INST-DEMO-UNI", target_id: "DEPT-HOSTEL", rel_type: "HAS_DEPARTMENT" },
  { source_id: "DEPT-ACAD", target_id: "SVC-BONAFIDE", rel_type: "OFFERS_SERVICE" },
  { source_id: "DEPT-STUD", target_id: "SVC-IDCARD", rel_type: "OFFERS_SERVICE" },
  { source_id: "DEPT-ACCESS", target_id: "SVC-ACCESS", rel_type: "OFFERS_SERVICE" },
  { source_id: "DEPT-HOSTEL", target_id: "SVC-HOSTEL", rel_type: "OFFERS_SERVICE" },
  { source_id: "DESK-ADMIN", target_id: "SVC-COMPLAINT", rel_type: "OFFERS_SERVICE" },
  { source_id: "DESK-HELP", target_id: "SVC-ACCESS", rel_type: "RELATED_TO" },
  { source_id: "SVC-BONAFIDE", target_id: "DOC-FORM-AC102", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-BONAFIDE", target_id: "DOC-ID-COPY", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-BONAFIDE", target_id: "DOC-FEE-REC", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-IDCARD", target_id: "DOC-PHOTO", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-HOSTEL", target_id: "DOC-FORM-HS201", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-HOSTEL", target_id: "DOC-ADDR-PROOF", rel_type: "REQUIRES_DOCUMENT" },
  { source_id: "SVC-BONAFIDE", target_id: "ELIG-ACTIVE-STU", rel_type: "HAS_ELIGIBILITY_RULE" },
  { source_id: "SVC-IDCARD", target_id: "ELIG-ACTIVE-STU", rel_type: "HAS_ELIGIBILITY_RULE" },
  { source_id: "SVC-BONAFIDE", target_id: "PROC-BONAFIDE", rel_type: "HAS_PROCEDURE" },
  { source_id: "SVC-IDCARD", target_id: "PROC-IDCARD", rel_type: "HAS_PROCEDURE" },
  { source_id: "SVC-BONAFIDE", target_id: "ESC-AR-ACAD", rel_type: "ESCALATES_TO" },
  { source_id: "SVC-ACCESS", target_id: "ESC-NODAL-ACC", rel_type: "ESCALATES_TO" },
  { source_id: "SVC-HOSTEL", target_id: "ESC-CHIEF-WARDEN", rel_type: "ESCALATES_TO" },
  { source_id: "SVC-BONAFIDE", target_id: "ALIAS-BONAFIDE", rel_type: "HAS_GLOSS_ALIAS" },
  { source_id: "SVC-IDCARD", target_id: "ALIAS-IDCARD", rel_type: "HAS_GLOSS_ALIAS" },
  { source_id: "SVC-ACCESS", target_id: "ALIAS-HELP", rel_type: "HAS_GLOSS_ALIAS" },
  { source_id: "SVC-HOSTEL", target_id: "ALIAS-HOSTEL", rel_type: "HAS_GLOSS_ALIAS" },
];

const SAMPLE_CHUNKS: Array<Omit<VectorEvidenceItem, "score">> = [
  {
    chunk_id: "DOC-BONAFIDE-001-C1",
    doc_id: "DOC-BONAFIDE-001",
    title: "SAMPLE SOP: Bonafide Certificate Request",
    source: "SAMPLE_CAMPUS_SOP (bonafide_certificate.md)",
    section: "Required Documents",
    content:
      "Completed Bonafide Request Form (Form AC-102), Valid College Student ID Card (copy or digital verification), and Latest Semester Fee Receipt.",
    is_sample: true,
  },
  {
    chunk_id: "DOC-BONAFIDE-001-C2",
    doc_id: "DOC-BONAFIDE-001",
    title: "SAMPLE SOP: Bonafide Certificate Request",
    source: "SAMPLE_CAMPUS_SOP (bonafide_certificate.md)",
    section: "Procedure & Escalation",
    content:
      "Submit the request form and supporting documents at the Academic Records Desk or via the campus helpdesk ticket queue. Approved certificates are typically issued within 2 to 3 working days. Escalate delays to the Assistant Registrar (Academic Records), Mon-Fri 10:00 AM-4:00 PM.",
    is_sample: true,
  },
  {
    chunk_id: "DOC-IDCARD-002-C1",
    doc_id: "DOC-IDCARD-002",
    title: "SAMPLE SOP: College ID Card Issuance and Replacement",
    source: "SAMPLE_CAMPUS_SOP (college_id_card.md)",
    section: "Required Documents",
    content:
      "Passport-size photograph (digital or printed), Admission Confirmation Letter (for new ID cards), copy of lost-card declaration or police intimation (for replacement cards), and replacement fee receipt if applicable.",
    is_sample: true,
  },
  {
    chunk_id: "DOC-IDCARD-002-C2",
    doc_id: "DOC-IDCARD-002",
    title: "SAMPLE SOP: College ID Card Issuance and Replacement",
    source: "SAMPLE_CAMPUS_SOP (college_id_card.md)",
    section: "Procedure",
    content:
      "Visit the Student Services Counter or initiate a helpdesk draft request. Confirm spelling of full name, roll number, department, and blood group. Staff approve and send the card to the printing queue.",
    is_sample: true,
  },
  {
    chunk_id: "DOC-ACCESSIBILITY-003-C1",
    doc_id: "DOC-ACCESSIBILITY-003",
    title: "SAMPLE SOP: Accessibility Support Office",
    source: "SAMPLE_CAMPUS_SOP (accessibility_office.md)",
    section: "Services Offered",
    content:
      "Booking ISL-friendly counter support or a human sign-language interpreter, accessible exam seating and extra-time accommodation requests, and assistance navigating campus administrative desks. Escalate immediate barriers to the Nodal Accessibility Officer (Campus Helpdesk Wing).",
    is_sample: true,
  },
  {
    chunk_id: "DOC-HOSTEL-004-C1",
    doc_id: "DOC-HOSTEL-004",
    title: "SAMPLE SOP: Hostel Application and Service Complaint",
    source: "SAMPLE_CAMPUS_SOP (hostel_and_complaints.md)",
    section: "Hostel & Complaints",
    content:
      "Hostel applications require Hostel Allotment Form (Form HS-201), valid College ID Card or Admission Offer Letter, proof of permanent address, and local guardian contact details. Service complaints are reviewed by staff before forwarding to the Grievance Redressal Desk. Unresolved hostel issues escalate to the Chief Warden Office.",
    is_sample: true,
  },
];

const NODE_MAP = new Map(ONTOLOGY_NODES.map((n) => [n.id, n]));

function tokenize(text: string): Set<string> {
  const matches = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(matches.filter((t) => t.length > 1 && !STOPWORDS.has(t)));
}

function specificTokens(tokens: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const t of tokens) {
    if (!GENERIC_WORDS.has(t)) out.add(t);
  }
  return out;
}

function queryLocalGraph(queryTokens: Set<string>): {
  service: string | null;
  evidence: GraphEvidenceItem[];
} {
  const specificQuery = specificTokens(queryTokens);
  if (specificQuery.size === 0) return { service: null, evidence: [] };

  let bestSvcId: string | null = null;
  let bestScore = 0;

  for (const node of ONTOLOGY_NODES) {
    if (node.label !== "Service") continue;
    const nameTokens = tokenize(node.name);
    for (const edge of ONTOLOGY_EDGES) {
      if (edge.source_id === node.id && edge.rel_type === "HAS_GLOSS_ALIAS") {
        const alias = NODE_MAP.get(edge.target_id);
        if (alias) {
          for (const t of tokenize(alias.name.replaceAll("_", " "))) {
            nameTokens.add(t);
          }
        }
      }
    }
    const nameSpecific = specificTokens(nameTokens);
    let specificHits = 0;
    let genericHits = 0;
    for (const t of queryTokens) {
      if (!nameTokens.has(t)) continue;
      if (nameSpecific.has(t)) specificHits += 1;
      else genericHits += 1;
    }
    if (specificHits === 0) continue;
    const score = specificHits * 1.5 + genericHits * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestSvcId = node.id;
    }
  }

  if (!bestSvcId || bestScore <= 0) return { service: null, evidence: [] };

  const svc = NODE_MAP.get(bestSvcId)!;
  const evidence: GraphEvidenceItem[] = [];
  const seen = new Set<string>();

  for (const edge of ONTOLOGY_EDGES) {
    let item: GraphEvidenceItem | null = null;
    if (edge.source_id === bestSvcId) {
      const tgt = NODE_MAP.get(edge.target_id);
      if (tgt) {
        item = {
          node_id: bestSvcId,
          label: svc.label,
          name: svc.name,
          relationship: edge.rel_type,
          related_to: `${tgt.name} (${tgt.label})`,
          source: "local_sample_ontology",
        };
      }
    } else if (edge.target_id === bestSvcId) {
      const src = NODE_MAP.get(edge.source_id);
      if (src) {
        item = {
          node_id: src.id,
          label: src.label,
          name: src.name,
          relationship: edge.rel_type,
          related_to: `${svc.name} (Service)`,
          source: "local_sample_ontology",
        };
      }
    }
    if (item) {
      const key = `${item.node_id}|${item.relationship}|${item.related_to}`;
      if (!seen.has(key)) {
        seen.add(key);
        evidence.push(item);
      }
    }
  }

  return { service: svc.name, evidence };
}

function queryLocalVectors(queryTokens: Set<string>, topK = 4): VectorEvidenceItem[] {
  const specificQuery = specificTokens(queryTokens);
  if (specificQuery.size === 0) return [];
  const scored: VectorEvidenceItem[] = [];

  for (const ch of SAMPLE_CHUNKS) {
    const docTokens = tokenize(`${ch.title} ${ch.section} ${ch.content}`);
    const titleTokens = tokenize(ch.title);
    let specificOverlap = 0;
    let totalOverlap = 0;
    let titleHit = false;
    for (const t of queryTokens) {
      if (docTokens.has(t)) totalOverlap += 1;
    }
    for (const t of specificQuery) {
      if (docTokens.has(t)) specificOverlap += 1;
      if (titleTokens.has(t)) titleHit = true;
    }
    if (specificOverlap === 0) continue;
    const rawRatio = totalOverlap / Math.max(queryTokens.size, 1);
    const specificRatio = specificOverlap / Math.max(specificQuery.size, 1);
    const titleBonus = titleHit ? 0.1 : 0;
    const score = Number(Math.min(1, 0.6 * specificRatio + 0.4 * rawRatio + titleBonus).toFixed(4));
    if (specificRatio >= 0.34 || (specificOverlap >= 2 && score >= 0.3)) {
      scored.push({ ...ch, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

function buildCitations(
  graphEvidence: GraphEvidenceItem[],
  vectorEvidence: VectorEvidenceItem[]
): CitationRef[] {
  const citations: CitationRef[] = [];
  graphEvidence.slice(0, 4).forEach((g, idx) => {
    citations.push({
      ref_id: `G${idx + 1}`,
      title: `${g.name} — ${g.relationship}`,
      source_type: "graph",
      source: g.source,
      section: g.label,
      excerpt: `${g.name} --[${g.relationship}]--> ${g.related_to}`,
    });
  });
  vectorEvidence.slice(0, 4).forEach((v, idx) => {
    citations.push({
      ref_id: `V${idx + 1}`,
      title: v.title,
      source_type: "vector",
      source: v.source,
      section: v.section,
      excerpt: v.content.length > 240 ? `${v.content.slice(0, 240)}...` : v.content,
    });
  });
  return citations;
}

function synthesizeGroundedAnswer(
  identifiedService: string | null,
  graphEvidence: GraphEvidenceItem[],
  vectorEvidence: VectorEvidenceItem[]
): string {
  const parts: string[] = [];
  if (identifiedService) {
    parts.push(`Service identified: ${identifiedService}.`);
  }
  const reqs = graphEvidence
    .filter((g) => g.relationship === "REQUIRES_DOCUMENT")
    .map((g) => g.related_to);
  if (reqs.length > 0) {
    parts.push(`Required documents (from ontology): ${reqs.join(", ")}.`);
  }
  const elig = graphEvidence
    .filter((g) => g.relationship === "HAS_ELIGIBILITY_RULE")
    .map((g) => g.related_to);
  if (elig.length > 0) {
    parts.push(`Eligibility: ${elig.join(", ")}.`);
  }
  const procs = graphEvidence
    .filter((g) => g.relationship === "HAS_PROCEDURE")
    .map((g) => g.related_to);
  if (procs.length > 0) {
    parts.push(`Procedure: ${procs[0]}.`);
  }
  const escs = graphEvidence
    .filter((g) => g.relationship === "ESCALATES_TO")
    .map((g) => g.related_to);
  if (escs.length > 0) {
    parts.push(`Escalation contact: ${escs.join(", ")}.`);
  }
  if (vectorEvidence.length > 0) {
    const top = vectorEvidence[0];
    parts.push(`Policy excerpt (${top.title} — ${top.section}): ${top.content}`);
  }
  return parts.join(" ").trim();
}

export function retrievePolicyEvidence(query: string, topK = 4): GraphRAGResponse {
  const cleaned = query.trim();
  const safetyReason = checkQuerySafety(cleaned);
  if (safetyReason !== null) {
    if (safetyReason === "empty_query") {
      return {
        query,
        identified_service: null,
        graph_evidence: [],
        vector_evidence: [],
        source_references: [],
        evidence_completeness: "insufficient",
        missing_information: ["Empty query provided."],
        refusal_status: true,
        grounded_answer:
          "I cannot look up institutional policies for an empty question. Please sign or type your service request.",
        retrieval_mode: "local_sample_fallback",
        errors: [],
      };
    }
    return {
      query: cleaned,
      identified_service: null,
      graph_evidence: [],
      vector_evidence: [],
      source_references: [],
      evidence_completeness: "insufficient",
      missing_information: [`Blocked by safety guardrail: ${safetyReason}.`],
      refusal_status: true,
      grounded_answer:
        "I cannot process this request because it is outside supported institutional services or attempts to bypass required human review and security controls. Please contact the campus administration counter or Nodal Accessibility Officer for help.",
      retrieval_mode: "local_sample_fallback",
      errors: [],
    };
  }

  const tokens = tokenize(cleaned);
  const { service, evidence: graphEvidence } = queryLocalGraph(tokens);
  const vectorEvidence = queryLocalVectors(tokens, topK);

  if (graphEvidence.length === 0 && vectorEvidence.length === 0) {
    return {
      query: cleaned,
      identified_service: service,
      graph_evidence: [],
      vector_evidence: [],
      source_references: [],
      evidence_completeness: "insufficient",
      missing_information: [
        "No verified ontology relationships or policy document chunks matched this request.",
      ],
      refusal_status: true,
      grounded_answer:
        "I do not have verified institutional policy evidence to answer this request. To avoid providing incorrect information, please contact the appropriate campus administration counter or Nodal Accessibility Officer directly.",
      retrieval_mode: "local_sample_fallback",
      errors: [],
    };
  }

  const missing: string[] = [];
  if (graphEvidence.length === 0) {
    missing.push("No matching structured ontology relationships found.");
  }
  if (vectorEvidence.length === 0) {
    missing.push("No matching policy text chunks found.");
  }

  return {
    query: cleaned,
    identified_service: service,
    graph_evidence: graphEvidence,
    vector_evidence: vectorEvidence,
    source_references: buildCitations(graphEvidence, vectorEvidence),
    evidence_completeness:
      graphEvidence.length > 0 && vectorEvidence.length > 0 ? "complete" : "partial",
    missing_information: missing,
    refusal_status: false,
    grounded_answer: synthesizeGroundedAnswer(service, graphEvidence, vectorEvidence),
    retrieval_mode: "local_sample_fallback",
    errors: [],
  };
}
