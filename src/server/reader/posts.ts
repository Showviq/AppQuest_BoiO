import { NAME, NAME_ALT, servingCols } from "@/server/catalog/db";
import { shownTitle } from "@/server/catalog/shown";
import "server-only";
import { sql, type RawBuilder, type Transaction } from "kysely";
import type { DB } from "@/server/db-types";
import { limited } from "@/server/auth/rate-limit";
import { ownedEntities } from "@/server/catalog/review";
import { db } from "@/server/db";
import {
  AUTHOR_POST_MAX, PIECE_MAX_WORDS, PIECE_PLACE_MAX, type PieceForm, RATE, STORY_PARTS_MAX, STUDIO_ANNOUNCEMENT_MAX, THREAD_TITLE_MAX, authorPostOk, fits, pieceOk,
} from "@/lib/limits";
import { UUID_RE, type AuthorPost, type AuthorPostKind, type ClassicPiece, type MyPosts, type PieceLibrary, type PostList, type Story, type StoryCard, type Writing } from "@/lib/reader-data";
import { publisherPictureUrl } from "./publisher-page";
import { isShared } from "./kept-private";
import { ReaderError, canonicalWork } from "./library";
import type { Newest } from "./paging";
import { onTeam } from "./teams";

/**
 * Author posts and pieces (D-086): every reader posts pieces; notes, excerpts and updates need a verified author
 * page (catalog.owner). Readers like or dislike (dislikes: the writer only), comment and report
 * (talk-on.ts), and follow the author (social.entity_follow).
 */

const KINDS: AuthorPostKind[] = ["note", "excerpt", "update", "piece"];
const FORMS = Object.keys(PIECE_MAX_WORDS) as PieceForm[];
/** Longest post as JSON: 30,000 Bangla characters are 90 KB. */
export const POST_JSON_MAX = 200_000;
const PAGE = 20;
/** A piece's opening in lists. */
const OPENING = 600;
/** A new post tells at most this many followers; the rest find it in Activity. */
const NOTIFY_MAX = 5_000;

const slugOf = (type: "person" | "publisher" | "work", id: RawBuilder<unknown>) =>
  sql`(SELECT s.slug FROM catalog.slug s WHERE s.entity_type = ${type} AND s.entity_id = ${id} AND s.is_primary LIMIT 1)`;

/**
 * Who may see post `p` by user `u`: its writer always; others when it is not hidden, neither blocked the
 * other, a private writer accepted them (social.can_view), and the writer still owns the author page, so
 * a revoked claim takes its posts with it. Without an author page: a reader's own pieces (D-086).
 * A publisher's update belongs to the page, not to who typed it: its team always, others while the page
 * has an admin.
 */
/** I wrote it, or it is my publisher's. */
const ours = (viewer: string | null) => sql<boolean>`(CASE WHEN p.publisher_id IS NULL THEN p.user_id = ${viewer}::uuid ELSE ${onTeam(sql`p.publisher_id`, viewer)} END)`;
/** The writer may post this: a piece of their own, or under an author page they still own. */
const standing = sql`((p.person_id IS NULL AND (p.kind = 'piece' OR u.is_demo))
         OR EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'person' AND o.entity_id = p.person_id AND o.user_id = p.user_id::text))`;
const visible = (viewer: string | null) => sql<boolean>`
  p.deleted_at IS NULL AND u.deleted_at IS NULL AND (${ours(viewer)} OR (p.publisher_id IS NOT NULL AND p.hidden_at IS NULL
      AND EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = p.publisher_id)) OR (p.publisher_id IS NULL AND
    p.hidden_at IS NULL AND social.can_view(${viewer}::uuid, p.user_id)
    AND ${standing}))`;

type Row = {
  id: string; kind: AuthorPostKind; title: string | null; body: string; form: PieceForm | null; written: string | null; place: string | null;
  created_at: Date; mine: boolean | null; hidden: boolean; like_count: number; dislike_count: number | null; comment_count: number; reaction: 1 | -1 | null;
  person_id: string | null; person_slug: string | null; name_bn: string | null; name_rom: string | null; handle: string; display_name: string | null; is_demo: boolean;
  work_id: string | null; work_title: string | null; work_slug: string | null; pinned: boolean;
  publisher_id: string | null; publisher_slug: string | null; pub_bn: string | null; pub_en: string | null;
  pub_colour: string | null; pub_colour_2: string | null; pub_logo: number | null;
  story_id: string | null; story_title: string | null; part_no: number | null; parts: number | null; finished: boolean | null;
};

const rows = (viewer: string | null, where: RawBuilder<unknown>, limit: number, whole: boolean, order: RawBuilder<unknown> = sql`p.created_at DESC`, offset = 0) =>
  sql<Row>`
    SELECT p.id, p.kind, p.title, ${whole ? sql`p.body` : sql`CASE WHEN p.kind = 'piece' THEN left(p.body, ${OPENING}) ELSE p.body END`} AS body,
           p.form, to_char(p.written_on, 'YYYY-MM-DD') AS written, p.place, p.created_at,
           ${ours(viewer)} AS mine, p.hidden_at IS NOT NULL AS hidden, p.like_count, p.comment_count,
           CASE WHEN ${ours(viewer)} THEN p.dislike_count END AS dislike_count,
           (SELECT r.value FROM community.author_post_reaction r WHERE r.post_id = p.id AND r.user_id = ${viewer}::uuid) AS reaction,
           p.person_id, ${slugOf("person", sql`p.person_id`)} AS person_slug, pe.name_bn, pe.name_rom,
           p.publisher_id, ${slugOf("publisher", sql`p.publisher_id`)} AS publisher_slug, pb.name_bn AS pub_bn, pb.name_en AS pub_en,
           pp.colour AS pub_colour, pp.colour_2 AS pub_colour_2, CASE WHEN pp.logo_key IS NOT NULL THEN pp.picture_version END AS pub_logo, p.pinned_at IS NOT NULL AS pinned,
           p.story_id, st.title AS story_title, p.part_no, st.finished_at IS NOT NULL AS finished,
           CASE WHEN p.story_id IS NOT NULL THEN (SELECT count(*)::int FROM community.author_post x WHERE x.story_id = p.story_id AND x.deleted_at IS NULL) END AS parts,
           u.handle::text AS handle, u.display_name, u.is_demo,
           w.id AS work_id, ${shownTitle} AS work_title, ${slugOf("work", sql`w.id`)} AS work_slug
    FROM community.author_post p
    JOIN identity.app_user u ON u.id = p.user_id
    LEFT JOIN catalog.person pe ON pe.id = p.person_id
    LEFT JOIN catalog.publisher pb ON pb.id = p.publisher_id
    LEFT JOIN community.publisher_page pp ON pp.publisher_id = p.publisher_id
    LEFT JOIN community.story st ON st.id = p.story_id
    LEFT JOIN catalog.work w ON w.id = p.work_id AND ${isShared(sql`w.id`)}
    WHERE ${visible(viewer)} AND ${where}
    ORDER BY ${order}, p.id LIMIT ${limit} OFFSET ${offset}`
    .execute(db)
    .then((r) => r.rows.map(shape));

type WriterRow = Pick<Row, "person_id" | "person_slug" | "name_bn" | "name_rom" | "handle" | "display_name" | "is_demo">;
function writer(r: WriterRow): AuthorPost["author"] {
  const name = r.name_bn ?? r.name_rom ?? r.display_name ?? r.handle;
  return { personId: r.person_id ?? undefined, slug: r.person_slug ?? undefined, name, nameEn: r.name_rom ?? name, handle: r.handle, demo: r.is_demo || undefined };
}

function shape(r: Row): AuthorPost {
  // Who on the team typed a publisher's update is the team's business: no handle.
  const author = r.publisher_id
    ? { publisherId: r.publisher_id, slug: r.publisher_slug ?? undefined, name: r.pub_bn ?? r.pub_en ?? "", nameEn: r.pub_en ?? r.pub_bn ?? "", handle: "",
        colours: r.pub_colour && r.pub_colour_2 ? { main: r.pub_colour, second: r.pub_colour_2 } : undefined,
        logo: r.pub_logo === null ? undefined : publisherPictureUrl(r.publisher_id, "logo", r.pub_logo) }
    : writer(r);
  return {
    id: r.id,
    kind: r.kind,
    title: r.title ?? undefined,
    body: r.body,
    form: r.form ?? undefined,
    written: r.written ?? undefined,
    place: r.place ?? undefined,
    book: r.work_id ? { id: r.work_id, slug: r.work_slug, title: r.work_title ?? "" } : undefined,
    story: r.story_id ? { id: r.story_id, title: r.story_title ?? "", part: r.part_no ?? 1, parts: r.parts ?? 1, finished: r.finished || undefined } : undefined,
    pinned: r.pinned || undefined,
    author,
    created: new Date(r.created_at).getTime(),
    mine: r.mine || undefined,
    hidden: r.hidden || undefined,
    likes: r.like_count,
    dislikes: r.dislike_count ?? undefined,
    comments: r.comment_count,
    reaction: r.reaction ?? undefined,
  };
}

export type PostFilter = {
  /** "piece", or "post" for everything else. */
  kind?: string | null;
  form?: string | null;
  /** "following": authors and writers I follow. */
  who?: string | null;
  /** Pieces that are not a part of a story. */
  single?: boolean;
  /** A catalog author's or publisher's id, or the handle of someone who writes on their own profile. */
  by?: string | null;
  book?: string | null;
  mine?: boolean;
  /** Older than this time (ms): the next page. */
  before?: number | null;
  limit?: number | null;
};

/** Someone else's post, by an author, publisher or reader I follow, or a part of a story I follow. */
const fromFollowed = (viewer: string) => sql`p.user_id <> ${viewer}::uuid AND (
  EXISTS (SELECT 1 FROM social.entity_follow e WHERE e.user_id = ${viewer}::uuid AND e.entity_type = 'person' AND e.entity_id = p.person_id)
  OR EXISTS (SELECT 1 FROM social.entity_follow e WHERE e.user_id = ${viewer}::uuid AND e.entity_type = 'publisher' AND e.entity_id = p.publisher_id)
  OR EXISTS (SELECT 1 FROM community.story_follow y WHERE y.user_id = ${viewer}::uuid AND y.story_id = p.story_id)
  OR EXISTS (SELECT 1 FROM social.follow s WHERE s.follower_id = ${viewer}::uuid AND s.followee_id = p.user_id AND s.status = 'accepted' AND p.publisher_id IS NULL))`;

/** For Activity (feed.ts): id and time of what `fromFollowed` finds, `newest` of each page, story and person I follow; and the posts themselves. */
export const followedPostTimes = (viewer: string, newest: Newest) => {
  const each = (source: RawBuilder<unknown>, theirs: RawBuilder<unknown>) => sql`
    SELECT y.id, y.at FROM (${source}) f CROSS JOIN LATERAL (
      SELECT p.id, p.created_at AS at FROM community.author_post p JOIN identity.app_user u ON u.id = p.user_id
      WHERE ${theirs} AND p.user_id <> ${viewer}::uuid AND ${visible(viewer)} ${newest(sql`p.created_at`, sql`p.id`)}) y`;
  const page = (type: PageType) => sql`SELECT entity_id AS id FROM social.entity_follow WHERE user_id = ${viewer}::uuid AND entity_type = ${type}`;
  // People are many, so whether I may see them is asked once each, not once per post.
  // UNION, not UNION ALL: someone whose page and account I both follow is here twice.
  return sql`${each(page("person"), sql`p.person_id = f.id`)} UNION ${each(page("publisher"), sql`p.publisher_id = f.id`)}
    UNION ${each(sql`SELECT story_id AS id FROM community.story_follow WHERE user_id = ${viewer}::uuid`, sql`p.story_id = f.id`)}
    UNION SELECT y.id, y.at FROM social.follow s JOIN identity.app_user u ON u.id = s.followee_id AND u.deleted_at IS NULL AND social.can_view(${viewer}::uuid, u.id)
      CROSS JOIN LATERAL (
        SELECT p.id, p.created_at AS at FROM community.author_post p
        WHERE p.user_id = u.id AND p.publisher_id IS NULL AND p.deleted_at IS NULL AND p.hidden_at IS NULL AND ${standing} ${newest(sql`p.created_at`, sql`p.id`)}) y
      WHERE s.follower_id = ${viewer}::uuid AND s.status = 'accepted'`;
};
export const postsById = (viewer: string | null, ids: string[]) => rows(viewer, sql`p.id = ANY(${ids}::uuid[])`, ids.length, false);

/** Newest first, a page at a time. */
export async function listPosts(viewer: string | null, f: PostFilter): Promise<PostList> {
  const and: RawBuilder<unknown>[] = [];
  if (f.kind === "piece") and.push(sql`p.kind = 'piece'`);
  if (f.kind === "post") and.push(sql`p.kind <> 'piece'`);
  if (FORMS.includes(f.form as PieceForm)) and.push(sql`p.form = ${f.form}`);
  if (f.by) and.push(UUID_RE.test(f.by) ? sql`(p.person_id = ${f.by}::uuid OR p.publisher_id = ${f.by}::uuid)` : sql`u.handle = ${f.by.slice(0, 30)} AND p.person_id IS NULL AND p.publisher_id IS NULL`);
  if (f.single) and.push(sql`p.story_id IS NULL`);
  if (f.book) {
    if (!UUID_RE.test(f.book)) return { posts: [], more: false };
    // Only by the people who made the book: anyone else could promote themselves on its page.
    and.push(sql`p.work_id = ${f.book}::uuid AND EXISTS (
      SELECT 1 FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id WHERE e.work_id = p.work_id AND c.person_id = p.person_id)`);
  }
  if (f.mine) and.push(sql`p.user_id = ${viewer}::uuid AND p.publisher_id IS NULL`);
  if (f.who === "following") {
    if (!viewer) return { posts: [], more: false };
    and.push(fromFollowed(viewer));
  }
  if (f.before && Number.isFinite(f.before) && f.before > 0 && f.before < 4e12) and.push(sql`p.created_at < ${new Date(f.before)}`);
  const n = Math.min(50, Math.max(1, Math.trunc(f.limit || PAGE)));
  const posts = await rows(viewer, and.length ? sql.join(and, sql` AND `) : sql`true`, n + 1, false);
  return { posts: posts.slice(0, n), more: posts.length > n };
}

/** The query string of /api/posts. */
export const postFilter = (sp: URLSearchParams): PostFilter => ({
  kind: sp.get("kind"),
  form: sp.get("form"),
  who: sp.get("who"),
  by: sp.get("by"),
  book: sp.get("book"),
  single: sp.get("single") === "1",
  before: Number(sp.get("before")) || null,
  limit: Number(sp.get("limit")) || null,
});

/** One post, whole. */
export async function getPost(viewer: string | null, id: string): Promise<AuthorPost | null> {
  if (!UUID_RE.test(id)) return null;
  return (await rows(viewer, sql`p.id = ${id}::uuid`, 1, true))[0] ?? null;
}

/** For comments and reports (talk-on.ts): the post's writer and pinned comment, if the viewer may see it. */
export async function findPost(viewer: string | null, id: string) {
  const r = await sql<{ user_id: string; pinned_comment_id: string | null; publisher_id: string | null; ours: boolean | null }>`
    SELECT p.user_id, p.publisher_id, p.pinned_comment_id, ${ours(viewer)} AS ours FROM community.author_post p JOIN identity.app_user u ON u.id = p.user_id
    WHERE p.id = ${id}::uuid AND ${visible(viewer)}`.execute(db);
  return r.rows[0] && { ownerId: r.rows[0].user_id, pinned: r.rows[0].pinned_comment_id, ours: r.rows[0].ours === true, unnamed: !!r.rows[0].publisher_id };
}

// ── writing ──────────────────────────────────────────────────────────────

/** Author pages I may post on. A dead author's page is looked after by their family, who never post as them. */
const myPages = async (userId: string) => (await ownedEntities(userId)).filter((e) => e.type === "person" && !e.dead);

/** Studio › Posts. */
export async function myPosts(userId: string, before: number | null): Promise<MyPosts> {
  const [pages, list, stories, own] = await Promise.all([
    ownedEntities(userId),
    listPosts(userId, { mine: true, before }),
    storyCards(sql`s.user_id = ${userId}::uuid`),
    sql<{ n: number }>`SELECT count(*)::int AS n FROM community.author_post WHERE user_id = ${userId} AND kind = 'piece' AND person_id IS NULL AND deleted_at IS NULL`.execute(db),
  ]);
  return { ...list, stories: stories.map(({ person_id, ...s }) => ({ ...s, personId: person_id })), own: own.rows[0].n, pages: await Promise.all(pages.map(async (p) => ({ ...p, followers: p.type === "person" ? await followerCount(p.id) : undefined }))) };
}

const text = (v: unknown) => (typeof v === "string" ? v.replaceAll("\u0000", "").trim() : "");

function fields(kind: AuthorPostKind, b: Record<string, unknown>) {
  const body = text(b.body);
  const title = kind === "update" ? "" : text(b.title);
  if (!body) throw new ReaderError(400, "Write something first.");
  if (!fits(title, THREAD_TITLE_MAX)) throw new ReaderError(400, `Title: at most ${THREAD_TITLE_MAX} characters.`);
  if (kind !== "piece") {
    if (!authorPostOk(body, kind) || !fits(body, kind === "update" ? STUDIO_ANNOUNCEMENT_MAX : AUTHOR_POST_MAX)) throw new ReaderError(400, "That is too long.");
    return { title: title || null, body, form: null, written_on: null, place: null };
  }
  const form = b.form as PieceForm;
  const written = text(b.written);
  const place = text(b.place);
  if (!FORMS.includes(form)) throw new ReaderError(400, "Choose poem, story or essay.");
  if (!title) throw new ReaderError(400, "A piece needs a title.");
  if (!pieceOk(body, form)) throw new ReaderError(400, `At most ${PIECE_MAX_WORDS[form]} words.`);
  if (!fits(place, PIECE_PLACE_MAX)) throw new ReaderError(400, `Place: at most ${PIECE_PLACE_MAX} characters.`);
  const at = /^(19|20)\d\d-\d\d-\d\d$/.test(written) ? Date.parse(`${written}T00:00:00Z`) : NaN;
  // Today anywhere on Earth is fine: the writer's day may be ahead of the server's.
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== written || at > Date.now() + 14 * 3_600_000) throw new ReaderError(400, "Choose the day it was written.");
  return { title, body, form, written_on: sql<Date>`${written}::date`, place: place || null };
}

/** Post, or edit my own post (its kind and author page stay). The id is the client's: a retry is one post. */
export async function savePost(userId: string, id: string, b: Record<string, unknown>): Promise<AuthorPost> {
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Post id must be a UUID.");
  const old = await db.selectFrom("community.author_post").select(["user_id", "person_id", "publisher_id", "kind", "story_id", "part_no", "deleted_at", "work_id"]).where("id", "=", id).executeTakeFirst();
  const publisher = String(old ? (old.publisher_id ?? "") : (b.publisherId ?? ""));
  if (publisher && !(await onThisTeam(userId, publisher))) throw new ReaderError(old ? 404 : 403, old ? "Post not found." : "Only the publisher's team can post.");
  if (old && ((old.user_id !== userId && !publisher) || old.deleted_at)) throw new ReaderError(404, "Post not found.");
  const person = publisher ? "" : String(old ? (old.person_id ?? "") : (b.personId ?? ""));
  const kind = (old?.kind ?? b.kind) as AuthorPostKind;
  if (!KINDS.includes(kind)) throw new ReaderError(400, "Unknown kind of post.");
  if (publisher && kind !== "update") throw new ReaderError(400, "A publisher posts updates.");
  // Anyone may post pieces on their own profile: every account has a verified phone. Notes, excerpts and
  // updates speak for an author, so they need the author's page.
  if (!publisher && (person ? !(await myPages(userId)).some((p) => p.id === person) : kind !== "piece"))
    throw new ReaderError(403, "Only the verified owner of an author page can post.");
  // A part needs no title of its own.
  const part = kind === "piece" && (old ? !!old.story_id : typeof b.storyId === "string" && !!b.storyId);
  if (part && !text(b.title)) b = { ...b, title: `পর্ব ${old?.part_no ? bn(old.part_no) : "?"}` };
  const values = fields(kind, b);
  let work: string | null = null;
  if (typeof b.bookId === "string" && b.bookId) {
    const w = await canonicalWork(b.bookId);
    if (!w) throw new ReaderError(404, "Book not found.");
    work = w.id;
    if (!w.caps.shared && old?.work_id !== work) throw new ReaderError(400, "This kind of book can't be added here.");
    // A piece or excerpt comes from the writer's own book; a publisher names its own.
    if (kind === "piece" || kind === "excerpt" || publisher) {
      const own = await sql`SELECT 1 FROM catalog.edition e WHERE e.work_id = ${work}::uuid AND ${
        publisher
          ? sql`e.publisher_id = ${publisher}::uuid`
          : sql`EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.edition_id = e.id AND c.person_id = ${person || null}::uuid)`
      } LIMIT 1`.execute(db);
      if (!own.rows.length) throw new ReaderError(400, publisher ? "Choose one of the publisher's books." : "Choose one of your own books.");
    }
  }
  if (old) await db.updateTable("community.author_post").set({ ...values, work_id: work }).where("id", "=", id).execute();
  else
    await db.transaction().execute(async (trx) => {
      // Counted from the table (deleted ones too), one writer at a time: two tabs can't both take the last place.
      await sql`SELECT pg_advisory_xact_lock(hashtext(${`author-post:${userId}`}))`.execute(trx);
      if (publisher) await sql`SELECT pg_advisory_xact_lock(hashtext(${`publisher-post:${publisher}`}))`.execute(trx);
      const since = (ms: number) => sql`now() - make_interval(secs => ${ms / 1000})`;
      const c = await sql<{ posts: number; pieces: number; page: number }>`
        SELECT (SELECT count(*)::int FROM community.author_post x WHERE x.publisher_id = ${publisher || null}::uuid AND x.id <> ${id}
                  AND x.created_at > ${since(RATE.publisherPosts.windowMs)}) AS page, count(*) FILTER (WHERE created_at > ${since(RATE.authorPosts.windowMs)})::int AS posts,
               count(*) FILTER (WHERE kind = 'piece' AND created_at > ${since(RATE.authorPieces.windowMs)})::int AS pieces
        FROM community.author_post WHERE user_id = ${userId} AND id <> ${id}`.execute(trx);
      if (c.rows[0].posts >= RATE.authorPosts.max) throw new ReaderError(429, `${RATE.authorPosts.max} posts a day. Try again tomorrow.`);
      if (kind === "piece" && c.rows[0].pieces >= RATE.authorPieces.max) throw new ReaderError(429, `${RATE.authorPieces.max} pieces a day. Try again tomorrow.`);
      if (publisher && c.rows[0].page >= RATE.publisherPosts.max) throw new ReaderError(429, `${RATE.publisherPosts.max} updates a day. Try again tomorrow.`);
      const inStory = part ? await openStory(trx, userId, person || null, b, values.form) : null;
      if (inStory && text(b.title) === "পর্ব ?") values.title = `পর্ব ${bn(inStory.part_no)}`;
      const added = await trx
        .insertInto("community.author_post")
        .values({ id, user_id: userId, person_id: person || null, publisher_id: publisher || null, story_id: inStory?.id ?? null, part_no: inStory?.part_no ?? null, kind, ...values, work_id: work })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      if (!added) return;
      await sql`
        INSERT INTO ops.notification (user_id, kind, actor_id, object_id)
        SELECT f.user_id, ${publisher ? "publisher_post" : inStory ? "story_part" : "author_post"}, ${publisher ? null : userId}::uuid, ${id}::uuid
        FROM (${followers({ user_id: userId, person_id: person || null, publisher_id: publisher || null, story_id: inStory?.id ?? null })}) f
        JOIN identity.app_user u ON u.id = f.user_id AND u.deleted_at IS NULL AND NOT u.is_demo
        WHERE f.user_id <> ${userId}::uuid AND ${publisher ? sql`true` : sql`social.can_view(f.user_id, ${userId}::uuid)`}
        LIMIT ${NOTIFY_MAX}`.execute(trx);
    });
  const post = await getPost(userId, id);
  if (!post) throw new ReaderError(404, "Post not found.");
  return post;
}

const onThisTeam = async (userId: string, publisher: string) =>
  UUID_RE.test(publisher) && (await sql<{ ok: boolean }>`SELECT ${onTeam(sql`${publisher}::uuid`, userId)} AS ok`.execute(db)).rows[0].ok;

/**
 * The story a new part goes into: one of mine that is not finished, or a new one ({ storyId, storyTitle }).
 * `last` ends it. Runs under the writer's lock, so two parts can't take one number.
 */
async function openStory(trx: Transaction<DB>, userId: string, person: string | null, b: Record<string, unknown>, form: PieceForm | null) {
  const id = String(b.storyId);
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Story id must be a UUID.");
  if (form !== "story" && form !== "essay") throw new ReaderError(400, "Stories and essays can have parts.");
  const s = await trx.selectFrom("community.story").select(["user_id", "person_id", "form", "finished_at", "deleted_at"]).where("id", "=", id).executeTakeFirst();
  if (s) {
    if (s.user_id !== userId || s.deleted_at || s.person_id !== person || s.form !== form) throw new ReaderError(404, "Story not found.");
    if (s.finished_at) throw new ReaderError(409, "This story is finished.");
  } else {
    const title = text(b.storyTitle);
    if (!fits(title, THREAD_TITLE_MAX, 1)) throw new ReaderError(400, "The story needs a name.");
    await trx.insertInto("community.story").values({ id, user_id: userId, person_id: person, title, form }).execute();
  }
  const n = await sql<{ n: number }>`SELECT count(*)::int AS n FROM community.author_post WHERE story_id = ${id} AND deleted_at IS NULL`.execute(trx);
  if (n.rows[0].n >= STORY_PARTS_MAX) throw new ReaderError(409, `A story has at most ${STORY_PARTS_MAX} parts.`);
  if (b.last === true) await trx.updateTable("community.story").set({ finished_at: new Date() }).where("id", "=", id).execute();
  return { id, part_no: n.rows[0].n + 1 };
}

/** SQL: the name of a part without a title of its own ("পর্ব ৩"). */
const partName = (no: RawBuilder<unknown>) => sql`'পর্ব ' || translate((${no})::text, '0123456789', '০১২৩৪৫৬৭৮৯')`;
const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** Who hears of a post: followers of its page, of the story, and of the writer's own account. Each once. */
const followers = (p: { user_id: string; person_id: string | null; publisher_id: string | null; story_id: string | null }) => p.publisher_id ? sql`
  SELECT e.user_id FROM social.entity_follow e WHERE e.entity_type = 'publisher' AND e.entity_id = ${p.publisher_id}::uuid` : sql`
  SELECT e.user_id FROM social.entity_follow e WHERE e.entity_type = 'person' AND e.entity_id = ${p.person_id}::uuid
  UNION SELECT y.user_id FROM community.story_follow y WHERE y.story_id = ${p.story_id}::uuid
  UNION SELECT s.follower_id FROM social.follow s WHERE s.followee_id = ${p.user_id}::uuid AND s.status = 'accepted'`;

/** Delete my post; the notifications that pointed at it go too. */
export async function removePost(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Post not found.");
  const mine = await findPost(userId, id);
  if (!mine?.ours) throw new ReaderError(404, "Post not found.");
  await db.transaction().execute(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`author-post:${mine.ownerId}`}))`.execute(trx);
    const p = await trx
      .updateTable("community.author_post")
      .set({ deleted_at: new Date() })
      .where("id", "=", id)
      .where("deleted_at", "is", null)
      .returning(["user_id", "person_id", "publisher_id", "story_id", "part_no", "created_at"])
      .executeTakeFirst();
    if (!p) throw new ReaderError(404, "Post not found.");
    // The parts after it move up; a story without parts goes too.
    if (p.story_id) {
      await sql`UPDATE community.author_post SET part_no = part_no - 1,
        title = CASE WHEN title = ${partName(sql`part_no`)} THEN ${partName(sql`part_no - 1`)} ELSE title END WHERE story_id = ${p.story_id} AND part_no > ${p.part_no} AND deleted_at IS NULL`.execute(trx);
      await sql`UPDATE community.story SET deleted_at = now() WHERE id = ${p.story_id}
        AND NOT EXISTS (SELECT 1 FROM community.author_post WHERE story_id = ${p.story_id} AND deleted_at IS NULL)`.execute(trx);
    }
    // By follower and time, so each lookup uses the inbox index.
    await sql`
      DELETE FROM ops.notification n USING (${followers(p)}) f
      WHERE n.user_id = f.user_id AND n.created_at >= ${p.created_at} AND n.kind IN ('author_post', 'story_part', 'publisher_post') AND n.object_id = ${id}::uuid`.execute(trx);
  });
}

/** Like (1), dislike (-1) or neither (0). Never my own post. */
export async function react(userId: string, id: string, value: unknown) {
  if (value !== 1 && value !== -1 && value !== 0) throw new ReaderError(400, "Unknown reaction.");
  const p = UUID_RE.test(id) ? await findPost(userId, id) : undefined;
  if (!p) throw new ReaderError(404, "Post not found.");
  if (p.ours) throw new ReaderError(400, "This is your own post.");
  if (value === 0) await db.deleteFrom("community.author_post_reaction").where("post_id", "=", id).where("user_id", "=", userId).execute();
  else
    await sql`
      INSERT INTO community.author_post_reaction AS r (post_id, user_id, value) VALUES (${id}, ${userId}, ${value})
      ON CONFLICT (post_id, user_id) DO UPDATE SET value = EXCLUDED.value WHERE r.value <> EXCLUDED.value`.execute(db);
  const n = await db.selectFrom("community.author_post").select("like_count").where("id", "=", id).executeTakeFirst();
  return { likes: n?.like_count ?? 0 };
}

/** The writer keeps one top-level comment first; null unpins. */
export async function pinComment(userId: string, id: string, commentId: unknown) {
  const p = UUID_RE.test(id) ? await findPost(userId, id) : undefined;
  if (!p?.ours) throw new ReaderError(404, "Post not found.");
  if (commentId !== null) {
    const c =
      typeof commentId === "string" && UUID_RE.test(commentId)
        ? await db
            .selectFrom("community.comment")
            .select("id")
            .where("id", "=", commentId)
            .where("target_type", "=", "author_post")
            .where("target_id", "=", id)
            .where("parent_id", "is", null)
            .where("deleted_at", "is", null)
            .where("hidden_at", "is", null)
            .executeTakeFirst()
        : undefined;
    if (!c) throw new ReaderError(404, "Comment not found.");
  }
  await db.updateTable("community.author_post").set({ pinned_comment_id: commentId as string | null }).where("id", "=", id).execute();
}

// ── stories in parts, a writer's pieces in order ─────────────────────────

/** Cards of stories `s` with a part to read: going on first, then the newest. */
async function storyCards(where: RawBuilder<unknown>): Promise<(StoryCard & { person_id: string | null })[]> {
  const r = await sql<Omit<StoryCard, "updated"> & { updated: Date; person_id: string | null }>`
    SELECT s.id, s.title, s.form, s.person_id, s.finished_at IS NOT NULL AS finished, count(*)::int AS parts, max(p.created_at) AS updated
    FROM community.story s JOIN community.author_post p ON p.story_id = s.id AND p.deleted_at IS NULL AND p.hidden_at IS NULL
    WHERE s.deleted_at IS NULL AND ${where} GROUP BY s.id ORDER BY s.finished_at IS NOT NULL, max(p.created_at) DESC LIMIT 200`.execute(db);
  return r.rows.map((s) => ({ ...s, updated: new Date(s.updated).getTime() }));
}

/** SQL: the posts of one writer: an author or publisher page's id, or a reader's handle for their own profile. */
const byWriter = (by: string) => (UUID_RE.test(by) ? sql`(p.person_id = ${by}::uuid OR p.publisher_id = ${by}::uuid)` : sql`u.handle = ${by.slice(0, 30)} AND p.person_id IS NULL AND p.publisher_id IS NULL`);

export async function writingOf(viewer: string | null, by: string): Promise<Writing> {
  const [pinned, stories] = await Promise.all([
    rows(viewer, sql`p.kind = 'piece' AND p.pinned_at IS NOT NULL AND ${byWriter(by)}`, 1, false),
    storyCards(sql`s.id IN (SELECT p.story_id FROM community.author_post p JOIN identity.app_user u ON u.id = p.user_id WHERE ${visible(viewer)} AND p.kind = 'piece' AND ${byWriter(by)})`),
  ]);
  return { pinned: pinned[0] ?? null, stories: stories.map(({ person_id, ...s }) => (void person_id, s)) };
}

/** The day a post carries: when a piece was written, else when it was posted (Bangladesh time). */
const DAY_OF = sql`coalesce(p.written_on, (p.created_at AT TIME ZONE 'Asia/Dhaka')::date)`;
const SORTS: Record<string, RawBuilder<unknown>> = {
  newest: sql`${DAY_OF} DESC, p.created_at DESC`,
  oldest: sql`${DAY_OF}, p.created_at`,
  title: sql`p.title COLLATE "C" NULLS LAST, p.created_at DESC`,
  liked: sql`p.like_count DESC, p.created_at DESC`,
};
const typeOf = (type: string | null) =>
  FORMS.includes(type as PieceForm) ? sql`p.form = ${type}` : type === "parts" ? sql`p.story_id IS NOT NULL` : KINDS.includes(type as AuthorPostKind) ? sql`p.kind = ${type}` : null;

/**
 * Everything one writer wrote, to search and filter (Studio, author page, profile):
 * ?by= &q= &type=poem|story|essay|parts|note|excerpt|update &year= &month= &sort= &offset=, `pieces=1`
 * leaves notes and updates out, `single=1` leaves out parts of stories. The counts are of everything, unfiltered.
 */
export async function pieceLibrary(viewer: string | null, sp: URLSearchParams): Promise<PieceLibrary> {
  const by = sp.get("by") ?? "";
  const base = sql`${byWriter(by)}${sp.get("pieces") === "1" ? sql` AND p.kind = 'piece'` : sql``}`;
  const and = [base];
  const type = typeOf(sp.get("type"));
  if (type) and.push(type);
  if (sp.get("single") === "1") and.push(sql`p.story_id IS NULL`);
  const [year, month] = [Number(sp.get("year")), Number(sp.get("month"))];
  if (Number.isInteger(year) && year >= 1900 && year <= 2100) and.push(sql`extract(year FROM ${DAY_OF}) = ${year}`);
  if (Number.isInteger(month) && month >= 1 && month <= 12) and.push(sql`extract(month FROM ${DAY_OF}) = ${month}`);
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  // Every word, anywhere in the title, the text, the story's name or the place.
  for (const w of q.normalize("NFC").split(/\s+/).filter(Boolean).slice(0, 6))
    and.push(sql`normalize(concat_ws(' ', p.title, p.body, p.place, (SELECT y.title FROM community.story y WHERE y.id = p.story_id)), NFC) ILIKE ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`);
  const where = sql.join(and, sql` AND `);
  const from = sql`FROM community.author_post p JOIN identity.app_user u ON u.id = p.user_id WHERE ${visible(viewer)}`;
  const offset = Math.min(10_000, Math.max(0, Math.trunc(Number(sp.get("offset")) || 0)));
  const [posts, total, facets] = await Promise.all([
    rows(viewer, where, PAGE, false, SORTS[sp.get("sort") ?? ""] ?? SORTS.newest, offset),
    sql<{ n: number }>`SELECT count(*)::int AS n ${from} AND ${where}`.execute(db),
    sql<{ type: string; year: number; parts: number; n: number }>`
      SELECT coalesce(p.form, p.kind) AS type, extract(year FROM ${DAY_OF})::int AS year, count(p.story_id)::int AS parts, count(*)::int AS n ${from} AND ${base} GROUP BY 1, 2`.execute(db),
  ]);
  const types: Record<string, number> = {};
  for (const f of facets.rows) {
    types[f.type] = (types[f.type] ?? 0) + f.n;
    if (f.parts) types.parts = (types.parts ?? 0) + f.parts;
  }
  return {
    posts, total: total.rows[0].n, more: offset + posts.length < total.rows[0].n, types,
    all: facets.rows.reduce((n, f) => n + f.n, 0), years: [...new Set(facets.rows.map((f) => f.year))].sort((a, b) => b - a),
  };
}

export async function getStory(viewer: string | null, id: string): Promise<Story | null> {
  if (!UUID_RE.test(id)) return null;
  const r = await sql<WriterRow & { id: string; no: number; title: string; created_at: Date; mine: boolean | null; form: PieceForm; story: string; finished: boolean; following: boolean; followers: number }>`
    SELECT p.id, p.part_no AS no, p.title, p.created_at, p.user_id = ${viewer}::uuid AS mine, s.form, s.title AS story, s.finished_at IS NOT NULL AS finished,
           EXISTS (SELECT 1 FROM community.story_follow y WHERE y.story_id = s.id AND y.user_id = ${viewer}::uuid) AS following,
           (SELECT count(*)::int FROM community.story_follow y WHERE y.story_id = s.id) AS followers,
           p.person_id, ${slugOf("person", sql`p.person_id`)} AS person_slug, pe.name_bn, pe.name_rom, u.handle::text AS handle, u.display_name, u.is_demo
    FROM community.story s JOIN community.author_post p ON p.story_id = s.id JOIN identity.app_user u ON u.id = p.user_id
    LEFT JOIN catalog.person pe ON pe.id = p.person_id
    WHERE s.id = ${id}::uuid AND s.deleted_at IS NULL AND ${visible(viewer)} ORDER BY p.part_no`.execute(db);
  const first = r.rows[0];
  if (!first) return null;
  const list = r.rows.map((p) => ({ id: p.id, no: p.no, title: p.title, created: new Date(p.created_at).getTime() }));
  return {
    id, title: first.story, form: first.form, finished: first.finished, parts: list.length, updated: Math.max(...list.map((p) => p.created)),
    author: writer(first), mine: first.mine || undefined, following: first.following || undefined, followers: first.followers, list,
  };
}

/** My story: { title?, finished? }. */
export async function changeStory(userId: string, id: string, b: Record<string, unknown>) {
  const title = b.title === undefined ? undefined : text(b.title);
  if (title !== undefined && !fits(title, THREAD_TITLE_MAX, 1)) throw new ReaderError(400, "The story needs a name.");
  const set = { ...(title !== undefined ? { title } : {}), ...(typeof b.finished === "boolean" ? { finished_at: b.finished ? new Date() : null } : {}) };
  if (!Object.keys(set).length) throw new ReaderError(400, "Nothing to change.");
  const r = UUID_RE.test(id) ? await db.updateTable("community.story").set(set).where("id", "=", id).where("user_id", "=", userId).where("deleted_at", "is", null).returning("id").executeTakeFirst() : undefined;
  if (!r) throw new ReaderError(404, "Story not found.");
}

export async function followStory(userId: string, id: string, on: boolean) {
  if (!on) return void (await db.deleteFrom("community.story_follow").where("user_id", "=", userId).where("story_id", "=", UUID_RE.test(id) ? id : userId).execute());
  const s = await getStory(userId, id);
  if (!s) throw new ReaderError(404, "Story not found.");
  if (s.mine) throw new ReaderError(400, "This is your own story.");
  if (s.finished) throw new ReaderError(409, "This story is finished.");
  if (await limited(`story-follow:${userId}`, RATE.followsPerHour)) throw new ReaderError(429, "Too many follows. Try again later.");
  await db.insertInto("community.story_follow").values({ user_id: userId, story_id: id }).onConflict((oc) => oc.doNothing()).execute();
}

/** Keep one piece first on my page; another takes its place. */
export async function pinPiece(userId: string, id: string, on: boolean) {
  const p = UUID_RE.test(id)
    ? await db.selectFrom("community.author_post").select("person_id").where("id", "=", id).where("user_id", "=", userId).where("kind", "=", "piece").where("deleted_at", "is", null).executeTakeFirst()
    : undefined;
  if (!p) throw new ReaderError(404, "Post not found.");
  await sql`UPDATE community.author_post SET pinned_at = CASE WHEN id = ${id} AND ${on} THEN now() END
    WHERE user_id = ${userId} AND person_id IS NOT DISTINCT FROM ${p.person_id}::uuid AND (pinned_at IS NOT NULL OR id = ${id})`.execute(db);
}

/** My profile's pieces and stories go to my author page (never a dead author's: myPages). */
export async function moveToPage(userId: string, personId: unknown) {
  if (!(await myPages(userId)).some((p) => p.id === personId)) throw new ReaderError(403, "Only the verified owner of an author page can post.");
  await db.transaction().execute(async (trx) => {
    await sql`UPDATE community.story SET person_id = ${personId}::uuid WHERE user_id = ${userId} AND person_id IS NULL`.execute(trx);
    // One pinned piece a page: the page's own stays.
    await sql`UPDATE community.author_post p SET person_id = ${personId}::uuid,
        pinned_at = CASE WHEN EXISTS (SELECT 1 FROM community.author_post x WHERE x.person_id = ${personId}::uuid AND x.pinned_at IS NOT NULL) THEN NULL ELSE p.pinned_at END
      WHERE p.user_id = ${userId} AND p.person_id IS NULL AND p.publisher_id IS NULL AND p.kind = 'piece'`.execute(trx);
  });
}

// ── following an author or a publisher ───────────────────────────────────

type PageType = "person" | "publisher";

export async function followPage(userId: string, type: PageType, pageId: unknown, on: boolean) {
  if (typeof pageId !== "string" || !UUID_RE.test(pageId)) throw new ReaderError(404, "Page not found.");
  const r = await sql<{ id: string }>`
    SELECT p.id FROM ${sql.table(`catalog.${type}`)} p
    WHERE p.id = coalesce((SELECT new_id FROM catalog.redirect WHERE old_id = ${pageId}::uuid AND entity_type = ${type} LIMIT 1), ${pageId}::uuid)`.execute(db);
  const id = r.rows[0]?.id;
  if (!id) throw new ReaderError(404, "Page not found.");
  if (on) {
    if ((await limited(`author-follow:${userId}`, RATE.followsPerHour)) || (await limited(`author-follow-day:${userId}`, RATE.followsPerDay)))
      throw new ReaderError(429, "Too many follows. Try again later.");
    await db.insertInto("social.entity_follow").values({ user_id: userId, entity_type: type, entity_id: id }).onConflict((oc) => oc.doNothing()).execute();
  } else await db.deleteFrom("social.entity_follow").where("user_id", "=", userId).where("entity_type", "=", type).where("entity_id", "=", id).execute();
}

export async function followedPages(userId: string, type: PageType): Promise<string[]> {
  const r = await db
    .selectFrom("social.entity_follow")
    .select("entity_id")
    .where("user_id", "=", userId)
    .where("entity_type", "=", type)
    .orderBy("created_at", "desc")
    .limit(2000)
    .execute();
  return r.map((x) => x.entity_id);
}

export async function followerCount(id: string, type: PageType = "person"): Promise<number> {
  const r = await db
    .selectFrom("social.entity_follow")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("entity_type", "=", type)
    .where("entity_id", "=", id)
    .executeTakeFirst();
  return Number(r?.n ?? 0);
}

// ── famous pieces ────────────────────────────────────────────────────────

let classicsMemo: { day: string; list: ClassicPiece[] } | null = null;

/**
 * Famous public-domain pieces to read here (catalog.piece): for each form, one from each of its eight
 * best-known authors, another choice every day. They keep Pieces from being empty.
 */
export async function classicPieces(): Promise<ClassicPiece[]> {
  const day = new Date().toISOString().slice(0, 10);
  if (classicsMemo?.day === day) return classicsMemo.list;
  await servingCols(); // NAME needs to know whether this build has catalog.person_script
  const { rows: found } = await sql<Omit<ClassicPiece, "opening"> & { html: string }>`
    WITH pool AS (
      SELECT p.id, p.slug, p.title_bn, p.kind, p.year, p.person_id, max(coalesce(p.sitelinks, 0)) OVER (PARTITION BY p.kind, p.person_id) AS fame,
             row_number() OVER (PARTITION BY p.kind, p.person_id ORDER BY p.sitelinks DESC NULLS LAST, p.id) AS rank
      FROM catalog.piece_live p JOIN catalog.piece_text t ON t.piece_id = p.id AND t.revoked_at IS NULL
      WHERE p.public_domain AND p.work_id IS NULL AND p.title_bn IS NOT NULL AND p.kind IN ('poem', 'story', 'essay')
    ), daily AS (
      SELECT DISTINCT ON (kind, person_id) * FROM pool WHERE rank <= 8 ORDER BY kind, person_id, md5(id::text || ${day})
    ), top AS (
      SELECT *, row_number() OVER (PARTITION BY kind ORDER BY fame DESC, person_id) AS place FROM daily
    )
    SELECT top.id, top.slug, top.title_bn AS title, top.kind AS form, top.year, ${sql.raw(NAME("a"))} AS author, ${sql.raw(NAME_ALT("a"))} AS "authorEn", left(t.html, 4000) AS html
    FROM top JOIN catalog.person a ON a.id = top.person_id JOIN catalog.piece_text t ON t.piece_id = top.id
    WHERE top.place <= 8 ORDER BY md5(top.id::text || ${day} || 'order')`.execute(db);
  const list = found.map(({ html, ...p }) => ({ ...p, opening: opening(html, p.title, p.form) }));
  classicsMemo = { day, list };
  return list;
}

/** The first lines of a piece's text, without markup, its own title, or a number, chapter or publisher line above it. */
function opening(html: string, title: string, form: PieceForm) {
  const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
  const lines = html
    .replace(/<[^>]*$/, "")
    .replace(/<br\s*\/?>|<\/(p|h3)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITY[m])
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && l !== title);
  const start = lines.findIndex((l) => (form === "poem" ? /\p{L}{2}.*\s/u.test(l) && !l.startsWith("(") : l.length > 80));
  if (start > 0) lines.splice(0, start);
  return lines.slice(0, 4).join("\n").slice(0, 300);
}
