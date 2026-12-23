import { NextResponse } from "next/server";
import {
  translateTextToIsl,
  VALID_LANG_CODES,
  type LanguageCode,
} from "@/lib/server/text-to-isl";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { text?: unknown; language?: unknown };
    if (typeof body.text !== "string" || !body.text.trim()) {
      return NextResponse.json({ detail: "Input text must not be empty." }, { status: 422 });
    }
    const rawLang = typeof body.language === "string" ? body.language.toLowerCase() : "auto";
    const language: LanguageCode = VALID_LANG_CODES.has(rawLang)
      ? (rawLang as LanguageCode)
      : "auto";
    const result = translateTextToIsl(body.text, language);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid translation request." },
      { status: 422 }
    );
  }
}
