import { NextResponse, type NextRequest } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { readPhoto } from "@/server/reader/shelves";

/** A shelf's cover photo. The URL carries ?v=<version>, so a public one can be cached; an hour, because a report can hide it. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await readPhoto(await getSessionUserId(), id);
  if (!p) return new NextResponse(null, { status: 404 });
  const versioned = req.nextUrl.searchParams.get("v") === String(p.version);
  return new NextResponse(new Uint8Array(p.bytes), {
    headers: {
      "Content-Type": p.type,
      "Cache-Control": p.isPublic && versioned ? "private, max-age=3600" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
