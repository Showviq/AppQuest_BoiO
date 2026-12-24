"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { GroupsTab } from "@/components/groups/groups-tab";
import { ActivityFeed, type Feed, isFeed } from "@/components/social/activity-feed";
import { CommunityHeader } from "@/components/social/community-nav";
import { ReadersTab } from "@/components/social/readers-tab";

// Community (D-059): Activity, Readers and Groups live here as ?tab=; Reviews, Highlights and Pieces are
// their own pages under the same bar (community-nav.tsx).

type Tab = "activity" | "readers" | "groups";
const TABS: Tab[] = ["activity", "readers", "groups"];
const isTab = (x: string | null): x is Tab => TABS.includes(x as Tab);

export default function CommunityPage() {
  return (
    <Suspense>
      <Community />
    </Suspense>
  );
}

function Community() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const asked = params.get("tab");
  const tab: Tab = isTab(asked) ? asked : "activity";
  const feedParam = params.get("feed");
  const feed: Feed = isFeed(feedParam) ? feedParam : "friends";

  // Old hash links (/community#groups) become the query form.
  useEffect(() => {
    const h = location.hash.slice(1);
    if (isTab(h)) router.replace(`${path}?tab=${h}`, { scroll: false });
  }, [path, router]);

  return (
    <>
      <CommunityHeader tab={tab} />
      {tab === "activity" && <ActivityFeed feed={feed} onFeed={(f) => router.replace(f === "friends" ? path : `${path}?feed=${f}`, { scroll: false })} />}
      {tab === "readers" && <ReadersTab />}
      {tab === "groups" && <GroupsTab />}
    </>
  );
}
