import "server-only";
import { createHash, createHmac } from "node:crypto";

/**
 * Phone numbers are never stored (D-036). The lookup key is HMAC-SHA256(PHONE_HASH_KEY, sha256hex(number)):
 * the inner sha256 lets the one-off import convert the old JSON store's hashes without the numbers;
 * the server key means a leaked table can't be brute-forced over the small number space.
 */

function key() {
  const k = process.env.PHONE_HASH_KEY;
  if (!k || k.length < 32) throw new Error("PHONE_HASH_KEY must be set (32+ chars). See .env.example.");
  return k;
}

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

/** Keyed hash of an old-style sha256 hex digest. */
export const keyedFromSha = (shaHex: string) => createHmac("sha256", key()).update(shaHex).digest("hex");

/** Lookup key of an 8801XXXXXXXXX number. */
export const phoneKey = (msisdn880: string) => keyedFromSha(sha256Hex(msisdn880));

/** Subscriber ids may carry "tel:"; an unmasked tel:880… id gives the same key as the phone. */
export const subscriberKey = (subscriberId: string) => phoneKey(subscriberId.replace(/^tel:\s*\+?/, ""));

/** Keyed digest of any key that may contain a number (rate-limit keys). */
export const secretKey = (s: string) => createHmac("sha256", key()).update(`k:${s}`).digest("base64url").slice(0, 32);
