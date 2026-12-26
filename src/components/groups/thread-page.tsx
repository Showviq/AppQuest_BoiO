"use client";

// One thread or channel post with its replies (D-083). A weekly thread of a book read together stays shut
// until I finish that part; "Show anyway" is always there.

import { Bell, BellRing, ChartColumn, Eye, Flag, MessagesSquare, MoreHorizontal, Pencil, Pin, PinOff, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { PollView } from "@/components/polls/poll-view";
import { Sheet } from "@/components/sheet";
import { ReportSheet, TalkComments, TalkHeart } from "@/components/shelf/shelf-talk";
import { useShareLink } from "@/components/share-link";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, IconButton, Skeleton, SkeletonList, buttonClass } from "@/components/ui";
import { type ThreadPage, isIn, runs } from "@/lib/groups";
import { ThreadSheet } from "./forms";
import { GroupIcon, JoinButton, ThreadBooks, ThreadExtras, groupHref, threadHref, useBooks, usePartName, useWhen } from "./parts";

export function ThreadView({ id }: { id: string }) {
  const t = useT();
  const me = useMe();
  const router = useRouter();
  const toast = useToast();
  const when = useWhen();
  const share = useShareLink();
  const partName = usePartName();
  const [th, setTh] = useState<ThreadPage | "missing" | null>(null);
  const [shown, setShown] = useState(false);
  const [sheet, setSheet] = useState<"menu" | "report" | "edit" | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/threads/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    setTh(r?.ok ? ((await r.json()) as ThreadPage) : "missing");
  }, [id]);
  useEffect(() => void load(), [load, me?.handle]);
  const known = useBooks(th && th !== "missing" ? th.books.map((b) => b.id) : []);

  if (th === "missing")
    return (
      <>
        <BackButton href="/community?tab=groups" />
        <EmptyState
          icon={MessagesSquare}
          title={t("Not found, or for members only", "পাওয়া যায়নি, অথবা শুধু সদস্যদের জন্য")}
          action={
            <Link href="/community?tab=groups" className={buttonClass("secondary", "sm")}>
              {t("All groups", "সব গ্রুপ")}
            </Link>
          }
        />
      </>
    );
  if (!th)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="pt-12">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="mb-8 mt-3 h-20 w-full" />
        <SkeletonList rows={2} />
      </div>
    );

  const { group } = th;
  const book = known(th.books[0]?.id);
  const name = th.by?.name ?? t("Former member", "সাবেক সদস্য");
  const mod = runs(th.me);
  const locked = !shown && !th.mine && (th.part ? !th.part.done : th.spoiler);
  const change = async (body: object, done?: string) => {
    setSheet(null);
    const r = await meApi("PATCH", `/api/me/threads/${id}`, body);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    if (done) toast(done, "success");
    void load();
  };
  const remove = async () => {
    if (!sure) return setSure(true);
    const r = await meApi("DELETE", `/api/me/threads/${id}`);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    router.replace(groupHref(group.id));
  };
  const finish = async () => {
    const r = await meApi("POST", `/api/me/groups/${group.id}/reading`, { action: "done", partId: th.part!.id });
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    void load();
  };
  const closed = th.readOnly ? (
    t("Closed", "বন্ধ")
  ) : th.me === "banned" ? (
    t("You can't post here", "আপনি এখানে পোস্ট করতে পারবেন না")
  ) : isIn(th.me) ? undefined : (
    <span className="flex justify-center">
      <JoinButton g={{ ...group, me: th.me }} onDone={load} />
    </span>
  );
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  return (
    <>
      <BackButton href={groupHref(group.id)} />
      <Link href={groupHref(group.id)} className="inline-flex min-h-11 max-w-full items-center gap-2 pr-2 text-sm font-semibold text-forest hover:underline">
        <GroupIcon g={group} size="size-7 text-sm" /> <span className="truncate">{group.name}</span>
      </Link>
      <h1 className="mt-1 break-words font-serif text-2xl leading-tight lg:text-3xl">{th.part ? partName(th.part) : th.title}</h1>
      {!th.part && (
        <p className="mt-2 flex items-center gap-2 text-sm">
          {th.by ? (
            <Link href={`/u/${th.by.handle}`} className="flex min-w-0 items-center gap-2 font-medium hover:text-forest">
              <Avatar name={name} size="sm" /> <span className="truncate">{name}</span>
            </Link>
          ) : (
            <span className="text-ink-soft">{name}</span>
          )}
          {th.by?.demo && <Badge className="h-5 px-2 text-2xs">{t("Demo", "ডেমো")}</Badge>}
          <span className="shrink-0 text-ink-soft">{when(th.created)}</span>
          {th.pinned && <Pin size={14} className="shrink-0 text-forest" aria-label={t("Pinned", "পিন করা")} />}
        </p>
      )}
      {th.books.length > 0 && (
        <div className="mt-3">
          <ThreadBooks books={th.books} known={known} />
        </div>
      )}
      {th.hidden && <p className="mt-3 text-sm text-danger">{t("Hidden after reports, until a moderator decides", "রিপোর্টের পর লুকানো, মডারেটরের সিদ্ধান্ত পর্যন্ত")}</p>}

      {locked ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
          <p className="font-medium">{th.part ? t("Spoilers up to this part", "এই পর্ব পর্যন্ত স্পয়লার আছে") : t("Has spoilers", "স্পয়লার আছে")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {th.part && isIn(th.me) && !th.readOnly && <Button size="sm" onClick={finish}>{t("I finished it", "আমি পড়ে ফেলেছি")}</Button>}
            <Button size="sm" variant="outline" onClick={() => setShown(true)}>
              <Eye size={15} aria-hidden /> {t("Show anyway", "তবু দেখান")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {th.body && <p className="mt-4 whitespace-pre-line break-words leading-relaxed">{th.body}</p>}
          {th.poll && <PollView poll={th.poll} label={th.title} locked={closed !== undefined} className="mt-4" />}
          <ThreadExtras th={th} book={book} full />
        </>
      )}

      <div className="mt-4 flex items-center gap-2">
        {!th.part && <TalkHeart key={me?.handle ?? ""} type="thread" id={id} hearts={th.hearts} hearted={th.hearted} own={th.mine} />}
        {!th.mine && (
          <Button variant="outline" aria-pressed={th.following} onClick={() => guestMay("social") && void change({ follow: !th.following }, th.following ? undefined : t("You'll hear about replies", "উত্তর এলে জানতে পারবেন"))}>
            {th.following ? <BellRing size={17} aria-hidden /> : <Bell size={17} aria-hidden />} {th.following ? t("Notifying", "জানানো হবে") : t("Notify me", "আমাকে জানান")}
          </Button>
        )}
        <IconButton label={t("Share", "শেয়ার")} onClick={() => void share(threadHref(id), th.title)} className="ml-auto text-ink-soft">
          <Share2 size={18} aria-hidden />
        </IconButton>
        {!th.part && (
          <IconButton label={t("More", "আরও")} onClick={() => setSheet("menu")} className="text-ink-soft">
            <MoreHorizontal size={20} aria-hidden />
          </IconButton>
        )}
      </div>

      {!locked && <TalkComments type="thread" id={id} owner={th.mine || mod} closed={closed} onReport={(c) => guestMay("social") && setComment(c)} />}

      <Sheet open={sheet === "menu"} onClose={() => (setSheet(null), setSure(false))} title={th.title}>
        {mod && !th.readOnly && (
          <button type="button" className={item} onClick={() => void change({ pin: !th.pinned })}>
            {th.pinned ? <PinOff size={18} aria-hidden /> : <Pin size={18} aria-hidden />} {th.pinned ? t("Unpin", "পিন সরান") : t("Pin", "পিন করুন")}
          </button>
        )}
        {th.mine && !th.readOnly && (
          <button type="button" className={item} onClick={() => setSheet("edit")}>
            <Pencil size={18} aria-hidden /> {t("Edit", "সম্পাদনা")}
          </button>
        )}
        {th.poll && !th.poll.closed && (th.mine || mod) && (
          <button type="button" className={item} onClick={() => void change({ endPoll: true }, t("Poll ended", "পোল শেষ"))}>
            <ChartColumn size={18} aria-hidden /> {t("End the poll", "পোল শেষ করুন")}
          </button>
        )}
        {!th.mine && (
          <button type="button" className={item} onClick={() => guestMay("social") && setSheet("report")}>
            <Flag size={18} aria-hidden /> {t("Report", "রিপোর্ট")}
          </button>
        )}
        {(th.mine || mod) && (
          <button type="button" className={`${item} text-danger`} onClick={remove}>
            <Trash2 size={18} aria-hidden /> {sure ? t("Tap again to delete", "মুছতে আবার চাপুন") : t("Delete", "মুছুন")}
          </button>
        )}
      </Sheet>
      <ThreadSheet
        group={group}
        edit={th}
        open={sheet === "edit"}
        onClose={() => setSheet(null)}
        onDone={() => {
          setSheet(null);
          void load();
        }}
      />
      <ReportSheet type="thread" id={id} open={sheet === "report"} onClose={() => setSheet(null)} />
      <ReportSheet key={comment} type="comment" id={comment ?? ""} open={comment !== null} onClose={() => setComment(null)} />
    </>
  );
}
