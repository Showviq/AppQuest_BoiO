import { NextResponse, type NextRequest } from "next/server";
import { remembered, searchPieces, searchSeries, suggestWorks } from "@/server/catalog/db";
import { listEntities } from "@/server/catalog/entities";
import { findPeople } from "@/server/characters/people";
import { tooMany } from "@/server/light-limit";

export const dynamic = "force-dynamic";

/** One of the lists could not be read: the answer is given but not kept. */
class Partial extends Error {
  constructor(readonly data: unknown) {
    super("partial");
  }
}

async function suggest(q: string) {
  let whole = true;
  const or = <T>(p: Promise<T>, empty: T) => p.catch(() => ((whole = false), empty));
  const none = { hits: [] as Awaited<ReturnType<typeof listEntities>>["hits"] };
  const [hits, series, authors, publishers, pieces, people] = await Promise.all([
    suggestWorks(q),
    or(searchSeries(q, 3), []),
    or<{ hits: typeof none.hits }>(listEntities("person", { q, limit: 3 }), none),
    or<{ hits: typeof none.hits }>(listEntities("publisher", { q, limit: 2 }), none),
    or(searchPieces(q, 3), []),
    or(findPeople(q, 2), []),
  ]);
  const data = { hits, series, authors: authors.hits, publishers: publishers.hits, pieces, people };
  if (!whole) throw new Partial(data);
  return data;
}

/** Search-as-you-type: a few works, the best-matching series (if any), authors, publishers and poems/stories (grouped), and characters. */
export async function GET(req: NextRequest) {
  const busy = tooMany(req, "suggest");
  if (busy) return busy;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (q.length < 2) return NextResponse.json({ hits: [], series: [], authors: [], publishers: [], pieces: [], people: [] });
  try {
    const data = await remembered(`suggest:${q.toLowerCase()}`, () => suggest(q));
    // The browser keeps it a few minutes: deleting a letter asks nothing again.
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    if (e instanceof Partial) return NextResponse.json(e.data);
    return NextResponse.json({ hits: [], series: [], authors: [], publishers: [], pieces: [], people: [] }, { status: 503 });
  }
}
