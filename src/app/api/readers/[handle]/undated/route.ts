import type { NextRequest } from "next/server";
import { undatedBooks } from "@/server/reader/match";
import { publicRead } from "@/server/reader/public";

/** Books they have read on a day nobody knows (?page=0): the end of "Books read" on their profile. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return publicRead((viewer) => undatedBooks(viewer, handle, Number(req.nextUrl.searchParams.get("page") ?? 0)));
}
