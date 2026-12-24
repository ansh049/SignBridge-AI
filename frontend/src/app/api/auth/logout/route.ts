import { NextResponse } from "next/server";
import { revokeStaffToken, verifyStaffBearer } from "@/lib/server/auth";

export async function POST(request: Request) {
  const result = verifyStaffBearer(request.headers);
  if ("error" in result) {
    return NextResponse.json({ detail: result.error }, { status: result.status });
  }
  revokeStaffToken(result.jti, result.exp);
  return NextResponse.json({ revoked: true });
}
