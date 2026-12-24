import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { findById, type User } from "@/server/store/users";

/** Boi-O's own session (Applink is never called on login or page load). */

export const SESSION_COOKIE = "boio_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const OTP_FRESH_MS = 10 * 60 * 1000; // a verified phone code may set a new password this long

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars). See .env.example.");
  return s;
}

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function setSession(res: NextResponse, user: User, viaOtp = false) {
  const payload = Buffer.from(
    JSON.stringify({
      uid: user.id,
      v: user.sessionVersion ?? 0,
      exp: Date.now() + MAX_AGE * 1000,
      ...(viaOtp && { otp: Date.now() }),
    })
  ).toString("base64url");
  res.cookies.set(SESSION_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export function clearSession(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
}

/** Looked up once per page render, however many parts of the page ask. */
export const getSession = cache(async (): Promise<{ user: User; otpFresh: boolean } | null> => sessionFromCookie((await cookies()).get(SESSION_COOKIE)?.value));

/** The session a raw cookie value carries (signature, expiry and session version checked). Also used by src/middleware.ts. */
export async function sessionFromCookie(raw: string | undefined): Promise<{ user: User; otpFresh: boolean } | null> {
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { uid, exp, v, otp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof uid !== "string" || !(exp > Date.now())) return null;
    const user = await findById(uid);
    if (!user || (v ?? 0) !== (user.sessionVersion ?? 0)) return null;
    return { user, otpFresh: typeof otp === "number" && Date.now() - otp < OTP_FRESH_MS };
  } catch (e) {
    console.error("[session]", (e as Error).message);
    return null;
  }
}

export async function getSessionUserId(): Promise<string | null> {
  return (await getSession())?.user.id ?? null;
}
