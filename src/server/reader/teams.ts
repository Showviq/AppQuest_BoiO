import "server-only";
import { type RawBuilder, sql } from "kysely";
import { limited } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { RATE, TEAM_MAX } from "@/lib/limits";
import { type PublisherRole, type PublisherTeam, UUID_RE } from "@/lib/reader-data";
import { ReaderError } from "./library";

/**
 * A publisher's team (D-087). Admins are the page's verified owners (catalog.owner): staff check the
 * first one, admins invite the rest. Editors (community.publisher_editor) post and handle books. A page
 * always keeps an admin; without one it is unclaimed and its posts are out of sight.
 */

/** SQL: is `user` on the team of `publisher`? */
export const onTeam = (publisher: RawBuilder<unknown>, user: string | null) => sql<boolean>`(${publisher} IS NOT NULL AND (
  EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = ${publisher} AND o.user_id = ${user}::text)
  OR EXISTS (SELECT 1 FROM community.publisher_editor e WHERE e.publisher_id = ${publisher} AND e.user_id = ${user}::uuid
             AND EXISTS (SELECT 1 FROM catalog.owner a WHERE a.entity_type = 'publisher' AND a.entity_id = ${publisher}))))`;

export async function teamRole(userId: string | null, publisherId: string): Promise<PublisherRole | null> {
  if (!userId || !UUID_RE.test(publisherId)) return null;
  const r = await sql<{ admin: boolean; member: boolean }>`
    SELECT EXISTS (SELECT 1 FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = ${publisherId}::uuid AND user_id = ${userId}) AS admin,
           ${onTeam(sql`${publisherId}::uuid`, userId)} AS member`.execute(db);
  return r.rows[0].admin ? "admin" : r.rows[0].member ? "editor" : null;
}

/** The role I am invited to on this publisher's page, if any. */
export async function teamInvite(userId: string | null, publisherId: string): Promise<PublisherRole | null> {
  if (!userId) return null;
  const r = await db.selectFrom("community.publisher_invite").select("role").where("publisher_id", "=", publisherId).where("user_id", "=", userId).executeTakeFirst();
  return (r?.role as PublisherRole) ?? null;
}

export async function publisherTeam(userId: string, publisherId: string): Promise<PublisherTeam> {
  const role = await teamRole(userId, publisherId);
  if (!role) throw new ReaderError(404, "Publisher not found.");
  const r = await sql<{ id: string; handle: string; name: string | null; role: PublisherRole; invited: boolean }>`
    SELECT u.id::text, u.handle::text, u.display_name AS name, t.role, t.invited FROM (
      SELECT user_id, 'admin' AS role, false AS invited FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = ${publisherId}::uuid
      UNION ALL SELECT user_id::text, 'editor', false FROM community.publisher_editor WHERE publisher_id = ${publisherId}::uuid
      UNION ALL SELECT user_id::text, role, true FROM community.publisher_invite WHERE publisher_id = ${publisherId}::uuid) t
    JOIN identity.app_user u ON u.id::text = t.user_id AND u.deleted_at IS NULL
    ORDER BY t.invited, t.role, lower(coalesce(u.display_name, u.handle::text))`.execute(db);
  return { role, members: r.rows.map((m) => ({ id: m.id, handle: m.handle, name: m.name ?? m.handle, role: m.role, invited: m.invited || undefined, me: m.id === userId || undefined })) };
}

const isRole = (v: unknown): v is PublisherRole => v === "admin" || v === "editor";

/** { action: invite | cancel | role | remove | leave | accept | decline, handle?, userId?, role? } */
export async function changeTeam(userId: string, publisherId: string, b: Record<string, unknown>): Promise<PublisherTeam | { ok: true }> {
  if (!UUID_RE.test(publisherId)) throw new ReaderError(404, "Publisher not found.");
  const action = b.action;
  await db.transaction().execute(async (trx) => {
    // One change to a team at a time: two admins can't both be the one who leaves last.
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`publisher-team:${publisherId}`}))`.execute(trx);
    const admins = (await sql<{ user_id: string }>`SELECT user_id FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = ${publisherId}::uuid`.execute(trx)).rows.map((x) => x.user_id);
    const editor = async (id: string) =>
      !!(await trx.selectFrom("community.publisher_editor").select("user_id").where("publisher_id", "=", publisherId).where("user_id", "=", id).executeTakeFirst());
    const drop = async (id: string) => {
      await sql`DELETE FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = ${publisherId}::uuid AND user_id = ${id}`.execute(trx);
      await trx.deleteFrom("community.publisher_editor").where("publisher_id", "=", publisherId).where("user_id", "=", id).execute();
    };
    const give = async (id: string, role: PublisherRole, by: string) => {
      if (role === "admin")
        await sql`INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES ('publisher', ${publisherId}::uuid, ${id}, ${`team:${by}`}) ON CONFLICT DO NOTHING`.execute(trx);
      else await trx.insertInto("community.publisher_editor").values({ publisher_id: publisherId, user_id: id, added_by: by }).onConflict((oc) => oc.doNothing()).execute();
    };
    const tell = (id: string, kind: "team_invite" | "team_role") =>
      trx.insertInto("ops.notification").values({ user_id: id, kind, actor_id: userId, object_id: publisherId }).execute();
    const uninvite = (id: string) => trx.deleteFrom("community.publisher_invite").where("publisher_id", "=", publisherId).where("user_id", "=", id).returning(["role", "invited_by"]).executeTakeFirst();

    if (action === "accept" || action === "decline") {
      const inv = await uninvite(userId);
      if (!inv) throw new ReaderError(404, "The invitation is gone.");
      if (action === "decline") return;
      // Whoever invited must still be an admin: a removed admin's invitations end with them.
      if (!admins.includes(inv.invited_by)) throw new ReaderError(410, "The invitation is no longer valid.");
      await drop(userId);
      return void (await give(userId, inv.role as PublisherRole, inv.invited_by));
    }
    if (action === "leave") {
      if (admins.includes(userId) && admins.length === 1) throw new ReaderError(409, "Make someone else an admin first.");
      if (!admins.includes(userId) && !(await editor(userId))) throw new ReaderError(404, "Publisher not found.");
      return drop(userId);
    }

    if (!admins.includes(userId)) throw new ReaderError(403, "Only an admin can change the team.");
    if (action === "invite") {
      if (!isRole(b.role)) throw new ReaderError(400, "Choose admin or editor.");
      const handle = String(b.handle ?? "").trim().replace(/^@/, "").toLowerCase().slice(0, 30);
      const u = (await sql<{ id: string }>`
        SELECT id::text FROM identity.app_user u WHERE u.handle = ${handle} AND u.deleted_at IS NULL AND NOT u.is_demo
          AND NOT EXISTS (SELECT 1 FROM social.block k WHERE (k.blocker_id = u.id AND k.blocked_id = ${userId}::uuid) OR (k.blocker_id = ${userId}::uuid AND k.blocked_id = u.id))`.execute(trx)).rows[0];
      if (!u) throw new ReaderError(404, "No reader with that handle.");
      if (admins.includes(u.id) || (await editor(u.id))) throw new ReaderError(409, "Already on the team.");
      const n = await sql<{ n: number }>`
        SELECT (SELECT count(*) FROM community.publisher_editor WHERE publisher_id = ${publisherId}::uuid)::int
             + (SELECT count(*) FROM community.publisher_invite WHERE publisher_id = ${publisherId}::uuid)::int AS n`.execute(trx);
      if (n.rows[0].n + admins.length >= TEAM_MAX) throw new ReaderError(409, `A team has at most ${TEAM_MAX} people.`);
      if (await limited(`team-invite:${userId}`, RATE.teamInvites)) throw new ReaderError(429, "Too many invitations today.");
      const added = await trx
        .insertInto("community.publisher_invite")
        .values({ publisher_id: publisherId, user_id: u.id, role: b.role, invited_by: userId })
        .onConflict((oc) => oc.columns(["publisher_id", "user_id"]).doUpdateSet({ role: b.role as string, invited_by: userId }))
        .returning(sql<boolean>`xmax = 0`.as("fresh"))
        .executeTakeFirst();
      if (added?.fresh) await tell(u.id, "team_invite");
      return;
    }
    const target = String(b.userId ?? "");
    if (!UUID_RE.test(target)) throw new ReaderError(400, "Choose someone.");
    if (action === "cancel") return void (await uninvite(target));
    const isAdmin = admins.includes(target);
    if (!isAdmin && !(await editor(target))) throw new ReaderError(404, "Not on the team.");
    const lastAdmin = isAdmin && admins.length === 1;
    if (action === "remove") {
      if (lastAdmin) throw new ReaderError(409, "Make someone else an admin first.");
      return drop(target);
    }
    if (action === "role") {
      if (!isRole(b.role)) throw new ReaderError(400, "Choose admin or editor.");
      if ((b.role === "admin") === isAdmin) return;
      if (lastAdmin) throw new ReaderError(409, "Make someone else an admin first.");
      await drop(target);
      await give(target, b.role, userId);
      if (target !== userId) await tell(target, "team_role");
      return;
    }
    throw new ReaderError(400, "Unknown change.");
  });
  return (await teamRole(userId, publisherId)) ? publisherTeam(userId, publisherId) : { ok: true };
}
