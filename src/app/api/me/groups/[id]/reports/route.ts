import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { decideReport } from "@/server/reader/groups";

type Ctx = { params: Promise<{ id: string }> };

/** Keep what was reported, or remove it. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => decideReport(u.id, id, b));
}
