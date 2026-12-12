import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { settleCharge } from "@/server/billing/tips";
import { HttpError, readJson } from "@/server/http";

/**
 * Applink charging notification (CaaS settings → charging notification URL): the authoritative
 * outcome of a tip. It matches a tip only by externalTrxId, a random id that never leaves the
 * server, so a forged notice can't name a real charge. A notice that carries a password must
 * carry ours. Never logs the body (it can hold our password).
 */

const ACK = { statusCode: "S1000", statusDetail: "Success" };

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function POST(req: Request) {
  if (await limited(`charging:${clientIp(req)}`, { max: 120, windowMs: 60_000 })) {
    return NextResponse.json({ statusCode: "E1318", statusDetail: "Too many requests" }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try {
    // Server-to-server from Applink: no same-origin check.
    body = await readJson(req, { crossSite: true });
  } catch (e) {
    return NextResponse.json({ statusCode: "E1312", statusDetail: "Invalid request" }, { status: e instanceof HttpError ? e.status : 400 });
  }
  const n: Record<string, string> = {};
  for (const [k, v] of Object.entries(body)) if (typeof v === "string" || typeof v === "number") n[k] = String(v);

  const appId = process.env.APPLINK_APP_ID?.trim() ?? "";
  const pw = process.env.APPLINK_PASSWORD?.trim() ?? "";
  if ((n.applicationId && !same(n.applicationId, appId)) || (n.password && !same(n.password, pw))) {
    console.warn("[applink/charging] credentials differ; ignored");
    return NextResponse.json(ACK);
  }
  if (!n.externalTrxId || !n.statusCode) return NextResponse.json({ statusCode: "E1312", statusDetail: "Invalid request" }, { status: 400 });
  const outcome = await settleCharge(n);
  console.info("[applink/charging]", n.statusCode, outcome);
  return NextResponse.json(ACK);
}
