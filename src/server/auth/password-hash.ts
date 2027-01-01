import "server-only";
import { type ScryptOptions, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Passwords as `scrypt$N$r$p$salt$key`. The cost is kept in the hash, so it can be raised here and each account
 * moves over at its next login (needsRehash). The first hashes were `scrypt$salt$key`, at the cost FIRST.
 * Never the sync version: it stops every other request while it works.
 */

const COST = { N: 16_384, r: 8, p: 1 };
const FIRST = { N: 16_384, r: 8, p: 1 };
const KEY_BYTES = 64;

const derive = (pw: string, salt: Buffer, cost: typeof COST) =>
  new Promise<Buffer>((resolve, reject) => {
    // Node refuses a cost that needs more than maxmem; the work itself takes 128·N·r bytes.
    const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r };
    scrypt(pw, salt, KEY_BYTES, options, (e, key) => (e ? reject(e) : resolve(key)));
  });

function parse(stored: string) {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt" || (parts.length !== 3 && parts.length !== 6)) return null;
  const [salt, key] = parts.slice(-2).map((x) => Buffer.from(x, "hex"));
  const [N, r, p] = parts.length === 6 ? parts.slice(1, 4).map(Number) : [FIRST.N, FIRST.r, FIRST.p];
  return salt.length && key.length === KEY_BYTES ? { cost: { N, r, p }, salt, key } : null;
}

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await derive(pw, salt, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("hex"), key.toString("hex")].join("$");
}

export async function checkPassword(pw: string, stored?: string) {
  const s = stored && pw.length <= 128 ? parse(stored) : null;
  return s ? timingSafeEqual(s.key, await derive(pw, s.salt, s.cost)) : false;
}

/** Made in the old format or at another cost than today's. */
export function needsRehash(stored: string) {
  const s = stored.split("$").length === 6 ? parse(stored) : null;
  return !s || s.cost.N !== COST.N || s.cost.r !== COST.r || s.cost.p !== COST.p;
}
