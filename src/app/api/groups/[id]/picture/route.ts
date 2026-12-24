import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { readPicture } from "@/server/reader/groups";

/** A group's picture. The URL carries ?v=<version>; an hour, because a report can hide the group. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await readPicture(await getSessionUserId(), (await params).id);
  if (!p) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(p.bytes), {
    headers: { "Content-Type": p.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
