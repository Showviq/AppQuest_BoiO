"use client";

import { Check, ChevronRight, Pencil, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFmt, useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { Writer, pieceFormLabel } from "@/components/social/author-posts";
import { StoryFollow, StoryState } from "@/components/social/story-parts";
import { useToast } from "@/components/toast";
import { BackButton, Button, Field, IconButton, buttonClass, field } from "@/components/ui";
import { dayKey } from "@/lib/dates";
import { THREAD_TITLE_MAX, fits } from "@/lib/limits";
import { postedPieceHref } from "@/lib/links";
import type { Story } from "@/lib/reader-data";

/** The story's page: its parts in order. The writer names it, ends it or goes on; readers follow it while it goes on. */
export function StoryView({ story }: { story: Story }) {
  const t = useT();
  const n = useNum();
  const fmt = useFmt();
  const router = useRouter();
  const toast = useToast();
  const [naming, setNaming] = useState(false);
  const [title, setTitle] = useState(story.title);
  const [busy, setBusy] = useState(false);
  const change = async (b: { title?: string; finished?: boolean }) => {
    setBusy(true);
    const r = await meApi("PATCH", `/api/me/stories/${story.id}`, b);
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    setNaming(false);
    router.refresh();
  };
  return (
    <>
      <BackButton />
      <p className="text-xs font-semibold uppercase tracking-wider text-forest">{t(...pieceFormLabel[story.form])}</p>
      <div className="flex items-start gap-2">
        <h1 className="min-w-0 flex-1 break-words font-serif text-3xl leading-tight">{story.title}</h1>
        {story.mine && (
          <IconButton label={t("Rename", "নাম বদলান")} onClick={() => setNaming(true)} className="text-ink-soft">
            <Pencil size={18} aria-hidden />
          </IconButton>
        )}
      </div>
      <Writer author={story.author} className="mt-2 font-medium" />
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
        <StoryState finished={story.finished} />
        {t(`${story.parts} ${story.parts === 1 ? "part" : "parts"}`, `${n(story.parts)} পর্ব`)}
        {story.followers > 0 && ` · ${n(story.followers)} ${t(story.followers === 1 ? "follower" : "followers", "ফলোয়ার")}`}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <StoryFollow key={String(story.following)} story={story} />
        {story.mine && !story.finished && (
          <Link href={`/studio?tab=posts&page=${story.author.personId ?? "me"}&story=${story.id}`} className={buttonClass("primary", "sm")}>
            <Plus size={16} aria-hidden /> {t("New part", "নতুন পর্ব")}
          </Link>
        )}
        {story.mine && (
          <Button size="sm" variant="outline" loading={busy} onClick={() => void change({ finished: !story.finished })}>
            {story.finished ? <Play size={16} aria-hidden /> : <Check size={16} aria-hidden />} {story.finished ? t("Go on with it", "আবার চালু করুন") : t("Mark finished", "সমাপ্ত করুন")}
          </Button>
        )}
      </div>
      <ol className="mt-6 divide-y divide-line border-y border-line">
        {story.list.map((p) => (
          <li key={p.id}>
            <Link href={postedPieceHref(p.id)} className="group flex min-h-14 items-center gap-3 py-2.5">
              <span className="w-7 shrink-0 text-center font-display text-lg font-bold tabular-nums text-ink-soft">{n(p.no)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif group-hover:text-forest">{p.title}</span>
                <span className="text-xs text-ink-soft">{fmt.date(dayKey(p.created))}</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
      <Sheet open={naming} onClose={() => setNaming(false)} title={t("Rename", "নাম বদলান")}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void change({ title });
          }}
        >
          <Field label={t("Name", "নাম")}>{(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}</Field>
          <Button type="submit" className="mt-4 w-full" loading={busy} disabled={!fits(title, THREAD_TITLE_MAX, 1)}>
            {t("Save", "সংরক্ষণ")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
