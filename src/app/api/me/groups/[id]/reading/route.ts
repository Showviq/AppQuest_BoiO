import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { onReading } from "@/server/reader/groups";

type Ctx = { params: Promise<{ id: string }> };

/** Read a book together: start, edit the parts, mark a part done, finish. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => onReading(u.id, id, b));
}
