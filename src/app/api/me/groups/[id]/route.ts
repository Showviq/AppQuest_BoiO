import type { NextRequest } from "next/server";
import { THREAD_BODY_MAX } from "@/lib/limits";
import { closeGroup, groupDesk, putGroup } from "@/server/reader/groups";
import { readerRead, readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string }> };

/** The owner's and moderators' desk: requests, reports, banned. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerRead((u) => groupDesk(u.id, id));
}

/** Start a group (with its first thread), or change its name, about and privacy. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u, b) => putGroup(u.id, id, b), { max: THREAD_BODY_MAX * 4 + 4_000 });
}

/** Close it for good. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return readerWrite(req, (u) => closeGroup(u.id, id), { body: false });
}
