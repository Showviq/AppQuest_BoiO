import { StaffPolls } from "@/components/polls/staff-polls";
import { getSessionUserId } from "@/server/auth/session";
import { boioPolls } from "@/server/reader/polls";

export const dynamic = "force-dynamic";

/** /staff/polls: polls by Boi-O. Staff only (layout.tsx). */
export default async function StaffPollsPage() {
  return <StaffPolls polls={await boioPolls(await getSessionUserId())} />;
}
