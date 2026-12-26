import { logPage } from "@/server/reader/browse";
import { publicRead } from "@/server/reader/public";

/** One review, for its own page (as a page of Activity with one item, or none). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => logPage(viewer, id));
}
