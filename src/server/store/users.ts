import "server-only";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { membershipOf } from "@/server/applink/status";
import { recordEvent, statusSince, subscriberKey } from "./subscription-events";

/**
 * Temporary user store: a JSON file in .data/ (git-ignored).
 * Replaced by PostgreSQL when the backend phase starts (see docs/01-decisions.md D-010).
 */

export type Consent = { at: string; channel: "web"; amount: string; frequency: string };
export type StatusSource = "otp" | "notification" | "cancel" | "lookup";

export type User = {
  id: string;
  subscriberId: string; // opaque Applink identity — may be masked
  phoneHash: string; // sha256 of 8801XXXXXXXXX, for login lookup
  phoneLast3: string;
  name?: string;
  passwordHash?: string;
  sessionVersion?: number; // bumped on password change: older sessions stop working
  subscriptionStatus: string;
  statusAt?: string; // when the status was last confirmed, and by what
  statusSource?: StatusSource;
  consent: Consent; // latest opt-in
  consentHistory?: Consent[]; // earlier opt-ins, oldest first
  createdAt: string;
  /** Catalog staff (src/server/auth/roles.ts). Set by hand in the store until there is an admin UI. */
  role?: "librarian" | "admin";
};

const FILE = path.join(process.cwd(), ".data", "users.json");

function load(): User[] {
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch (e) {
    // Only a missing file means "no users". A damaged one must not be overwritten.
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

function save(users: User[]) {
  mkdirSync(path.dirname(FILE), { recursive: true });
  // Write then swap, so a crash mid-write can't leave half a file.
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(users, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE);
}

export const hashPhone = (msisdn880: string) => createHash("sha256").update(msisdn880).digest("hex");

export function findById(id: string) {
  return load().find((u) => u.id === id);
}

export function findByPhone(msisdn880: string) {
  const h = hashPhone(msisdn880);
  return load().find((u) => u.phoneHash === h);
}

/** Create or update the user bound to this subscriber after a verified OTP. */
export function upsertVerified(input: {
  subscriberId: string;
  msisdn880: string;
  subscriptionStatus: string;
  consent: Consent;
  verifyStartedAt: number; // ms, taken just before /otp/verify was called
}): User {
  const users = load();
  const h = hashPhone(input.msisdn880);
  const existing = users.find((u) => u.phoneHash === h);
  // A notification received while /otp/verify was in flight wins over its response.
  const notified = statusSince([subscriberKey(input.subscriberId), h], input.verifyStartedAt);
  const status = {
    subscriptionStatus: notified ?? input.subscriptionStatus,
    statusAt: new Date().toISOString(),
    statusSource: (notified ? "notification" : "otp") as StatusSource,
  };
  if (existing) {
    Object.assign(existing, {
      subscriberId: input.subscriberId,
      ...status,
      consent: input.consent,
      consentHistory: [...(existing.consentHistory ?? []), existing.consent],
    });
    save(users);
    return existing;
  }
  const user: User = {
    id: randomUUID(),
    subscriberId: input.subscriberId,
    phoneHash: h,
    phoneLast3: input.msisdn880.slice(-3),
    ...status,
    consent: input.consent,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  save(users);
  return user;
}

/** Notifications may carry the id with or without "tel:". */
export function findBySubscriber(subscriberId: string) {
  const bare = (s: string) => s.replace(/^tel:\s*\+?/, "");
  const id = bare(subscriberId);
  if (!id) return undefined;
  const h = /^8801\d{9}$/.test(id) ? hashPhone(id) : null;
  return load().find((u) => bare(u.subscriberId) === id || (h !== null && u.phoneHash === h));
}

export const subscribedUsers = () => load().filter((u) => membershipOf(u.subscriptionStatus) !== "inactive");

/**
 * Mirror a subscription change pushed by Applink (subscriber notification).
 * Matches on subscriberId, or on the phone when the id is an unmasked tel:880… number.
 * Recorded first, so an event that beats the user's creation is picked up by upsertVerified.
 */
export function applySubscriptionStatus(
  subscriberId: string,
  status: string,
  timeStamp: string
): "updated" | "held" | "ignored" {
  if (!recordEvent(subscriberId, status, timeStamp)) return "ignored";
  const users = load();
  const digits = subscriberId.replace(/^tel:/, "");
  const h = /^8801\d{9}$/.test(digits) ? hashPhone(digits) : null;
  const u = users.find((x) => x.subscriberId === subscriberId || (h !== null && x.phoneHash === h));
  if (!u) return "held";
  Object.assign(u, { subscriptionStatus: status, statusAt: new Date().toISOString(), statusSource: "notification" });
  save(users);
  return "updated";
}

export function setSubscriptionStatus(id: string, status: string, source: StatusSource) {
  const users = load();
  const u = users.find((x) => x.id === id);
  if (!u) return undefined;
  Object.assign(u, { subscriptionStatus: status, statusAt: new Date().toISOString(), statusSource: source });
  save(users);
  return u;
}

export function updateProfile(id: string, name: string, password: string) {
  const users = load();
  const u = users.find((x) => x.id === id);
  if (!u) return undefined;
  u.name = name;
  u.passwordHash = hashPassword(password);
  save(users);
  return u;
}

export function setPassword(id: string, password: string) {
  const users = load();
  const u = users.find((x) => x.id === id);
  if (!u) return undefined;
  u.passwordHash = hashPassword(password);
  u.sessionVersion = (u.sessionVersion ?? 0) + 1;
  save(users);
  return u;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Password: at least 8 characters.";
  if (pw.length > 128) return "Password: at most 128 characters.";
  return null;
}

export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export function checkPassword(pw: string, stored?: string) {
  if (!stored || pw.length > 128) return false;
  const [, saltHex, keyHex] = stored.split("$");
  const key = scryptSync(pw, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export function publicUser(u: User) {
  return {
    id: u.id,
    name: u.name ?? null,
    phone: `•••••••••${u.phoneLast3}`,
    membership: membershipOf(u.subscriptionStatus),
    charge: { amount: u.consent.amount, frequency: u.consent.frequency },
    profileComplete: Boolean(u.name && u.passwordHash),
  };
}
