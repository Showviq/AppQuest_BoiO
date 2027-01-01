import "server-only";
import { NextResponse } from "next/server";
import { clientIp } from "@/server/auth/rate-limit";

/**
 * A light limit for public reads that cost the server something (search, pictures drawn on request). In memory,
 * unlike limited() in auth/rate-limit.ts: a database write for every letter typed would cost more than it saves.
 * High, because many phones share one address on mobile networks. It stops a script, not a person.
 */
const PER_MINUTE = 240;
const WINDOW = 60_000;
const ADDRESSES = 5_000;
const seen = new Map<string, { n: number; until: number }>();

/** The 429 to answer with, or null. Requests from this machine (no proxy in front) are not counted. */
export function tooMany(req: Request, what: string, max = PER_MINUTE): NextResponse | null {
  const ip = clientIp(req);
  if (ip === "local") return null;
  const key = `${what}:${ip}`;
  const now = Date.now();
  let s = seen.get(key);
  if (!s || s.until <= now) {
    seen.delete(key); // oldest windows first
    seen.set(key, (s = { n: 0, until: now + WINDOW }));
    if (seen.size > ADDRESSES) seen.delete(seen.keys().next().value!);
  }
  if (++s.n <= max) return null;
  return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(Math.ceil((s.until - now) / 1000)) } });
}
