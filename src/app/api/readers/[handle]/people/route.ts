import type { NextRequest } from "next/server";
import { followList } from "@/server/reader/people";
import { publicRead } from "@/server/reader/public";

/** Their followers, or whom they follow: ?list=followers|following &before= &limit=. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const q = req.nextUrl.searchParams;
  return publicRead((viewer) => followList(viewer, handle, q.get("list") === "following" ? "following" : "followers", q.get("before"), Number(q.get("limit"))));
}
