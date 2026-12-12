import type { NextRequest } from "next/server";
import { addSession } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";

/** Log a reading session: { date, pages, minutes }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return readerWrite(req, (u, b) => addSession(u.id, workId, b));
}
