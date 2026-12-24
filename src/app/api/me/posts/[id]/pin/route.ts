import type { NextRequest } from "next/server";
import { pinComment } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** { commentId } to pin a comment on my post, { commentId: null } to unpin. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => pinComment(u.id, id, b.commentId ?? null));
}
