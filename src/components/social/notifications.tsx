"use client";

// My notifications (D-039): hearts, comments and replies on my reviews, follows, saves of my shelves.
// Loaded when the Incoming tab opens; opening it marks them read.

import { BookOpen, Bookmark, Feather, Heart, MessageCircle, Reply, ShieldCheck, UserCheck, UserPlus, UsersRound, Megaphone, ShieldOff } from "lucide-react";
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
  shelf_heart: Heart,
  shelf_comment: MessageCircle,
  shelf_reply: Reply,
  author_post: Feather,
  post_comment: MessageCircle,
  post_reply: Reply,
  thread_heart: Heart,
  thread_comment: MessageCircle,
  thread_reply: Reply,
  group_request: UserPlus,
  group_approved: UserCheck,
  group_role: ShieldCheck,
  group_read: BookOpen,
  story_part: Feather,
  publisher_post: Megaphone,
  team_invite: UserPlus,
  team_role: ShieldCheck,
  page_removed: ShieldOff,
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
        return t("saved your shelves", "আপনার শেলফ সেভ করেছেন");
      case "shelf_heart":
        return t("hearted your shelves", "আপনার শেলফে হার্ট দিয়েছেন");
      case "shelf_comment":
        return t("commented on your shelves", "আপনার শেলফে মন্তব্য করেছেন");
      case "shelf_reply":
        return t("replied to your comment", "আপনার মন্তব্যের উত্তর দিয়েছেন");
      case "story_part":
        return t("posted a new part", "নতুন পর্ব দিয়েছেন");
      case "publisher_post":
        return t("posted an update", "নতুন খবর দিয়েছে");
      case "team_invite":
        return t(`invited you to the team of ${n.page?.name ?? ""}`, `আপনাকে ${n.page?.name ?? ""}-এর দলে আমন্ত্রণ জানিয়েছেন`);
      case "team_role":
        return t(`changed your role at ${n.page?.name ?? ""}`, `${n.page?.name ?? ""}-এ আপনার ভূমিকা বদলেছেন`);
      case "page_removed":
        return n.page?.type === "person"
          ? t("is no longer your page. Your pieces are on your profile.", "আর আপনার পাতা নয়। আপনার রচনাগুলো প্রোফাইলে আছে।")
          : t("is no longer your page", "আর আপনার পাতা নয়");
      case "author_post":
        return t("posted something new", "নতুন পোস্ট দিয়েছেন");
      case "post_comment":
        return t("commented on your post", "আপনার পোস্টে মন্তব্য করেছেন");
      case "post_reply":
        return t("replied to your comment", "আপনার মন্তব্যের উত্তর দিয়েছেন");
      case "thread_heart":
        return t("hearted your thread", "আপনার আলোচনায় হার্ট দিয়েছেন");
      case "thread_comment":
        return t("replied in a thread", "একটি আলোচনায় উত্তর দিয়েছেন");
      case "thread_reply":
        return t("replied to you", "আপনাকে উত্তর দিয়েছেন");
      case "group_request":
        return t("asked to join your group", "আপনার গ্রুপে যোগ দিতে চেয়েছেন");
      case "group_approved":
        return t("let you into the group", "আপনাকে গ্রুপে নিয়েছেন");
      case "group_role":
        return t("gave you a new role in a group", "গ্রুপে আপনাকে নতুন দায়িত্ব দিয়েছেন");
      case "group_read":
        return t("started a book in your group", "আপনার গ্রুপে একটি বই পড়া শুরু করেছেন");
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
        : n.kind === "shelf_heart" || n.kind === "shelf_comment" || n.kind === "shelf_reply"
        ? `/shelf/${n.objectId}${n.kind === "shelf_heart" ? "" : "#comments"}`
        : n.kind === "author_post" || n.kind === "story_part" || n.kind === "publisher_post" || n.kind === "post_comment" || n.kind === "post_reply"
        ? `/post/${n.objectId}${n.kind.startsWith("post_") ? "#comments" : ""}`
        : n.kind.startsWith("thread_")
        ? `/thread/${n.objectId}${n.kind === "thread_heart" ? "" : "#comments"}`
        : n.kind.startsWith("group_")
        ? `/community/${n.objectId}${n.kind === "group_request" ? "?tab=manage" : ""}`
        : n.page
        ? n.kind === "page_removed" && n.page.type === "person"
          ? "/studio"
          : `/publisher/${n.page.slug ?? n.objectId}`
        : n.kind === "highlight_heart"
          ? `/highlights/${n.objectId}`
        : `/u/${n.handle}`;

  return (
    <ul className="divide-y divide-line">
      {list.map((n) => {
        const Icon = ICON[n.kind];
        // A publisher's post, and staff taking a page away, come from the page, not from a person.
        const name = n.name ?? n.handle ?? n.page?.name ?? "";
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
