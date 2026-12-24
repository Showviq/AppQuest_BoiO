import type { NextRequest } from "next/server";
import { listPosts, postFilter } from "@/server/reader/posts";
import { publicRead } from "@/server/reader/public";

/** Author posts anyone may see, newest first: ?kind=piece|post &form= &who=following &by= &book= &before= &limit=. */
export async function GET(req: NextRequest) {
  return publicRead((viewer) => listPosts(viewer, postFilter(req.nextUrl.searchParams)));
}
