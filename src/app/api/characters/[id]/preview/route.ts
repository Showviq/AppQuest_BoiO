import { NextResponse } from "next/server";
import { getCharacter } from "@/lib/characters";
import { characterPreview } from "@/server/characters/preview";

/** The link preview picture of a character (og:image). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = getCharacter((await params).id);
  if (!c) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await characterPreview(c)), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800" } });
}
