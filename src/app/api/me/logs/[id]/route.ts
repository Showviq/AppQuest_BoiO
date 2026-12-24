import type { NextRequest } from "next/server";
import { ReaderError } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";
import { setCommentsOff } from "@/server/reader/talk";

/** The reviewer turns comments off or on: { commentsOff: boolean }. The review itself is saved with its book. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, async (u, b) => {
    if (typeof b.commentsOff !== "boolean") throw new ReaderError(400, "commentsOff: true or false.");
    await setCommentsOff(u.id, id, b.commentsOff);
  });
}
