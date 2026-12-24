import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  loginStaff,
  type StaffRole,
} from "@/lib/server/auth";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`auth-login:${ip}`, 10)) {
    return NextResponse.json({ detail: "Too many login attempts. Try again shortly." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    staff_id?: unknown;
    role?: unknown;
    password?: unknown;
  };
  if (typeof body.staff_id !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ detail: "staff_id and password are required." }, { status: 422 });
  }
  const role = (typeof body.role === "string" ? body.role.toLowerCase() : "officer") as StaffRole;
  const result = loginStaff(body.staff_id, role, body.password);
  if (result.error || !result.token || !result.claims) {
    return NextResponse.json({ detail: result.error ?? "Login failed." }, { status: result.status ?? 401 });
  }
  return NextResponse.json({
    access_token: result.token,
    token_type: "bearer",
    expires_at: result.claims.exp,
    staff_id: result.claims.staff_id,
    role: result.claims.role,
  });
}
