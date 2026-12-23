import { NextResponse, type NextRequest } from "next/server";
import type { NoteKind } from "@/lib/catalog-review";
import { limited } from "@/server/auth/rate-limit";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { createSuggestion, errorJson } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

const TYPES: NoteKind[] = ["work", "person", "publisher", "series"];

/**
 * "Suggest an edit" (book, author, publisher, series pages) → catalog.suggestion. Signed-in readers (D-066).
 * Catalog staff send staff notes (is_staff; "Note for the curator", series pages too).
 */
export async function POST(req: NextRequest) {
  const staff = await getStaff();
  const uid = staff?.user.id ?? (await getSessionUserId());
  if (!uid) return NextResponse.json({ error: "Sign in to suggest an edit." }, { status: 401 });
  const who = `u:${uid}`;
  const [max, day] = staff ? [60, 500] : [5, 30];
  if (await limited(`report:${who}`, { max, windowMs: 10 * 60 * 1000 }) || await limited(`report-day:${who}`, { max: day, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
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
      pos: b.pos,
      value: b.value ? String(b.value) : null,
      cover: typeof b.cover === "string" ? b.cover : null,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
