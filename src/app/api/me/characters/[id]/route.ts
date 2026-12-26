import type { NextRequest } from "next/server";
import { changeSocial } from "@/server/characters/people";
import { readerWrite } from "@/server/reader/route";

/** { heart: boolean } or { traits: TraitId[] }. Returns the character's hearts and votes. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => changeSocial(u.id, id, b));
}
