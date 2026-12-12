import { NextResponse, type NextRequest } from "next/server";
import { FlowError, setFlowCookie, startReset } from "@/server/auth/otp-flow";
import { clientIp } from "@/server/auth/rate-limit";
import { jsonBody } from "@/server/http";

/** Same answer whether or not the number has an account. */
export async function POST(req: NextRequest) {
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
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
