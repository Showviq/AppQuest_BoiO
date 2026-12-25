import "server-only";
import { shortAgo, dayOf } from "@/lib/dates";
import { type Selectable, sql } from "kysely";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import type { Log, Person, PublicShelf, ReaderSnapshot } from "@/lib/reader-data";
import { fromHalf } from "./library";
import { photoUrl } from "./shelves";

/**
 * Other readers as one viewer may see them (docs/08 §10 "Visibility in one place"):
 * - blocked either way: not there at all;
 * - private and not followed (social.can_view false): name, handle and bio only;
 * - the viewer's own rows are left out (the browser has them) and the viewer is "me" in follow lists.
 * Demo-sized on purpose (see ReaderSnapshot); every list is capped.
 */

const MAX_READERS = 300;
const MAX_LOGS = 600;

/** "now", "5m", "2h", "3d", "2w", "3mo", "1y": the short style the screens were built with. */
export { shortAgo };

// Kantha-thread banner pairs; a reader without a chosen banner gets one from their handle.
const BANNERS = [
  ["#1f3d2b", "#56713f"],
  ["#8c2b25", "#c4672f"],
  ["#2e3192", "#5e6ad2"],
  ["#5e2a84", "#b4235a"],
  ["#0f766e", "#2c5866"],
  ["#9a6500", "#c4672f"],
];
const bannerOf = (handle: string) => {
  const [a, b] = BANNERS[[...handle].reduce((n, c) => n + c.charCodeAt(0), 0) % BANNERS.length];
  return `linear-gradient(135deg, ${a}, ${b})`;
};
/** Only our own banner shape reaches a style attribute. */
const COVER_RE = /^linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/i;
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 20) : []);

type Profile = { location?: string; cover?: string; genres?: string[]; languages?: string[]; authors?: string[]; badges?: string[]; streak?: number };

// ── one row as the screens draw it (also used by feed.ts) ───────────────

export function logOf(r: Selectable<DB["library.log"]>, handle: string, now: number): Log & { created: number } {
  const created = new Date(r.created_at).getTime();
  return {
    id: r.id,
    handle,
    bookId: r.work_id,
    rating: fromHalf(r.rating),
    review: r.review ?? undefined,
    spoiler: r.has_spoiler || undefined,
    reread: r.is_reread || undefined,
    editionId: r.edition_id ?? undefined,
    editionRating: r.edition_rating ?? undefined,
    date: r.finished_on ? dayOf(r.finished_on) : "",
    state: r.state === "finished" ? undefined : (r.state as Log["state"]),
    stoppedPage: r.stopped_page ?? undefined,
    earlier: r.is_earlier || undefined,
    videoId: r.video_id ?? undefined,
    ago: shortAgo(created, now),
    hearts: r.heart_count,
    comments: r.comment_count,
    commentsOff: r.comments_off || undefined,
    created,
  };
}

/** Shelves with their books in order; the caller says whose and which. */
export const shelfRows = () =>
  db
    .selectFrom("social.shelf as s")
    .select(["s.id", "s.owner_id", "s.name", "s.description", "s.save_count", "s.heart_count", "s.color", "s.cover_work_id", "s.cover_style", "s.photo_key", "s.photo_version", "s.created_at"])
    .select((eb) =>
      eb
        .selectFrom("social.shelf_item as i")
        .whereRef("i.shelf_id", "=", "s.id")
        .select(sql<string[]>`coalesce(array_agg(i.work_id::text ORDER BY i.position), '{}')`.as("ids"))
        .as("book_ids"),
    );

export const shelfOf = (s: Awaited<ReturnType<ReturnType<typeof shelfRows>["execute"]>>[number], owner: string): PublicShelf => ({
  id: s.id,
  name: s.name,
  owner,
  description: s.description ?? undefined,
  bookIds: (s.book_ids as string[] | null) ?? [],
  saves: s.save_count,
  hearts: s.heart_count,
  color: s.color,
  coverBookId: s.cover_work_id ?? undefined,
  coverStyle: s.cover_style as PublicShelf["coverStyle"],
  photo: photoUrl(s),
  created: new Date(s.created_at).getTime(),
});

export const HIGHLIGHT_COLUMNS = ["id", "user_id", "work_id", "page", "body", "note", "has_spoiler", "source", "heart_count", "created_at"] as const;

export const highlightOf = (h: Pick<Selectable<DB["library.highlight"]>, (typeof HIGHLIGHT_COLUMNS)[number]>, handle: string): ReaderSnapshot["highlights"][number] => ({
  id: h.id,
  handle,
  bookId: h.work_id,
  page: h.page ?? undefined,
  text: h.body,
  note: h.note ?? undefined,
  spoiler: h.has_spoiler,
  source: h.source === "scan" ? "scan" : "typed",
  visibility: "public",
  created: new Date(h.created_at).getTime(),
  hearts: h.heart_count,
});

export async function readerSnapshot(viewerId: string | null): Promise<ReaderSnapshot> {
  const viewer = viewerId ?? null;
  const users = (
    await sql<{
      id: string;
      handle: string;
      name: string | null;
      bio: string | null;
      is_private: boolean;
      is_demo: boolean;
      profile: Profile;
      visible: boolean;
      books_read: number | null;
      reviews: number | null;
      pages: number | null;
    }>`
      SELECT u.id, u.handle::text AS handle, u.display_name AS name, u.bio, u.is_private, u.is_demo, u.profile,
             social.can_view(${viewer}::uuid, u.id) AS visible,
             s.books_read, s.reviews,
             (SELECT sum(pages)::int FROM library.reading_session r WHERE r.user_id = u.id) AS pages
      FROM identity.app_user u
      LEFT JOIN library.user_stats s ON s.user_id = u.id
      WHERE u.deleted_at IS NULL AND u.handle IS NOT NULL AND u.id IS DISTINCT FROM ${viewer}::uuid
        AND NOT EXISTS (SELECT 1 FROM social.block b
                        WHERE (b.blocker_id = u.id AND b.blocked_id = ${viewer}::uuid)
                           OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = u.id))
      -- Readers whose reviews or highlights this viewer may read come first: by date alone, new accounts
      -- with nothing to show push them past the limit and Home has no highlights.
      ORDER BY (social.can_view(${viewer}::uuid, u.id) AND (
                 EXISTS (SELECT 1 FROM library.highlight h WHERE h.user_id = u.id AND h.visibility = 'public' AND h.deleted_at IS NULL AND h.hidden_at IS NULL)
                 OR EXISTS (SELECT 1 FROM library.log l WHERE l.user_id = u.id AND l.review IS NOT NULL AND l.deleted_at IS NULL AND l.hidden_at IS NULL)
               )) DESC, u.updated_at DESC
      LIMIT ${MAX_READERS}`.execute(db)
  ).rows;

  const byId = new Map(users.map((u) => [u.id, u]));
  const handleOf = (id: string) => (id === viewer ? "me" : byId.get(id)?.handle);
  const open = users.filter((u) => u.visible).map((u) => u.id);
  const none = ["00000000-0000-0000-0000-000000000000"]; // `IN ()` is not valid SQL

  const [entries, logs, follows, shelves, adds, highlights] = await Promise.all([
    db
      .selectFrom("library.entry")
      .select(["user_id", "work_id", "status", "read_before", "favourite_pos", "is_owned", "updated_at"])
      .where("user_id", "in", open.length ? open : none)
      .orderBy("updated_at", "desc")
      .execute(),
    db
      .selectFrom("library.log")
      .selectAll()
      .where("user_id", "in", open.length ? open : none)
      .where("deleted_at", "is", null)
      .where("hidden_at", "is", null)
      // A review, or a book finished on a day: the rest of a diary is the reader's own.
      .where((eb) => eb.or([eb("review", "is not", null), eb.and([eb("state", "=", "finished"), eb("finished_on", "is not", null)])]))
      .orderBy("created_at", "desc")
      .limit(MAX_LOGS)
      .execute(),
    db
      .selectFrom("social.follow")
      .select(["follower_id", "followee_id"])
      .where("status", "=", "accepted")
      .where((eb) => eb.or([eb("follower_id", "in", open.length ? open : none), eb("followee_id", "in", open.length ? open : none)]))
      .execute(),
    shelfRows()
      .where("s.owner_id", "in", open.length ? open : none)
      .where("s.is_public", "=", true)
      .where("s.deleted_at", "is", null)
      .where("s.hidden_at", "is", null)
      .orderBy("s.save_count", "desc")
      .execute(),
    db
      .selectFrom("social.activity as a")
      .innerJoin("library.entry as e", (j) => j.onRef("e.user_id", "=", "a.actor_id").onRef("e.work_id", "=", "a.work_id"))
      .select(["a.actor_id", "a.work_id", "a.created_at"])
      .where("a.verb", "=", "want")
      .where("e.status", "=", "want")
      .where("a.deleted_at", "is", null)
      .where("a.actor_id", "in", open.length ? open : none)
      .orderBy("a.created_at", "desc")
      .limit(100)
      .execute(),
    db
      .selectFrom("library.highlight")
      .select(HIGHLIGHT_COLUMNS)
      .where("user_id", "in", open.length ? open : none)
      .where("visibility", "=", "public")
      .where("deleted_at", "is", null)
      .where("hidden_at", "is", null)
      .orderBy("created_at", "desc")
      .limit(MAX_LOGS)
      .execute(),
  ]);

  const now = Date.now();
  const outLogs = logs.map((r) => logOf(r, handleOf(r.user_id)!, now));
  const shelvesOut = shelves.map((s) => ({ ...shelfOf(s, handleOf(s.owner_id)!), ownerId: s.owner_id }));

  const people: Person[] = users.map((u) => {
    const p = u.profile ?? {};
    const base: Person = {
      handle: u.handle,
      name: u.name ?? u.handle,
      bio: u.bio ?? "",
      location: typeof p.location === "string" ? p.location : "",
      cover: typeof p.cover === "string" && COVER_RE.test(p.cover) ? p.cover : bannerOf(u.handle),
      genres: strings(p.genres),
      languages: strings(p.languages),
      authors: strings(p.authors),
      featured: [],
      shelf: [],
      owned: [],
      stats: { books: u.books_read ?? 0, pages: u.pages ?? 0, streak: typeof p.streak === "number" ? p.streak : 0, reviews: u.reviews ?? 0 },
      reviews: [],
      lists: [],
      badges: strings(p.badges),
      followers: [],
      following: [],
      private: u.is_private || undefined,
      demo: u.is_demo || undefined,
    };
    if (!u.visible) return { ...base, genres: [], languages: [], authors: [], badges: [], stats: { books: 0, pages: 0, streak: 0, reviews: 0 } };
    const mine = entries.filter((e) => e.user_id === u.id);
    base.featured = mine.filter((e) => e.favourite_pos != null).sort((a, b) => a.favourite_pos! - b.favourite_pos!).map((e) => e.work_id);
    base.shelf = mine.filter((e) => e.status === "read" || e.read_before).slice(0, 60).map((e) => e.work_id);
    base.owned = mine.filter((e) => e.is_owned).slice(0, 60).map((e) => e.work_id);
    base.reviews = outLogs
      .filter((l) => l.handle === u.handle && l.review)
      .slice(0, 20)
      .map((l) => ({ bookId: l.bookId, rating: l.rating ?? 0, text: l.review!, ago: l.ago }));
    base.lists = shelvesOut.filter((s) => s.ownerId === u.id).map((s) => ({ title: s.name, bookIds: s.bookIds }));
    base.followers = follows.filter((f) => f.followee_id === u.id).map((f) => handleOf(f.follower_id)).filter((h): h is string => !!h);
    base.following = follows.filter((f) => f.follower_id === u.id).map((f) => handleOf(f.followee_id)).filter((h): h is string => !!h);
    return base;
  });

  return {
    people,
    logs: outLogs,
    listAdds: adds.map((a) => {
      const created = new Date(a.created_at).getTime();
      return { handle: handleOf(a.actor_id)!, bookId: a.work_id!, ago: shortAgo(created, now), created };
    }),
    shelves: shelvesOut.map((s) => ({ ...s, ownerId: undefined })),
    highlights: highlights.map((h) => highlightOf(h, handleOf(h.user_id)!)),
  };
}
