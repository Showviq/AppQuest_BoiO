import { getTip } from "@/server/billing/tips";
import { readerRead } from "@/server/reader/route";

/** The reader's own tip: its state while the charge settles. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerRead((u) => getTip(u, id));
}
