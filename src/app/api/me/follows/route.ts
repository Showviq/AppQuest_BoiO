import type { NextRequest } from "next/server";
import { ReaderError } from "@/server/reader/library";
import { block, follow, myBlocks, respond, unblock, unfollow } from "@/server/reader/follows";
import { readerRead, readerWrite } from "@/server/reader/route";

/** People I blocked (Settings). */
export const GET = () => readerRead(async (u) => ({ blocked: await myBlocks(u.id) }));

/** { handle, action: follow | unfollow | accept | decline | block | unblock }. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => {
    const handle = String(b.handle ?? "");
    switch (b.action) {
      case "follow":
        return { state: await follow(u.id, handle) };
      case "unfollow":
        return unfollow(u.id, handle);
      case "accept":
      case "decline":
        return respond(u.id, handle, b.action === "accept");
      case "block":
        return block(u.id, handle);
      case "unblock":
        return unblock(u.id, handle);
      default:
        throw new ReaderError(400, "Unknown action.");
    }
  });
}
