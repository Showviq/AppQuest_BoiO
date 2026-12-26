import type { NextRequest } from "next/server";
import { readerCharacters } from "@/server/characters/which";
import { publicRead } from "@/server/reader/public";

/** Which character they are and whom they love: their profile, and mine. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return publicRead((viewer) => readerCharacters(viewer, handle));
}
