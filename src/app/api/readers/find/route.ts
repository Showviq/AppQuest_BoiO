import type { NextRequest } from "next/server";
import { findReaders } from "@/server/reader/match";
import { publicRead } from "@/server/reader/public";

/** Search readers by name or handle (?q=). */
export const GET = (req: NextRequest) => publicRead((viewer) => findReaders(viewer, req.nextUrl.searchParams.get("q") ?? ""));
