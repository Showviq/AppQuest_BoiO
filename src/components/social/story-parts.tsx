"use client";

// Stories and essays in parts (D-087): the row in a writer's Writing, and Follow, which tells a reader of
// new parts while the story goes on.

import { Bell, BellRing, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useToast } from "@/components/toast";
import { Badge, Button } from "@/components/ui";
import type { Story, StoryCard } from "@/lib/reader-data";

export function StoryState({ finished }: { finished: boolean }) {
  const t = useT();
  return <Badge tone={finished ? "neutral" : "forest"}>{finished ? t("Finished", "সমাপ্ত") : t("Ongoing", "চলমান")}</Badge>;
}

export function StoryRows({ stories }: { stories: StoryCard[] }) {
  const t = useT();
  const n = useNum();
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 shadow-xs">
      {stories.map((s) => (
        <li key={s.id}>
          <Link href={`/stories/${s.id}`} className="group flex min-h-14 items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-serif text-lg leading-snug group-hover:text-forest">{s.title}</span>
              <span className="text-xs text-ink-soft">
                {s.form === "essay" ? t("Essay", "প্রবন্ধ") : t("Story", "গল্প")} · {t(`${s.parts} ${s.parts === 1 ? "part" : "parts"}`, `${n(s.parts)} পর্ব`)}
              </span>
            </span>
            <StoryState finished={s.finished} />
            <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Nothing on my own story or on a finished one: no more parts will come. */
export function StoryFollow({ story }: { story: Story }) {
  const t = useT();
  const toast = useToast();
  const [on, setOn] = useState(!!story.following);
  if (story.mine || story.finished) return null;
  return (
    <Button
      size="sm"
      variant={on ? "outline" : "primary"}
      aria-pressed={on}
      onClick={async () => {
        if (!guestMay("social")) return;
        setOn(!on);
        const r = await meApi("POST", `/api/me/stories/${story.id}/follow`, { on: !on });
        if (r.ok) return toast(on ? t("Unfollowed", "আনফলো করা হলো") : t("You'll hear of new parts", "নতুন পর্ব এলে জানাব"), on ? "info" : "success");
        setOn(on);
        toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      }}
    >
      {on ? <BellRing size={16} aria-hidden /> : <Bell size={16} aria-hidden />} {on ? t("Following", "ফলো করছেন") : t("Follow the story", "গল্পটি ফলো করুন")}
    </Button>
  );
}
