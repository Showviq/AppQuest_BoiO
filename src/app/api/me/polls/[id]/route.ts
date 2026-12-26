import type { NextRequest } from "next/server";
import { vote } from "@/server/reader/polls";
import { readerWrite } from "@/server/reader/route";

/** { n }: my answer, new or changed. Returns the poll with its counts. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, async (u, b) => ({ poll: await vote(u.id, id, b.n) }));
}
