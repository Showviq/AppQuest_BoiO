import { NextResponse, type NextRequest } from "next/server";
import { checkPassword } from "@/server/auth/password-hash";
import { clearLimit, limited } from "@/server/auth/rate-limit";
import { getSession, setSession } from "@/server/auth/session";
import { passwordProblem, publicUser, setPassword } from "@/server/store/users";
import { jsonBody } from "@/server/http";

/**
 * Change or reset the password. Needs the current password, or a phone OTP verified
 * in the last 10 minutes. Signs out every other device.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first.", code: "session" }, { status: 401 });
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const next = String(body.next ?? "");
  const problem = passwordProblem(next);
  if (problem) return NextResponse.json({ error: problem, code: "weak" }, { status: 400 });

  if (!session.otpFresh) {
    const key = `pw:${session.user.id}`;
    if (await limited(key, { max: 5, windowMs: 15 * 60 * 1000 })) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes.", code: "limit" }, { status: 429 });
    }
    if (!(await checkPassword(String(body.current ?? ""), session.user.passwordHash))) {
      return NextResponse.json({ error: "Current password is wrong.", code: "current" }, { status: 403 });
    }
    await clearLimit(key);
  }

  const user = await setPassword(session.user.id, next);
  if (!user) return NextResponse.json({ error: "Sign in first.", code: "session" }, { status: 401 });
  const res = NextResponse.json({ ok: true, user: publicUser(user) });
  setSession(res, user);
  return res;
}
