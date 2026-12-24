import { tasteCompare } from "@/server/reader/match";
import { publicRead } from "@/server/reader/public";

/** Books we've both read, and books they loved that I haven't read. */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return publicRead((viewer) => tasteCompare(viewer, handle));
}
