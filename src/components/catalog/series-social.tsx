"use client";

import { Heart, MessageCircle, PenLine, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { post } from "@/components/catalog/page-actions";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { SpoilerText, useAgo } from "@/components/log/review-card";
import { meApi, newId } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { Comments } from "@/components/social/comments";
import { useReviewThread } from "@/components/social/review-comments";
import { toggleHeart, useTalk } from "@/components/social/talk-store";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, Counter, Field, IconButton, Switch, textareaField } from "@/components/ui";
import { shortAgo } from "@/lib/dates";
import { REVIEW_MAX } from "@/lib/limits";
import type { SeriesReview, SeriesSocial } from "@/lib/reader-data";

/** A series' hearts, average and reviews; null until loaded, or when they can't be read. */
export function useSeriesSocial(id: string) {
  const [data, setData] = useState<SeriesSocial | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/series/${id}/social`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setData((await r.json()) as SeriesSocial);
  }, [id]);
  useEffect(() => void load(), [load]);
  return { data, setData, load };
}
type Social = ReturnType<typeof useSeriesSocial>;

/** Heart with its count, and the average its books earned. */
export function SeriesHeartLine({ id, social: { data, setData, load } }: { id: string; social: Social }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  if (!data) return <div className="mt-3 h-11" aria-hidden />;
  const on = data.hearted;
  const toggle = async () => {
    if (!guestMay("social")) return;
    setData({ ...data, hearted: !on, hearts: Math.max(0, data.hearts + (on ? -1 : 1)) });
    const r = await meApi("POST", "/api/me/series-hearts", { seriesId: id, on: !on });
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    void load();
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <Button
        variant="secondary"
        size="sm"
        aria-pressed={on}
        aria-label={on ? t(`Remove heart (${data.hearts})`, `হার্ট সরান (${num(data.hearts)})`) : t(`Heart this series (${data.hearts})`, `সিরিজটিতে হার্ট দিন (${num(data.hearts)})`)}
        onClick={() => void toggle()}
        className={on ? "text-rose" : ""}
      >
        <Heart size={16} fill={on ? "currentColor" : "none"} aria-hidden /> <span className="tabular-nums">{num(data.hearts)}</span>
      </Button>
      {data.average != null && (
        <span
          className="inline-flex items-center gap-1 text-sm"
          title={t(`Average of its books, ${data.raters} readers`, `বইগুলোর গড়, ${num(data.raters)} জন পাঠক`)}
        >
          <Star size={16} className="fill-current text-gold" aria-hidden />
          <b className="tabular-nums">{num(data.average)}</b>
          <span className="text-ink-soft">
            · {t(`${num(data.raters)} readers`, `${num(data.raters)} জন পাঠক`)}
          </span>
        </span>
      )}
    </div>
  );
}

/** Written reviews of the whole series. No stars here: those stay on the books. */
export function SeriesReviews({ id, social: { data, load } }: { id: string; social: Social }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [writing, setWriting] = useState(false);
  if (!data) return null;
  const mine = data.reviews.find((r) => r.mine);
  const remove = async (r: SeriesReview) => {
    const res = await meApi("DELETE", `/api/me/series-reviews/${r.id}`);
    toast(res.ok ? t("Deleted", "মুছে ফেলা হয়েছে") : (res.error ?? t("Not saved", "সংরক্ষিত হয়নি")), res.ok ? undefined : "error");
    void load();
  };
  return (
    <section id="reviews" aria-labelledby="s-reviews" className="mt-10 scroll-mt-20">
      <div className="flex items-center justify-between gap-3">
        <h2 id="s-reviews" className="font-display text-lg font-semibold tracking-tight">
          {t("Series reviews", "সিরিজের রিভিউ")}{" "}
          {data.reviews.length > 0 && <span className="text-sm font-normal text-ink-soft">{num(data.reviews.length)}</span>}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => guestMay("social") && setWriting(true)}>
          <PenLine size={16} aria-hidden /> {mine ? t("Edit yours", "আপনারটি বদলান") : t("Write", "লিখুন")}
        </Button>
      </div>
      {data.reviews.length > 0 && (
        <ul className="divide-y divide-line">
          {data.reviews.map((r) => (
            <ReviewItem key={r.id} r={r} onDelete={() => void remove(r)} />
          ))}
        </ul>
      )}
      <Sheet open={writing} onClose={() => setWriting(false)} title={t("Review the series", "সিরিজের রিভিউ")}>
        {writing && (
          <ReviewForm
            seriesId={id}
            initial={mine}
            onDone={() => {
              setWriting(false);
              void load();
            }}
          />
        )}
      </Sheet>
    </section>
  );
}

function ReviewForm({ seriesId, initial, onDone }: { seriesId: string; initial?: SeriesReview; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [text, setText] = useState(initial?.text ?? "");
  const [spoiler, setSpoiler] = useState(initial?.spoiler ?? false);
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => initial?.id ?? newId());
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !text.trim()) return;
        setBusy(true);
        const err = await post("/api/me/series-reviews", { id, seriesId, review: text, spoiler });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(t("Saved", "সেভ হয়েছে"), "success");
        onDone();
      }}
    >
      <Field label={t("Your review", "আপনার রিভিউ")}>
        {(a) => <textarea {...a} value={text} maxLength={REVIEW_MAX} rows={6} onChange={(e) => setText(e.target.value)} className={textareaField} />}
      </Field>
      <Counter value={text} max={REVIEW_MAX} />
      <Switch label={t("Has spoilers", "স্পয়লার আছে")} checked={spoiler} onChange={setSpoiler} />
      <Button type="submit" size="lg" className="w-full" disabled={!text.trim()} loading={busy}>
        {t("Save", "সেভ")}
      </Button>
    </form>
  );
}

function ReviewItem({ r, onDelete }: { r: SeriesReview; onDelete: () => void }) {
  const t = useT();
  const num = useNum();
  const ago = useAgo();
  const toast = useToast();
  const talk = useTalk();
  const [open, setOpen] = useState(false);
  const on = talk.hearts.has(r.id);
  const hearts = talk.heartCount[r.id] ?? r.hearts;
  const heart = () => {
    if (!guestMay("social")) return;
    void toggleHeart(r.id, hearts).then((x) => !x.ok && x.error && toast(x.error, "error"));
  };
  const name = r.mine ? t("You", "আপনি") : r.name;
  return (
    <li className="py-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} size="sm" />
        <p className="min-w-0 flex-1 truncate text-sm">
          <Link href={r.mine ? "/profile" : `/u/${r.handle}`} className="font-semibold hover:underline">
            {name}
          </Link>{" "}
          <span className="text-xs text-ink-soft">· {ago(shortAgo(r.created))}</span>
        </p>
        {r.spoiler && <Badge tone="gold">{t("Spoiler", "স্পয়লার")}</Badge>}
        {r.mine && (
          <IconButton label={t("Delete", "মুছুন")} onClick={onDelete} className="size-10 text-ink-soft">
            <Trash2 size={16} aria-hidden />
          </IconButton>
        )}
      </div>
      <div className="mt-2 whitespace-pre-line break-words pl-12">
        <SpoilerText text={r.text} spoiler={r.spoiler} />
      </div>
      <div className="mt-1 flex items-center gap-1 pl-10 text-xs text-ink-soft">
        <button
          type="button"
          disabled={r.mine}
          aria-pressed={on}
          aria-label={t(`Heart (${hearts})`, `হার্ট (${num(hearts)})`)}
          onClick={heart}
          className={`inline-flex h-9 items-center gap-1 rounded-full px-2 tabular-nums ${on ? "text-rose" : r.mine ? "" : "hover:bg-surface-2 hover:text-rose"}`}
        >
          <Heart size={16} fill={on ? "currentColor" : "none"} aria-hidden /> {num(hearts)}
        </button>
        {(!r.commentsOff || r.comments > 0) && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t(`Comments (${r.comments})`, `মন্তব্য (${num(r.comments)})`)}
            onClick={() => setOpen(!open)}
            className="inline-flex h-9 items-center gap-1 rounded-full px-2 tabular-nums hover:bg-surface-2 hover:text-ink"
          >
            <MessageCircle size={16} aria-hidden /> {num(r.comments)}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 pl-12">
          <Thread id={r.id} mine={r.mine} />
        </div>
      )}
    </li>
  );
}

function Thread({ id, mine }: { id: string; mine?: boolean }) {
  const t = useT();
  const th = useReviewThread(id, true);
  return (
    <Comments
      initial={th.comments}
      onAdd={th.add}
      canRemove={(c) => !!mine || c.handle === "me"}
      onRemove={th.remove}
      sticky={false}
      closed={th.off ? t("Comments are off", "মন্তব্য বন্ধ") : undefined}
    />
  );
}
