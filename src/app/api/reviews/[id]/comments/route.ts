import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { ReaderError } from "@/server/reader/library";
import { comments } from "@/server/reader/talk";

/** A review's comments as this viewer may see them (privacy and blocks applied). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const viewer = await getSessionUserId();
    return NextResponse.json(await comments(viewer, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[comments]", (e as Error).message);
    return NextResponse.json({ error: "Comments are unavailable." }, { status: 503 });
  }
}
