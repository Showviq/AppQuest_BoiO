import { NextResponse, type NextRequest } from "next/server";
import { readAvatar } from "@/server/store/users";

// A reader's profile picture. Public, like the name. URLs carry ?v=<version> (publicUser), so a
// versioned request can be cached for good; a new upload changes the URL.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await readAvatar(id);
  if (!f) return new NextResponse(null, { status: 404 });
  const versioned = req.nextUrl.searchParams.get("v") === String(f.v);
  return new NextResponse(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.type,
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
