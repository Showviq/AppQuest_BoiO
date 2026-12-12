import type { NextRequest } from "next/server";
import { readerRead, readerWrite } from "@/server/reader/route";
import { markAllRead, notifications } from "@/server/reader/talk";

export async function GET() {
  return readerRead((u) => notifications(u.id));
}

/** Mark all as read. */
export async function POST(req: NextRequest) {
  return readerWrite(req, (u) => markAllRead(u.id), { body: false });
}
