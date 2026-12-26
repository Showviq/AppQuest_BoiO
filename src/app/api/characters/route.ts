import { castIndex } from "@/server/characters";
import { NextResponse } from "next/server";

/** Who is in which books, the same for everyone: a profile works out whom its reader has met. */
export async function GET() {
  try {
    return NextResponse.json(await castIndex(), { headers: { "Cache-Control": "public, max-age=600, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error("[characters]", (e as Error).message);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
