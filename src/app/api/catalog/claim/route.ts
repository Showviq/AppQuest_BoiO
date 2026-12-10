import { NextResponse, type NextRequest } from "next/server";
import { limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { createClaim, errorJson } from "@/server/catalog/review";

/** "Claim this page" (author, publisher) → catalog.claim, for a librarian to verify. */
export async function POST(req: NextRequest) {
  const uid = await getSessionUserId();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (limited(`claim:${uid}`, { max: 3, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many claims today." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  if (b.type !== "person" && b.type !== "publisher") return NextResponse.json({ error: "bad type" }, { status: 400 });
  try {
    await createClaim({ type: b.type, id: String(b.id ?? ""), userId: uid, evidence: String(b.evidence ?? ""), link: b.link ? String(b.link) : null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
