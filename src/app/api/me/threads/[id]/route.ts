import type { NextRequest } from "next/server";
import { THREAD_BODY_MAX } from "@/lib/limits";
import { readerWrite } from "@/server/reader/route";
import { addThread, changeThread, removeThread } from "@/server/reader/threads";

type Ctx = { params: Promise<{ id: string }> };
/** Bangla takes three bytes a letter. */
const max = THREAD_BODY_MAX * 4 + 4_000;

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => addThread(u.id, id, b), { max });
}

/** Change my words, { pin } or { follow }. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => changeThread(u.id, id, b), { max });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u) => removeThread(u.id, id), { body: false });
}
