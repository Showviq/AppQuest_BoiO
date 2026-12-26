import type { NextRequest } from "next/server";
import { saveWhich } from "@/server/characters/which";
import { readerWrite } from "@/server/reader/route";

/** { answers }: who the quiz says I am, kept for my profile. The latest replaces the one before. */
export const POST = (req: NextRequest) => readerWrite(req, (u, b) => saveWhich(u.id, b.answers));
