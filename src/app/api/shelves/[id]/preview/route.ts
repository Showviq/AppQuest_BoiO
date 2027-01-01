import { NextResponse } from "next/server";
import { shelfPreview } from "@/server/reader/shelf-preview";
import { tooMany } from "@/server/light-limit";

/** The link preview picture of a public shelf (og:image). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const busy = tooMany(req, "preview");
  if (busy) return busy;
  const jpg = await shelfPreview((await params).id);
  if (!jpg) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(jpg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" } });
}
