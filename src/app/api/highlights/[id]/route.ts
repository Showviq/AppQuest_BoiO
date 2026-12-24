import type { NextRequest } from "next/server";
import { highlightPage } from "@/server/reader/browse";
import { publicRead } from "@/server/reader/public";

/** One highlight with its reader and book, as a page of Activity; empty when there is none I may see. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => highlightPage(viewer, id));
}
