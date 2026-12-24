import { NextResponse, type NextRequest } from "next/server";
import { readPagePicture } from "@/server/reader/publisher-page";

/** A publisher page's cover or logo. The URL carries ?v=<version>; a day, because removing the owner takes it down. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; which: string }> }) {
  const { id, which } = await params;
  const p = which === "cover" || which === "logo" ? await readPagePicture(id, which) : null;
  if (!p) return new NextResponse(null, { status: 404 });
  const versioned = req.nextUrl.searchParams.get("v") === String(p.version);
  return new NextResponse(new Uint8Array(p.bytes), {
    headers: { "Content-Type": p.type, "Cache-Control": versioned ? "public, max-age=86400" : "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
