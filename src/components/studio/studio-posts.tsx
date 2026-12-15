"use client";

// Studio → Posts (D-027): write a note, an excerpt or a short update for followers, or a piece
// (D-059): a whole poem, story or essay with its date and place, shown on the author's page and in
// Community › Pieces. Limits from limits.ts: 10,000 characters (excerpt ≤ 2,000 words), update ≤ 280,
// a piece by its form's word cap; 10 posts a day, of them 3 pieces a week.
// Here the author sees their own dislike counts.

import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { AuthorPostCard, kindLabel, pieceFormLabel, useAuthorPosts } from "@/components/social/author-posts";
import { useToast } from "@/components/toast";
import { Button, Counter, Field, field, textareaField } from "@/components/ui";
import {
  AUTHOR_EXCERPT_MAX_WORDS, AUTHOR_POST_MAX, PIECE_MAX_CHARS, PIECE_MAX_WORDS, PIECE_PLACE_MAX, type PieceForm, RATE, STUDIO_ANNOUNCEMENT_MAX,
  THREAD_TITLE_MAX, authorPostOk, fits, pieceOk, rateWait,
} from "@/lib/limits";
import { dayKey } from "@/lib/dates";
import type { AuthorPostKind } from "@/lib/mock/author-posts";

export function StudioPosts() {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { mine, publish } = useAuthorPosts();
  const [kind, setKind] = useState<AuthorPostKind>("update");
  const [form, setForm] = useState<PieceForm>("poem");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [written, setWritten] = useState(dayKey());
  const [place, setPlace] = useState("");
  const piece = kind === "piece";
  const max = kind === "update" ? STUDIO_ANNOUNCEMENT_MAX : piece ? PIECE_MAX_CHARS : AUTHOR_POST_MAX;
  const ok = piece
    ? pieceOk(body, form) && fits(title, THREAD_TITLE_MAX, 1) && fits(place, PIECE_PLACE_MAX) && Boolean(written) && written <= dayKey()
    : authorPostOk(body, kind) && fits(body, max, 1) && fits(title, THREAD_TITLE_MAX);
  const wait = rateWait(
    mine.map((p) => p.created),
    RATE.authorPosts,
  );
  const pieceWait = piece
    ? rateWait(
        mine.filter((p) => p.kind === "piece").map((p) => p.created),
        RATE.authorPieces,
      )
    : 0;
  const blocked = wait > 0 || pieceWait > 0;

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || blocked) return;
          publish({
            author: "me",
            kind,
            title: kind === "update" ? undefined : title.trim() || undefined,
            body: body.trim(),
            ...(piece ? { form, written, place: place.trim() || undefined } : {}),
          });
          setTitle("");
          setBody("");
          setPlace("");
          toast(t("Posted to followers", "অনুসারীদের কাছে পোস্ট হয়েছে"), "success");
        }}
      >
        <div role="radiogroup" aria-label={t("Kind", "ধরন")} className="grid grid-cols-4 gap-1 rounded-full bg-surface-2 p-1 text-sm">
          {(["update", "note", "excerpt", "piece"] as const).map((k) => (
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
        {piece && (
          <div role="radiogroup" aria-label={t("Form", "রূপ")} className="flex gap-2">
            {(Object.keys(PIECE_MAX_WORDS) as PieceForm[]).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={form === f}
                onClick={() => setForm(f)}
                className={`h-9 rounded-full border px-4 text-sm transition-colors ${
                  form === f ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface text-ink hover:border-line-strong"
                }`}
              >
                {t(...pieceFormLabel[f])}
              </button>
            ))}
          </div>
        )}
        {kind !== "update" && (
          <Field label={t("Title", "শিরোনাম")} hint={piece ? undefined : t("Optional", "ঐচ্ছিক")} aside={<Counter value={title} max={THREAD_TITLE_MAX} />}>
            {(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}
          </Field>
        )}
        {piece && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Written on", "লেখার তারিখ")}>
              {(a) => <input {...a} type="date" value={written} max={dayKey()} onChange={(e) => setWritten(e.target.value)} className={field} />}
            </Field>
            <Field label={t("Place", "স্থান")} hint={t("Optional", "ঐচ্ছিক")}>
              {(a) => <input {...a} value={place} onChange={(e) => setPlace(e.target.value)} maxLength={PIECE_PLACE_MAX} placeholder={t("Dhaka", "ঢাকা")} className={field} />}
            </Field>
          </div>
        )}
        <Field
          label={kind === "excerpt" ? t("Excerpt", "অংশবিশেষ") : piece ? t(...pieceFormLabel[form]) : t("Message", "বার্তা")}
          aside={
            <Counter
              value={body}
              max={max}
              maxWords={kind === "excerpt" ? AUTHOR_EXCERPT_MAX_WORDS : piece ? PIECE_MAX_WORDS[form] : undefined}
            />
          }
          hint={kind === "excerpt" || piece ? t("Your own writing only.", "শুধু নিজের লেখা।") : undefined}
        >
          {(a) => (
            <textarea
              {...a}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={max}
              rows={kind === "update" ? 3 : piece ? 10 : 6}
              placeholder={kind === "update" ? t("New book, fair news, signing…", "নতুন বই, মেলার খবর, স্বাক্ষর…") : ""}
              className={`${textareaField} ${kind === "excerpt" || piece ? "font-serif" : ""}`}
            />
          )}
        </Field>
        {wait > 0 ? (
          <p role="alert" className="text-sm text-danger">
            {t("Daily post limit reached. Try again tomorrow.", "আজকের পোস্টের সীমা শেষ। কাল আবার চেষ্টা করুন।")}
          </p>
        ) : pieceWait > 0 ? (
          <p role="alert" className="text-sm text-danger">
            {t(`${RATE.authorPieces.max} pieces a week. Try again later.`, `সপ্তাহে ${num(RATE.authorPieces.max)}টি রচনা। পরে আবার চেষ্টা করুন।`)}
          </p>
        ) : null}
        <Button type="submit" disabled={!ok || blocked}>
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
