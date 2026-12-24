import "server-only";
import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/session";
import { ReaderError } from "./library";

/** A read anyone may make, shaped by who is asking (null = signed out). */
export async function publicRead(run: (viewer: string | null) => Promise<unknown>) {
  try {
    return NextResponse.json(await run(await getSessionUserId()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ReaderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[public read]", (e as Error).message);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
