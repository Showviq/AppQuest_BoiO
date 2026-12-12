import type { NextRequest } from "next/server";
import { startTip } from "@/server/billing/tips";
import { readerWrite } from "@/server/reader/route";

/** Start a tip: { personId, amount } (৳2, 5 or 10). Applink SMSes the reader a code; nothing is charged yet. */
export async function POST(req: NextRequest) {
  return readerWrite(req, (u, b) => startTip(u, String(b.personId ?? ""), b.amount));
}
