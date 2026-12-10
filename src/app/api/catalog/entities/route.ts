import { NextResponse, type NextRequest } from "next/server";
import { listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** Authors or publishers from the catalog: ?kind=person|publisher&q=&offset=&limit= */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("kind") === "publisher" ? "publisher" : "person";
  const q = (sp.get("q") ?? "").trim().slice(0, 80);
  const offset = Math.max(0, Number(sp.get("offset")) || 0);
  const limit = Math.min(60, Math.max(1, Number(sp.get("limit")) || 24));
  try {
    return NextResponse.json(await listEntities(kind, { q, offset, limit }));
  } catch {
    return NextResponse.json({ hits: [], hasMore: false }, { status: 503 });
  }
}
