import { NextResponse } from "next/server";
import { getCharacter } from "@/lib/characters";
import { characterPreview } from "@/server/characters/preview";
import { keptPicture } from "@/server/kept-pictures";
import { tooMany } from "@/server/light-limit";

/** The link preview picture of a character (og:image). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const busy = tooMany(req, "preview");
  if (busy) return busy;
  const c = getCharacter((await params).id);
  if (!c) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await keptPicture(`character:${c.id}`, () => characterPreview(c))), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800" } });
}
