import type { NextRequest } from "next/server";
import { staffRole } from "@/server/auth/roles";
import { ReaderError } from "@/server/reader/error";
import { newBoioPoll } from "@/server/reader/polls";
import { readerWrite } from "@/server/reader/route";

/** Staff: a new poll by Boi-O. { question, questionBn, options, optionsBn, days } */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => {
    if (!staffRole(u)) throw new ReaderError(404, "Not found");
    return { id: await newBoioPoll(u.id, b) };
  });
}
