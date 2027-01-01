import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { HttpError, readJson } from "@/server/http";
import { refreshSubscribed, refreshTwice } from "@/server/applink/refresh";
import { normalizeStatus } from "@/server/applink/status";
import { applySubscriptionStatus, findBySubscriber } from "@/server/store/users";

/**
 * Applink subscriber notification (Subscription API settings → notification URL).
 * Tells us that a subscription changed (REGISTERED, UNREGISTERED …), also when Boi-O didn't start it
 * (STOP by SMS, operator removal).
 * The body can carry our Applink password: never log the raw payload.
 *
 * Only one with our password is taken at its word. Live ones carry our applicationId but no password
 * (2026-11-30), unlike the docs: those are a hint, and the status comes from asking Applink, so a forged
 * one can't change anybody.
 */

const ACK = { statusCode: "S1000", statusDetail: "Success" };

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    // Server-to-server from Applink: no same-origin check; credentials are checked below.
    body = await readJson(req, { crossSite: true });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    return NextResponse.json({ statusCode: "E1312", statusDetail: "Invalid request" }, { status });
  }

  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");
  const appId = process.env.APPLINK_APP_ID?.trim() ?? "";
  const pw = process.env.APPLINK_PASSWORD?.trim() ?? "";
  if (!appId || !pw || !same(str("applicationId"), appId) || !same(str("password"), pw)) {
    // Anyone can post one of these, and each costs look-ups.
    if (await limited(`notify:${clientIp(req)}`, { max: 120, windowMs: 60_000 })) {
      return NextResponse.json({ statusCode: "E1318", statusDetail: "Too many requests" }, { status: 429 });
    }
    const sid = str("subscriberId");
    const user = await findBySubscriber(sid);
    const ours = Boolean(appId) && same(str("applicationId"), appId);
    // Which check failed, never the values.
    console.warn("[applink/notify] unverified:", {
      appId: ours ? "ok" : str("applicationId") ? "different" : "missing",
      password: same(str("password"), pw) ? "ok" : str("password") ? "different" : "missing",
      knownSubscriber: Boolean(user),
      fields: Object.keys(body).filter((k) => /^\w{1,30}$/.test(k)).slice(0, 12).join(),
      id: `${sid.startsWith("tel:") ? "tel:+" : ""}${sid.length}`,
    });
    if (user) void refreshTwice(user.id);
    else if (ours) void refreshSubscribed();
    return NextResponse.json(ACK); // same answer for everyone
  }

  const subscriberId = str("subscriberId");
  const status = normalizeStatus(str("status"));
  if (!subscriberId || !status) {
    return NextResponse.json({ statusCode: "E1312", statusDetail: "Invalid request" }, { status: 400 });
  }

  const outcome = await applySubscriptionStatus(subscriberId, status, str("timeStamp"));
  console.info("[applink/notify]", status, outcome, str("timeStamp"));
  return NextResponse.json(ACK);
}
