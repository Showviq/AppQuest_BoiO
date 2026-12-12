import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { addComment } from "@/server/reader/talk";

/** Comment on a review or reply to a comment: { id (uuid), logId, parentId?, text }. */
export async function POST(req: NextRequest) {
  return readerWrite(req, (u, b) => addComment(u.id, b));
}
