import { NextResponse, type NextRequest } from "next/server";
import { parseFilters } from "@/lib/catalog-params";
import { listWorks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** One page of works for lists the server page did not send (same filters as /browse). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  try {
    const res = await listWorks({
      ...parseFilters(sp),
      offset: Number(sp.get("offset")) || 0,
      limit: Number(sp.get("limit")) || 20,
    });
    return NextResponse.json(res);
  } catch {
    return NextResponse.json({ error: "catalog unavailable" }, { status: 503 });
  }
}
