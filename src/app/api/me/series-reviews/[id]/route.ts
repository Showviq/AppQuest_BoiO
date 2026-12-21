import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { removeSeriesReview } from "@/server/reader/series";

/** Delete my review of a series. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeSeriesReview(u.id, id), { body: false });
}
