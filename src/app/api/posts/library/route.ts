import type { NextRequest } from "next/server";
import { pieceLibrary } from "@/server/reader/posts";
import { publicRead } from "@/server/reader/public";

/** One writer's posts, searched and filtered (posts.ts pieceLibrary). */
export async function GET(req: NextRequest) {
  return publicRead((viewer) => pieceLibrary(viewer, req.nextUrl.searchParams));
}
