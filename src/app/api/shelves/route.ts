import type { NextRequest } from "next/server";
import { publicRead } from "@/server/reader/public";
import { findShelves } from "@/server/reader/shelf-lists";

/** Search public shelves by name or description (?q=). */
export const GET = (req: NextRequest) => publicRead((viewer) => findShelves(viewer, req.nextUrl.searchParams.get("q") ?? ""));
