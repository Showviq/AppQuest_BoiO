import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { coverTakenDown } from "@/server/catalog/db";

// Stored cover copies (D-061) when no CDN is set (NEXT_PUBLIC_COVER_BASE): dev, or a server that keeps
// the files itself. Names are content hashes, so a file never changes: cached for a year.
const DIR = process.env.COVER_DIR || path.join(process.cwd(), ".data", "covers");
// What readers get (covers serve): a Rokomari cover's watermark-free copy under Rokomari's permission (D-061), else
// ours; a file stored since the last relink comes from DIR.
const SERVE = process.env.COVER_SERVE_DIR || path.join(process.cwd(), ".data", "covers_serve");
const NAME = /^[0-9a-f]{2}\/[0-9a-f]{20}-(?:128|256)\.webp$/;

export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const name = (await params).key.join("/");
  if (!NAME.test(name)) return new NextResponse(null, { status: 404 });
  // Taken down for a rights holder (D-078). While the catalog can't answer, covers still show.
  if (await coverTakenDown(name.replace(/-\d+\.webp$/, "")).catch(() => false)) return new NextResponse(null, { status: 404 });
  let bytes: Buffer;
  try {
    bytes = await readFile(path.join(SERVE, name)).catch(() => readFile(path.join(DIR, name)));
  } catch {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
