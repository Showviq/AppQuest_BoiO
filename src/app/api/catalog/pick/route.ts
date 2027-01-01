import { NextResponse, type NextRequest } from "next/server";
import { suggestWorks } from "@/server/catalog/db";
import { pickEntities } from "@/server/catalog/review";
import { tooMany } from "@/server/light-limit";

export const dynamic = "force-dynamic";

/** Typeahead for pickers (report "duplicate of…", review queue): works, people, publishers or series. */
export async function GET(req: NextRequest) {
  const busy = tooMany(req, "suggest");
  if (busy) return busy;
  const type = req.nextUrl.searchParams.get("type");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json({ hits: [] });
  try {
    if (type === "person" || type === "publisher" || type === "series") return NextResponse.json({ hits: await pickEntities(type, q) });
    const hits = (await suggestWorks(q)).map((h) => ({
      id: h.work_id,
      label: h.title,
      sub: [h.authors, h.year].filter(Boolean).join(" · "),
      href: `/book/${encodeURIComponent(h.slug ?? h.work_id)}`,
    }));
    return NextResponse.json({ hits });
  } catch {
    return NextResponse.json({ hits: [] }, { status: 503 });
  }
}
