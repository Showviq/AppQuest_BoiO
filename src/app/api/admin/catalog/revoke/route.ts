import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/server/auth/roles";
import { errorJson, revokeCurationAction } from "@/server/catalog/review";

/** Revoke one curation action (decision revoked, override reverted, queue item reopened). Staff only. */
export async function POST(req: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  try {
    await revokeCurationAction(`staff:${staff.user.id}`, Number(b.id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
