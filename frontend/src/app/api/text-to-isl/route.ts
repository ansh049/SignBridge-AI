import { NextResponse } from "next/server";
import { translateTextToIsl, type LanguageCode } from "@/lib/server/text-to-isl";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { text?: unknown; language?: unknown };
    if (typeof body.text !== "string" || !body.text.trim()) {
      return NextResponse.json({ detail: "Input text must not be empty." }, { status: 422 });
    }
    const language: LanguageCode =
      body.language === "en" || body.language === "hi" ? body.language : "auto";
    const result = translateTextToIsl(body.text, language);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid translation request." },
      { status: 422 }
    );
  }
}
