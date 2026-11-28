"use client";

import { Ban, Check, Eye, Flag, Inbox, Lock, MessageSquare, Pin, Plus, ShieldCheck, Trophy, TriangleAlert, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Comments } from "@/components/social/comments";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, Field, IconButton, Tabs, field } from "@/components/ui";
import { useMyPosts } from "@/components/social/my-posts";
import { PostCard } from "@/components/social/post-card";
import { type Topic, announcements, joinRequests, leaderboard, reports, rooms, topics } from "@/lib/mock/social";

type Tab = "topics" | "members" | "mod";
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const row = "-mx-2 flex items-center gap-3 rounded-xl px-2 transition-colors hover:bg-surface-2";

export default function Room() {
  const { id } = useParams<{ id: string }>();
  const room = rooms.find((r) => r.id === id);
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("topics");
  const [list, setList] = useState(topics);
  const [open, setOpen] = useState<Topic | null>(null);
  const [reveal, setReveal] = useState(false);
  const [newTopic, setNewTopic] = useState(false);
  const [title, setTitle] = useState("");
  const [requests, setRequests] = useState(joinRequests);
  const [flags, setFlags] = useState(reports);
  const { posts: mine } = useMyPosts();
  const roomPosts = mine.filter((p) => p.communityId === id);
  if (!room) notFound();

  const decide = (handle: string, ok: boolean) => {
    setRequests((r) => r.filter((x) => x.handle !== handle));
    toast(ok ? "Approved" : "Declined", ok ? "success" : "info");
  };
  const moderate = (rid: string, action: string) => {
    setFlags((f) => f.filter((x) => x.id !== rid));
    toast(action);
  };
  const pending = requests.length + flags.length;

  return (
    <>
      <BackButton href="/community" />
      <div className="flex items-center gap-4 pt-2">
        <div aria-hidden className="grid size-16 shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-3xl text-forest">
          {room.name.charAt(0)}
        </div>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 break-words font-serif text-3xl leading-tight tracking-tight">
            {room.name}
            {room.private && (
              <>
                <Lock size={18} className="shrink-0 text-ink-soft" aria-hidden />
                <span className="sr-only">Private</span>
              </>
            )}
          </h1>
          <p className="text-sm text-ink-soft">
            {room.genre} · {fmt(room.members)} {t("members", "সদস্য")}
          </p>
        </div>
      </div>

      <ul className="mt-6 flex flex-col gap-2" aria-label="Pinned">
        {announcements.map((a) => (
          <li key={a.id} className="flex items-start gap-2 rounded-xl bg-forest-soft px-3 py-2.5 text-sm text-forest">
            <Pin size={15} className="mt-0.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{a.text}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <Tabs
          label={t("Group", "গ্রুপ")}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "topics", label: t("Topics", "আলোচনা") },
            { id: "members", label: t("Leaderboard", "লিডারবোর্ড") },
            {
              id: "mod",
              label: (
                <span className="flex items-center gap-1">
                  <ShieldCheck size={14} aria-hidden /> {t("Moderate", "মডারেশন")}
                  {pending > 0 && (
                    <span className="grid size-5 place-items-center rounded-full bg-danger text-2xs font-semibold text-surface">
                      {pending}
                      <span className="sr-only"> pending</span>
                    </span>
                  )}
                </span>
              ),
            },
          ]}
        />
      </div>

      {tab === "topics" && (
        <>
          {roomPosts.length > 0 && (
            <ul className="stagger mb-6 flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface px-3 shadow-xs">
              {roomPosts.map((p) => (
                <li key={p.id}>
                  <PostCard post={p} />
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" className="mb-2 w-full" onClick={() => setNewTopic(true)}>
            <Plus size={18} aria-hidden /> {t("New topic", "নতুন আলোচনা")}
          </Button>
          <ul className="divide-y divide-line">
            {list.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => {
                    setOpen(t);
                    setReveal(!t.spoiler);
                  }}
                  className={`${row} min-h-16 w-[calc(100%+1rem)] py-3 text-left`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                      <span className="min-w-0 break-words">{t.title}</span>
                      {t.spoiler && <Badge tone="danger">Spoiler</Badge>}
                    </p>
                    <p className="text-sm text-ink-soft">
                      {t.user} · {t.ago}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-sm text-ink-soft">
                    <MessageSquare size={15} aria-hidden /> {t.replies}
                    <span className="sr-only">replies</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "members" && (
        <ol className="divide-y divide-line">
          {leaderboard.map((m, i) => (
            <li key={m.handle}>
              <Link href={`/u/${m.handle}`} className={`${row} min-h-14 py-2`}>
                <span className={`w-6 shrink-0 text-center font-semibold tabular-nums ${i === 0 ? "text-gold" : "text-ink-soft"}`}>
                  {i === 0 ? (
                    <>
                      <Trophy size={18} className="mx-auto" aria-hidden />
                      <span className="sr-only">1</span>
                    </>
                  ) : (
                    i + 1
                  )}
                </span>
                <Avatar name={m.name} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                <span className="shrink-0 text-sm tabular-nums text-ink-soft">{m.points.toLocaleString()} pts</span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      {tab === "mod" && (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              {t("Join requests", "যোগদানের অনুরোধ")} {requests.length > 0 && <Badge>{requests.length}</Badge>}
            </h2>
            {requests.length === 0 ? (
              <EmptyState compact icon={Inbox} title="No requests" />
            ) : (
              <ul className="divide-y divide-line">
                {requests.map((r) => (
                  <li key={r.handle} className="flex items-center gap-3 py-2">
                    <Avatar name={r.name} size="sm" />
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <IconButton
                      label={`Decline ${r.name}`}
                      onClick={() => decide(r.handle, false)}
                      className="border border-line text-ink-soft hover:border-line-strong hover:text-ink"
                    >
                      <X size={18} aria-hidden />
                    </IconButton>
                    <button
                      type="button"
                      aria-label={`Approve ${r.name}`}
                      title={`Approve ${r.name}`}
                      onClick={() => decide(r.handle, true)}
                      className="grid size-11 shrink-0 place-items-center rounded-full bg-forest text-on-forest shadow-sm transition hover:brightness-110"
                    >
                      <Check size={18} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              {t("Reported", "রিপোর্ট")} {flags.length > 0 && <Badge tone="danger">{flags.length}</Badge>}
            </h2>
            {flags.length === 0 ? (
              <EmptyState compact icon={ShieldCheck} title="All clear" />
            ) : (
              <ul className="flex flex-col gap-3">
                {flags.map((f) => (
                  <li key={f.id} className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
                    <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                      <Badge tone="danger">
                        <Flag size={12} aria-hidden /> {f.reason}
                      </Badge>
                      @{f.user}
                    </p>
                    <p className="mt-2 break-words text-body">{f.text}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, "Kept")}>
                        <Check size={14} aria-hidden /> Keep
                      </Button>
                      <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, "Post removed")}>
                        <X size={14} aria-hidden /> Remove
                      </Button>
                      <Button variant="outline" size="sm" className="px-3" onClick={() => moderate(f.id, `Muted @${f.user}`)}>
                        <VolumeX size={14} aria-hidden /> Mute
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="px-3 text-danger hover:border-danger hover:bg-danger-soft"
                        onClick={() => moderate(f.id, `Removed @${f.user}`)}
                      >
                        <Ban size={14} aria-hidden /> Ban
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open &&
          (reveal ? (
            <>
              {open.body && (
                <p className="mb-6 break-words rounded-2xl bg-surface-2 p-4 text-body">
                  <b>{open.user}</b>: {open.body}
                </p>
              )}
              <Comments initial={open.thread} sticky={false} />
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-danger">
                <TriangleAlert size={22} aria-hidden />
              </span>
              <p className="font-medium">Contains spoilers</p>
              <Button variant="outline" onClick={() => setReveal(true)}>
                <Eye size={16} aria-hidden /> Show
              </Button>
            </div>
          ))}
      </Sheet>

      <Sheet open={newTopic} onClose={() => setNewTopic(false)} title={t("New topic", "নতুন আলোচনা")}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            setList((l) => [{ id: `n${Date.now()}`, title: title.trim(), user: "You", replies: 0, ago: "now", body: "", thread: [] }, ...l]);
            setTitle("");
            setNewTopic(false);
            toast("Topic posted", "success");
          }}
        >
          <Field label="Title">
            {(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={field} />}
          </Field>
          <Button type="submit" className="mt-4 w-full" disabled={!title.trim()}>
            Post
          </Button>
        </form>
      </Sheet>
    </>
  );
}
