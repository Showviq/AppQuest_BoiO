import type { NextRequest } from "next/server";
import { POST_JSON_MAX, removePost, savePost } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string }> };

/** Post, or edit my own post: { personId, kind, title, body, form, written, place, bookId, publisherId,
 * storyId, storyTitle, last }. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => savePost(u.id, id, b), { max: POST_JSON_MAX });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u) => removePost(u.id, id), { body: false });
}
