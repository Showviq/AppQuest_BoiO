import type { NextRequest } from "next/server";
import { browseOf, browsePage } from "@/server/reader/browse";
import { publicRead } from "@/server/reader/public";

/** Community's public lists: ?kind=reviews|highlights &who=following &sort=popular|recent &book= &video=1 &before=<next of the last page> &limit=. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return publicRead((viewer) => browsePage(viewer, browseOf(q), q.get("before"), Number(q.get("limit"))));
}
