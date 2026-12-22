import { NextResponse, type NextRequest } from "next/server";
import { editionChoices } from "@/lib/editions";
import { UUID_RE } from "@/lib/reader-data";
import { getWork, isCatalogUnavailable } from "@/server/catalog/db";

/** A book's editions, for choosing "Your copy" away from the book page (D-072). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ editions: [] });
  try {
    const work = await getWork(id);
    return NextResponse.json({ editions: work ? editionChoices(work) : [] }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    if (isCatalogUnavailable(e)) return NextResponse.json({ editions: [] }, { status: 503 });
    throw e;
  }
}
