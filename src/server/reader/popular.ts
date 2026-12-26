import "server-only";
import { sql } from "kysely";
import { type ActivityItem, type ActivityPage, POPULAR_KINDS, type PopularKind } from "@/lib/activity";
import { db } from "@/server/db";
import { browseOf, browsePage } from "./browse";
import { popularShelves } from "./shelf-lists";

/**
 * What Home and Discover show of everyone: the most liked reviews, highlights and shelves of public accounts.
 * These are the busiest pages and the answer is the same for all, so it is worked out once a minute per server and kept.
 * Only what differs per viewer is asked each time: whose items must be left out (blocked either way, mine, and
 * accounts that turned private or closed since).
 */

const KEEP_MS = 60_000;
const POOL = 30;

const MAKE: Record<PopularKind, () => Promise<ActivityPage>> = {
  reviews: () => browsePage(null, browseOf(new URLSearchParams("kind=reviews")), null, POOL, { quiet: true }),
  highlights: () => browsePage(null, browseOf(new URLSearchParams("kind=highlights")), null, POOL, { quiet: true }),
  shelves: () => popularShelves(null, POOL),
};
const kept = new Map<PopularKind, { at: number; page: Promise<ActivityPage> }>();

function everyones(kind: PopularKind): Promise<ActivityPage> {
  const now = Date.now();
  const have = kept.get(kind);
  if (have && now - have.at < KEEP_MS) return have.page;
  // The promise is kept, not its answer: a hundred visitors in the same moment wait for one query.
  const page = MAKE[kind]();
  kept.set(kind, { at: now, page });
  page.catch(() => kept.get(kind)?.page === page && kept.delete(kind));
  return page;
}

const ownerOf = (i: ActivityItem) => (i.kind === "log" ? i.log.handle : i.kind === "highlight" ? i.highlight.handle : i.kind === "shelf" ? i.shelf.owner : "");

export const popularOf = (q: string | null): PopularKind[] => {
  const asked = (q ?? "").split(",");
  return POPULAR_KINDS.filter((k) => asked.includes(k));
};

export async function popularPage(viewer: string | null, kinds: PopularKind[]): Promise<ActivityPage> {
  const pages = await Promise.all(kinds.map(everyones));
  const items = pages.flatMap((p) => p.items);
  const owners = [...new Set(items.map(ownerOf))];
  const { rows } = owners.length
    ? await sql<{ handle: string }>`
        SELECT u.handle::text AS handle FROM identity.app_user u
        WHERE u.handle = ANY(${owners}::citext[]) AND u.deleted_at IS NULL AND NOT u.is_private AND u.id IS DISTINCT FROM ${viewer}::uuid
          AND social.can_view(${viewer}::uuid, u.id)`.execute(db)
    : { rows: [] };
  const ok = new Set(rows.map((r) => r.handle));
  return {
    items: items.filter((i) => ok.has(ownerOf(i))),
    people: [...new Map(pages.flatMap((p) => p.people).filter((p) => ok.has(p.handle)).map((p) => [p.handle, p])).values()],
    books: [...new Map(pages.flatMap((p) => p.books).map((b) => [b.id, b])).values()],
    next: null,
  };
}
