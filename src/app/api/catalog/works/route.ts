import { NextResponse, type NextRequest } from "next/server";
import { PAGE, PAGES_MAX, parseFilters } from "@/lib/catalog-params";
import { listWorks } from "@/server/catalog/db";
import { tooMany } from "@/server/light-limit";

export const dynamic = "force-dynamic";

/** One page of works for lists the server page did not send (same filters as /browse). */
export async function GET(req: NextRequest) {
  const busy = tooMany(req, "works");
  if (busy) return busy;
  const sp = req.nextUrl.searchParams;
  try {
    const res = await listWorks({
      ...parseFilters(sp),
      offset: Math.min(Math.trunc(Number(sp.get("offset"))) || 0, (PAGES_MAX - 1) * PAGE),
      limit: Math.trunc(Number(sp.get("limit"))) || PAGE,
    });
    return NextResponse.json(res);
  } catch {
    return NextResponse.json({ error: "catalog unavailable" }, { status: 503 });
  }
}
