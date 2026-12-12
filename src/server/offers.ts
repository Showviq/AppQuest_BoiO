import "server-only";
import { sql } from "kysely";
import { ApplinkError, sendSms } from "@/server/applink/client";
import { endpoints } from "@/server/applink/config";
import { db } from "@/server/db";
import { OFFER_SMS_PRICE_BDT } from "@/lib/limits";

/**
 * Offers by SMS (D-022, D-042): readers only receive, at ৳2 each, so nobody gets one without an
 * opt-in that showed the price. Every opt-in and opt-out is a consent row; the latest one counts.
 */

const TEXT_VERSION = "offer-sms-1";
/** One offer is one SMS: longer Bangla text splits into several paid parts. */
export const OFFER_MAX_CHARS = 70;

export async function offerOptIn(userId: string): Promise<boolean> {
  const r = await db
    .selectFrom("identity.consent")
    .select("granted")
    .where("user_id", "=", userId)
    .where("kind", "=", "offer_sms")
    .orderBy("at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
  return r?.granted ?? false;
}

export async function setOfferOptIn(userId: string, on: boolean) {
  await db
    .insertInto("identity.consent")
    .values({ user_id: userId, kind: "offer_sms", granted: on, channel: "web", amount: String(OFFER_SMS_PRICE_BDT), frequency: "per SMS", text_version: TEXT_VERSION })
    .execute();
  return on;
}

/** Opted-in readers whose membership is not cancelled (Applink won't deliver to them anyway). */
async function recipients() {
  const r = await sql<{ subscriber_ref: string }>`
    SELECT m.subscriber_ref
      FROM identity.membership m
      JOIN LATERAL (SELECT granted FROM identity.consent c
                     WHERE c.user_id = m.user_id AND c.kind = 'offer_sms'
                     ORDER BY c.at DESC, c.id DESC LIMIT 1) k ON k.granted
     WHERE m.provider = 'applink' AND m.status IN ('REGISTERED', 'TRIAL')`.execute(db);
  return r.rows.map((x) => x.subscriber_ref);
}

export const offerAudience = async () => (await recipients()).length;

/** Sends one offer to every opted-in reader, one at a time. Returns counts, never numbers. */
export async function sendOffer(message: string) {
  if (!endpoints.smsSend) throw new Error("SMS is not configured");
  let sent = 0;
  let failed = 0;
  for (const sub of await recipients()) {
    try {
      await sendSms(sub, message);
      sent++;
    } catch (e) {
      failed++;
      console.error("[offers]", e instanceof ApplinkError ? e.code : "error");
    }
  }
  return { sent, failed };
}
