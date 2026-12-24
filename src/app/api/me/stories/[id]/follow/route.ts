import type { NextRequest } from "next/server";
import { followStory } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** Hear of new parts: { on }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => followStory(u.id, id, b.on === true));
}
