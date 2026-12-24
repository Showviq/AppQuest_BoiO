import type { NextRequest } from "next/server";
import { browseBooks, browseOf } from "@/server/reader/browse";
import { publicRead } from "@/server/reader/public";

/** The books of such a list with how many items each has: ?kind= &who= &video=1. */
export async function GET(req: NextRequest) {
  return publicRead((viewer) => browseBooks(viewer, browseOf(req.nextUrl.searchParams)));
}
