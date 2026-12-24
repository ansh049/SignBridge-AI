import { NextResponse } from "next/server";
import { verifyStaffBearer } from "@/lib/server/auth";
import { getDraft } from "@/lib/server/hitl-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifyStaffBearer(request.headers);
  if ("error" in auth) {
    return NextResponse.json({ detail: auth.error }, { status: auth.status });
  }
  const { id } = await context.params;
  const draft = getDraft(id);
  if (!draft) {
    return NextResponse.json({ detail: "Draft not found." }, { status: 404 });
  }
  return NextResponse.json(draft);
}
