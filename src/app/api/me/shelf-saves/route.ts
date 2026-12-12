import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { setShelfSaved } from "@/server/reader/talk";

/** Save or unsave another reader's public shelf: { shelfId, on }. Returns the new save count. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ saves: await setShelfSaved(u.id, String(b.shelfId ?? ""), b.on !== false) }));
}
