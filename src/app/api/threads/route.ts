import type { NextRequest } from "next/server";
import { publicRead } from "@/server/reader/public";
import { threadsAcross } from "@/server/reader/threads";

/** Across groups: lively now, or ?scope=channels for new posts of the channels I follow. */
export async function GET(req: NextRequest) {
  return publicRead((viewer) => threadsAcross(viewer, req.nextUrl.searchParams.get("scope")));
}
