import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { setSeriesHeart } from "@/server/reader/series";

/** Heart or unheart a series: { seriesId, on }. Returns the new count. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ hearts: await setSeriesHeart(u.id, String(b.seriesId ?? ""), b.on !== false) }));
}
