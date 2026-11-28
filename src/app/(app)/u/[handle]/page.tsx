"use client";

import { Award, BookOpen, Flame, ListPlus, MapPin, PenLine, Rss, Settings, Star, UserCheck, UserPlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Button, Card, EmptyState, Field, Hero, Stat, Tabs, buttonClass, field, textareaField } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getPerson, type Person } from "@/lib/mock/people";
import { useMyPosts } from "@/components/social/my-posts";
import { PostCard } from "@/components/social/post-card";
import { posts as allPosts } from "@/lib/mock/social";

type Tab = "overview" | "posts" | "shelf" | "stats" | "reviews" | "lists" | "badges";
const tabs = [
  { id: "overview", label: "Overview" },
  { id: "posts", label: "Posts" },
  { id: "shelf", label: "Shelf" },
  { id: "stats", label: "Stats" },
  { id: "reviews", label: "Reviews" },
  { id: "lists", label: "Lists" },
  { id: "badges", label: "Badges" },
] as const;

const followBtn = "inline-flex min-h-10 items-center gap-1 rounded-full px-3 transition-colors hover:bg-surface-2";

function Pills({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((x) => (
        <span key={x} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
          {x}
        </span>
      ))}
    </div>
  );
}

function Covers({ ids, cols = "grid-cols-4" }: { ids: string[]; cols?: string }) {
  return (
    <ul className={`grid gap-3 ${cols}`}>
      {ids.map((id) => {
        const b = getBook(id);
        return b ? (
          <li key={id}>
            <Link href={`/book/${id}`} className="block w-fit rounded-md transition-transform duration-200 hover:-translate-y-0.5">
              <BookCover book={b} size="sm" />
            </Link>
          </li>
        ) : null;
      })}
    </ul>
  );
}

export default function PublicProfile() {
  const { handle } = useParams<{ handle: string }>();
  const found = getPerson(handle);
  if (!found) notFound();

  const toast = useToast();
  const [p, setP] = useState<Person>(found);
  const [tab, setTab] = useState<Tab>("overview");
  const [following, setFollowing] = useState(p.followers.includes("me"));
  const [list, setList] = useState<"followers" | "following" | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: p.name, bio: p.bio, location: p.location });
  const isMe = p.handle === "me";
  const { posts: mine } = useMyPosts();
  // Visitors see public posts; you see all of yours (followers-only and community ones are marked).
  const theirPosts = isMe ? mine : allPosts.filter((x) => x.handle === p.handle && x.kind !== "community");
  const followers = isMe
    ? p.followers.length
    : p.followers.filter((h) => h !== "me").length + (following ? 1 : 0);

  return (
    <>
      <BackButton />
      <Hero
        background={p.cover}
        avatar={
          <span className="block rounded-full shadow-lg ring-4 ring-bg">
            <Avatar name={p.name} size="lg" />
          </span>
        }
        actions={
          isMe ? (
          <>
            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              className="grid size-11 place-items-center rounded-full border border-line bg-surface shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
            >
              <Settings size={18} aria-hidden />
            </Link>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <PenLine size={16} aria-hidden /> Edit profile
            </Button>
          </>
        ) : (
          <>
            <Button
              variant={following ? "outline" : "primary"}
              onClick={() => {
                setFollowing(!following);
                toast(following ? `Unfollowed ${p.name}` : `Following ${p.name}`, following ? "info" : "success");
              }}
              aria-pressed={following}
            >
              {following ? <UserCheck size={16} aria-hidden /> : <UserPlus size={16} aria-hidden />}
              {following ? "Following" : "Follow"}
            </Button>
          </>
        )
        }
      />

      <h1 className="mt-3 break-words text-2xl font-semibold tracking-tight">{p.name}</h1>
      <p className="text-sm text-ink-soft">@{p.handle}</p>
      {p.bio && <p className="mt-2 break-words">{p.bio}</p>}
      {p.location && (
        <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
          <MapPin size={14} aria-hidden /> {p.location}
        </p>
      )}
      <div className="-ml-3 mt-2 flex flex-wrap gap-1 text-sm">
        <button onClick={() => setList("followers")} className={followBtn}>
          <b className="tabular-nums">{followers}</b> <span className="text-ink-soft">followers</span>
        </button>
        <button onClick={() => setList("following")} className={followBtn}>
          <b className="tabular-nums">{p.following.length}</b> <span className="text-ink-soft">following</span>
        </button>
      </div>

      <div className="mt-6">
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="Profile sections" />
      </div>

      {tab === "posts" &&
        (theirPosts.length ? (
          <ul className="stagger flex flex-col divide-y divide-line">
            {theirPosts.map((x) => (
              <li key={x.id}>
                <PostCard post={x} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Rss}
            title="No posts yet"
            action={
              isMe && (
                <Link href="/compose" className={buttonClass("secondary", "sm")}>
                  <PenLine size={15} aria-hidden /> Write one
                </Link>
              )
            }
          />
        ))}

      {tab === "overview" && (
        <div className="flex flex-col gap-6">
          {p.featured.length > 0 && (
            <section>
              <h2 className="mb-3 font-semibold">Favourite books</h2>
              <Covers ids={p.featured.slice(0, 4)} />
            </section>
          )}
          {p.genres.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Genres</h2>
              <Pills items={p.genres} />
            </section>
          )}
          {p.languages.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Languages</h2>
              <Pills items={p.languages} />
            </section>
          )}
          {p.authors.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Authors</h2>
              <Pills items={p.authors} />
            </section>
          )}
        </div>
      )}

      {tab === "shelf" &&
        (p.shelf.length ? (
          <Covers ids={p.shelf} cols="grid-cols-4 sm:grid-cols-6" />
        ) : (
          <EmptyState compact icon={BookOpen} title="Shelf is empty" />
        ))}

      {tab === "stats" && (
        <Card className="grid grid-cols-2 gap-y-5 py-5">
          <Stat value={p.stats.books} label="Books" />
          <Stat value={p.stats.pages.toLocaleString()} label="Pages" />
          <Stat
            value={
              <span className="inline-flex items-center gap-1">
                <Flame size={20} className="text-gold" aria-hidden />
                {p.stats.streak}
              </span>
            }
            label="Day streak"
          />
          <Stat value={p.stats.reviews} label="Reviews" />
        </Card>
      )}

      {tab === "reviews" &&
        (p.reviews.length === 0 ? (
          <EmptyState compact icon={Star} title="No reviews yet" />
        ) : (
          <ul className="divide-y divide-line">
            {p.reviews.map((r) => {
              const b = getBook(r.bookId);
              if (!b) return null;
              return (
                <li key={r.bookId} className="flex gap-3 py-4">
                  <Link href={`/book/${b.id}`} className="h-fit shrink-0 rounded-md">
                    <BookCover book={b} size="sm" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/book/${b.id}`} className="font-serif underline-offset-4 hover:text-forest hover:underline">
                      {b.title}
                    </Link>
                    <div>
                      <Stars value={r.rating} />
                    </div>
                    <p className="mt-1 break-words text-body">{r.text}</p>
                    <p className="mt-1 text-xs text-ink-soft">{r.ago}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}

      {tab === "lists" &&
        (p.lists.length === 0 ? (
          <EmptyState compact icon={ListPlus} title="No lists yet" />
        ) : (
          <ul className="flex flex-col gap-3">
            {p.lists.map((l) => (
              <li key={l.title}>
                <Card className="p-4">
                  <h2 className="mb-3 flex items-center gap-2 font-medium">
                    <BookOpen size={16} className="shrink-0 text-forest" aria-hidden />
                    <span className="min-w-0 truncate">{l.title}</span>
                    <span className="ml-auto shrink-0 text-sm tabular-nums text-ink-soft">
                      {l.bookIds.length}
                      <span className="sr-only"> books</span>
                    </span>
                  </h2>
                  <Covers ids={l.bookIds} cols="grid-cols-4 min-[400px]:grid-cols-5" />
                </Card>
              </li>
            ))}
          </ul>
        ))}

      {tab === "badges" &&
        (p.badges.length ? (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {p.badges.map((b) => (
              <li
                key={b}
                className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-center text-xs shadow-xs"
              >
                <span className="grid size-12 place-items-center rounded-full bg-gold-soft text-gold" aria-hidden>
                  <Award size={24} />
                </span>
                <span className="break-words font-medium">{b}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={Award} title="No badges yet" />
        ))}

      <Sheet open={list !== null} onClose={() => setList(null)} title={list === "followers" ? "Followers" : "Following"}>
        {(list === "followers" ? p.followers : p.following).filter((h) => getPerson(h)).length === 0 && (
          <EmptyState compact icon={UsersRound} title={list === "followers" ? "No followers yet" : "Not following anyone"} />
        )}
        <ul className="-mx-2 flex flex-col gap-1">
          {(list === "followers" ? p.followers : p.following).map((h) => {
            const q = getPerson(h);
            if (!q) return null;
            return (
              <li key={h}>
                <Link
                  href={`/u/${h}`}
                  onClick={() => setList(null)}
                  className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-surface-2"
                >
                  <Avatar name={q.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{q.name}</span>
                    <span className="block truncate text-sm text-ink-soft">@{q.handle}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Sheet open={editing} onClose={() => setEditing(false)} title="Edit profile">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.name.trim()) return;
            setP({ ...p, ...draft });
            setEditing(false);
            toast("Profile updated", "success");
          }}
        >
          <Field label="Name" error={draft.name.trim() ? undefined : "Name can't be empty"}>
            {(a) => (
              <input
                {...a}
                autoComplete="name"
                maxLength={50}
                className={field}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            )}
          </Field>
          <Field label="Bio" aside={<span className="text-xs tabular-nums text-ink-soft">{draft.bio.length}/160</span>}>
            {(a) => (
              <textarea
                {...a}
                rows={3}
                maxLength={160}
                className={`${textareaField} resize-none`}
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
              />
            )}
          </Field>
          <Field label="Location">
            {(a) => (
              <input
                {...a}
                autoComplete="address-level2"
                className={field}
                value={draft.location}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              />
            )}
          </Field>
          <Button type="submit" className="mt-2 w-full" disabled={!draft.name.trim()}>
            Save
          </Button>
        </form>
      </Sheet>
    </>
  );
}
