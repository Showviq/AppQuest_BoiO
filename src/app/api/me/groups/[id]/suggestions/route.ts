import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { onSuggestion } from "@/server/reader/groups";

type Ctx = { params: Promise<{ id: string }> };

/** Suggest a book for the next reading, vote, or take either back. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => onSuggestion(u.id, id, b));
}
