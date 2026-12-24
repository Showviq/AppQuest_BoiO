import type { NextRequest } from "next/server";
import { followPage, followedPages } from "@/server/reader/posts";
import { readerRead, readerWrite } from "@/server/reader/route";

/** The catalog authors and publishers I follow. */
export const GET = () => readerRead(async (u) => ({ authors: await followedPages(u.id, "person"), publishers: await followedPages(u.id, "publisher") }));

/** { personId or publisherId, on }. */
export async function POST(req: NextRequest) {
  return readerWrite(req, (u, b) => followPage(u.id, b.publisherId ? "publisher" : "person", b.publisherId ?? b.personId, b.on === true));
}
