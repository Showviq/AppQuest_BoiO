"use client";

import { Eye, MessageSquare, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Comments } from "@/components/social/comments";
import { Sheet } from "@/components/sheet";
import { Badge, Button, Tabs } from "@/components/ui";
import { type Discussion, bookDiscussions, defaultComments } from "@/lib/mock/social";

type Tab = keyof typeof bookDiscussions;
const tabs = [
  { id: "plot", label: "Plot" },
  { id: "themes", label: "Themes" },
  { id: "characters", label: "Characters" },
] as const;

/** Plot / Themes / Characters threads; spoiler threads are gated. */
export function BookDiscussion() {
  const [tab, setTab] = useState<Tab>("plot");
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Discussion | null>(null);

  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-semibold tracking-tight">Discussion</h2>
      <Tabs label="Discussion" tabs={tabs} value={tab} onChange={setTab} />
      <ul className="flex flex-col gap-2">
        {bookDiscussions[tab].map((d) => {
          const hidden = d.spoiler && !shown.has(d.id);
          return (
            <li key={d.id} className={`rounded-2xl border border-line bg-surface shadow-xs ${hidden ? "" : "card-hover"}`}>
              {hidden ? (
                <div className="flex items-center gap-3 p-3">
                  <TriangleAlert size={18} className="shrink-0 text-danger" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm text-ink-soft">Contains spoilers</span>
                  <Button variant="outline" size="sm" onClick={() => setShown((s) => new Set(s).add(d.id))}>
                    <Eye size={15} aria-hidden /> Show
                  </Button>
                </div>
              ) : (
                <button onClick={() => setOpen(d)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl p-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="min-w-0 break-words">{d.title}</span>
                      {d.spoiler && <Badge tone="danger">Spoiler</Badge>}
                    </span>
                    <span className="block text-sm text-ink-soft">{d.user}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm text-ink-soft">
                    <MessageSquare size={15} aria-hidden /> {d.replies}
                    <span className="sr-only">replies</span>
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        <Comments initial={defaultComments} sticky={false} />
      </Sheet>
    </section>
  );
}
