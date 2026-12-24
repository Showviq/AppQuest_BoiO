import { NextResponse, type NextRequest } from "next/server";
import { limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { createClaim, errorJson } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

/** "Claim this page" (author, publisher) → catalog.claim, for a librarian to verify. */
export async function POST(req: NextRequest) {
  const uid = await getSessionUserId();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (await limited(`claim:${uid}`, { max: 3, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many claims today." }, { status: 429 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  if (b.type !== "person" && b.type !== "publisher") return NextResponse.json({ error: "bad type" }, { status: 400 });
  try {
    await createClaim({ type: b.type, id: String(b.id ?? ""), userId: uid, evidence: String(b.evidence ?? ""), link: b.link ? String(b.link) : null, relation: b.relation ? String(b.relation) : null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
