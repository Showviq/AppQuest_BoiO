import type { NextRequest } from "next/server";
import { addLog } from "@/server/reader/logs";
import { readerWrite } from "@/server/reader/route";

/** Log a book (a review when it has text). The browser makes the id (UUID), so a retry is harmless. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ id: await addLog(u.id, b) }));
}
