import type { NextRequest } from "next/server";
import { readerRead, readerWrite } from "@/server/reader/route";
import { changeTeam, publisherTeam } from "@/server/reader/teams";

type Ctx = { params: Promise<{ id: string }> };

/** The team of a publisher I am on. */
export async function GET(_: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerRead((u) => publisherTeam(u.id, id));
}

/** Invite, change or remove people, answer an invitation, leave (teams.ts changeTeam). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => changeTeam(u.id, id, b));
}
