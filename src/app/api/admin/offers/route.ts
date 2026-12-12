import { NextResponse, type NextRequest } from "next/server";
import { endpoints } from "@/server/applink/config";
import { limited } from "@/server/auth/rate-limit";
import { getStaff } from "@/server/auth/roles";
import { jsonBody } from "@/server/http";
import { OFFER_MAX_CHARS, offerAudience, sendOffer } from "@/server/offers";

/** Admins only. GET: how many readers would get an offer. */
export async function GET() {
  const staff = await getStaff();
  if (staff?.role !== "admin") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ audience: await offerAudience(), available: Boolean(endpoints.smsSend), maxChars: OFFER_MAX_CHARS });
}

/** { message }: one SMS to every opted-in member (each pays ৳2). At most one send an hour. */
export async function POST(req: NextRequest) {
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const staff = await getStaff();
  if (staff?.role !== "admin") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const message = String(parsed.body.message ?? "").trim();
  if (!message || message.length > OFFER_MAX_CHARS) return NextResponse.json({ error: `1–${OFFER_MAX_CHARS} characters.` }, { status: 400 });
  if (!endpoints.smsSend) return NextResponse.json({ error: "SMS is not configured." }, { status: 503 });
  if (await limited("offer-send", { max: 1, windowMs: 60 * 60_000 })) return NextResponse.json({ error: "One send an hour." }, { status: 429 });
  console.info("[offers] send by", staff.user.id);
  return NextResponse.json(await sendOffer(message));
}
