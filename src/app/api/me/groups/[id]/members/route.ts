import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { actOnMember } from "@/server/reader/groups";

type Ctx = { params: Promise<{ id: string }> };

/** The owner or a moderator acts on one person: approve, mute, ban, make a moderator, hand over… */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => actOnMember(u.id, id, b));
}
