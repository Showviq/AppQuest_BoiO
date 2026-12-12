import { readFileSync } from "node:fs";
import { NextResponse, type NextRequest } from "next/server";
import { avatarFile, findById } from "@/server/store/users";

// A reader's profile picture. Public, like the name. URLs carry ?v=<version> (publicUser), so a
// versioned request can be cached for good; a new upload changes the URL.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await findById(id);
  const f = user && avatarFile(user);
  if (!f) return new NextResponse(null, { status: 404 });
  let bytes: Buffer;
  try {
    bytes = readFileSync(f.file);
  } catch {
    return new NextResponse(null, { status: 404 });
  }
  const versioned = req.nextUrl.searchParams.get("v") === String(f.v);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": f.type,
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
