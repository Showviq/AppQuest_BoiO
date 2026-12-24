import { NextResponse } from "next/server";
import { readCover } from "@/server/covers";

/** A stored cover from our own address (src/server/covers.ts). */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const bytes = await readCover((await params).key.join("/"));
  if (!bytes) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
