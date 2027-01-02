"use client";

// Heart, comments and report on a shelf (D-079), from /api/talk and /api/me/talk.

import { Heart } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { meApi, newId } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { Comments } from "@/components/social/comments";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Field, cn, textareaField } from "@/components/ui";
import { shortAgo } from "@/lib/dates";
import { REPORT_NOTE_MAX } from "@/lib/limits";
import type { Comment } from "@/lib/mock/social";
import { REPORT_REASONS, type ReportReason, type ReviewComment, type TalkType } from "@/lib/reader-data";

type Target = { type: TalkType; id: string };

export function TalkHeart({ type, id, hearts, hearted, own }: Target & { hearts: number; hearted: boolean; own: boolean }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [s, setS] = useState({ on: hearted, n: hearts });
  const [bump, setBump] = useState(0);
  const toggle = async () => {
    if (!guestMay("social")) return;
    const was = s;
    const on = !was.on;
    setS({ on, n: Math.max(0, was.n + (on ? 1 : -1)) });
    if (on) setBump((b) => b + 1);
    const r = await meApi("POST", "/api/me/talk/hearts", { type, id, on });
    if (r.ok) setS({ on, n: Number(r.data?.hearts ?? 0) });
    else {
      setS(was);
      toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    }
  };
  if (own)
    return (
      <span className="inline-flex h-11 items-center gap-1.5 px-2 text-sm tabular-nums text-ink-soft" aria-label={t(`${s.n} hearts`, `${num(s.n)}টি হার্ট`)}>
        <Heart size={18} aria-hidden /> {num(s.n)}
      </span>
    );
  return (
    <button
      type="button"
      aria-pressed={s.on}
      aria-label={s.on ? t(`Remove heart (${s.n})`, `হার্ট সরান (${num(s.n)})`) : t(`Heart (${s.n})`, `হার্ট দিন (${num(s.n)})`)}
      onClick={toggle}
      className={cn("inline-flex h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium tabular-nums transition-colors hover:border-line-strong", s.on ? "text-rose" : "text-ink")}
    >
      <Heart key={bump} size={18} fill={s.on ? "currentColor" : "none"} className={bump ? "pop" : undefined} aria-hidden /> {num(s.n)}
    </button>
  );
}

const shape = (c: ReviewComment): Comment => ({
  id: c.id,
  user: c.name,
  handle: c.handle,
  text: c.text,
  ago: shortAgo(c.created),
  replies: c.replies?.map(shape),
});

/** The comments section. `owner`: this is mine (or I moderate it), so I may delete anyone's comment. `closed`: shown instead of the reply box. */
export function TalkComments({ type, id, owner, closed, onReport }: Target & { owner: boolean; closed?: React.ReactNode; onReport?: (id: string) => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const me = useMe();
  const [list, setList] = useState<ReviewComment[] | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/talk/${type}/${id}`, { cache: "no-store" }).catch(() => null);
    setList(r?.ok ? ((await r.json()) as { comments: ReviewComment[] }).comments : []);
  }, [type, id]);
  useEffect(() => void load(), [load, me?.handle]);
  // A link to #comments (from a notification) arrives before the list does.
  const loaded = list !== null;
  useEffect(() => {
    if (loaded && location.hash === "#comments") document.getElementById("comments")?.scrollIntoView({ block: "start" });
  }, [loaded]);

  const total = (list ?? []).reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);
  const done = (r: { ok: boolean; error?: string }) => {
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    void load();
  };
  return (
    <section id="comments" className="mt-10 scroll-mt-4" aria-labelledby="h-comments">
      <h2 id="h-comments" className="mb-3 font-display text-xl font-extrabold tracking-tight">
        {t("Comments", "মন্তব্য")} {total > 0 && <span className="tabular-nums text-ink-soft">{num(total)}</span>}
      </h2>
      {list && (
        <Comments
          sticky={false}
          initial={list.map(shape)}
          closed={closed}
          onReport={onReport && ((c) => onReport(c.id))}
          canRemove={(c) => owner || c.handle === "me"}
          onRemove={(c) => void meApi("DELETE", `/api/me/talk/comments/${c.id}`).then(done)}
          onAdd={(c, parentId) => {
            const mine: ReviewComment = { id: newId(), handle: "me", name: "", text: c.text, created: Date.now(), mine: true };
            setList((l) => (parentId ? (l ?? []).map((x) => (x.id === parentId ? { ...x, replies: [...(x.replies ?? []), mine] } : x)) : [...(l ?? []), mine]));
            void meApi("POST", "/api/me/talk/comments", { type, targetId: id, parentId, id: mine.id, text: c.text }).then(done);
          }}
        />
      )}
    </section>
  );
}

export function ReportSheet({ type, id, open, onClose }: Target & { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const name: Record<ReportReason, string> = {
    spam: t("Spam or advertising", "স্প্যাম বা বিজ্ঞাপন"),
    harassment: t("Hateful or abusive", "ঘৃণা বা গালাগাল"),
    religion: t("Offensive to religion", "ধর্ম অবমাননা"),
    sexual: t("Sexual content", "যৌন বিষয়"),
    piracy: t("Pirated book", "পাইরেটেড বই"),
    spoiler: t("Spoiler", "স্পয়লার"),
    other: t("Something else", "অন্য কিছু"),
  };
  const send = async () => {
    setBusy(true);
    const r = await meApi("POST", "/api/me/reports", { type, id, reason, note });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not sent", "পাঠানো হয়নি"), "error");
    toast(t("Reported. Thank you.", "রিপোর্ট করা হয়েছে। ধন্যবাদ।"), "success");
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Report", "রিপোর্ট")}>
      <div role="radiogroup" aria-label={t("Reason", "কারণ")} className="flex flex-col">
        {REPORT_REASONS.map((r) => (
          <label key={r} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-[var(--forest)]" />
            {name[r]}
          </label>
        ))}
      </div>
      <Field className="mt-3" label={t("Details (optional)", "বিস্তারিত (ঐচ্ছিক)")}>
        {(a) => <textarea {...a} rows={2} maxLength={REPORT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} className={textareaField} />}
      </Field>
      <Button className="mt-4 w-full" disabled={!reason} loading={busy} onClick={send}>
        {t("Send", "পাঠান")}
      </Button>
    </Sheet>
  );
}
