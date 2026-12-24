import type { NextRequest } from "next/server";
import { writingOf } from "@/server/reader/posts";
import { publicRead } from "@/server/reader/public";

/** One writer's pieces in order: ?by=<author page id | handle>. */
export async function GET(req: NextRequest) {
  return publicRead((viewer) => writingOf(viewer, req.nextUrl.searchParams.get("by") ?? ""));
}
