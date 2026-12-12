// Every sample log and review in src/lib/mock, once each: friends' logs, popular reviews (with the
// book-page crowd) and the reviews written on demo profiles.

import { type Log, friendLogs, popularReviews } from "@/lib/mock/logs";
import { people } from "@/lib/mock/people";

export type DemoLog = Omit<Log, "id">;

export function logs(): DemoLog[] {
  const seen = new Set<string>();
  const out: DemoLog[] = [];
  const add = (l: DemoLog) => {
    const key = `${l.handle} ${l.bookId} ${l.review ?? ""} ${l.reread ? "r" : ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(l);
  };
  for (const l of [...friendLogs, ...popularReviews]) add(l);
  for (const p of people) for (const r of p.reviews) add({ handle: p.handle, bookId: r.bookId, rating: r.rating, review: r.text, date: "", ago: r.ago });
  return out;
}
