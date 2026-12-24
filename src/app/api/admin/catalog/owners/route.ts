import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/server/auth/roles";
import { errorJson, pageOwners, removeOwner } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

const typeOf = (v: unknown) => (v === "person" || v === "publisher" ? v : null);
const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** Staff: who owns ?type=&id=. */
export async function GET(req: NextRequest) {
  const type = typeOf(req.nextUrl.searchParams.get("type"));
  if (!(await getStaff()) || !type) return gone();
  try {
    return NextResponse.json({ owners: await pageOwners(type, req.nextUrl.searchParams.get("id") ?? "") });
  } catch (e) {
    return errorJson(e);
  }
}

/** Staff: take the page from an owner: { type, id, userId, reason }. */
export async function POST(req: NextRequest) {
  const staff = await getStaff();
  if (!staff) return gone();
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  const type = typeOf(b.type);
  if (!type) return NextResponse.json({ error: "bad type" }, { status: 400 });
  try {
    await removeOwner(`staff:${staff.user.id}`, type, String(b.id ?? ""), String(b.userId ?? ""), String(b.reason ?? ""));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
