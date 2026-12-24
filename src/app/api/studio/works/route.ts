import { NextResponse, type NextRequest } from "next/server";
import { PAGE } from "@/lib/catalog-params";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { isCatalogUnavailable, listWorks } from "@/server/catalog/db";
import { createOwnerRequest, errorJson, ownedEntities, ownerRequests } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

/**
 * Studio → Works (D-027): the catalog works of the page(s) this user owns (catalog.owner), and
 * their requests (catalog.suggestion, reviewed by staff in the catalog queue).
 * Demo: a signed-in user who owns nothing sees the demo publisher's page (Onnoprokash); their
 * requests are still recorded under their own id and marked "(demo)".
 */
const DEMO_OWNER = "demo:onnoprokash";

async function who() {
  const uid = await getSessionUserId();
  if (!uid) return { uid: null, owner: DEMO_OWNER, demo: true, owned: await ownedEntities(DEMO_OWNER) };
  const mine = await ownedEntities(uid);
  return mine.length ? { uid, owner: uid, demo: false, owned: mine } : { uid, owner: DEMO_OWNER, demo: true, owned: await ownedEntities(DEMO_OWNER) };
}

export async function GET(req: NextRequest) {
  try {
    const w = await who();
    const sp = req.nextUrl.searchParams;
    const entity = w.owned.find((e) => e.id === sp.get("entity")) ?? w.owned[0];
    if (!entity) return NextResponse.json({ owned: [], hits: [], hasMore: false, requests: [], demo: w.demo });
    const offset = Math.max(0, Number(sp.get("offset")) || 0);
    const { hits, hasMore } = await listWorks({
      [entity.type === "person" ? "author" : "publisher"]: entity.id,
      q: sp.get("q")?.trim().slice(0, 100) || undefined,
      sort: sp.get("q")?.trim() ? "relevance" : "newest",
      offset,
      limit: PAGE,
    });
    const requests = w.uid ? await ownerRequests(w.uid) : [];
    return NextResponse.json({ owned: w.owned, entity, hits, hasMore, requests, demo: w.demo, signedIn: !!w.uid });
  } catch (e) {
    if (isCatalogUnavailable(e)) return NextResponse.json({ error: "Catalog is busy. Try again soon." }, { status: 503 });
    return errorJson(e);
  }
}

export async function POST(req: NextRequest) {
  const w = await who().catch(() => null);
  if (!w) return NextResponse.json({ error: "Catalog is busy. Try again soon." }, { status: 503 });
  if (!w.uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const key = `owner-req:${w.uid ?? clientIp(req)}`;
  if (await limited(key, { max: 10, windowMs: 10 * 60 * 1000 }) || await limited(`${key}:day`, { max: 30, windowMs: 24 * 3600 * 1000 }))
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  const entity = w.owned.find((e) => e.id === b.entity);
  if (!entity) return NextResponse.json({ error: "not your page" }, { status: 403 });
  if (b.kind !== "remove") return NextResponse.json({ error: "bad kind" }, { status: 400 });
  try {
    await createOwnerRequest({
      userId: w.owner,
      reporter: w.uid,
      entity: { type: entity.type, id: entity.id },
      workId: String(b.workId ?? ""),
      note: `${w.demo ? "(demo) " : ""}${String(b.note ?? "")}`,
    });
    return NextResponse.json({ ok: true, requests: await ownerRequests(w.uid) });
  } catch (e) {
    return errorJson(e);
  }
}
