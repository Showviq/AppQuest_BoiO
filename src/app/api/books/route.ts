import { NextResponse, type NextRequest } from "next/server";
import { bookFromHit } from "@/lib/catalog-book";
import { UUID_RE } from "@/lib/reader-data";
import { getWorkHitsAsAsked, isCatalogUnavailable } from "@/server/catalog/db";

const MAX = 100;

/** Book cards for these work ids (?ids=a,b,c), so lists of other readers' books can show titles and covers. */
export async function GET(req: NextRequest) {
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => UUID_RE.test(x)))].slice(0, MAX);
  if (!ids.length) return NextResponse.json({ books: [] });
  try {
    const hits = await getWorkHitsAsAsked(ids);
    return NextResponse.json({ books: hits.map(bookFromHit) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    if (isCatalogUnavailable(e)) return NextResponse.json({ books: [] }, { status: 503 });
    throw e;
  }
}
