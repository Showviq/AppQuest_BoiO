import { NextResponse, type NextRequest } from "next/server";
import { staffRole } from "@/server/auth/roles";
import { getSession } from "@/server/auth/session";
import { requestCover } from "@/server/catalog/book-request";

/** The cover sent with a request: staff, or whoever sent it. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const s = await getSession();
  const file = s && (await requestCover((await params).key, s.user.id, !!staffRole(s.user)));
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(file.bytes), { headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
