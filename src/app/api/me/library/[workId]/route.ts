import type { NextRequest } from "next/server";
import { saveBook } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";

/** Save what changed about one book of mine: { entry, logs, sessions, notes, gone } (lib/reading.ts Change).
 *  Usually a line or two; a device copy moving into an account brings a whole diary, hence the size. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return readerWrite(req, (u, b) => saveBook(u.id, workId, b), { max: 512 * 1024 });
}
