import { NextResponse, type NextRequest } from "next/server";
import { FlowError, setFlowCookie, startReset } from "@/server/auth/otp-flow";
import { clientIp } from "@/server/auth/rate-limit";

/** Same answer whether or not the number has an account. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const { flowId, last3 } = await startReset(String(body.phone ?? ""), clientIp(req));
    const res = NextResponse.json({ ok: true, last3 });
    setFlowCookie(res, flowId);
    return res;
  } catch (e) {
    if (e instanceof FlowError) return NextResponse.json({ error: e.userMessage }, { status: e.status });
    console.error("[password/forgot]", (e as Error).message);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
