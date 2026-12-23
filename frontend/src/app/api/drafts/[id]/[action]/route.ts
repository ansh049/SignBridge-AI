import { NextResponse } from "next/server";
import { applyDraftDecision, verifyStaffHeaders } from "@/lib/server/hitl-store";

const ACTION_MAP = {
  approve: "approved",
  edit: "edited",
  reject: "rejected",
} as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; action: string }> }
) {
  const auth = verifyStaffHeaders(request.headers);
  if (typeof auth !== "string") {
    return NextResponse.json({ detail: auth.error }, { status: auth.status });
  }
  const { id, action } = await context.params;
  if (!(action in ACTION_MAP)) {
    return NextResponse.json({ detail: "Unsupported draft action." }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    comment?: unknown;
    edited_content?: unknown;
  };
  const result = applyDraftDecision(
    id,
    ACTION_MAP[action as keyof typeof ACTION_MAP],
    auth,
    typeof body.comment === "string" ? body.comment : undefined,
    body.edited_content && typeof body.edited_content === "object"
      ? (body.edited_content as Record<string, unknown>)
      : undefined
  );
  if (result.error) {
    return NextResponse.json({ detail: result.error }, { status: result.status ?? 400 });
  }
  return NextResponse.json(result.draft);
}
