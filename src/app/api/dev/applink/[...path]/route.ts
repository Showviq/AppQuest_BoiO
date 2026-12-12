import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { jsonBody } from "@/server/http";

/**
 * Local Applink contract mock — OTP, subscription/send (unregister), sms/send and CaaS.
 * Enabled only when APPLINK_DEV_MOCK=1 (never in production). Point
 * APPLINK_OTP_REQUEST_URL / APPLINK_OTP_VERIFY_URL here during development.
 * The code is always 123456. Numbers ending 000 verify as REG_PENDING (charge not completed).
 * CaaS: numbers ending 999 have no balance (E1326); after a good code the mock posts the charging
 * notification to APPLINK_DEV_CHARGING_NOTIFY_URL (default: this app's callback), as Applink does.
 */

const MOCK_OTP = "123456";
const g = globalThis as unknown as { __mockRefs?: Map<string, { sub: string; at: number }> };
const refs = (g.__mockRefs ??= new Map());
type Debit = { sub: string; ext: string; amount: string; internal: string; at: number };
const gd = globalThis as unknown as { __mockDebits?: Map<string, Debit>; __mockExt?: Set<string> };
const debits = (gd.__mockDebits ??= new Map());
const seenExt = (gd.__mockExt ??= new Set());
const digits = (n: number) => BigInt("0x" + randomBytes(12).toString("hex")).toString().slice(0, n);

const reply = (body: Record<string, string>) => NextResponse.json({ version: "1.0", ...body });
const fail = (statusCode: string, statusDetail: string) => reply({ statusCode, statusDetail });

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (process.env.APPLINK_DEV_MOCK !== "1" || process.env.NODE_ENV === "production") {
    return new NextResponse(null, { status: 404 });
  }
  const route = (await params).path.join("/");
  const parsed = await jsonBody(req, { crossSite: true });
  if (!parsed.ok) return parsed.response;
  const body = parsed.body as Record<string, unknown> | null;
  if (!body || Object.entries(body).some(([k, v]) => !["destinationAddresses", "subscriberIds"].includes(k) && typeof v !== "string")) {
    return fail("E1312", "Invalid request: every value must be a string");
  }
  if (body.applicationId !== process.env.APPLINK_APP_ID || body.password !== process.env.APPLINK_PASSWORD) {
    return fail("E1313", "Authentication failed");
  }

  if (route === "otp/request") {
    const allowed = new Set(["applicationId", "password", "subscriberId", "applicationHash"]);
    if (Object.keys(body).some((k) => !allowed.has(k))) return fail("E1856", "Invalid request");
    if (!/^tel:8801\d{9}$/.test(String(body.subscriberId))) return fail("E1312", "Invalid subscriberId");
    const referenceNo = BigInt("0x" + randomBytes(12).toString("hex")).toString().slice(0, 30);
    refs.set(referenceNo, { sub: String(body.subscriberId), at: Date.now() });
    return reply({ statusCode: "S1000", statusDetail: "Success", referenceNo });
  }

  if (route === "otp/verify") {
    const ref = refs.get(String(body.referenceNo));
    if (!ref) return fail("E1855", "Invalid reference number");
    if (Date.now() - ref.at > 5 * 60 * 1000) return fail("E1851", "The OTP request has expired");
    if (body.otp !== MOCK_OTP) return fail("E1850", "Invalid OTP");
    refs.delete(String(body.referenceNo));
    const subscriptionStatus = ref.sub.endsWith("000") ? "REG_PENDING" : "REGISTERED";
    return reply({ statusCode: "S1000", statusDetail: "Success", subscriptionStatus, subscriberId: ref.sub });
  }

  if (route === "subscription/send") {
    const allowed = new Set(["applicationId", "password", "subscriberId", "action"]);
    if (Object.keys(body).some((k) => !allowed.has(k)) || !body.subscriberId) return fail("E1312", "Invalid request");
    if (body.action !== "0") return fail("E1312", "Mock supports unregister only");
    return reply({ statusCode: "S1000", statusDetail: "Success", subscriptionStatus: "UNREGISTERED." });
  }

  if (route === "sms/send") {
    if (!Array.isArray(body.destinationAddresses) || !body.message) return fail("E1312", "Invalid request");
    console.log("[mock sms]", body.message); // local development only
    return reply({ statusCode: "S1000", statusDetail: "Success" });
  }

  if (route === "caas/direct/debit") {
    const need = ["applicationId", "password", "externalTrxId", "amount", "paymentInstrumentName", "subscriberId", "Currency"];
    if (Object.keys(body).some((k) => !need.includes(k)) || need.some((k) => !body[k])) return fail("E1856", "Invalid request");
    if (body.Currency !== "BDT" || !/^\d+(\.\d{1,2})?$/.test(String(body.amount))) return fail("E1856", "Invalid request");
    if (!/^tel:8801\d{9}$/.test(String(body.subscriberId))) return fail("E1317", "MSISDN invalid");
    const ext = String(body.externalTrxId);
    if (seenExt.has(ext)) return fail("E1337", "Duplicate request");
    seenExt.add(ext);
    const requestCorrelator = digits(30);
    const internal = digits(16);
    debits.set(requestCorrelator, { sub: String(body.subscriberId), ext, amount: String(body.amount), internal, at: Date.now() });
    return NextResponse.json({
      timeStamp: new Date().toISOString(),
      externalTrxId: ext,
      statusDetail: "Request successfully proceed. OTP will send to user.",
      requestCorrelator,
      internalTrxId: internal,
      statusCode: "P1003",
    });
  }

  if (route === "caas/otp/verify") {
    const d = debits.get(String(body.referenceNo));
    if (!d) return fail("E1855", "Invalid reference number");
    if (Date.now() - d.at > 5 * 60 * 1000) return fail("E1851", "OTP expired");
    if (body.otp !== MOCK_OTP) return fail("E1850", "Invalid OTP");
    if (body.sourceAddress !== d.sub) return fail("E1856", "Invalid request");
    debits.delete(String(body.referenceNo));
    if (d.sub.endsWith("999")) return fail("E1326", "Insufficient balance");
    const url = process.env.APPLINK_DEV_CHARGING_NOTIFY_URL?.trim() || new URL("/api/applink/caas/charging-notification", req.nextUrl.origin).toString();
    setTimeout(() => {
      void fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timeStamp: "15-Nov-2023 11:55",
          TotalAmount: d.amount,
          externalTrxId: d.ext,
          balanceDue: "0",
          statusDetail: "Request was Successfully processed, Due amount fully paid.",
          currency: "BDT",
          version: "1.0",
          internalTrxId: d.internal,
          paidAmount: d.amount,
          referenceId: String(body.referenceNo),
          statusCode: "S1000",
        }),
      }).catch(() => console.warn("[mock caas] notification not delivered"));
    }, 1500);
    return reply({ statusCode: "S1000", statusDetail: "Success", internalTrxId: d.internal });
  }

  return fail("E1309", "Service not provisioned in mock");
}
