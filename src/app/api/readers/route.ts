import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { readerSnapshot } from "@/server/reader/snapshot";

/** Other readers as this viewer may see them (privacy and blocks applied): profiles, logs, public shelves.
 * 200+ KB and asked for by most pages, so the browser keeps it for a moment, for this sign-in only (Vary);
 * following or blocking someone fetches it fresh (readers-store.ts refreshReaders). */
export async function GET() {
  try {
    const viewer = await getSessionUserId();
    return NextResponse.json(await readerSnapshot(viewer), { headers: { "Cache-Control": "private, max-age=20, stale-while-revalidate=120", Vary: "Cookie" } });
  } catch (e) {
    console.error("[readers]", (e as Error).message);
    return NextResponse.json({ error: "Readers are unavailable." }, { status: 503 });
  }
}
