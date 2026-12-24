import { NextResponse, type NextRequest } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { requestBook } from "@/server/catalog/book-request";
import { errorJson, ownerRequests } from "@/server/catalog/review";
import { jsonBody } from "@/server/http";

const signIn = () => NextResponse.json({ error: "Sign in first." }, { status: 401 });

/** My requests to add or remove books, with staff's answers. */
export async function GET() {
  const uid = await getSessionUserId();
  if (!uid) return signIn();
  try {
    return NextResponse.json({ requests: await ownerRequests(uid) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return errorJson(e);
  }
}

/** Ask for a book to be added (book-request.ts requestBook). The cover travels in the body, base64. */
export async function POST(req: NextRequest) {
  const uid = await getSessionUserId();
  if (!uid) return signIn();
  const parsed = await jsonBody(req, { max: 600_000 });
  if (!parsed.ok) return parsed.response;
  try {
    return NextResponse.json(await requestBook(uid, parsed.body ?? {}));
  } catch (e) {
    return errorJson(e);
  }
}
