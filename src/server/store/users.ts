import "server-only";
import { staffRole } from "@/server/auth/roles";
import { randomBytes } from "node:crypto";
import { hashPassword } from "@/server/auth/password-hash";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type Kysely, sql, type Transaction } from "kysely";
import { membershipOf } from "@/server/applink/status";
import { PICTURE_MAX_BYTES, PICTURE_PX } from "@/lib/limits";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { cleanPicture } from "@/server/picture";
import { phoneKey } from "./phone";
import { recordEvent, statusSince } from "./subscription-events";

/**
 * Accounts in PostgreSQL (schema identity, db/migrations/0001_identity.sql; D-036 chunk A).
 * A User is assembled from app_user + credential + the Applink membership + the latest membership consent
 * + a staff role. Phone numbers are never stored: credential.phone_hash is a keyed hash (./phone.ts).
 */

export type Consent = { at: string; channel: "web"; amount: string; frequency: string };
export type StatusSource = "otp" | "notification" | "cancel" | "lookup" | "import";

export type User = {
  id: string;
  subscriberId: string; // opaque Applink identity — may be masked
  phoneLast3: string;
  /** Public address /u/<handle>; every account gets one (reader123456) and can change it. */
  handle: string;
  name?: string;
  bio?: string;
  /** Private account: others request to follow; books and reviews show to approved followers only. */
  isPrivate: boolean;
  /** Named on book pages and in Community > Readers (D-081); off = only on their own profile and posts. */
  showInReaders: boolean;
  /** Profile picture version (absent = no picture). File: .data/avatars/<id>.<ext>. */
  avatar?: { v: number; type: "image/webp" | "image/jpeg" };
  passwordHash?: string;
  sessionVersion: number; // bumped on password change: older sessions stop working
  subscriptionStatus: string;
  statusAt?: string;
  statusSource?: StatusSource;
  consent: Consent; // latest membership opt-in
  createdAt: string;
  /** Catalog staff (src/server/auth/roles.ts). */
  role?: "librarian" | "admin";
};

const PROVIDER = "applink";
const AVATAR_TYPES = { webp: "image/webp", jpg: "image/jpeg" } as const;
const AVATAR_EXT = { "image/webp": "webp", "image/jpeg": "jpg" } as const;
/** User ids are UUIDs; anything else never touches the file system or the database. */
const SAFE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : undefined);

/** The database, or the transaction a caller is in. */
type Conn = Kysely<DB>;

/** Every lookup goes through this one query shape. */
function userQuery(conn: Conn = db) {
  return conn
    .selectFrom("identity.app_user as u")
    .innerJoin("identity.credential as c", "c.user_id", "u.id")
    .leftJoin("identity.membership as m", (j) => j.onRef("m.user_id", "=", "u.id").on("m.provider", "=", PROVIDER))
    .select([
      "u.id",
      "u.handle",
      "u.is_private",
      "u.show_in_readers",
      "u.display_name",
      "u.bio",
      "u.avatar_key",
      "u.avatar_version",
      "u.created_at",
      "c.phone_last3",
      "c.password_hash",
      "c.session_version",
      "m.subscriber_ref",
      "m.status",
      "m.status_at",
      "m.status_source",
      (eb) =>
        eb
          .selectFrom("identity.consent as k")
          .whereRef("k.user_id", "=", "u.id")
          .where("k.kind", "=", "membership")
          .where("k.granted", "=", true)
          .orderBy("k.at", "desc")
          .limit(1)
          .select(sql<{ at: string; amount: string; frequency: string }>`json_build_object('at', k.at, 'amount', k.amount, 'frequency', k.frequency)`.as("c"))
          .as("consent"),
      (eb) =>
        eb
          .selectFrom("identity.user_role as r")
          .whereRef("r.user_id", "=", "u.id")
          .where("r.role", "in", ["admin", "librarian"])
          .orderBy(sql`r.role = 'admin'`, "desc")
          .limit(1)
          .select("r.role")
          .as("staff_role"),
    ])
    .where("u.deleted_at", "is", null)
    .where("u.is_demo", "=", false);
}

type Row = Awaited<ReturnType<ReturnType<typeof userQuery>["executeTakeFirst"]>> & object;

function toUser(r: Row): User {
  const ext = r.avatar_key?.split(".").pop() as keyof typeof AVATAR_TYPES | undefined;
  const consent = r.consent as { at: string; amount: string; frequency: string } | null;
  return {
    id: r.id,
    subscriberId: r.subscriber_ref ?? "",
    phoneLast3: r.phone_last3,
    handle: r.handle ?? "",
    isPrivate: r.is_private,
    showInReaders: r.show_in_readers,
    name: r.display_name ?? undefined,
    bio: r.bio ?? undefined,
    avatar: r.avatar_key && ext && AVATAR_TYPES[ext] ? { v: r.avatar_version, type: AVATAR_TYPES[ext] } : undefined,
    passwordHash: r.password_hash ?? undefined,
    sessionVersion: r.session_version,
    subscriptionStatus: r.status ?? "UNREGISTERED",
    statusAt: iso(r.status_at),
    statusSource: (r.status_source ?? undefined) as StatusSource | undefined,
    consent: {
      at: iso(consent?.at) ?? iso(r.created_at)!,
      channel: "web",
      amount: consent?.amount ?? "0",
      frequency: consent?.frequency ?? "monthly",
    },
    createdAt: iso(r.created_at)!,
    role: (r.staff_role ?? undefined) as User["role"],
  };
}

export async function findById(id: string): Promise<User | undefined> {
  if (!SAFE_ID.test(id)) return undefined;
  const r = await userQuery().where("u.id", "=", id).executeTakeFirst();
  return r ? toUser(r) : undefined;
}

export async function findByPhone(msisdn880: string): Promise<User | undefined> {
  const r = await userQuery().where("c.phone_hash", "=", phoneKey(msisdn880)).executeTakeFirst();
  return r ? toUser(r) : undefined;
}

const bare = (s: string) => s.replace(/^tel:\s*\+?/, "");

/** Notifications may carry the id with or without "tel:"; an unmasked tel:880… id also matches the phone. */
export async function findBySubscriber(subscriberId: string, conn: Conn = db): Promise<User | undefined> {
  const id = bare(subscriberId);
  if (!id) return undefined;
  const refs = [id, `tel:${id}`];
  const byPhone = /^8801\d{9}$/.test(id) ? phoneKey(id) : null;
  const r = await userQuery(conn)
    .where((eb) => eb.or([eb("m.subscriber_ref", "in", refs), ...(byPhone ? [eb("c.phone_hash", "=", byPhone)] : [])]))
    .executeTakeFirst();
  return r ? toUser(r) : undefined;
}

/** Members whose status may still change (for the status sweep). */
export async function subscribedUsers(): Promise<User[]> {
  const rows = await userQuery().where("m.status", "is not", null).orderBy("m.status_at", "desc").limit(200).execute();
  return rows.map(toUser).filter((u) => membershipOf(u.subscriptionStatus) !== "inactive");
}

async function writeMembership(
  trx: Transaction<DB>,
  userId: string,
  subscriberRef: string,
  status: string,
  source: StatusSource
) {
  await trx
    .insertInto("identity.membership")
    .values({ user_id: userId, provider: PROVIDER, subscriber_ref: subscriberRef, status, status_source: source, status_at: new Date() })
    .onConflict((oc) =>
      oc.columns(["user_id", "provider"]).doUpdateSet({ subscriber_ref: subscriberRef, status, status_source: source, status_at: new Date() })
    )
    .execute();
}

/** Create or update the user bound to this subscriber after a verified OTP. */
export async function upsertVerified(input: {
  subscriberId: string;
  msisdn880: string;
  subscriptionStatus: string;
  consent: Consent;
  verifyStartedAt: number; // ms, taken just before /otp/verify was called
}): Promise<User> {
  const key = phoneKey(input.msisdn880);
  // A notification received while /otp/verify was in flight wins over its response.
  const notified = await statusSince([input.subscriberId, input.msisdn880], input.verifyStartedAt);
  const status = notified ?? input.subscriptionStatus;
  const source: StatusSource = notified ? "notification" : "otp";
  const id = await db.transaction().execute(async (trx) => {
    const existing = await trx.selectFrom("identity.credential").select("user_id").where("phone_hash", "=", key).forUpdate().executeTakeFirst();
    let userId = existing?.user_id;
    if (!userId) {
      userId = (await trx.insertInto("identity.app_user").values({ handle: await freeHandle(trx) }).returning("id").executeTakeFirstOrThrow()).id;
      await trx.insertInto("identity.credential").values({ user_id: userId, phone_hash: key, phone_last3: input.msisdn880.slice(-3) }).execute();
    }
    await writeMembership(trx, userId, input.subscriberId, status, source);
    await trx
      .insertInto("identity.consent")
      .values({
        user_id: userId,
        kind: "membership",
        granted: true,
        channel: "web",
        amount: input.consent.amount,
        frequency: input.consent.frequency,
        at: input.consent.at,
      })
      .execute();
    return userId;
  });
  return (await findById(id))!;
}

/**
 * Mirror a subscription change pushed by Applink (subscriber notification).
 * Recorded first, so an event that beats the user's creation is picked up by upsertVerified. The record and the
 * change stand or fall together: a record alone would make Applink's retry look like a repeat.
 */
export async function applySubscriptionStatus(subscriberId: string, status: string, timeStamp: string): Promise<"updated" | "held" | "ignored"> {
  return db.transaction().execute(async (trx) => {
    if (!(await recordEvent(subscriberId, status, timeStamp, trx))) return "ignored";
    const u = await findBySubscriber(subscriberId, trx);
    if (!u) return "held";
    await writeStatus(trx, u.id, status, "notification");
    return "updated";
  });
}

const writeStatus = (conn: Conn, id: string, status: string, source: StatusSource) =>
  conn
    .updateTable("identity.membership")
    .set({ status, status_source: source, status_at: new Date() })
    .where("user_id", "=", id)
    .where("provider", "=", PROVIDER)
    .executeTakeFirst();

export async function setSubscriptionStatus(id: string, status: string, source: StatusSource) {
  if (!SAFE_ID.test(id)) return undefined;
  const r = await writeStatus(db, id, status, source);
  return r.numUpdatedRows ? findById(id) : undefined;
}

/** Profile step after joining: name and first password. */
export async function updateProfile(id: string, name: string, password: string) {
  if (!SAFE_ID.test(id)) return undefined;
  const password_hash = await hashPassword(password);
  await db.transaction().execute(async (trx) => {
    await trx.updateTable("identity.app_user").set({ display_name: name, updated_at: new Date() }).where("id", "=", id).execute();
    await trx.updateTable("identity.credential").set({ password_hash, updated_at: new Date() }).where("user_id", "=", id).execute();
  });
  return findById(id);
}

/** Handles: 3–30 of a–z, 0–9, "_" and "." (the database checks the same). */
export const HANDLE_RE = /^[a-z0-9_.]{3,30}$/;
/** Words a reader may not take as a handle (routes and roles). */
const RESERVED = new Set(["me", "admin", "boio", "staff", "support", "help", "settings", "api"]);
export const handleProblem = (h: string) =>
  !HANDLE_RE.test(h) ? "Handle: 3–30 letters a–z, digits, _ or ." : RESERVED.has(h) ? "That handle is reserved." : null;

/** A free "reader123456" handle for a new account. */
async function freeHandle(trx: Transaction<DB> | typeof db): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const h = `reader${100000 + (randomBytes(4).readUInt32BE() % 900000)}`;
    if (!(await trx.selectFrom("identity.app_user").select("id").where("handle", "=", h).executeTakeFirst())) return h;
  }
  throw new Error("no free handle");
}

/** Accounts made before handles existed get one the first time it is needed. */
export async function ensureHandle(u: User): Promise<string> {
  if (u.handle) return u.handle;
  const h = await freeHandle(db);
  await db.updateTable("identity.app_user").set({ handle: h }).where("id", "=", u.id).where("handle", "is", null).execute();
  return (await findById(u.id))?.handle || h;
}

/** Edit profile: display name, bio, handle, private account (already validated by the caller). */
export async function updateDetails(id: string, patch: { name?: string; bio?: string; handle?: string; isPrivate?: boolean; showInReaders?: boolean }): Promise<User | "handle_taken" | undefined> {
  if (!SAFE_ID.test(id)) return undefined;
  const set: { display_name?: string; bio?: string | null; handle?: string; is_private?: boolean; show_in_readers?: boolean; updated_at: Date } = { updated_at: new Date() };
  if (patch.name !== undefined) set.display_name = patch.name;
  if (patch.bio !== undefined) set.bio = patch.bio || null;
  if (patch.handle !== undefined) set.handle = patch.handle;
  if (patch.isPrivate !== undefined) set.is_private = patch.isPrivate;
  if (patch.showInReaders !== undefined) set.show_in_readers = patch.showInReaders;
  try {
    await db.transaction().execute(async (trx) => {
      await trx.updateTable("identity.app_user").set(set).where("id", "=", id).execute();
      // Going public: pending follow requests are accepted, as Instagram does.
      if (patch.isPrivate === false) {
        await trx
          .updateTable("social.follow")
          .set({ status: "accepted", accepted_at: new Date() })
          .where("followee_id", "=", id)
          .where("status", "=", "pending")
          .execute();
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return "handle_taken";
    throw e;
  }
  return findById(id);
}

const AVATAR_DIR = path.join(process.cwd(), ".data", "avatars");

/** A reader's picture, for anyone: asked for once per face on a page, so it reads two columns and not the account. */
export async function readAvatar(id: string) {
  if (!SAFE_ID.test(id)) return null;
  const r = await db
    .selectFrom("identity.app_user")
    .select(["avatar_key", "avatar_version"])
    .where("id", "=", id)
    .where("deleted_at", "is", null)
    .where("is_demo", "=", false)
    .executeTakeFirst();
  const ext = r?.avatar_key?.split(".").pop() as keyof typeof AVATAR_TYPES | undefined;
  if (!r || !ext || !AVATAR_TYPES[ext]) return null;
  const bytes = await readFile(path.join(AVATAR_DIR, `${id}.${ext}`)).catch(() => null);
  return bytes && { bytes, type: AVATAR_TYPES[ext], v: r.avatar_version };
}

/** Store a picture and bump its version. */
export async function setAvatar(id: string, sent: Buffer) {
  if (!SAFE_ID.test(id) || !(await findById(id))) return undefined;
  const bytes = await cleanPicture(sent, { w: PICTURE_PX, h: PICTURE_PX, maxBytes: PICTURE_MAX_BYTES });
  mkdirSync(AVATAR_DIR, { recursive: true });
  for (const ext of Object.values(AVATAR_EXT)) rmSync(path.join(AVATAR_DIR, `${id}.${ext}`), { force: true });
  const name = `${id}.webp`;
  const file = path.join(AVATAR_DIR, name);
  writeFileSync(`${file}.tmp`, bytes);
  renameSync(`${file}.tmp`, file);
  await db
    .updateTable("identity.app_user")
    .set((eb) => ({ avatar_key: name, avatar_version: eb("avatar_version", "+", 1), updated_at: new Date() }))
    .where("id", "=", id)
    .execute();
  return findById(id);
}

export async function removeAvatar(id: string) {
  if (!SAFE_ID.test(id)) return undefined;
  for (const ext of Object.values(AVATAR_EXT)) rmSync(path.join(AVATAR_DIR, `${id}.${ext}`), { force: true });
  await db.updateTable("identity.app_user").set({ avatar_key: null, updated_at: new Date() }).where("id", "=", id).execute();
  return findById(id);
}

/** New password; every other session signs out. */
export async function setPassword(id: string, password: string) {
  if (!SAFE_ID.test(id)) return undefined;
  const password_hash = await hashPassword(password);
  await db
    .updateTable("identity.credential")
    .set((eb) => ({ password_hash, session_version: eb("session_version", "+", 1), updated_at: new Date() }))
    .where("user_id", "=", id)
    .execute();
  return findById(id);
}

/** The same password at today's cost. Nobody is signed out, and a password changed meanwhile is left alone. */
export async function rehashPassword(id: string, from: string, password: string) {
  try {
    const password_hash = await hashPassword(password);
    await db.updateTable("identity.credential").set({ password_hash }).where("user_id", "=", id).where("password_hash", "=", from).execute();
  } catch (e) {
    console.error("[auth] rehash", (e as Error).message); // the old hash still works: the login goes on
  }
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Password: at least 8 characters.";
  if (pw.length > 128) return "Password: at most 128 characters.";
  return null;
}

export function publicUser(u: User) {
  return {
    id: u.id,
    handle: u.handle,
    isPrivate: u.isPrivate,
    showInReaders: u.showInReaders,
    name: u.name ?? null,
    bio: u.bio ?? null,
    /** Cache-busting URL of the picture, or null. */
    avatar: u.avatar ? `/api/avatar/${u.id}?v=${u.avatar.v}` : null,
    phone: `•••••••••${u.phoneLast3}`,
    membership: membershipOf(u.subscriptionStatus),
    charge: { amount: u.consent.amount, frequency: u.consent.frequency },
    profileComplete: Boolean(u.name && u.passwordHash),
    /** Shows the way to /staff; every staff page and action checks again. */
    staff: staffRole(u) !== null,
  };
}

/** Display names for many user ids in one query (staff pages list who did what). */
export async function displayNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const valid = [...new Set(ids.filter((x): x is string => !!x && SAFE_ID.test(x)))];
  if (!valid.length) return new Map();
  const rows = await db.selectFrom("identity.app_user").select(["id", "display_name"]).where("id", "in", valid).execute();
  return new Map(rows.filter((r) => r.display_name).map((r) => [r.id, r.display_name!]));
}
