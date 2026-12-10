"use client";

// Studio → Posts (D-027): write a note, an excerpt or a short update for followers. Limits
// from limits.ts: 10,000 characters (excerpt ≤ 2,000 words), update ≤ 280, 10 posts a day.
// Here the author sees their own dislike counts.

import { useState } from "react";
import { useT } from "@/components/i18n";
import { AuthorPostCard, kindLabel, useAuthorPosts } from "@/components/social/author-posts";
import { useToast } from "@/components/toast";
import { Button, Counter, Field, field, textareaField } from "@/components/ui";
import { AUTHOR_EXCERPT_MAX_WORDS, AUTHOR_POST_MAX, RATE, STUDIO_ANNOUNCEMENT_MAX, THREAD_TITLE_MAX, authorPostOk, fits, rateWait } from "@/lib/limits";
import type { AuthorPostKind } from "@/lib/mock/author-posts";

export function StudioPosts() {
  const t = useT();
  const toast = useToast();
  const { mine, publish } = useAuthorPosts();
  const [kind, setKind] = useState<AuthorPostKind>("update");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const max = kind === "update" ? STUDIO_ANNOUNCEMENT_MAX : AUTHOR_POST_MAX;
  const ok = authorPostOk(body, kind) && fits(body, max, 1) && fits(title, THREAD_TITLE_MAX);
  const wait = rateWait(
    mine.map((p) => p.created),
    RATE.authorPosts,
  );

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || wait > 0) return;
          publish({ author: "me", kind, title: kind === "update" ? undefined : title.trim() || undefined, body: body.trim() });
          setTitle("");
          setBody("");
          toast(t("Posted to followers", "অনুসারীদের কাছে পোস্ট হয়েছে"), "success");
        }}
      >
        <div role="radiogroup" aria-label={t("Kind", "ধরন")} className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1 text-sm">
          {(["update", "note", "excerpt"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`h-9 rounded-full transition-colors ${kind === k ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
            >
              {t(...kindLabel[k])}
            </button>
          ))}
        </div>
        {kind !== "update" && (
          <Field label={t("Title", "শিরোনাম")} hint={t("Optional", "ঐচ্ছিক")} aside={<Counter value={title} max={THREAD_TITLE_MAX} />}>
            {(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}
          </Field>
        )}
        <Field
          label={kind === "excerpt" ? t("Excerpt", "অংশবিশেষ") : t("Message", "বার্তা")}
          aside={<Counter value={body} max={max} maxWords={kind === "excerpt" ? AUTHOR_EXCERPT_MAX_WORDS : undefined} />}
          hint={kind === "excerpt" ? t("Your own writing only.", "শুধু নিজের লেখা।") : undefined}
        >
          {(a) => (
            <textarea
              {...a}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={max}
              rows={kind === "update" ? 3 : 6}
              placeholder={kind === "update" ? t("New book, fair news, signing…", "নতুন বই, মেলার খবর, স্বাক্ষর…") : ""}
              className={`${textareaField} ${kind === "excerpt" ? "font-serif" : ""}`}
            />
          )}
        </Field>
        {wait > 0 && (
          <p role="alert" className="text-sm text-danger">
            {t("Daily post limit reached. Try again tomorrow.", "আজকের পোস্টের সীমা শেষ। কাল আবার চেষ্টা করুন।")}
          </p>
        )}
        <Button type="submit" disabled={!ok || wait > 0}>
          {t("Post", "পোস্ট করুন")}
        </Button>
      </form>

      {mine.length > 0 && (
        <ul className="flex flex-col gap-3">
          {mine.map((p) => (
            <li key={p.id}>
              <AuthorPostCard post={p} asAuthor showAuthor={false} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
