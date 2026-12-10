import { NextResponse, type NextRequest } from "next/server";
import type { NoteKind } from "@/lib/catalog-review";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { createSuggestion, errorJson } from "@/server/catalog/review";

const TYPES: NoteKind[] = ["work", "person", "publisher", "series"];

/**
 * "Suggest an edit / report a problem" (book, author, publisher pages) → catalog.suggestion.
 * Catalog staff send staff notes (is_staff; "Note for the curator", series pages too).
 */
export async function POST(req: NextRequest) {
  const staff = await getStaff();
  const uid = staff?.user.id ?? (await getSessionUserId());
  const who = uid ? `u:${uid}` : `ip:${clientIp(req)}`;
  const [max, day] = staff ? [60, 500] : [5, 30];
  if (limited(`report:${who}`, { max, windowMs: 10 * 60 * 1000 }) || limited(`report-day:${who}`, { max: day, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  if (!TYPES.includes(b.type)) return NextResponse.json({ error: "bad type" }, { status: 400 });
  try {
    await createSuggestion({
      type: b.type,
      id: String(b.id ?? ""),
      reason: String(b.reason ?? ""),
      target: b.target || null,
      note: b.note ? String(b.note) : null,
      reporter: uid,
      isStaff: !!staff,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
