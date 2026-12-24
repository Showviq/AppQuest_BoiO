import type { NextRequest } from "next/server";
import { pinPiece } from "@/server/reader/posts";
import { readerWrite } from "@/server/reader/route";

/** Keep my piece first on my page: { on }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => pinPiece(u.id, id, b.on === true));
}
