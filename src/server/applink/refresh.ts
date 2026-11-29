import "server-only";
import { limited } from "@/server/auth/rate-limit";
import { findById, setSubscriptionStatus, subscribedUsers } from "@/server/store/users";
import { ApplinkError, lookupStatus } from "./client";
import { endpoints } from "./config";

/** Copies Applink's own record of a subscriber into our store. Read-only at Applink. */

const RECHECK_MS = 60_000; // the first charge settles about 30 s after joining
const SWEEP_MAX = 20;

async function refresh(userId: string) {
  const startedAt = new Date().toISOString();
  try {
    const before = findById(userId);
    if (!before) return;
    const status = await lookupStatus(before.subscriberId);
    const user = findById(userId);
    // Something newer (OTP, cancel, notification) settled it while we were asking.
    if (!user || user.subscriberId !== before.subscriberId || (user.statusAt ?? "") > startedAt) return;
    setSubscriptionStatus(userId, status, "lookup");
    console.info("[applink/lookup]", status);
  } catch (e) {
    console.error("[applink/lookup] failed:", e instanceof ApplinkError ? e.code : (e as Error).message);
  }
}

/** Now, and again once any charge has settled. */
export function refreshTwice(userId: string) {
  if (!endpoints.chargingInfo || limited(`hint:${userId}`, { max: 10, windowMs: 10 * 60 * 1000 })) return;
  void refresh(userId);
  setTimeout(() => void refresh(userId), RECHECK_MS).unref();
}

/** After joining: OTP verify answers REGISTERED before the first charge has gone through. */
export function refreshAfterJoin(userId: string) {
  if (!endpoints.chargingInfo) return;
  const joinedAt = findById(userId)?.statusAt;
  setTimeout(() => {
    if (findById(userId)?.statusAt === joinedAt) void refresh(userId);
  }, RECHECK_MS).unref();
}

/** A notification we can't tie to a user: check everyone still subscribed, at most once a minute. */
export function refreshSubscribed() {
  if (!endpoints.chargingInfo || limited("sweep", { max: 1, windowMs: 60_000 })) return;
  for (const u of subscribedUsers().slice(0, SWEEP_MAX)) refreshTwice(u.id);
}
