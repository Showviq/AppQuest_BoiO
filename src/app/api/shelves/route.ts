import type { NextRequest } from "next/server";
import { ACTIVITY_PAGE } from "@/lib/activity";
import { getGenre } from "@/lib/genres";
import { getTopic, topicTheme } from "@/lib/topics";
import { UUID_RE } from "@/lib/reader-data";
import { publicRead } from "@/server/reader/public";
import { exploreShelves, findShelves, shelvesWith } from "@/server/reader/shelf-lists";

/**
 * Public shelves: by name or description (?q=), with a book on them (?book=), or all of them page by page
 * (?sort=popular|new, ?before=). ?genre= or ?topic= narrows the first and the last.
 */
export const GET = (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const topic = getTopic(p.get("topic"));
  const theme = topic ? topicTheme(topic.slug) : (getGenre(p.get("genre"))?.slug ?? null);
  const q = p.get("q")?.trim();
  const book = p.get("book");
  return publicRead((viewer) =>
    p.has("book")
      ? UUID_RE.test(book ?? "")
        ? shelvesWith(viewer, book!)
        : Promise.resolve({ items: [], people: [], books: [], next: null })
      : p.has("q")
        ? findShelves(viewer, q ?? "", theme, Number(p.get("limit")) || undefined)
        : exploreShelves(viewer, { sort: p.get("sort") === "new" ? "new" : "popular", theme, before: p.get("before"), limit: Number(p.get("limit")) || ACTIVITY_PAGE }),
  );
};
