import type { NextRequest } from "next/server";
import { popularOf, popularPage } from "@/server/reader/popular";
import { publicRead } from "@/server/reader/public";

/** The most liked of public accounts, for rails: ?kinds=reviews,highlights,shelves. */
export const GET = (req: NextRequest) => publicRead((viewer) => popularPage(viewer, popularOf(req.nextUrl.searchParams.get("kinds"))));
