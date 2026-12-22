import { NextResponse, type NextRequest } from "next/server";
import { UUID_RE } from "@/lib/reader-data";
import { editionCovers, isCatalogUnavailable } from "@/server/catalog/db";

const MAX = 100;

/** Covers of these editions (?ids=a,b,c), for the reader's own lists (D-072). null: it has none; missing: no such edition. */
export async function GET(req: NextRequest) {
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => UUID_RE.test(x)))].slice(0, MAX);
  if (!ids.length) return NextResponse.json({ covers: {} });
  try {
    return NextResponse.json({ covers: await editionCovers(ids) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    if (isCatalogUnavailable(e)) return NextResponse.json({ covers: {} }, { status: 503 });
    throw e;
  }
}
