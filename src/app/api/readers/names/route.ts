import type { NextRequest } from "next/server";
import { namesOf } from "@/server/reader/people";
import { publicRead } from "@/server/reader/public";

/** Names, Demo and private marks and counts for a screen's worth of readers: ?h=handle,handle (at most NAMES_MAX). */
export const GET = (req: NextRequest) => publicRead((viewer) => namesOf(viewer, (req.nextUrl.searchParams.get("h") ?? "").split(",")));
