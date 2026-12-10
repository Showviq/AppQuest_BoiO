import { NextResponse, type NextRequest } from "next/server";
import type { EntityKind } from "@/lib/catalog-review";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { createSuggestion, errorJson } from "@/server/catalog/review";

const TYPES: EntityKind[] = ["work", "person", "publisher"];

/** "Suggest an edit / report a problem" (book, author, publisher pages) → catalog.suggestion. */
export async function POST(req: NextRequest) {
  const uid = await getSessionUserId();
  const who = uid ? `u:${uid}` : `ip:${clientIp(req)}`;
  if (limited(`report:${who}`, { max: 5, windowMs: 10 * 60 * 1000 }) || limited(`report-day:${who}`, { max: 30, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  if (!TYPES.includes(b.type)) return NextResponse.json({ error: "bad type" }, { status: 400 });
  try {
    await createSuggestion({ type: b.type, id: String(b.id ?? ""), reason: String(b.reason ?? ""), target: b.target || null, note: b.note ? String(b.note) : null, reporter: uid });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
