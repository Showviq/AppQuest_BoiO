import type { NextRequest } from "next/server";
import { moveToPage } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** Move the pieces on my profile to my author page: { personId }. */
export async function POST(req: NextRequest) {
  return readerWrite(req, (u, b) => moveToPage(u.id, b.personId));
}
