import { NextResponse, type NextRequest } from "next/server";
import { FlowError, normalizeBdPhone } from "@/server/auth/otp-flow";
import { clearLimit, clientIp, limited } from "@/server/auth/rate-limit";
import { setSession } from "@/server/auth/session";
import { checkPassword, findByPhone, hashPassword, publicUser } from "@/server/store/users";
import { jsonBody } from "@/server/http";

const WINDOW = 15 * 60 * 1000;
const DUMMY = hashPassword("timing-equaliser");

export async function POST(req: NextRequest) {
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  try {
    const phone = normalizeBdPhone(String(body.phone ?? ""));
    const key = `login:${phone}`;
    if (await limited(`login-ip:${clientIp(req)}`, { max: 30, windowMs: WINDOW }) || await limited(key, { max: 10, windowMs: WINDOW })) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }
    const user = await findByPhone(phone);
    const ok = checkPassword(String(body.password ?? ""), user?.passwordHash ?? DUMMY);
    if (!user || !ok) return NextResponse.json({ error: "Wrong number or password." }, { status: 401 });
    const res = NextResponse.json({ ok: true, user: publicUser(user) });
    await clearLimit(key);
    setSession(res, user);
    return res;
  } catch (e) {
    if (e instanceof FlowError) return NextResponse.json({ error: e.userMessage }, { status: e.status });
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
