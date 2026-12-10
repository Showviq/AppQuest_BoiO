import { NextResponse, type NextRequest } from "next/server";
import { searchSeries, suggestWorks } from "@/server/catalog/db";
import { listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** Search-as-you-type: a few works, the best-matching series (if any), and authors and publishers (grouped). */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json({ hits: [], series: [], authors: [], publishers: [] });
  try {
    const none = { hits: [] };
    const [hits, series, authors, publishers] = await Promise.all([
      suggestWorks(q),
      searchSeries(q, 3).catch(() => []),
      listEntities("person", { q, limit: 3 }).catch(() => none),
      listEntities("publisher", { q, limit: 2 }).catch(() => none),
    ]);
    return NextResponse.json({ hits, series, authors: authors.hits, publishers: publishers.hits });
  } catch {
    return NextResponse.json({ hits: [], series: [], authors: [], publishers: [] }, { status: 503 });
  }
}
