"use client";

// "Add YouTube video" in the review form and on an existing review (D-082). The parent keeps the pasted
// text; useVideoLink says what is in it. New accounts see when it opens to them (docs/app/safety.md).

import { Plus, X, Youtube } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { useMe } from "@/components/me-store";
import { useSocial } from "@/components/social/social-store";
import { Field, IconButton, field } from "@/components/ui";
import { NEW_ACCOUNT } from "@/lib/limits";
import type { Book } from "@/lib/mock-data";
import { youtubeId } from "@/lib/youtube";
import { ReviewVideo } from "./review-video";

export function useVideoLink(initial?: string) {
  const [link, setLink] = useState(initial ? `https://youtu.be/${initial}` : "");
  const id = youtubeId(link) ?? undefined;
  return { link, setLink, id, bad: Boolean(link.trim()) && !id };
}

/** The server decides (server/reader/video.ts); this only spares the reader a refusal. */
function useMayAddVideo() {
  const { accountDays } = useSocial();
  const { library } = useLibrary();
  return accountDays >= NEW_ACCOUNT.days && Object.values(library).filter((e) => e.shelf !== "none" || e.owned).length >= NEW_ACCOUNT.books;
}

export function VideoField({ video, book, needsText = false, startOpen = false }: { video: ReturnType<typeof useVideoLink>; book?: Book; needsText?: boolean; startOpen?: boolean }) {
  const t = useT();
  const num = useNum();
  const me = useMe();
  const may = useMayAddVideo();
  const [open, setOpen] = useState(startOpen);
  const { link, setLink, id, bad } = video;
  if (!me) return null; // a video needs an account; signed-out logs stay on the device

  if (!may && !id)
    return (
      <p className="flex min-h-12 items-center gap-3 text-ink-soft">
        <Youtube size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0">
          <span className="block">{t("YouTube video", "ইউটিউব ভিডিও")}</span>
          <span className="block text-xs">
            {t(`After ${NEW_ACCOUNT.days} days and ${NEW_ACCOUNT.books} books in your library`, `অ্যাকাউন্টের ${num(NEW_ACCOUNT.days)} দিন আর লাইব্রেরিতে ${num(NEW_ACCOUNT.books)}টি বই হলে`)}
          </span>
        </span>
      </p>
    );

  if (id)
    return (
      <div className="py-2">
        <div className="flex items-start gap-2">
          <ReviewVideo key={id} id={id} book={book} className="max-w-64" />
          <IconButton
            label={t("Remove video", "ভিডিও সরান")}
            onClick={() => {
              setLink("");
              setOpen(true);
            }}
            className="ml-auto size-10 text-ink-soft"
          >
            <X size={18} aria-hidden />
          </IconButton>
        </div>
        {needsText && (
          <p role="status" className="mt-1.5 text-xs text-danger">
            {t("Write a line of review too", "সঙ্গে অন্তত এক লাইন রিভিউ লিখুন")}
          </p>
        )}
      </div>
    );

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-12 w-full items-center gap-3 text-left">
        <Youtube size={18} aria-hidden className="shrink-0 text-ink-soft" />
        <span className="flex-1">
          {t("Add YouTube video", "ইউটিউব ভিডিও দিন")} <span className="text-sm text-ink-soft">· {t("optional", "ঐচ্ছিক")}</span>
        </span>
        <Plus size={18} aria-hidden className="shrink-0 text-ink-soft" />
      </button>
    );

  return (
    <Field label={t("YouTube link", "ইউটিউব লিংক")} error={bad ? t("Not a YouTube video link", "এটি ইউটিউব ভিডিওর লিংক নয়") : undefined} className="py-2">
      {(a) => (
        <input
          {...a}
          type="url"
          inputMode="url"
          autoComplete="off"
          autoFocus
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://youtu.be/…"
          className={field}
        />
      )}
    </Field>
  );
}
