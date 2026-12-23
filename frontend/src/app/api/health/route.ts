import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "SignBridge AI (Built-in Next.js API)",
    version: "0.1.0",
    environment: process.env.NODE_ENV ?? "development",
    stage: "embedded-local-mode",
    timestamp: new Date().toISOString(),
  });
}
