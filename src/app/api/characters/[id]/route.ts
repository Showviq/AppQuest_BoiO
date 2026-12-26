import { characterSocial } from "@/server/characters";
import { publicRead } from "@/server/reader/public";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead((viewer) => characterSocial(viewer, id));
}
