import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { removeCommentOn } from "@/server/reader/talk-on";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeCommentOn(u.id, id), { body: false });
}
