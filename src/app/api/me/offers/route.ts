import type { NextRequest } from "next/server";
import { endpoints } from "@/server/applink/config";
import { offerOptIn, setOfferOptIn } from "@/server/offers";
import { readerRead, readerWrite } from "@/server/reader/route";
import { OFFER_SMS_PRICE_BDT } from "@/lib/limits";

/** Offers by SMS: { on, price, available }. Off for everyone until opted in. */
export async function GET() {
  return readerRead(async (u) => ({ on: await offerOptIn(u.id), price: OFFER_SMS_PRICE_BDT, available: Boolean(endpoints.smsSend) }));
}

/** { on }: opt in (after the price was shown) or out. Kept as a consent record. */
export async function POST(req: NextRequest) {
  return readerWrite(req, async (u, b) => ({ on: await setOfferOptIn(u.id, b.on === true) }));
}
