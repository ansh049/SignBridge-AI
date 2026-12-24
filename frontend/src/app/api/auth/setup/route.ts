import { NextResponse } from "next/server";
import { checkRateLimit, claimFirstAdmin, getClientIp } from "@/lib/server/auth";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`auth-setup:${ip}`, 5)) {
    return NextResponse.json({ detail: "Too many setup attempts. Try again shortly." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    staff_id?: unknown;
    password?: unknown;
  };
  if (typeof body.staff_id !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ detail: "staff_id and password are required." }, { status: 422 });
  }
  const result = claimFirstAdmin(body.staff_id, body.password);
  if (result.error || !result.token || !result.claims) {
    return NextResponse.json({ detail: result.error ?? "Setup failed." }, { status: result.status ?? 400 });
  }
  return NextResponse.json(
    {
      access_token: result.token,
      token_type: "bearer",
      expires_at: result.claims.exp,
      staff_id: result.claims.staff_id,
      role: result.claims.role,
    },
    { status: 201 }
  );
}
