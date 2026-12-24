import type { NextRequest } from "next/server";
import { readerWrite } from "@/server/reader/route";
import { heartOn } from "@/server/reader/talk-on";

export async function POST(req: NextRequest) {
  return readerWrite(req, (u, b) => heartOn(u.id, b));
}
