import { NextResponse } from "next/server";
import { match } from "@/server/characters/match";

/** ?a= one digit per question. The same answers are always the same character, so it may be kept anywhere. */
export function GET(req: Request) {
  const found = match(new URL(req.url).searchParams.get("a") ?? "");
  if (!found) return NextResponse.json({ error: "Answer every question." }, { status: 400 });
  return NextResponse.json(found, { headers: { "Cache-Control": "public, max-age=3600" } });
}
