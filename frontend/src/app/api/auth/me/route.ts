import { NextResponse } from "next/server";
import { verifyStaffBearer } from "@/lib/server/auth";

export async function GET(request: Request) {
  const result = verifyStaffBearer(request.headers);
  if ("error" in result) {
    return NextResponse.json({ detail: result.error }, { status: result.status });
  }
  return NextResponse.json({
    staff_id: result.staff_id,
    role: result.role,
    expires_at: result.exp,
  });
}
