import { NextResponse, type NextRequest } from "next/server";
import { limited } from "@/server/auth/rate-limit";
import { getSession } from "@/server/auth/session";
import { crossSiteResponse, HttpError, readBytes } from "@/server/http";
import { publicUser, removeAvatar, setAvatar } from "@/server/store/users";
import { PICTURE_MAX_BYTES, RATE } from "@/lib/limits";
import { ReaderError } from "@/server/reader/error";

// Profile picture (D-028). The browser crops and resizes it (src/components/image-cropper.tsx);
// the server only accepts a small WebP or JPEG and draws it again (src/server/picture.ts).

export async function POST(req: NextRequest) {
  const blocked = crossSiteResponse(req);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (await limited(`avatar:${session.user.id}`, RATE.pictures)) return NextResponse.json({ error: "Too many pictures. Try later." }, { status: 429 });
  try {
    const bytes = await readBytes(req, PICTURE_MAX_BYTES);
    if (bytes.length === 0) return NextResponse.json({ error: "No picture.", code: "type" }, { status: 400 });
    const user = await setAvatar(session.user.id, bytes);
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    return NextResponse.json({ ok: true, user: publicUser(user) });
  } catch (e) {
    if (e instanceof HttpError && e.status === 413) return NextResponse.json({ error: "Picture too large.", code: "size" }, { status: 413 });
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message, code: e.status === 413 ? "size" : "type" }, { status: e.status });
    throw e;
  }
}

export async function DELETE(req: NextRequest) {
  const blocked = crossSiteResponse(req);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const user = await removeAvatar(session.user.id);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, user: publicUser(user) });
}
