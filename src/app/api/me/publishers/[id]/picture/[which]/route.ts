import { NextResponse, type NextRequest } from "next/server";
import { PUBLISHER_COVER } from "@/lib/publisher-page";
import { limited } from "@/server/auth/rate-limit";
import { getSession } from "@/server/auth/session";
import { crossSiteResponse, httpErrorResponse, readBytes } from "@/server/http";
import { ReaderError } from "@/server/reader/library";
import { removePagePicture, setPagePicture } from "@/server/reader/publisher-page";
import { readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string; which: string }> };

/** The page's cover or logo: a small WebP or JPEG the browser cropped (image-cropper.tsx). */
export async function POST(req: NextRequest, { params }: Ctx) {
  const refused = crossSiteResponse(req);
  if (refused) return refused;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id, which } = await params;
  if (which !== "cover" && which !== "logo") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (await limited(`publisher-picture:${session.user.id}`, { max: 30, windowMs: 3_600_000 })) return NextResponse.json({ error: "Too many pictures. Try later." }, { status: 429 });
  try {
    await setPagePicture(session.user.id, id, which, await readBytes(req, PUBLISHER_COVER.maxBytes));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
    const known = httpErrorResponse(e);
    if (known) return known;
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id, which } = await params;
  if (which !== "cover" && which !== "logo") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return readerWrite(req, (u) => removePagePicture(u.id, id, which), { body: false });
}
