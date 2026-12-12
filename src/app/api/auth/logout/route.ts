import { NextResponse, type NextRequest } from "next/server";
import { crossSiteResponse } from "@/server/http";
import { clearSession } from "@/server/auth/session";

export async function POST(req: NextRequest) {
  const blocked = crossSiteResponse(req);
  if (blocked) return blocked;
  const res = NextResponse.json({ ok: true });
  clearSession(res);
  return res;
}
