import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { limited } from "@/server/auth/rate-limit";
import { getSession } from "@/server/auth/session";
import { crossSiteResponse, jsonBody } from "@/server/http";
import type { User } from "@/server/store/users";
import { ReaderError } from "./library";

/** Writes per reader per minute: far above real use, low enough to stop a runaway script (D-026). */
const WRITE_LIMIT = { max: 120, windowMs: 60_000 };

type Handler = (user: User, body: Record<string, unknown>) => Promise<unknown>;

const fail = (e: unknown) => {
  if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
  // Two saves in the same moment wanted the same one place, and the database let one through. The screen reloads and shows it.
  if (["23505", "40P01"].includes((e as { code?: string }).code ?? "")) return NextResponse.json({ error: "Changed somewhere else at the same time. Try again." }, { status: 409 });
  console.error("[reader]", (e as Error).message);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
};

/** A signed-in reader's write: same-site check, JSON body (if any), rate limit, error mapping. */
export async function readerWrite(req: NextRequest, run: Handler, { body = true, max }: { body?: boolean; max?: number } = {}) {
  let input: Record<string, unknown> = {};
  if (body) {
    const parsed = await jsonBody(req, { max });
    if (!parsed.ok) return parsed.response;
    input = parsed.body && typeof parsed.body === "object" ? parsed.body : {};
  } else {
    const refused = crossSiteResponse(req);
    if (refused) return refused;
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (await limited(`reader-write:${session.user.id}`, WRITE_LIMIT)) return NextResponse.json({ error: "Too many changes. Wait a minute." }, { status: 429 });
  try {
    const out = await run(session.user, input);
    return NextResponse.json(out ?? { ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** A read of the signed-in reader's own data. */
export async function readerRead(run: (user: User) => Promise<unknown>) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    return NextResponse.json(await run(session.user), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return fail(e);
  }
}
