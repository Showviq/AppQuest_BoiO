import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { FlowError, normalizeBdPhone } from "@/server/auth/otp-flow";
import { checkPassword, hashPassword, needsRehash } from "@/server/auth/password-hash";
import { clearLimit, clientIp, limited } from "@/server/auth/rate-limit";
import { setSession } from "@/server/auth/session";
import { findByPhone, publicUser, rehashPassword } from "@/server/store/users";
import { RATE } from "@/lib/limits";
import { jsonBody } from "@/server/http";

/** Checked when there is no account or no password yet, so both take as long as a wrong password. Nobody can know it. */
const DUMMY = hashPassword(randomBytes(32).toString("hex"));

export async function POST(req: NextRequest) {
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  try {
    const phone = normalizeBdPhone(String(body.phone ?? ""));
    const key = `login:${phone}`;
    if (await limited(`login-ip:${clientIp(req)}`, RATE.loginPerIp) || await limited(key, RATE.loginPerNumber)) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }
    const user = await findByPhone(phone);
    const password = String(body.password ?? "");
    const ok = await checkPassword(password, user?.passwordHash ?? (await DUMMY));
    if (!user?.passwordHash || !ok) return NextResponse.json({ error: "Wrong number or password." }, { status: 401 });
    const res = NextResponse.json({ ok: true, user: publicUser(user) });
    await clearLimit(key);
    if (needsRehash(user.passwordHash)) await rehashPassword(user.id, user.passwordHash, password);
    setSession(res, user);
    return res;
  } catch (e) {
    if (e instanceof FlowError) return NextResponse.json({ error: e.userMessage }, { status: e.status });
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
