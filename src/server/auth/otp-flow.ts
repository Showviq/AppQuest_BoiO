import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { ApplinkError, requestOtp, sendSms, toTel, verifyOtp } from "@/server/applink/client";
import { endpoints, planDisclosure } from "@/server/applink/config";
import { refreshAfterJoin } from "@/server/applink/refresh";
import { membershipOf } from "@/server/applink/status";
import { findByPhone, upsertVerified, type User } from "@/server/store/users";
import { limited } from "./rate-limit";

/**
 * Phone verification: Applink OTP to join, Boi-O's own SMS code to reset a password.
 * NOTE: a successful Applink OTP verify also ACTIVATES the app's Applink subscription,
 * so the price/frequency is disclosed and consent recorded before the OTP is sent.
 *
 * Pending flows live in memory (single dev server). Moves to Redis/DB with the backend.
 */

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const PHONE_LIMIT = { max: 3, windowMs: 15 * 60 * 1000 };
const IP_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };

type Pending = {
  msisdn880: string;
  purpose: "join" | "reset";
  referenceNo?: string; // join: Applink checks the code (server-side only)
  codeHash?: Buffer; // reset: Boi-O checks its own code; absent = decoy (no such member), never verifies
  expires: number;
  attempts: number;
  consentAt: string;
};

const g = globalThis as unknown as {
  __boioPending?: Map<string, Pending>;
};
const pending = (g.__boioPending ??= new Map<string, Pending>());

export class FlowError extends Error {
  constructor(
    public status: number,
    public userMessage: string
  ) {
    super(userMessage);
  }
}

/** Accepts 01XXXXXXXXX, 8801XXXXXXXXX, +8801XXXXXXXXX. Applink runs on Banglalink (014/019). */
export function normalizeBdPhone(input: string): string {
  const digits = input.replace(/[^\d]/g, "");
  const local = digits.startsWith("880") ? digits.slice(2) : digits;
  if (!/^01\d{9}$/.test(local)) throw new FlowError(400, "Enter a valid 11-digit mobile number.");
  if (!/^01[49]/.test(local)) throw new FlowError(400, "Use a Banglalink number (014 or 019).");
  return `88${local}`;
}

function mapApplinkError(e: unknown): never {
  if (e instanceof ApplinkError) {
    if (e.code === "E1850") throw new FlowError(400, "Wrong code. Try again.");
    if (e.code === "E1851" || e.code === "E1855") throw new FlowError(410, "Code expired. Request a new one.");
    // Limited Production: only numbers whitelisted in the Applink portal can use the app.
    if (e.code === "E1343") throw new FlowError(403, "This number isn't enabled yet. Try another Banglalink number.");
    // Already subscribed: Applink sends no code (seen live; not in Applink's published list).
    if (e.code === "E1351") throw new FlowError(409, "You're already a member. Log in or reset your password.");
    if (e.kind === "transient") throw new FlowError(503, "Service busy. Try again in a moment.");
    console.error("[applink]", e.code, e.kind); // no secrets, no OTP, no referenceNo
    throw new FlowError(502, "Verification is unavailable right now.");
  }
  throw e;
}

export async function startOtp(phone: string, ip: string, consent: boolean) {
  if (!consent) throw new FlowError(400, "Please accept the terms to continue.");
  const msisdn880 = normalizeBdPhone(phone);
  checkLimits(msisdn880, ip, "join");
  let referenceNo: string;
  try {
    ({ referenceNo } = await requestOtp(toTel(msisdn880)));
  } catch (e) {
    mapApplinkError(e);
  }
  return open(msisdn880, "join", { referenceNo });
}

const hashCode = (code: string) => createHash("sha256").update(code).digest();

/**
 * Password reset. Applink OTP refuses numbers that are already subscribed (E1351), so Boi-O
 * makes its own code and sends it by SMS. Unknown and cancelled numbers get a decoy flow that
 * looks the same; cancelled members verify through /join, where the charge is shown.
 */
export async function startReset(phone: string, ip: string) {
  const msisdn880 = normalizeBdPhone(phone);
  if (!endpoints.smsSend) throw new FlowError(503, "Password reset isn't available yet.");
  checkLimits(msisdn880, ip, "reset");
  const user = findByPhone(msisdn880);
  if (!user || membershipOf(user.subscriptionStatus) === "inactive") return open(msisdn880, "reset", {});
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  // Not awaited: the wait, or an error, would reveal that the number is a member.
  void sendSms(user.subscriberId, `Boi-O code: ${code}. Valid for 5 minutes. Do not share it.`).catch((e) =>
    console.error("[password/forgot]", e instanceof ApplinkError ? e.code : "error")
  );
  return open(msisdn880, "reset", { codeHash: hashCode(code) });
}

/** Resets have their own per-number quota, so a failed reset never blocks joining again. */
function checkLimits(msisdn880: string, ip: string, purpose: Pending["purpose"]) {
  if (limited(`ip:${ip}`, IP_LIMIT) || limited(`ph:${purpose}:${msisdn880}`, PHONE_LIMIT)) {
    throw new FlowError(429, "Too many requests. Try again in 15 minutes.");
  }
}

function open(
  msisdn880: string,
  purpose: Pending["purpose"],
  check: Pick<Pending, "referenceNo" | "codeHash">
) {
  const now = Date.now();
  for (const [id, p] of pending) if (p.expires < now) pending.delete(id);
  const flowId = randomBytes(24).toString("base64url");
  pending.set(flowId, {
    msisdn880,
    purpose,
    ...check,
    expires: now + OTP_TTL_MS,
    attempts: 0,
    consentAt: new Date(now).toISOString(),
  });
  return { flowId, last3: msisdn880.slice(-3) };
}

/** Ties this browser to its pending flow. Not a login. */
export function setFlowCookie(res: NextResponse, flowId: string) {
  res.cookies.set("boio_otp", flowId, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
    maxAge: OTP_TTL_MS / 1000,
  });
}

export async function finishOtp(flowId: string | undefined, otp: string): Promise<User> {
  const p = flowId ? pending.get(flowId) : undefined;
  if (!p || p.expires < Date.now()) {
    if (flowId) pending.delete(flowId);
    throw new FlowError(410, "Code expired. Request a new one.");
  }
  if (!/^\d{4,8}$/.test(otp)) throw new FlowError(400, "Enter the code from the SMS.");
  if (++p.attempts > MAX_VERIFY_ATTEMPTS) {
    pending.delete(flowId!);
    throw new FlowError(429, "Too many attempts. Request a new code.");
  }
  if (!p.referenceNo) {
    // Reset: our own code.
    if (!p.codeHash || !timingSafeEqual(p.codeHash, hashCode(otp))) throw new FlowError(400, "Wrong code. Try again.");
    pending.delete(flowId!);
    const user = findByPhone(p.msisdn880);
    if (!user) throw new FlowError(410, "Code expired. Request a new one.");
    return user;
  }
  const verifyStartedAt = Date.now();
  let result: { subscriberId: string; subscriptionStatus: string };
  try {
    result = await verifyOtp(p.referenceNo, otp);
  } catch (e) {
    if (e instanceof ApplinkError && (e.code === "E1851" || e.code === "E1855")) pending.delete(flowId!);
    mapApplinkError(e);
  }
  pending.delete(flowId!);
  const plan = planDisclosure();
  const user = upsertVerified({
    subscriberId: result.subscriberId,
    msisdn880: p.msisdn880,
    subscriptionStatus: result.subscriptionStatus,
    verifyStartedAt,
    consent: { at: p.consentAt, channel: "web", amount: plan.amount, frequency: plan.frequency },
  });
  refreshAfterJoin(user.id);
  return user;
}
