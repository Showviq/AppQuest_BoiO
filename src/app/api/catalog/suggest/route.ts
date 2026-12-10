import { NextResponse, type NextRequest } from "next/server";
import { searchSeries, suggestWorks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Search-as-you-type: a few works for the dropdown, and the best-matching series (if any). */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json({ hits: [], series: [] });
  try {
    const [hits, series] = await Promise.all([suggestWorks(q), searchSeries(q, 3).catch(() => [])]);
    return NextResponse.json({ hits, series });
  } catch {
    return NextResponse.json({ hits: [], series: [] }, { status: 503 });
  }
}
