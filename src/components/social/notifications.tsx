"use client";

// My notifications (D-039): hearts, comments and replies on my reviews, follows, saves of my shelves.
// Loaded when the Incoming tab opens; opening it marks them read.

import { Bookmark, Heart, MessageCircle, Reply, UserCheck, UserPlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { useAgo } from "@/components/log/review-card";
import { meApi } from "@/components/me-data";
import { clearUnread } from "@/components/social/talk-store";
import { Avatar, EmptyState, SkeletonList } from "@/components/ui";
import { shortAgo } from "@/lib/dates";
import { getBook } from "@/lib/mock-data";
import type { Notification, NotificationKind } from "@/lib/reader-data";

const ICON: Record<NotificationKind, typeof Heart> = {
  heart: Heart,
  comment: MessageCircle,
  reply: Reply,
  new_follower: UserPlus,
  follow_request: UserPlus,
  follow_accepted: UserCheck,
  shelf_saved: Bookmark,
  highlight_heart: Heart,
};

export function NotificationList() {
  const t = useT();
  const ago = useAgo();
  const [list, setList] = useState<Notification[] | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/me/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Notification[]>) : []))
      .catch(() => [] as Notification[])
      .then((l) => {
        if (!live) return;
        setList(l);
        if (l.some((n) => !n.read)) {
          clearUnread();
          void meApi("POST", "/api/me/notifications");
        }
      });
    return () => {
      live = false;
    };
  }, []);

  if (!list) return <SkeletonList rows={3} />;
  if (!list.length) return <EmptyState compact icon={UsersRound} title={t("Nothing yet", "এখনো কিছু নেই")} />;

  const what = (n: Notification) => {
    const book = n.series?.title ?? (n.bookId ? getBook(n.bookId)?.title : undefined);
    switch (n.kind) {
      case "heart":
        return t("hearted your review", "আপনার রিভিউতে হার্ট দিয়েছেন") + (book ? ` · ${book}` : "");
      case "comment":
        return t("commented on your review", "আপনার রিভিউতে মন্তব্য করেছেন") + (book ? ` · ${book}` : "");
      case "reply":
        return t("replied to your comment", "আপনার মন্তব্যের উত্তর দিয়েছেন") + (book ? ` · ${book}` : "");
      case "new_follower":
        return t("started following you", "আপনাকে ফলো করা শুরু করেছেন");
      case "follow_request":
        return t("asked to follow you", "আপনাকে ফলো করতে চেয়েছেন");
      case "follow_accepted":
        return t("accepted your follow request", "আপনার ফলো অনুরোধ গ্রহণ করেছেন");
      case "shelf_saved":
        return t("saved your shelf", "আপনার শেলফ সেভ করেছেন");
      case "highlight_heart":
        return t("hearted your highlight", "আপনার হাইলাইটে হার্ট দিয়েছেন");
    }
  };
  const href = (n: Notification) =>
    n.series
      ? `/series/${n.series.id}#reviews`
      : n.kind === "heart" || n.kind === "comment" || n.kind === "reply"
      ? `/review/${n.objectId}${n.kind === "heart" ? "" : "#comments"}`
      : n.kind === "shelf_saved"
        ? `/shelves/${n.objectId}`
        : n.kind === "highlight_heart"
          ? `/highlights/${n.objectId}`
        : `/u/${n.handle}`;

  return (
    <ul className="divide-y divide-line">
      {list.map((n) => {
        const Icon = ICON[n.kind];
        const name = n.name ?? n.handle ?? "";
        return (
          <li key={n.id}>
            <Link href={href(n)} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
              <span className="relative shrink-0">
                <Avatar name={name} size="sm" />
                <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-surface text-forest shadow-xs">
                  <Icon size={12} aria-hidden />
                </span>
              </span>
              <span className="min-w-0 flex-1 text-body">
                <b>{name}</b> <span className="text-ink-soft">{what(n)}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-ink-soft">{shortAgo(n.created) === "now" ? t("now", "এখন") : ago(shortAgo(n.created))}</span>
              {!n.read && <span className="size-2 shrink-0 rounded-full bg-lime" aria-label={t("New", "নতুন")} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
