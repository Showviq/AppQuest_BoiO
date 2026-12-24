"use client";

import { guestMay } from "@/components/guest-gate";
import { MessageCircle, Pin, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useMyAvatar } from "@/components/me-store";
import { useAgo } from "@/components/social/community-format";
import { Avatar, Badge, EmptyState } from "@/components/ui";
import type { Comment } from "@/lib/mock/social";
import { COMMENT_MAX } from "@/lib/limits";

/**
 * Two-level threaded comments with a sticky reply box. Uncontrolled (keeps `initial` plus what is
 * sent, in memory) unless `onAdd` is given: then `initial` is the list and `onAdd` stores new ones.
 * `closed` replaces the reply box (comments turned off).
 */
export function Comments({
  initial,
  sticky = true,
  onAdd,
  closed,
  canRemove,
  onRemove,
  onPin,
  onReport,
}: {
  initial: Comment[];
  sticky?: boolean;
  onAdd?: (c: Comment, parentId?: string) => void;
  closed?: React.ReactNode;
  /** Deleting, where the list is stored by the caller. */
  canRemove?: (c: Comment) => boolean;
  onRemove?: (c: Comment) => void;
  /** Pin or unpin a top-level comment (the author of the post it is on). */
  onPin?: (c: Comment) => void;
  /** Report someone else's comment. */
  onReport?: (c: Comment) => void;
}) {
  const t = useT();
  const [local, setLocal] = useState(initial);
  const list = onAdd ? initial : local;
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);

  const send = () => {
    const c: Comment = { id: `n${Date.now()}`, user: "You", handle: "me", text: text.trim(), ago: "now" };
    if (onAdd) onAdd(c, replyTo?.id);
    else
      setLocal((l) =>
        replyTo
          ? l.map((x) => (x.id === replyTo.id ? { ...x, replies: [...(x.replies ?? []), c] } : x))
          : [...l, c]
      );
    setText("");
    setReplyTo(null);
  };

  return (
    <>
      <ul className="flex flex-col gap-4">
        {list.map((c) => (
          <li key={c.id}>
            <CommentRow c={c} onReply={closed ? undefined : () => setReplyTo(c)} onRemove={onRemove && canRemove?.(c) ? () => onRemove(c) : undefined} onPin={onPin && (() => onPin(c))} onReport={onReport && c.handle !== "me" ? () => onReport(c) : undefined} />
            {c.replies && c.replies.length > 0 && (
              <ul className="ml-11 mt-3 flex flex-col gap-3 border-l-2 border-line pl-3">
                {c.replies.map((r) => (
                  <li key={r.id}>
                    <CommentRow c={r} onReply={closed ? undefined : () => setReplyTo(c)} onRemove={onRemove && canRemove?.(r) ? () => onRemove(r) : undefined} onReport={onReport && r.handle !== "me" ? () => onReport(r) : undefined} small />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {list.length === 0 && (
          <li>
            <EmptyState compact icon={MessageCircle} title={t("No comments yet", "এখনো কোনো মন্তব্য নেই")} />
          </li>
        )}
      </ul>

      {closed ? (
        <p className="mt-6 rounded-2xl bg-surface-2 px-4 py-3 text-center text-sm text-ink-soft">{closed}</p>
      ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && guestMay("social")) send();
        }}
        className={`mt-6 rounded-2xl border border-line bg-surface p-2 shadow-sm ${
          sticky ? "sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4" : ""
        }`}
      >
        {replyTo && (
          <p className="flex items-center justify-between gap-2 pb-1 pl-2 text-xs text-ink-soft">
            <span className="min-w-0 truncate">
              {t("Replying to", "উত্তর দিচ্ছেন")} {replyTo.handle === "me" ? t("You", "আপনি") : replyTo.user}
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label={t("Cancel reply", "উত্তর বাতিল")}
              title={t("Cancel reply", "উত্তর বাতিল")}
              className="grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X size={14} aria-hidden />
            </button>
          </p>
        )}
        <div className="flex gap-2">
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={COMMENT_MAX}
            placeholder={replyTo ? t("Reply", "উত্তর") : t("Comment", "মন্তব্য")}
            aria-label={replyTo ? `${t("Reply to", "উত্তর দিন")} ${replyTo.user}` : t("Comment", "মন্তব্য")}
            enterKeyHint="send"
            className="h-11 min-w-0 flex-1 rounded-xl border border-transparent bg-bg px-3 text-ink outline-none placeholder:text-ink-soft/70 hover:border-line-strong/50"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label={t("Send", "পাঠান")}
            title={t("Send", "পাঠান")}
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest text-on-forest shadow-sm transition hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
          >
            <SendHorizontal size={18} aria-hidden />
          </button>
        </div>
      </form>
      )}
    </>
  );
}

function CommentRow({ c, onReply, onRemove, onPin, onReport, small = false }: { c: Comment; onReply?: () => void; onRemove?: () => void; onPin?: () => void; onReport?: () => void; small?: boolean }) {
  const t = useT();
  const ago = useAgo();
  const myAvatar = useMyAvatar();
  const name = c.handle === "me" ? t("You", "আপনি") : c.user;
  return (
    <div className="flex gap-3">
      {c.handle === "me" ? <Avatar name={name} src={myAvatar} size="sm" /> : (
        <Link href={`/u/${c.handle}`} aria-label={c.user} className="h-fit shrink-0 rounded-full">
          <Avatar name={c.user} size="sm" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        {c.pinned && (
          <p className="flex items-center gap-1 text-xs font-medium text-forest">
            <Pin size={12} aria-hidden /> {t("Pinned", "পিন করা")}
          </p>
        )}
        <p className={small ? "text-sm" : "text-body"}>
          <b>{name}</b> {c.author && <Badge tone="forest" className="h-5 px-2 text-2xs">{t("Author", "লেখক")}</Badge>} <span className="text-xs text-ink-soft">{ago(c.ago)}</span>
        </p>
        <p className={`break-words ${small ? "text-sm" : "text-body"}`}>{c.text}</p>
        {(onReply || onRemove || onPin || onReport) && (
          <div className="-ml-2 flex gap-1 text-xs text-ink-soft">
            {onReply && <button
              onClick={onReply}
              className="flex h-8 items-center rounded-full px-2 font-medium transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {t("Reply", "উত্তর")}
            </button>}
            {onPin && (
              <button onClick={onPin} className="flex h-8 items-center rounded-full px-2 font-medium transition-colors hover:bg-surface-2 hover:text-ink">
                {c.pinned ? t("Unpin", "পিন সরান") : t("Pin", "পিন")}
              </button>
            )}
            {onReport && (
              <button onClick={onReport} className="flex h-8 items-center rounded-full px-2 font-medium transition-colors hover:bg-surface-2 hover:text-ink">
                {t("Report", "রিপোর্ট")}
              </button>
            )}
            {onRemove && (
              <button onClick={onRemove} className="flex h-8 items-center rounded-full px-2 font-medium transition-colors hover:bg-surface-2 hover:text-danger">
                {t("Delete", "মুছুন")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
