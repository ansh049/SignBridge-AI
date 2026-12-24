import { NextResponse } from "next/server";
import { getAuthStatus } from "@/lib/server/auth";

export async function GET() {
  return NextResponse.json(getAuthStatus());
}
