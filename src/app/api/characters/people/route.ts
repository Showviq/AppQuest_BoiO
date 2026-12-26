import { NextResponse, type NextRequest } from "next/server";
import { findPeople } from "@/server/characters/people";

/** More characters whose name starts with ?q= (search results: shown above the books). */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  try {
    return NextResponse.json({ people: await findPeople(q) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    console.error("[characters]", (e as Error).message);
    return NextResponse.json({ people: [] }, { status: 503 });
  }
}
