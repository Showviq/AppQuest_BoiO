import type { NextRequest } from "next/server";
import { staffRole } from "@/server/auth/roles";
import { ReaderError } from "@/server/reader/error";
import { changeBoioPoll } from "@/server/reader/polls";
import { readerWrite } from "@/server/reader/route";

type Ctx = { params: Promise<{ id: string }> };

const change = async (req: NextRequest, { params }: Ctx, what: () => Parameters<typeof changeBoioPoll>[1]) => {
  const { id } = await params;
  return readerWrite(
    req,
    async (u) => {
      if (!staffRole(u)) throw new ReaderError(404, "Not found");
      await changeBoioPoll(id, what());
    },
    { body: false },
  );
};

/** Staff: end it now; its results stay. */
export const POST = (req: NextRequest, ctx: Ctx) => change(req, ctx, () => ({ closes_at: new Date() }));
/** Staff: take it away. */
export const DELETE = (req: NextRequest, ctx: Ctx) => change(req, ctx, () => ({ deleted_at: new Date() }));
