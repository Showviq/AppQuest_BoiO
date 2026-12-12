import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { putShelf, removeShelf } from "@/server/reader/shelves";

type Ctx = { params: Promise<{ id: string }> };

/** Create or replace one of my shelves (the whole shelf, books in order). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => putShelf(u.id, id, b));
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u) => removeShelf(u.id, id), { body: false });
}
