import { publicRead } from "@/server/reader/public";
import { threadPage } from "@/server/reader/threads";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => threadPage(viewer, id));
}
