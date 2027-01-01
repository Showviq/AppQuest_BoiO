import { NextResponse, type NextRequest } from "next/server";
import { coverColours } from "@/server/cover-colours";
import { tooMany } from "@/server/light-limit";

/** Spine colours for stored covers (?keys=ab/…,cd/…). A key is a content hash, so the answer never changes. */
export async function GET(req: NextRequest) {
  const busy = tooMany(req, "colours");
  if (busy) return busy;
  const colours = await coverColours((req.nextUrl.searchParams.get("keys") ?? "").split(","));
  return NextResponse.json({ colours }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
