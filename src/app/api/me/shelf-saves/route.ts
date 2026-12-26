import type { NextRequest } from "next/server";
import { readerRead, readerWrite } from "@/server/reader/route";
import { savedShelves } from "@/server/reader/shelf-lists";
import { setShelfSaved } from "@/server/reader/talk";

/** The shelves I saved, newest first. */
export const GET = () => readerRead((u) => savedShelves(u.id));

/** Save or unsave another reader's public shelf: { shelfId, on }. Returns the new save count. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ saves: await setShelfSaved(u.id, String(b.shelfId ?? ""), b.on !== false) }));
}
