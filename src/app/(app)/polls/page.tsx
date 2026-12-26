import type { Metadata } from "next";
import { PollsPage } from "@/components/polls/polls-page";
import { getSessionUserId } from "@/server/auth/session";
import { boioPolls } from "@/server/reader/polls";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Polls" };

/** Polls by Boi-O: open ones first, then past ones with their results. */
export default async function Polls() {
  return <PollsPage polls={await boioPolls(await getSessionUserId()).catch(() => [])} />;
}
