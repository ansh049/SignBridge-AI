import { NextResponse } from "next/server";
import { runCopilotWorkflow } from "@/lib/server/copilot";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      glosses?: unknown;
      target_language?: unknown;
      session_id?: unknown;
      user_context?: unknown;
    };
    const glosses = Array.isArray(body.glosses)
      ? body.glosses.filter((g): g is string => typeof g === "string")
      : [];
    const targetLanguage = body.target_language === "hi" ? "hi" : "en";
    const sessionId = typeof body.session_id === "string" ? body.session_id : undefined;
    const userContext =
      body.user_context && typeof body.user_context === "object"
        ? (body.user_context as Record<string, string>)
        : {};
    const result = runCopilotWorkflow(glosses, targetLanguage, sessionId, userContext);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid copilot request." },
      { status: 400 }
    );
  }
}
