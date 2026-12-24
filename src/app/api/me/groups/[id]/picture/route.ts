import { NextResponse, type NextRequest } from "next/server";
import { PICTURE_MAX_BYTES } from "@/lib/limits";
import { limited } from "@/server/auth/rate-limit";
import { getSession } from "@/server/auth/session";
import { crossSiteResponse, httpErrorResponse, readBytes } from "@/server/http";
import { removePicture, setPicture } from "@/server/reader/groups";
import { ReaderError } from "@/server/reader/library";
import { readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string }> };

/** My group's picture: a small WebP or JPEG the browser cropped (image-cropper.tsx). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const refused = crossSiteResponse(req);
  if (refused) return refused;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (await limited(`group-picture:${session.user.id}`, { max: 30, windowMs: 3_600_000 })) return NextResponse.json({ error: "Too many pictures. Try later." }, { status: 429 });
  try {
    return NextResponse.json(await setPicture(session.user.id, (await params).id, await readBytes(req, PICTURE_MAX_BYTES)));
  } catch (e) {
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
    const known = httpErrorResponse(e);
    if (known) return known;
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u) => removePicture(u.id, id), { body: false });
}
