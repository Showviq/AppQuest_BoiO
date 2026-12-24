import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { handleProblem, passwordProblem, publicUser, updateDetails, updateProfile } from "@/server/store/users";
import { BIO_MAX, DISPLAY_NAME, countChars } from "@/lib/limits";
import { jsonBody } from "@/server/http";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // Sign-up only. Later password changes go through /api/auth/password, which checks the old one.
  if (session.user.name && session.user.passwordHash) {
    return NextResponse.json({ error: "Profile is already set up." }, { status: 409 });
  }
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const name = String(body.name ?? "").trim();
  const password = String(body.password ?? "");
  if (name.length < DISPLAY_NAME.min || name.length > DISPLAY_NAME.max) return NextResponse.json({ error: "Name: 2–40 characters." }, { status: 400 });
  const problem = passwordProblem(password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const user = await updateProfile(session.user.id, name, password);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, user: publicUser(user) });
}

/** Edit profile (D-028): display name, bio, handle, private account, shown in reader lists. The picture has its own route (/api/profile/avatar). */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed2 = await jsonBody(req);
  if (!parsed2.ok) return parsed2.response;
  const body = parsed2.body;
  const patch: { name?: string; bio?: string; handle?: string; isPrivate?: boolean; showInReaders?: boolean } = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    const n = countChars(name);
    if (n < DISPLAY_NAME.min || n > DISPLAY_NAME.max) return NextResponse.json({ error: "Name: 2–40 characters.", code: "name" }, { status: 400 });
    patch.name = name;
  }
  if (body.bio !== undefined) {
    // One paragraph or a few short lines; no runs of blank lines.
    const bio = String(body.bio).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (countChars(bio) > BIO_MAX) return NextResponse.json({ error: `Bio: at most ${BIO_MAX} characters.`, code: "bio" }, { status: 400 });
    patch.bio = bio;
  }
  if (body.handle !== undefined) {
    const handle = String(body.handle).trim().toLowerCase().replace(/^@/, "");
    const problem = handleProblem(handle);
    if (problem) return NextResponse.json({ error: problem, code: "handle" }, { status: 400 });
    patch.handle = handle;
  }
  if (body.isPrivate !== undefined) patch.isPrivate = body.isPrivate === true;
  if (body.showInReaders !== undefined) patch.showInReaders = body.showInReaders === true;
  const user = await updateDetails(session.user.id, patch);
  if (user === "handle_taken") return NextResponse.json({ error: "That handle is taken.", code: "handle" }, { status: 409 });
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, user: publicUser(user) });
}
