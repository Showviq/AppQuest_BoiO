import type { NextRequest } from "next/server";
import { setHighlightHeart } from "@/server/reader/highlights";
import { readerWrite } from "@/server/reader/route";

/** Heart or unheart someone's public highlight: { highlightId, on }. Returns the new count. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ hearts: await setHighlightHeart(u.id, String(b.highlightId ?? ""), b.on !== false) }));
}
