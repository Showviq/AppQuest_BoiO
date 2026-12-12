import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";
import type { FollowState } from "@/lib/reader-data";
import { ReaderError } from "./library";

/**
 * Follows (Instagram model, D-018): a public account is followed at once, a private one gets a
 * request it can accept or decline. Blocks are two-way and remove follows both ways (docs/08 §4).
 */

/** A live reader by handle (demo readers included: they can be followed). */
async function byHandle(handle: string) {
  const h = String(handle ?? "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_.]{3,30}$/.test(h)) return undefined;
  return db.selectFrom("identity.app_user").select(["id", "is_private"]).where("handle", "=", h).where("deleted_at", "is", null).executeTakeFirst();
}

async function blockedEitherWay(a: string, b: string) {
  const r = await db
    .selectFrom("social.block")
    .select("blocker_id")
    .where((eb) => eb.or([eb.and([eb("blocker_id", "=", a), eb("blocked_id", "=", b)]), eb.and([eb("blocker_id", "=", b), eb("blocked_id", "=", a)])]))
    .executeTakeFirst();
  return !!r;
}

export async function follow(userId: string, handle: string): Promise<FollowState> {
  const target = await byHandle(handle);
  if (!target || target.id === userId) throw new ReaderError(404, "Reader not found.");
  if (await blockedEitherWay(userId, target.id)) throw new ReaderError(404, "Reader not found.");
  const status = target.is_private ? "pending" : "accepted";
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .insertInto("social.follow")
      .values({ follower_id: userId, followee_id: target.id, status, accepted_at: status === "accepted" ? new Date() : null })
      .onConflict((oc) => oc.columns(["follower_id", "followee_id"]).doNothing())
      .returning("status")
      .executeTakeFirst();
    if (r) {
      await trx.insertInto("ops.notification").values({ user_id: target.id, kind: status === "pending" ? "follow_request" : "new_follower", actor_id: userId }).execute();
    }
  });
  const now = await db.selectFrom("social.follow").select("status").where("follower_id", "=", userId).where("followee_id", "=", target.id).executeTakeFirst();
  return now?.status === "accepted" ? "following" : "requested";
}

/** Unfollow, or cancel my pending request. */
export async function unfollow(userId: string, handle: string) {
  const target = await byHandle(handle);
  if (!target) return;
  await db.deleteFrom("social.follow").where("follower_id", "=", userId).where("followee_id", "=", target.id).execute();
}

/** Accept or decline someone's request to follow me. */
export async function respond(userId: string, handle: string, accept: boolean) {
  const from = await byHandle(handle);
  if (!from) throw new ReaderError(404, "Request not found.");
  await db.transaction().execute(async (trx) => {
    const n = accept
      ? (
          await trx
            .updateTable("social.follow")
            .set({ status: "accepted", accepted_at: new Date() })
            .where("follower_id", "=", from.id)
            .where("followee_id", "=", userId)
            .where("status", "=", "pending")
            .executeTakeFirst()
        ).numUpdatedRows
      : (
          await trx
            .deleteFrom("social.follow")
            .where("follower_id", "=", from.id)
            .where("followee_id", "=", userId)
            .where("status", "=", "pending")
            .executeTakeFirst()
        ).numDeletedRows;
    if (!n) throw new ReaderError(404, "Request not found.");
    if (accept) await trx.insertInto("ops.notification").values({ user_id: from.id, kind: "follow_accepted", actor_id: userId }).execute();
  });
}

/** Block: hides both readers from each other and ends follows both ways. */
export async function block(userId: string, handle: string) {
  const target = await byHandle(handle);
  if (!target || target.id === userId) throw new ReaderError(404, "Reader not found.");
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("social.block").values({ blocker_id: userId, blocked_id: target.id }).onConflict((oc) => oc.doNothing()).execute();
    await trx
      .deleteFrom("social.follow")
      .where((eb) =>
        eb.or([
          eb.and([eb("follower_id", "=", userId), eb("followee_id", "=", target.id)]),
          eb.and([eb("follower_id", "=", target.id), eb("followee_id", "=", userId)]),
        ]),
      )
      .execute();
  });
}

export async function unblock(userId: string, handle: string) {
  const target = await byHandle(handle);
  if (!target) return;
  await db.deleteFrom("social.block").where("blocker_id", "=", userId).where("blocked_id", "=", target.id).execute();
}

export async function myBlocks(userId: string) {
  return db
    .selectFrom("social.block as b")
    .innerJoin("identity.app_user as u", "u.id", "b.blocked_id")
    .select(["u.handle", "u.display_name"])
    .where("b.blocker_id", "=", userId)
    .orderBy("b.created_at", "desc")
    .execute()
    .then((rows) => rows.map((r) => ({ handle: r.handle ?? "", name: r.display_name ?? r.handle ?? "" })));
}

/** My side of the graph: who I follow (or asked to), pending requests to me, my followers. */
export async function myGraph(userId: string) {
  const [out, inc] = await Promise.all([
    db
      .selectFrom("social.follow as f")
      .innerJoin("identity.app_user as u", "u.id", "f.followee_id")
      .select(["u.handle", "f.status"])
      .where("f.follower_id", "=", userId)
      .where("u.deleted_at", "is", null)
      .execute(),
    db
      .selectFrom("social.follow as f")
      .innerJoin("identity.app_user as u", "u.id", "f.follower_id")
      .select(["u.handle", "f.status", "f.created_at"])
      .where("f.followee_id", "=", userId)
      .where("u.deleted_at", "is", null)
      .orderBy("f.created_at", "desc")
      .execute(),
  ]);
  const follows: Record<string, FollowState> = {};
  for (const r of out) if (r.handle) follows[r.handle] = r.status === "accepted" ? "following" : "requested";
  return {
    follows,
    requests: inc.filter((r) => r.status === "pending" && r.handle).map((r) => ({ handle: r.handle!, at: new Date(r.created_at).getTime() })),
    followers: inc.filter((r) => r.status === "accepted" && r.handle).map((r) => r.handle!),
  };
}

/** Readers this viewer may not see at all (blocked either way). */
export async function hiddenFor(viewerId: string | null): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const rows = await sql<{ id: string }>`
    SELECT blocked_id AS id FROM social.block WHERE blocker_id = ${viewerId}
    UNION SELECT blocker_id FROM social.block WHERE blocked_id = ${viewerId}`.execute(db);
  return new Set(rows.rows.map((r) => r.id));
}
