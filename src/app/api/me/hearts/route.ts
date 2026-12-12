import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { setHeart } from "@/server/reader/talk";

/** Heart or unheart a review: { logId, on }. Returns the new count. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ hearts: await setHeart(u.id, String(b.logId ?? ""), b.on !== false) }));
}
