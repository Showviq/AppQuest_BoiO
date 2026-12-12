import type { NextRequest } from "next/server";
import { addNote } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";

/** Add a private note: { text, page? }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return readerWrite(req, (u, b) => addNote(u.id, workId, b));
}
