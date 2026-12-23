import { NextResponse } from "next/server";
import { getDraft, verifyStaffHeaders } from "@/lib/server/hitl-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifyStaffHeaders(request.headers);
  if (typeof auth !== "string") {
    return NextResponse.json({ detail: auth.error }, { status: auth.status });
  }
  const { id } = await context.params;
  const draft = getDraft(id);
  if (!draft) {
    return NextResponse.json({ detail: "Draft not found." }, { status: 404 });
  }
  return NextResponse.json(draft);
}
