import { NextResponse, type NextRequest } from "next/server";
import { searchPieces, searchSeries, suggestWorks } from "@/server/catalog/db";
import { listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** Search-as-you-type: a few works, the best-matching series (if any), authors, publishers and poems/stories (grouped). */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json({ hits: [], series: [], authors: [], publishers: [], pieces: [] });
  try {
    const none = { hits: [] };
    const [hits, series, authors, publishers, pieces] = await Promise.all([
      suggestWorks(q),
      searchSeries(q, 3).catch(() => []),
      listEntities("person", { q, limit: 3 }).catch(() => none),
      listEntities("publisher", { q, limit: 2 }).catch(() => none),
      searchPieces(q, 3).catch(() => []),
    ]);
    return NextResponse.json({ hits, series, authors: authors.hits, publishers: publishers.hits, pieces });
  } catch {
    return NextResponse.json({ hits: [], series: [], authors: [], publishers: [], pieces: [] }, { status: 503 });
  }
}
