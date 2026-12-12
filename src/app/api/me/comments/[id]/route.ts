import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { removeComment } from "@/server/reader/talk";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeComment(u.id, id), { body: false });
}
