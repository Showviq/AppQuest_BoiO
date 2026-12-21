import { NextResponse, type NextRequest } from "next/server";
import { personPhotos } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Authors' photos (stored copies) by person id: ?ids=a,b,c (up to 60). */
export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  try {
    return NextResponse.json(await personPhotos(ids), { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch {
    return NextResponse.json({}, { status: 503 });
  }
}
