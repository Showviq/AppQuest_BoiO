import { readingOnBook } from "@/server/reader/groups";
import { publicRead } from "@/server/reader/public";

/** The groups reading this book together now, or soon. */
export async function GET(_req: Request, { params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  return publicRead((viewer) => readingOnBook(viewer, workId));
}
