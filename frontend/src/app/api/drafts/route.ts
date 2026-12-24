import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifyStaffBearer } from "@/lib/server/auth";
import { createDraft, listDrafts } from "@/lib/server/hitl-store";

export async function GET(request: Request) {
  const auth = verifyStaffBearer(request.headers);
  if ("error" in auth) {
    return NextResponse.json({ detail: auth.error }, { status: auth.status });
  }
  return NextResponse.json(listDrafts());
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`drafts-create:${ip}`, 20)) {
    return NextResponse.json(
      { detail: "Too many draft submissions. Please wait a moment and try again." },
      { status: 429 }
    );
  }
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
      body.session_id.length > 64 ||
      typeof body.service_type !== "string" ||
      !body.service_type.trim() ||
      body.service_type.length > 120 ||
      typeof body.description !== "string" ||
      !body.description.trim() ||
      body.description.length > 2000
    ) {
      return NextResponse.json(
        { detail: "Valid session_id, service_type, and description are required." },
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
        ? (body.policy_evidence.filter(
            (e): e is Record<string, unknown> => Boolean(e) && typeof e === "object"
          ) as Record<string, unknown>[])
        : [],
    });
    return NextResponse.json(draft, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Invalid draft payload." }, { status: 400 });
  }
}
