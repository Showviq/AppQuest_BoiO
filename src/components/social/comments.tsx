"use client";

import { Heart, MessageCircle, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar, EmptyState } from "@/components/ui";
import type { Comment } from "@/lib/mock/social";

/** Two-level threaded comments with a sticky reply box. */
export function Comments({ initial, sticky = true }: { initial: Comment[]; sticky?: boolean }) {
  const [list, setList] = useState(initial);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);

  const send = () => {
    const c: Comment = { id: `n${Date.now()}`, user: "You", handle: "me", text: text.trim(), likes: 0, ago: "now" };
    setList((l) =>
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
            <CommentRow c={c} onReply={() => setReplyTo(c)} />
            {c.replies && c.replies.length > 0 && (
              <ul className="ml-11 mt-3 flex flex-col gap-3 border-l-2 border-line pl-3">
                {c.replies.map((r) => (
                  <li key={r.id}>
                    <CommentRow c={r} onReply={() => setReplyTo(c)} small />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {list.length === 0 && (
          <li>
            <EmptyState compact icon={MessageCircle} title="No comments yet" />
          </li>
        )}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send();
        }}
        className={`mt-6 rounded-2xl border border-line bg-surface p-2 shadow-sm ${
          sticky ? "sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4" : ""
        }`}
      >
        {replyTo && (
          <p className="flex items-center justify-between gap-2 pb-1 pl-2 text-xs text-ink-soft">
            <span className="min-w-0 truncate">Replying to {replyTo.user}</span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              title="Cancel reply"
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
            placeholder={replyTo ? "Reply" : "Comment"}
            aria-label={replyTo ? `Reply to ${replyTo.user}` : "Comment"}
            enterKeyHint="send"
            className="h-11 min-w-0 flex-1 rounded-xl border border-transparent bg-bg px-3 text-ink outline-none placeholder:text-ink-soft/70 hover:border-line-strong/50"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Send"
            title="Send"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest text-on-forest shadow-sm transition hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
          >
            <SendHorizontal size={18} aria-hidden />
          </button>
        </div>
      </form>
    </>
  );
}

function CommentRow({ c, onReply, small = false }: { c: Comment; onReply: () => void; small?: boolean }) {
  const [liked, setLiked] = useState(false);
  return (
    <div className="flex gap-3">
      {c.handle === "me" ? <Avatar name="You" size="sm" /> : (
        <Link href={`/u/${c.handle}`} aria-label={c.user} className="h-fit shrink-0 rounded-full">
          <Avatar name={c.user} size="sm" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <p className={small ? "text-sm" : "text-body"}>
          <b>{c.user}</b> <span className="text-xs text-ink-soft">{c.ago}</span>
        </p>
        <p className={`break-words ${small ? "text-sm" : "text-body"}`}>{c.text}</p>
        <div className="-ml-2 flex gap-1 text-xs text-ink-soft">
          <button
            onClick={() => setLiked((l) => !l)}
            aria-pressed={liked}
            aria-label={`Like, ${c.likes + (liked ? 1 : 0)}`}
            className={`flex h-8 items-center gap-1 rounded-full px-2 transition-colors hover:bg-surface-2 ${liked ? "text-danger" : "hover:text-ink"}`}
          >
            <Heart size={13} fill={liked ? "currentColor" : "none"} aria-hidden />
            <span className="tabular-nums">{c.likes + (liked ? 1 : 0)}</span>
          </button>
          <button
            onClick={onReply}
            className="flex h-8 items-center rounded-full px-2 font-medium transition-colors hover:bg-surface-2 hover:text-ink"
          >
            Reply
          </button>
        </div>
      </div>
    </div>
  );
}
