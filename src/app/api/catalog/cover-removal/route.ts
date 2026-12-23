import { NextResponse, type NextRequest } from "next/server";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { getSessionUserId } from "@/server/auth/session";
import { createCoverRemoval, errorJson } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

/**
 * A rights holder asks for a cover to be taken down (D-078). Signed-out people may send it: they need not be
 * readers. The session, when there is one, only tells staff whether the sender owns the publisher's page.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if ((await limited(`cover-removal:${ip}`, { max: 5, windowMs: 10 * 60 * 1000 })) || (await limited(`cover-removal-day:${ip}`, { max: 20, windowMs: 24 * 3600 * 1000 })))
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    await createCoverRemoval({
      work: str(b.work),
      cover: str(b.cover),
      name: str(b.name),
      contact: str(b.contact),
      note: str(b.note),
      reporter: await getSessionUserId(),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
