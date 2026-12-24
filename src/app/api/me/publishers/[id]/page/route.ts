import type { NextRequest } from "next/server";
import { pageDraft, savePage } from "@/server/reader/publisher-page";
import { readerRead, readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string }> };

/** My publisher's page as its team edits it: look and sections (publisher-page.ts). */
export async function GET(_: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerRead((u) => pageDraft(u.id, id));
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => savePage(u.id, id, b));
}
