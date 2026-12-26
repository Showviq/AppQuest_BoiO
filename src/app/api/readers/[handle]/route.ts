import { readerProfile } from "@/server/reader/profile";
import { publicRead } from "@/server/reader/public";

/** The top of someone's profile. */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return publicRead((viewer) => readerProfile(viewer, handle));
}
