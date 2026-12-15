"use client";

// Group: ongoing discussion around a topic, genre, author or place.
// No fixed book or schedule; members start threads. Admin (creator) appoints
// moderators; private groups need admin approval to join.

import { Ban, Check, Eye, Flag, Inbox, Lock, MessageSquare, Pin, Plus, ShieldCheck, TriangleAlert, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Comments } from "@/components/social/comments";
import { useAgo, useCount } from "@/components/social/community-format";
import { useCommunity } from "@/components/social/community-store";
import { EditableGroupIcon, JoinButton, RoleBadge, useKind } from "@/components/social/community-ui";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, Field, IconButton, Switch, Tabs, field, textareaField, Counter } from "@/components/ui";
import { useGenreName } from "@/components/catalog/genre-ui";
import { type Topic, joinRequests, myGroupIds, nameOf, reports, roomMembers, topics } from "@/lib/mock/social";
import { THREAD_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/limits";

type Tab = "threads" | "members" | "mod";
const row = "-mx-2 flex items-center gap-3 rounded-xl px-2 transition-colors hover:bg-surface-2";

export default function Group() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const num = useNum();
  const count = useCount();
  const ago = useAgo();
  const genreName = useGenreName();
  const kindLabel = useKind();
  const toast = useToast();
  const c = useCommunity();
  const [tab, setTab] = useState<Tab>("threads");
  const [open, setOpen] = useState<Topic | null>(null);
  const [reveal, setReveal] = useState(false);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [requests, setRequests] = useState(joinRequests);
  const [flags, setFlags] = useState(reports);

  const room = c.getRoom(id);
  if (!room) {
    if (c.ready) notFound();
    return null;
  }

  const me = c.groupState(room);
  const inGroup = me === "member" || me === "mod" || me === "admin";
  const canMod = me === "admin" || me === "mod";
  const locked = room.private && !inGroup;
  const mods = c.modsOf(room);
  const members = room.members + ((me === "member" || me === "mod") && !myGroupIds.includes(room.id) ? 1 : 0);
  const threads = [...c.threads.filter((x) => x.room === room.id), ...topics.filter((x) => x.room === room.id)];
  const people = room.admin === "me" ? [] : roomMembers(room);
  const roleOf = (h: string) => (h === room.admin ? "admin" : mods.includes(h) ? "mod" : null);
  const reason = (r: string) => ({ Piracy: t("Piracy", "পাইরেসি"), Harassment: t("Harassment", "হয়রানি") })[r] ?? r;

  const join = () => {
    const before = me;
    const next = c.toggleGroup(room);
    toast(
      next === "member"
        ? `${t("Joined", "যোগ দিয়েছেন")} ${room.name}`
        : next === "requested"
          ? t("Request sent to the admin", "অ্যাডমিনের কাছে অনুরোধ গেছে")
          : before === "requested"
            ? t("Request cancelled", "অনুরোধ বাতিল")
            : `${t("Left", "ছেড়েছেন")} ${room.name}`,
      next === "none" ? "info" : "success"
    );
  };
  const decide = (handle: string, ok: boolean) => {
    setRequests((r) => r.filter((x) => x.handle !== handle));
    toast(ok ? t("Approved", "অনুমোদিত") : t("Declined", "প্রত্যাখ্যাত"), ok ? "success" : "info");
  };
  const moderate = (rid: string, msg: string) => {
    setFlags((f) => f.filter((x) => x.id !== rid));
    toast(msg);
  };
  const pending = (room.private ? requests.length : 0) + flags.length;

  return (
    <>
      <BackButton href="/community?tab=groups" />
      <div className="flex items-center gap-4 pt-2">
        <EditableGroupIcon room={room} size="size-16 text-3xl" canEdit={me === "admin"} />
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 break-words font-serif text-3xl leading-tight tracking-tight">
            {room.name}
            {room.private && (
              <>
                <Lock size={18} className="shrink-0 text-ink-soft" aria-hidden />
                <span className="sr-only">{t("Private", "প্রাইভেট")}</span>
              </>
            )}
          </h1>
          <p className="text-sm text-ink-soft">
            {kindLabel(room.kind)} · {genreName(room.genre)} · {count(members)} {t("members", "সদস্য")}
          </p>
        </div>
      </div>
      {room.blurb && <p className="mt-3 break-words text-body text-ink-soft">{room.blurb}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {me === "admin" ? <RoleBadge role="admin" /> : <JoinButton state={me} request={room.private} onClick={join} />}
        {me === "mod" && <RoleBadge role="mod" />}
        <span className="text-xs text-ink-soft">
          {room.private ? t("Private · admin approves", "প্রাইভেট · অ্যাডমিন অনুমোদন দেন") : t("Public · anyone can join", "পাবলিক · যে কেউ যোগ দিতে পারেন")}
        </span>
      </div>

      {room.pinned && !locked && (
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-forest-soft px-3 py-2.5 text-sm text-forest">
          <Pin size={15} className="mt-0.5 shrink-0" aria-hidden />
          <span className="sr-only">{t("Pinned", "পিন করা")}: </span>
          <span className="min-w-0 break-words">{room.pinned}</span>
        </p>
      )}

      {locked ? (
        <div className="mt-8">
          <EmptyState
            icon={Lock}
            title={t("Private group", "প্রাইভেট গ্রুপ")}
            body={t("Members only. The admin approves requests.", "শুধু সদস্যদের জন্য। অ্যাডমিন অনুরোধ অনুমোদন করেন।")}
          />
        </div>
      ) : (
        <>
          <div className="mt-6">
            <Tabs
              label={t("Group", "গ্রুপ")}
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "threads", label: t("Threads", "আলোচনা") },
                { id: "members", label: t("Members", "সদস্য") },
                ...(canMod
                  ? [
                      {
                        id: "mod" as const,
                        label: (
                          <span className="flex items-center gap-1">
                            <ShieldCheck size={14} aria-hidden /> {t("Moderate", "মডারেশন")}
                            {pending > 0 && (
                              <span className="grid size-5 place-items-center rounded-full bg-danger text-2xs font-semibold text-surface">
                                {num(pending)}
                                <span className="sr-only"> {t("pending", "বাকি")}</span>
                              </span>
                            )}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </div>

          {tab === "threads" && (
            <>
              {inGroup && (
                <Button variant="outline" className="mb-2 w-full" onClick={() => setComposing(true)}>
                  <Plus size={18} aria-hidden /> {t("New thread", "নতুন আলোচনা")}
                </Button>
              )}
              {threads.length === 0 ? (
                <EmptyState compact icon={MessageSquare} title={t("No threads yet", "এখনো কোনো আলোচনা নেই")} />
              ) : (
                <ul className="divide-y divide-line">
                  {threads.map((d) => (
                    <li key={d.id}>
                      <button
                        onClick={() => {
                          setOpen(d);
                          setReveal(!d.spoiler);
                        }}
                        className={`${row} min-h-16 w-[calc(100%+1rem)] py-3 text-left`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                            <span className="min-w-0 break-words">{d.title}</span>
                            {d.spoiler && <Badge tone="danger">{t("Spoiler", "স্পয়লার")}</Badge>}
                          </p>
                          <p className="text-sm text-ink-soft">
                            {d.handle === "me" ? t("You", "আপনি") : d.user} · {ago("at" in d ? (d.at as number) : d.ago)}
                          </p>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-sm text-ink-soft">
                          <MessageSquare size={15} aria-hidden /> {num(d.replies)}
                          <span className="sr-only">{t("replies", "উত্তর")}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === "members" && (
            <ul className="divide-y divide-line">
              {inGroup && (
                <li className={`${row} min-h-14 py-2`}>
                  <Avatar name={t("You", "আপনি")} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t("You", "আপনি")}</span>
                  {(me === "admin" || me === "mod") && <RoleBadge role={me} />}
                </li>
              )}
              {people.map((h) => {
                const role = roleOf(h);
                return (
                  <li key={h} className="flex min-h-14 items-center gap-2 py-2">
                    <Link href={`/u/${h}`} className={`${row} min-w-0 flex-1 py-1`}>
                      <Avatar name={nameOf(h)} size="sm" />
                      <span className="min-w-0 flex-1 truncate font-medium">{nameOf(h)}</span>
                      {role && <RoleBadge role={role} />}
                    </Link>
                    {me === "admin" && role !== "admin" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 px-3"
                        onClick={() => {
                          c.setMod(room.id, h, role !== "mod");
                          toast(role === "mod" ? t("Moderator removed", "মডারেটর সরানো হয়েছে") : t("Made moderator", "মডারেটর করা হয়েছে"), "success");
                        }}
                      >
                        {role === "mod" ? t("Remove mod", "মডারেটর সরান") : t("Make mod", "মডারেটর করুন")}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {tab === "mod" && canMod && (
            <div className="flex flex-col gap-8">
              {room.private && (
                <section>
                  <h2 className="mb-2 flex items-center gap-2 font-semibold">
                    {t("Join requests", "যোগদানের অনুরোধ")} {requests.length > 0 && <Badge>{num(requests.length)}</Badge>}
                  </h2>
                  {requests.length === 0 ? (
                    <EmptyState compact icon={Inbox} title={t("No requests", "কোনো অনুরোধ নেই")} />
                  ) : (
                    <ul className="divide-y divide-line">
                      {requests.map((r) => (
                        <li key={r.handle} className="flex items-center gap-3 py-2">
                          <Avatar name={r.name} size="sm" />
                          <span className="min-w-0 flex-1 truncate">{r.name}</span>
                          <IconButton
                            label={`${t("Decline", "প্রত্যাখ্যান")} ${r.name}`}
                            onClick={() => decide(r.handle, false)}
                            className="border border-line text-ink-soft hover:border-line-strong hover:text-ink"
                          >
                            <X size={18} aria-hidden />
                          </IconButton>
                          <IconButton
                            label={`${t("Approve", "অনুমোদন")} ${r.name}`}
                            onClick={() => decide(r.handle, true)}
                            className="bg-forest text-on-forest shadow-sm hover:bg-forest hover:brightness-110"
                          >
                            <Check size={18} aria-hidden />
                          </IconButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
              <section>
                <h2 className="mb-2 flex items-center gap-2 font-semibold">
                  {t("Reported", "রিপোর্ট")} {flags.length > 0 && <Badge tone="danger">{num(flags.length)}</Badge>}
                </h2>
                {flags.length === 0 ? (
                  <EmptyState compact icon={ShieldCheck} title={t("All clear", "সব ঠিক আছে")} />
                ) : (
                  <ul className="flex flex-col gap-3">
                    {flags.map((f) => (
                      <li key={f.id} className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
                        <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                          <Badge tone="danger">
                            <Flag size={12} aria-hidden /> {reason(f.reason)}
                          </Badge>
                          @{f.user}
                        </p>
                        <p className="mt-2 break-words text-body">{f.text}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, t("Kept", "রাখা হয়েছে"))}>
                            <Check size={14} aria-hidden /> {t("Keep", "রাখুন")}
                          </Button>
                          <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, t("Removed", "সরানো হয়েছে"))}>
                            <X size={14} aria-hidden /> {t("Remove", "সরান")}
                          </Button>
                          <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, `${t("Muted", "মিউট")} @${f.user}`)}>
                            <VolumeX size={14} aria-hidden /> {t("Mute", "মিউট")}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="px-3 text-danger hover:border-danger hover:bg-danger-soft"
                            onClick={() => moderate(f.id, `${t("Banned", "ব্যান")} @${f.user}`)}
                          >
                            <Ban size={14} aria-hidden /> {t("Ban", "ব্যান")}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </>
      )}

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open &&
          (reveal ? (
            <>
              {open.body && (
                <p className="mb-6 break-words rounded-2xl bg-surface-2 p-4 text-body">
                  <b>{open.handle === "me" ? t("You", "আপনি") : open.user}</b>: {open.body}
                </p>
              )}
              <Comments initial={open.thread} sticky={false} />
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-danger">
                <TriangleAlert size={22} aria-hidden />
              </span>
              <p className="font-medium">{t("Contains spoilers", "স্পয়লার আছে")}</p>
              <Button variant="outline" onClick={() => setReveal(true)}>
                <Eye size={16} aria-hidden /> {t("Show", "দেখুন")}
              </Button>
            </div>
          ))}
      </Sheet>

      <Sheet open={composing} onClose={() => setComposing(false)} title={t("New thread", "নতুন আলোচনা")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            c.addThread(room.id, title.trim(), body.trim(), spoiler);
            setTitle("");
            setBody("");
            setSpoiler(false);
            setComposing(false);
            toast(t("Thread posted", "আলোচনা পোস্ট হয়েছে"), "success");
          }}
        >
          <Field label={t("Title", "শিরোনাম")} aside={<Counter value={title} max={THREAD_TITLE_MAX} />}>
            {(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}
          </Field>
          <Field label={t("Details", "বিস্তারিত")} hint={t("Optional", "ঐচ্ছিক")} aside={<Counter value={body} max={THREAD_BODY_MAX} />}>
            {(a) => <textarea {...a} value={body} onChange={(e) => setBody(e.target.value)} maxLength={THREAD_BODY_MAX} rows={3} className={textareaField} />}
          </Field>
          <Switch checked={spoiler} onChange={setSpoiler} label={t("Contains spoilers", "স্পয়লার আছে")} />
          <Button type="submit" className="w-full" disabled={!title.trim()}>
            {t("Post", "পোস্ট করুন")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
