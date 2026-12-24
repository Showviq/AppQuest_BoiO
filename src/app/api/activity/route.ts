import type { NextRequest } from "next/server";
import { activityPage } from "@/server/reader/feed";
import { publicRead } from "@/server/reader/public";

/** What the people, authors, publishers and channels I follow did, newest first: ?before=<next of the last page>&limit=. Signed out: nothing. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return publicRead((viewer) => activityPage(viewer, q.get("before"), Number(q.get("limit"))));
}
