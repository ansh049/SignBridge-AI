import { NextResponse } from "next/server";
import { createDraft, listDrafts, verifyStaffHeaders } from "@/lib/server/hitl-store";

export async function GET(request: Request) {
  const auth = verifyStaffHeaders(request.headers);
  if (typeof auth !== "string") {
    return NextResponse.json({ detail: auth.error }, { status: auth.status });
  }
  return NextResponse.json(listDrafts());
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      session_id?: unknown;
      draft_type?: unknown;
      service_type?: unknown;
      description?: unknown;
      required_documents?: unknown;
      policy_evidence?: unknown;
    };
    if (
      typeof body.session_id !== "string" ||
      !body.session_id.trim() ||
      typeof body.service_type !== "string" ||
      !body.service_type.trim() ||
      typeof body.description !== "string" ||
      !body.description.trim()
    ) {
      return NextResponse.json(
        { detail: "session_id, service_type, and description are required." },
        { status: 422 }
      );
    }
    const draft = createDraft({
      session_id: body.session_id,
      draft_type: typeof body.draft_type === "string" ? body.draft_type : "service_request",
      service_type: body.service_type,
      description: body.description,
      required_documents: Array.isArray(body.required_documents)
        ? body.required_documents.filter((d): d is string => typeof d === "string")
        : [],
      policy_evidence: Array.isArray(body.policy_evidence)
        ? (body.policy_evidence as Record<string, unknown>[])
        : [],
    });
    return NextResponse.json(draft, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid draft payload." },
      { status: 400 }
    );
  }
}
