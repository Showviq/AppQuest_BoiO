import { NextResponse, type NextRequest } from "next/server";
import { limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { errorJson, ownerEdit } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

/** A verified author / publisher edits safe fields of their own book (applied now, spot-checked later). */
export async function POST(req: NextRequest) {
  const uid = await getSessionUserId();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (await limited(`owner-edit:${uid}`, { max: 30, windowMs: 3600 * 1000 }))
    return NextResponse.json({ error: "Too many edits. Try again later." }, { status: 429 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  try {
    const changed = await ownerEdit(uid, String(b.work ?? ""), b.changes && typeof b.changes === "object" ? b.changes : {});
    return NextResponse.json({ ok: true, changed });
  } catch (e) {
    return errorJson(e);
  }
}
