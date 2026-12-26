import type { NextRequest } from "next/server";
import { PROFILE_LISTS } from "@/lib/activity";
import { profileItems } from "@/server/reader/profile";
import { publicRead } from "@/server/reader/public";

/** One tab of a profile: ?list=diary|reviews|highlights|shelves &before=<next of the last page> &limit=. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const q = req.nextUrl.searchParams;
  const list = PROFILE_LISTS.find((l) => l === q.get("list")) ?? "diary";
  return publicRead((viewer) => profileItems(viewer, handle, list, q.get("before"), Number(q.get("limit"))));
}
