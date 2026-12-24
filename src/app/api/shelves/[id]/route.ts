import { publicRead } from "@/server/reader/public";
import { shelfPage } from "@/server/reader/shelves";

/** A shared shelf, for anyone who may see it (signed out too). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => shelfPage(viewer, id));
}
