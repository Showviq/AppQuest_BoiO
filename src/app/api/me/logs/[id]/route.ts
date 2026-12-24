import type { NextRequest } from "next/server";
import { ReaderError } from "@/server/reader/library";
import { removeLog } from "@/server/reader/logs";
import { readerWrite } from "@/server/reader/route";
import { setCommentsOff } from "@/server/reader/talk";
import { setLogVideo } from "@/server/reader/video";

/** The reviewer turns comments off or on ({ commentsOff: boolean }), or sets the video ({ videoId: id or null }). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, async (u, b) => {
    if ("videoId" in b) return setLogVideo(u.id, id, b.videoId);
    if (typeof b.commentsOff !== "boolean") throw new ReaderError(400, "commentsOff: true or false.");
    await setCommentsOff(u.id, id, b.commentsOff);
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeLog(u.id, id), { body: false });
}
