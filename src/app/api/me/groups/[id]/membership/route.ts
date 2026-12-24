import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { membership } from "@/server/reader/groups";

type Ctx = { params: Promise<{ id: string }> };

/** Join or follow, ask to join a private group, or leave ({ join: false }). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => membership(u.id, id, b));
}
