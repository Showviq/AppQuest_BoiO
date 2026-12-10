import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { passwordProblem, publicUser, updateProfile } from "@/server/store/users";
import { DISPLAY_NAME } from "@/lib/limits";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // Sign-up only. Later password changes go through /api/auth/password, which checks the old one.
  if (session.user.name && session.user.passwordHash) {
    return NextResponse.json({ error: "Profile is already set up." }, { status: 409 });
  }
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const password = String(body.password ?? "");
  if (name.length < DISPLAY_NAME.min || name.length > DISPLAY_NAME.max) return NextResponse.json({ error: "Name: 2–40 characters." }, { status: 400 });
  const problem = passwordProblem(password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const user = updateProfile(session.user.id, name, password);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, user: publicUser(user) });
}
