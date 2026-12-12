import type { NextRequest } from "next/server";
import { verifyTip } from "@/server/billing/tips";
import { readerWrite } from "@/server/reader/route";

/** The code from Applink's SMS: { otp }. This is where the money moves. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u, b) => verifyTip(u, id, b.otp));
}
