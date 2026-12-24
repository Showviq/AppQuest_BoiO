import type { NextRequest } from "next/server";
import { listGroups } from "@/server/reader/groups";
import { publicRead } from "@/server/reader/public";

/** My groups and channels, and others to find: ?q=, ?kind=group|channel. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return publicRead((viewer) => listGroups(viewer, q.get("q") ?? "", q.get("kind")));
}
