import { publicRead } from "@/server/reader/public";
import { commentsOn } from "@/server/reader/talk-on";

/** Comments on a shelf (and later kinds: talk-on.ts), as this viewer may see them. */
export async function GET(_req: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  return publicRead((viewer) => commentsOn(viewer, type, id));
}
