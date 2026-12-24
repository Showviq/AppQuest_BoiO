import type { NextRequest } from "next/server";
import { bookReaderFaces, bookReaders } from "@/server/reader/match";
import { publicRead } from "@/server/reader/public";

/** Who is reading a book and who has read it: a few of each, or one full list (?status=reading|read&page=0). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const status = req.nextUrl.searchParams.get("status");
  return publicRead((viewer) =>
    status === "reading" || status === "read" ? bookReaders(viewer, workId, status, Number(req.nextUrl.searchParams.get("page") ?? 0)) : bookReaderFaces(viewer, workId),
  );
}
