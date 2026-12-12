import { NextResponse, type NextRequest } from "next/server";
import type { DecideBody } from "@/lib/catalog-review";
import { getStaff } from "@/server/auth/roles";
import { decide, errorJson } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

/** A librarian's decision on a review-queue item (approve / reject / skip / undo). Staff only. */
export async function POST(req: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body as DecideBody;
  try {
    await decide(staff.user.id, {
      ref: String(b.ref ?? ""),
      action: b.action,
      note: b.note ? String(b.note) : undefined,
      people: Array.isArray(b.people) ? b.people.map(String).slice(0, 20) : undefined,
      choice: b.choice ? String(b.choice) : undefined,
      field: b.field ? String(b.field) : undefined,
      value: b.value != null ? String(b.value) : undefined,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
