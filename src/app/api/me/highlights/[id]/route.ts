import type { NextRequest } from "next/server";
import { putHighlight, removeHighlight } from "@/server/reader/highlights";
import { readerWrite } from "@/server/reader/route";

/** Create (new client-made id) or edit my highlight: { bookId, text, note?, page?, spoiler, source, visibility }. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => putHighlight(u.id, id, b));
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeHighlight(u.id, id), { body: false });
}
