import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { ReaderError } from "@/server/reader/library";
import { seriesSocial } from "@/server/reader/series";

/** A series' hearts, average and reviews as this viewer may see them. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await seriesSocial(await getSessionUserId(), id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[series social]", (e as Error).message);
    return NextResponse.json({ error: "Reviews are unavailable." }, { status: 503 });
  }
}
