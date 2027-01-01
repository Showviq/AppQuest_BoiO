import "server-only";
import { sql } from "kysely";
import { ApplinkError, caasDebit, caasVerify } from "@/server/applink/client";
import { endpoints } from "@/server/applink/config";
import { limited } from "@/server/auth/rate-limit";
import { getPerson } from "@/server/catalog/db";
import { db } from "@/server/db";
import { ReaderError } from "@/server/reader/library";
import type { User } from "@/server/store/users";
import { RATE, TIP_AMOUNTS_BDT, TIP_DAILY_MAX_BDT, TIP_OTP_TRIES } from "@/lib/limits";
import { UUID_RE } from "@/lib/reader-data";
import { chargeOutcome } from "./charge-outcome";

/**
 * Author tips (D-042) through Applink CaaS: a two-step OTP charge.
 *   start  → row written (pending) → /caas/direct/debit → P1003: otp_sent (nothing charged yet)
 *   verify → /caas/otp/verify → S1000: verified (the money moved; waiting for the notification)
 *   charging notification → charged / partial / failed. Only that notification says "paid".
 * Never re-runs step 1 for a charge: a retry by the reader is a new tip with a new externalTrxId.
 * The externalTrxId, requestCorrelator and the code never leave the server or reach a log.
 */

export type TipState = "pending" | "otp_sent" | "verified" | "charged" | "partial" | "failed" | "expired" | "unknown";
export type TipView = { id: string; state: TipState; amount: number; triesLeft: number; error?: string };

/** A CaaS code is good for a few minutes; a tip left waiting longer is closed when next read. */
const OTP_WAIT = "10 minutes";

/** What the reader is told for each Applink code; anything else gets the general line. */
const SAY: Record<string, string> = {
  E1326: "Not enough balance.",
  E1850: "Wrong code.",
  E1851: "The code expired. Start again.",
  E1317: "This number can't be charged.",
  E1343: "This number can't be charged yet.",
  E1318: "Too many tips right now. Try again shortly.",
  E1319: "Daily limit reached. Try tomorrow.",
};

const closeStale = (userId: string) =>
  db
    .updateTable("billing.tip")
    .set({ state: "expired", updated_at: sql`now()` })
    .where("user_id", "=", userId)
    .where("state", "=", "otp_sent")
    .where("created_at", "<", sql<Date>`now() - ${OTP_WAIT}::interval`)
    .execute();

function view(r: { id: string; state: string; amount: string; otp_tries: number }, error?: string): TipView {
  return { id: r.id, state: r.state as TipState, amount: Number(r.amount), triesLeft: Math.max(0, TIP_OTP_TRIES - r.otp_tries), ...(error ? { error } : {}) };
}

/** Starts a tip: the reader gets a code by SMS from Applink. Nothing is charged yet. */
export async function startTip(user: User, personId: string, amountIn: unknown): Promise<TipView> {
  if (!endpoints.caasDebit || !endpoints.caasVerify) throw new ReaderError(503, "Tips aren't available yet.");
  const amount = Number(amountIn);
  if (!(TIP_AMOUNTS_BDT as readonly number[]).includes(amount)) throw new ReaderError(400, "Pick ৳2, ৳5 or ৳10.");
  if (!UUID_RE.test(personId)) throw new ReaderError(400, "Unknown author.");
  const person = await getPerson(personId);
  if (!person) throw new ReaderError(404, "Unknown author.");

  await closeStale(user.id);
  const today = await db
    .selectFrom("billing.tip")
    .select(sql<string>`coalesce(sum(amount), 0)`.as("total"))
    .where("user_id", "=", user.id)
    .where("state", "in", ["pending", "otp_sent", "verified", "charged", "partial", "unknown"])
    .where("created_at", ">", sql<Date>`now() - interval '1 day'`)
    .executeTakeFirstOrThrow();
  if (Number(today.total) + amount > TIP_DAILY_MAX_BDT) throw new ReaderError(429, `Tips are capped at ৳${TIP_DAILY_MAX_BDT} a day.`);
  if ((await limited(`tip:h:${user.id}`, RATE.tipsStarted)) || (await limited(`tip:d:${user.id}`, RATE.tipsStartedPerDay))) {
    throw new ReaderError(429, "Too many tips. Try again later.");
  }

  const name = person.name_rom ?? person.name_bn ?? "";
  // Written before the first call: if anything fails from here on, the charge has a record.
  const row = await db
    .insertInto("billing.tip")
    .values({ user_id: user.id, person_id: person.id, amount: amount.toFixed(2), shown: `Tip ${name} ৳${amount} from mobile balance, confirmed by code` })
    .returning(["id", "external_trx_id", "state", "amount", "otp_tries"])
    .executeTakeFirstOrThrow();

  try {
    const r = await caasDebit(user.subscriberId, row.external_trx_id, amount);
    await db
      .updateTable("billing.tip")
      .set({ state: "otp_sent", status_code: "P1003", request_correlator: r.requestCorrelator, internal_trx_id: r.internalTrxId || null, updated_at: sql`now()` })
      .where("id", "=", row.id)
      .execute();
    return view({ ...row, state: "otp_sent" });
  } catch (e) {
    const code = e instanceof ApplinkError ? e.code : "ERROR";
    // No answer or a duplicate: the platform may hold a charge. Left for the charging notification.
    const unknown = !(e instanceof ApplinkError) || e.kind === "transient" || code === "E1337" || code === "TRX_MISMATCH" || code === "NO_REF";
    await db.updateTable("billing.tip").set({ state: unknown ? "unknown" : "failed", status_code: code, updated_at: sql`now()` }).where("id", "=", row.id).execute();
    // The debit answer carries no code, so its detail is safe to log and names the field Applink refused.
    console.error("[tips] start", code, e instanceof Error ? e.message : "");
    if (e instanceof ApplinkError && e.kind === "configuration") throw new ReaderError(503, "Tips aren't available right now.");
    throw new ReaderError(e instanceof ApplinkError && SAY[code] ? 402 : 502, SAY[code] ?? "Couldn't start the tip. Nothing was charged.");
  }
}

/** The reader types the code Applink sent. Wrong codes are re-tried against the same charge. */
export async function verifyTip(user: User, id: string, otpIn: unknown): Promise<TipView> {
  const otp = String(otpIn ?? "").trim();
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Tip not found.");
  if (!/^\d{4,8}$/.test(otp)) throw new ReaderError(400, "Enter the code from the SMS.");
  await closeStale(user.id);
  // Count the try first, atomically: parallel guesses can't share one.
  const row = await db
    .updateTable("billing.tip")
    .set({ otp_tries: sql`otp_tries + 1`, updated_at: sql`now()` })
    .where("id", "=", id)
    .where("user_id", "=", user.id)
    .where("state", "=", "otp_sent")
    .where("otp_tries", "<", TIP_OTP_TRIES)
    .returning(["id", "state", "amount", "otp_tries", "request_correlator"])
    .executeTakeFirst();
  if (!row?.request_correlator) {
    const now = await getTip(user, id);
    if (now.state === "otp_sent") throw new ReaderError(429, "Too many wrong codes.");
    return now;
  }

  const set = (state: TipState, code: string) =>
    db
      .updateTable("billing.tip")
      .set({ state, status_code: code, updated_at: sql`now()` })
      .where("id", "=", id)
      .where("state", "=", "otp_sent") // a notification that arrived first wins
      .execute();
  try {
    await caasVerify(row.request_correlator, otp, user.subscriberId);
    await set("verified", "S1000");
    return getTip(user, id);
  } catch (e) {
    const code = e instanceof ApplinkError ? e.code : "ERROR";
    if (code === "E1850") {
      if (row.otp_tries >= TIP_OTP_TRIES) await set("failed", code);
      return view(row, SAY.E1850);
    }
    const unknown = !(e instanceof ApplinkError) || e.kind === "transient" || code === "E1337";
    await set(code === "E1851" ? "expired" : unknown ? "unknown" : "failed", code);
    console.error("[tips] verify", code);
    return view({ ...row, state: code === "E1851" ? "expired" : unknown ? "unknown" : "failed" }, SAY[code] ?? (unknown ? "No answer yet. You'll see the result here." : "The tip didn't go through."));
  }
}

export async function getTip(user: User, id: string): Promise<TipView> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Tip not found.");
  await closeStale(user.id);
  const r = await db
    .selectFrom("billing.tip")
    .select(["id", "state", "amount", "otp_tries"])
    .where("id", "=", id)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!r) throw new ReaderError(404, "Tip not found.");
  return view(r);
}

/** Notices that match no tip are kept for a money dispute, but anyone can post one: at most this many a day, for a year. */
const UNMATCHED_PER_DAY = 200;
const plain = (s = "") => s.replace(/[^\w.:-]/g, "").slice(0, 60);

/**
 * One charging notification. A repeat (same externalTrxId and statusCode) changes nothing. A settled tip is never
 * moved back. The record and the tip change together: if either fails, Applink's retry starts over instead of
 * being taken for a repeat.
 */
export async function settleCharge(n: Record<string, string>): Promise<"settled" | "unclear" | "duplicate" | "unmatched"> {
  const ext = n.externalTrxId ?? "";
  return db.transaction().execute(async (trx) => {
    const tip = UUID_RE.test(ext)
      ? await trx.selectFrom("billing.tip").select(["id", "amount"]).where("external_trx_id", "=", ext).executeTakeFirst()
      : undefined;
    if (!tip) {
      await trx.deleteFrom("billing.charging_event").where("matched", "=", false).where("received_at", "<", sql<Date>`now() - interval '1 year'`).execute();
      const today = await trx
        .selectFrom("billing.charging_event")
        .select(sql<number>`count(*)::int`.as("n"))
        .where("matched", "=", false)
        .where("received_at", ">", sql<Date>`now() - interval '1 day'`)
        .executeTakeFirstOrThrow();
      if (today.n >= UNMATCHED_PER_DAY) {
        console.warn("[tips] unmatched, not kept:", plain(ext), plain(n.statusCode), plain(n.paidAmount), plain(n.internalTrxId));
        return "unmatched";
      }
    }
    const ins = await trx
      .insertInto("billing.charging_event")
      .values({
        external_trx_id: ext.slice(0, 100),
        status_code: (n.statusCode ?? "").slice(0, 20),
        paid_amount: n.paidAmount?.slice(0, 20) ?? null,
        balance_due: n.balanceDue?.slice(0, 20) ?? null,
        total_amount: n.TotalAmount?.slice(0, 20) ?? null,
        internal_trx_id: n.internalTrxId?.slice(0, 60) ?? null,
        provider_ts: n.timeStamp?.slice(0, 60) ?? null,
        matched: Boolean(tip),
      })
      .onConflict((c) => c.columns(["external_trx_id", "status_code"]).doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!ins) return "duplicate";
    if (!tip) return "unmatched";

    const { state, paid, due } = chargeOutcome(n, Number(tip.amount));
    const bdt = (x: number | null) => (x === null ? null : (x / 100).toFixed(2));
    await trx
      .updateTable("billing.tip")
      .set({
        state,
        status_code: (n.statusCode ?? "").slice(0, 20),
        paid_amount: bdt(paid),
        balance_due: bdt(due),
        internal_trx_id: n.internalTrxId?.slice(0, 60) || undefined,
        settled_at: state === "unknown" ? null : sql`now()`,
        updated_at: sql`now()`,
      })
      .where("id", "=", tip.id)
      .where("state", "not in", ["charged", "partial"])
      .execute();
    return state === "unknown" ? "unclear" : "settled";
  });
}
