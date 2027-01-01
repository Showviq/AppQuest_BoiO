import { NextResponse, type NextRequest } from "next/server";
import { searchSeries } from "@/server/catalog/db";
import { tooMany } from "@/server/light-limit";

export const dynamic = "force-dynamic";

/** Series whose name matches ?q= (search results: shown above the books). */
export async function GET(req: NextRequest) {
  const busy = tooMany(req, "works");
  if (busy) return busy;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json({ series: [] });
  try {
    return NextResponse.json({ series: await searchSeries(q, Number(req.nextUrl.searchParams.get("limit")) || 3) });
  } catch {
    return NextResponse.json({ series: [] }, { status: 503 });
  }
}
