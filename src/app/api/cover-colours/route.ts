import { NextResponse, type NextRequest } from "next/server";
import { coverColours } from "@/server/cover-colours";

/** Spine colours for stored covers (?keys=ab/…,cd/…). A key is a content hash, so the answer never changes. */
export async function GET(req: NextRequest) {
  const colours = await coverColours((req.nextUrl.searchParams.get("keys") ?? "").split(","));
  return NextResponse.json({ colours }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
