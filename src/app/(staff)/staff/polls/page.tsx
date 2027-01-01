import { notFound } from "next/navigation";
import { StaffPolls } from "@/components/polls/staff-polls";
import { getStaff } from "@/server/auth/roles";
import { boioPolls } from "@/server/reader/polls";

export const dynamic = "force-dynamic";

/** /staff/polls: polls by Boi-O. Staff only. */
export default async function StaffPollsPage() {
  const staff = await getStaff();
  if (!staff) notFound();
  return <StaffPolls polls={await boioPolls(staff.user.id)} />;
}
