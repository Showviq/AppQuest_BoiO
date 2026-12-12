import type { NextRequest } from "next/server";
import { removeLog } from "@/server/reader/logs";
import { readerWrite } from "@/server/reader/route";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return readerWrite(req, (u) => removeLog(u.id, id), { body: false });
}
