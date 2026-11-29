import "server-only";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Last subscriber notification per subscriber, kept even when no user matches yet:
 * Applink can notify before /otp/verify has returned and the user is saved.
 * Also drops duplicate and out-of-order deliveries. Keys are hashed; no numbers stored.
 */

type Entry = { status: string; timeStamp: string; receivedAt: number; seen: string[] };
type Ledger = Record<string, Entry>;

const FILE = path.join(process.cwd(), ".data", "subscription-events.json");
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const SEEN_MAX = 20;

function load(): Ledger {
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

/** Same digest as hashPhone() when the id is an unmasked tel:880… number. */
export const subscriberKey = (subscriberId: string) =>
  createHash("sha256").update(subscriberId.replace(/^tel:\s*/, "")).digest("hex");

/** Returns false when the event is a duplicate or older than one already recorded. */
export function recordEvent(subscriberId: string, status: string, timeStamp: string): boolean {
  const ledger = load();
  const key = subscriberKey(subscriberId);
  const prev = ledger[key];
  const id = `${status}|${timeStamp}`;
  if (prev && timeStamp) {
    if (prev.seen.includes(id)) return false;
    // Documented and sample formats differ in length; only compare like with like.
    if (prev.timeStamp.length === timeStamp.length && timeStamp < prev.timeStamp) return false;
  }
  const now = Date.now();
  ledger[key] = { status, timeStamp, receivedAt: now, seen: [...(prev?.seen ?? []), id].slice(-SEEN_MAX) };
  for (const k of Object.keys(ledger)) if (now - ledger[k].receivedAt > KEEP_MS) delete ledger[k];
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(ledger, null, 2));
  return true;
}

/** Newest status received at or after `since` (ms) for any of these keys. */
export function statusSince(keys: string[], since: number): string | undefined {
  const ledger = load();
  return keys
    .map((k) => ledger[k])
    .filter((e): e is Entry => Boolean(e) && e.receivedAt >= since)
    .sort((a, b) => b.receivedAt - a.receivedAt)[0]?.status;
}
