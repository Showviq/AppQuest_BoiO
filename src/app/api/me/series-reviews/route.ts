import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { putSeriesReview } from "@/server/reader/series";

/** Write or change my review of a series: { id (uuid), seriesId, review, spoiler }. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ id: await putSeriesReview(u.id, b) }));
}
