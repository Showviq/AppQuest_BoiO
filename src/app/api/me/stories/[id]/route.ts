import type { NextRequest } from "next/server";
import { changeStory } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** Rename my story, end it or go on with it: { title?, finished? }. Parts are posts (/api/me/posts). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => changeStory(u.id, id, b));
}
