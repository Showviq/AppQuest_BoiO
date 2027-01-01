import "server-only";
import { limited } from "@/server/auth/rate-limit";
import { findById, setSubscriptionStatus, subscribedUsers } from "@/server/store/users";
import { ApplinkError, lookupStatus } from "./client";
import { endpoints } from "./config";

/** Copies Applink's own record of a subscriber into our store. Read-only at Applink. */

const RECHECK_MS = 60_000; // the first charge settles about 30 s after joining
const SWEEP_MAX = 20;

const failed = (e: unknown) => console.error("[applink/lookup] failed:", e instanceof ApplinkError ? e.code : (e as Error).message);

async function refresh(userId: string) {
  const startedAt = new Date().toISOString();
  try {
    const before = await findById(userId);
    if (!before) return;
    const status = await lookupStatus(before.subscriberId);
    const user = await findById(userId);
    // Something newer (OTP, cancel, notification) settled it while we were asking.
    if (!user || user.subscriberId !== before.subscriberId || (user.statusAt ?? "") > startedAt) return;
    await setSubscriptionStatus(userId, status, "lookup");
    console.info("[applink/lookup]", status);
  } catch (e) {
    failed(e);
  }
}

/** Now, and again once any charge has settled. Not awaited by the callback, so it handles its own failure. */
export async function refreshTwice(userId: string) {
  try {
    await askTwice(userId);
  } catch (e) {
    failed(e);
  }
}
async function askTwice(userId: string) {
  if (!endpoints.chargingInfo || (await limited(`hint:${userId}`, { max: 10, windowMs: 10 * 60 * 1000 }))) return;
  void refresh(userId);
  setTimeout(() => void refresh(userId), RECHECK_MS).unref();
}

/** After joining: OTP verify answers REGISTERED before the first charge has gone through. */
export function refreshAfterJoin(userId: string) {
  if (!endpoints.chargingInfo) return;
  void findById(userId)
    .then((u) => {
      const joinedAt = u?.statusAt;
      setTimeout(() => {
        void findById(userId)
          .then((now) => (now?.statusAt === joinedAt ? refresh(userId) : undefined))
          .catch(failed);
      }, RECHECK_MS).unref();
    })
    .catch(failed);
}

/** A notification we can't tie to a user: check everyone still subscribed, at most once a minute. */
export async function refreshSubscribed() {
  try {
    if (!endpoints.chargingInfo || (await limited("sweep", { max: 1, windowMs: 60_000 }))) return;
    for (const u of (await subscribedUsers()).slice(0, SWEEP_MAX)) await refreshTwice(u.id);
  } catch (e) {
    failed(e);
  }
}
