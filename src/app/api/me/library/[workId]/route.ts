import type { NextRequest } from "next/server";
import { putEntry, removeEntry } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ workId: string }> };

/** Store one library entry as the browser computed it (status, page, rating, owned, favourite …). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { workId } = await params;
  return readerWrite(req, (u, b) => putEntry(u.id, workId, b));
}

/** Take the book out of my library (with its sessions and notes). */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { workId } = await params;
  return readerWrite(req, (u) => removeEntry(u.id, workId), { body: false });
}
