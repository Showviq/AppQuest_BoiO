import { publicRead } from "@/server/reader/public";
import { moreShelves } from "@/server/reader/shelf-lists";

/** Other shelves to show under this one. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => moreShelves(viewer, id));
}
