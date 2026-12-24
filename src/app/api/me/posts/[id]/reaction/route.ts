import type { NextRequest } from "next/server";
import { react } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** { value: 1 | -1 | 0 }: like, dislike, neither. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => react(u.id, id, b.value));
}
