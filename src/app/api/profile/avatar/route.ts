import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { crossSiteResponse, HttpError, readBytes } from "@/server/http";
import { publicUser, removeAvatar, setAvatar } from "@/server/store/users";
import { PICTURE_MAX_BYTES } from "@/lib/limits";

// Profile picture (D-028). The browser crops and resizes it (src/components/image-cropper.tsx);
// the server only accepts a small WebP or JPEG and checks the bytes really are one.

const isWebp = (b: Buffer) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export async function POST(req: NextRequest) {
  const blocked = crossSiteResponse(req);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  let bytes: Buffer;
  try {
    bytes = await readBytes(req, PICTURE_MAX_BYTES);
  } catch (e) {
    if (e instanceof HttpError && e.status === 413) return NextResponse.json({ error: "Picture too large.", code: "size" }, { status: 413 });
    throw e;
  }
  if (bytes.length === 0) return NextResponse.json({ error: "No picture.", code: "type" }, { status: 400 });
  if (bytes.length > PICTURE_MAX_BYTES) return NextResponse.json({ error: "Picture too large.", code: "size" }, { status: 413 });
  const type = isWebp(bytes) ? "image/webp" : isJpeg(bytes) ? "image/jpeg" : null;
  if (!type) return NextResponse.json({ error: "WebP or JPEG only.", code: "type" }, { status: 415 });
  const user = await setAvatar(session.user.id, bytes, type);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, user: publicUser(user) });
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
