import "server-only";
import { randomUUID } from "node:crypto";
import { type RawBuilder, type Transaction, sql } from "kysely";
import { POLL_OPTION_MAX, POLL_QUESTION_MAX, fits } from "@/lib/limits";
import { POLL_DAYS, POLL_OPTIONS, type Poll, pollLabels } from "@/lib/polls";
import { UUID_RE } from "@/lib/reader-data";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { ReaderError } from "./library";
import { findThread, refusesTalk } from "./threads";

/**
 * Polls: one table for a group's (attached to a thread) and Boi-O's own (no thread). One answer per reader,
 * changeable until it closes. Counts reach a reader only after voting or closing, so nobody votes with the
 * crowd; who voted for what is never sent to anyone.
 */

/** A poll as the database builds it: dates are text, counts always there. */
export type PollRow = {
  id: string; question_en: string | null; question_bn: string | null; closes_at: string | null; closed: boolean; mine: number | null;
  options: { n: number; label: string; label_bn: string | null; votes: number }[];
};

/** The one poll matching `where` (alias pl) as JSON, for the viewer; null when there is none. */
export const pollColumn = (viewer: string | null, where: RawBuilder<unknown>) => sql<PollRow | null>`
  (SELECT json_build_object('id', pl.id, 'question_en', pl.question_en, 'question_bn', pl.question_bn, 'closes_at', pl.closes_at,
            'closed', coalesce(pl.closes_at <= now(), false),
            'mine', (SELECT v.n FROM community.poll_vote v WHERE v.poll_id = pl.id AND v.user_id = ${viewer}::uuid),
            'options', (SELECT json_agg(json_build_object('n', o.n, 'label', o.label, 'label_bn', o.label_bn,
                          'votes', (SELECT count(*) FROM community.poll_vote v WHERE v.poll_id = pl.id AND v.n = o.n)) ORDER BY o.n)
                        FROM community.poll_option o WHERE o.poll_id = pl.id))
   FROM community.poll pl WHERE pl.deleted_at IS NULL AND ${where} LIMIT 1)`;

export function shapePoll(r: PollRow): Poll {
  const open = r.mine != null || r.closed;
  return {
    id: r.id,
    question: r.question_en ?? undefined,
    questionBn: r.question_bn ?? undefined,
    options: r.options.map((o) => ({ n: o.n, label: o.label, labelBn: o.label_bn ?? undefined, votes: open ? o.votes : undefined })),
    total: r.options.reduce((sum, o) => sum + o.votes, 0),
    mine: r.mine ?? undefined,
    closesAt: r.closes_at ? Date.parse(r.closes_at) : undefined,
    closed: r.closed,
  };
}

type Checked = { labels: string[]; labelsBn?: string[]; closesAt: Date | null };

function labelsOf(x: unknown): string[] {
  const labels = pollLabels(Array.isArray(x) ? x.filter((o): o is string => typeof o === "string") : []);
  if (labels.length < POLL_OPTIONS.min || labels.length > POLL_OPTIONS.max) throw new ReaderError(400, `A poll has ${POLL_OPTIONS.min} to ${POLL_OPTIONS.max} options.`);
  if (labels.some((l) => !fits(l, POLL_OPTION_MAX))) throw new ReaderError(400, `Option: at most ${POLL_OPTION_MAX} characters.`);
  if (new Set(labels.map((l) => l.toLowerCase())).size < labels.length) throw new ReaderError(400, "Two options are the same.");
  return labels;
}

/** The poll a new thread asks for, checked; undefined when it has none. */
export function pollOf(x: unknown): Checked | undefined {
  if (!x || typeof x !== "object") return;
  const p = x as Record<string, unknown>;
  const days = Number(p.days ?? 0);
  if (!(POLL_DAYS as readonly number[]).includes(days)) throw new ReaderError(400, "Choose how long the poll runs.");
  return { labels: labelsOf(p.options), closesAt: days ? new Date(Date.now() + days * 86_400_000) : null };
}

export async function putPoll(trx: Transaction<DB>, p: Checked & { threadId?: string; userId: string; question?: { en: string; bn: string } }): Promise<string> {
  const id = randomUUID();
  await trx.insertInto("community.poll").values({ id, thread_id: p.threadId ?? null, question_en: p.question?.en ?? null, question_bn: p.question?.bn ?? null, created_by: p.userId, closes_at: p.closesAt }).execute();
  await trx.insertInto("community.poll_option").values(p.labels.map((label, i) => ({ poll_id: id, n: i + 1, label, label_bn: p.labelsBn?.[i] ?? null }))).execute();
  return id;
}

const pollBy = async (viewer: string | null, id: string) => {
  const { rows } = await sql<{ poll: PollRow | null }>`SELECT ${pollColumn(viewer, sql`pl.id = ${id}`)} AS poll`.execute(db);
  if (!rows[0].poll) throw new ReaderError(404, "Poll not found.");
  return shapePoll(rows[0].poll);
};

/** Answer, or change my answer. In a group: its members only, and not while muted. */
export async function vote(userId: string, id: string, n: unknown): Promise<Poll> {
  const p = UUID_RE.test(id)
    ? await db.selectFrom("community.poll").select(["id", "thread_id"]).where("id", "=", id).where("deleted_at", "is", null).executeTakeFirst()
    : undefined;
  if (!p || (p.thread_id && !(await findThread(userId, p.thread_id)))) throw new ReaderError(404, "Poll not found.");
  if (p.thread_id) {
    const no = await refusesTalk(userId, p.thread_id);
    if (no) throw new ReaderError(403, no);
  }
  // The closing time is checked in the same statement as the write: a vote can't slip in after it.
  const { rows } = await sql`
    INSERT INTO community.poll_vote (poll_id, user_id, n)
    SELECT o.poll_id, ${userId}::uuid, o.n FROM community.poll_option o JOIN community.poll pl ON pl.id = o.poll_id
    WHERE o.poll_id = ${id} AND o.n = ${Number.isInteger(n) ? (n as number) : 0} AND (pl.closes_at IS NULL OR pl.closes_at > now())
    ON CONFLICT (poll_id, user_id) DO UPDATE SET n = EXCLUDED.n, voted_at = now()
    RETURNING n`.execute(db);
  const now = await pollBy(userId, id);
  if (!rows.length) throw now.closed ? new ReaderError(409, "This poll is closed.") : new ReaderError(400, "Choose one of the options.");
  return now;
}

export async function endThreadPoll(threadId: string) {
  await sql`UPDATE community.poll SET closes_at = now() WHERE thread_id = ${threadId} AND deleted_at IS NULL AND (closes_at IS NULL OR closes_at > now())`.execute(db);
}

// ── Boi-O's own ──────────────────────────────────────────────────────────

/** Newest first: the open ones, then the closed ones with their results. */
export async function boioPolls(viewer: string | null, limit = 30): Promise<Poll[]> {
  const { rows } = await sql<{ poll: PollRow }>`
    SELECT ${pollColumn(viewer, sql`pl.id = p.id`)} AS poll FROM community.poll p
    WHERE p.thread_id IS NULL AND p.deleted_at IS NULL
    ORDER BY coalesce(p.closes_at <= now(), false), p.created_at DESC LIMIT ${limit}`.execute(db);
  return rows.map((r) => shapePoll(r.poll));
}

/** The one Home shows: the newest still open. */
export const openPoll = async (viewer: string | null) => (await boioPolls(viewer, 1)).find((p) => !p.closed) ?? null;

/** Staff ask in both languages; each option too. */
export async function newBoioPoll(userId: string, b: Record<string, unknown>): Promise<string> {
  const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const question = { en: text(b.question), bn: text(b.questionBn) };
  if (!fits(question.en, POLL_QUESTION_MAX, 1) || !fits(question.bn, POLL_QUESTION_MAX, 1)) throw new ReaderError(400, `Question: 1 to ${POLL_QUESTION_MAX} characters, in both languages.`);
  const poll = pollOf(b)!;
  const labelsBn = labelsOf(b.optionsBn);
  if (labelsBn.length !== poll.labels.length) throw new ReaderError(400, "Give every option in both languages.");
  return db.transaction().execute((trx) => putPoll(trx, { ...poll, labelsBn, userId, question }));
}

/** End a Boi-O poll now, or take it away. */
export async function changeBoioPoll(id: string, what: { deleted_at: Date } | { closes_at: Date }) {
  const r = UUID_RE.test(id)
    ? await db.updateTable("community.poll").set(what).where("id", "=", id).where("thread_id", "is", null).where("deleted_at", "is", null).executeTakeFirst()
    : undefined;
  if (!r?.numUpdatedRows) throw new ReaderError(404, "Poll not found.");
}
