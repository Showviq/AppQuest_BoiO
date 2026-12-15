import { redirect } from "next/navigation";

/** Activity lives in Community now (D-059); old links (?tab=you, ?tab=incoming) keep their view. */
export default async function ActivityRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tab = (await searchParams).tab;
  const feed = tab === "you" || tab === "incoming" ? tab : null;
  redirect(feed ? `/community?feed=${feed}` : "/community");
}
