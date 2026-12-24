import { NextResponse, type NextRequest } from "next/server";
import { groupBooks, groupPeople } from "@/server/reader/groups";
import { publicRead } from "@/server/reader/public";
import { groupThreads } from "@/server/reader/threads";

/** A tab of a group: threads (?page=), books, members (?q=). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; part: string }> }) {
  const { id, part } = await params;
  const q = req.nextUrl.searchParams;
  switch (part) {
    case "threads":
      return publicRead((viewer) => groupThreads(viewer, id, Number(q.get("page"))));
    case "books":
      return publicRead((viewer) => groupBooks(viewer, id));
    case "members":
      return publicRead((viewer) => groupPeople(viewer, id, q.get("q") ?? ""));
    default:
      return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
