import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { readerSnapshot } from "@/server/reader/snapshot";

/** Other readers as this viewer may see them (privacy and blocks applied): profiles, logs, public shelves. */
export async function GET() {
  try {
    const viewer = await getSessionUserId();
    return NextResponse.json(await readerSnapshot(viewer), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[readers]", (e as Error).message);
    return NextResponse.json({ error: "Readers are unavailable." }, { status: 503 });
  }
}
