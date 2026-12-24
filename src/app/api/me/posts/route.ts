import type { NextRequest } from "next/server";
import { myPosts } from "@/server/reader/posts";
import { readerRead } from "@/server/reader/route";

/** Studio › Posts: the author pages I own and what I posted. */
export async function GET(req: NextRequest) {
  return readerRead((u) => myPosts(u.id, Number(req.nextUrl.searchParams.get("before")) || null));
}
