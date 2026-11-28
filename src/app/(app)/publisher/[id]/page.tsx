"use client";

import { BadgeCheck, Check, ChevronRight, MapPin, Share2, Ticket } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { BackButton, Button, Card, Hero, IconButton, Rail, SectionHead, Stat } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getPublisher, publishers } from "@/lib/mock/market";

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export default function Storefront() {
  const { id } = useParams<{ id: string }>();
  const p = getPublisher(id);
  const toast = useToast();
  const [following, setFollowing] = useState(false);
  const [claimed, setClaimed] = useState<string[]>([]);
  if (!p) notFound();
  const titles = new Set(p.sections.flatMap((s) => s.bookIds)).size;

  return (
    <>
      <BackButton href="/more" />
      <Hero
        background={`linear-gradient(120deg, ${p.color}, color-mix(in oklab, ${p.color} 70%, #000))`}
        banner={<p className="absolute right-4 top-3 font-serif text-3xl text-white/30">{p.nameAlt}</p>}
        avatar={
          <span
            className="grid size-20 place-items-center rounded-2xl font-serif text-3xl text-white shadow-lg ring-4 ring-bg"
            style={{ background: p.color }}
            aria-hidden
          >
            {[...p.name][0]}
          </span>
        }
        actions={
          <>
            <IconButton
              onClick={() => toast("Link copied", "success")}
              label="Share"
              className="border border-line bg-surface shadow-xs hover:border-line-strong"
            >
              <Share2 size={18} aria-hidden />
            </IconButton>
            <Button
              variant={following ? "outline" : "primary"}
              onClick={() => {
                setFollowing((f) => !f);
                toast(following ? "Unfollowed" : `Following ${p.name}`, following ? "info" : "success");
              }}
              aria-pressed={following}
            >
              {following ? "Following" : "Follow"}
            </Button>
          </>
        }
      />

      <h1 className="mt-3 flex flex-wrap items-center gap-2 break-words font-serif text-3xl leading-tight">
        {p.name} <BadgeCheck size={22} className="shrink-0 text-forest" role="img" aria-label="Verified publisher" />
      </h1>
      <p className="text-ink-soft">
        {p.nameAlt} · Since {p.since}
      </p>

      <Card className="mt-4 grid grid-cols-3 divide-x divide-line py-4">
        <Stat value={k(p.followers + (following ? 1 : 0))} label="Followers" />
        <Stat value={titles} label="Titles" />
        <Stat value={p.promos.length} label="Offers" />
      </Card>

      <Link
        href="/boimela"
        className="card-hover mt-4 flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-xs"
        style={{ background: p.color }}
      >
        <MapPin size={20} className="shrink-0" aria-hidden />
        <span className="min-w-0 truncate font-medium">Boi Mela · {p.stall}</span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5 text-sm font-medium">
          Map <ChevronRight size={16} aria-hidden />
        </span>
      </Link>

      <section className="mt-8" aria-label="Offers">
        <SectionHead title="Offers" />
        <Rail className="gap-3 pb-3 pt-1" label="Offers">
          {p.promos.map((pr) => {
            const on = claimed.includes(pr.title);
            return (
              <li key={pr.title} className="w-[78%] max-w-72 shrink-0">
                <button
                  onClick={() => {
                    setClaimed((c) => (on ? c.filter((x) => x !== pr.title) : [...c, pr.title]));
                    toast(on ? "Offer removed" : "Offer saved · show it at the stall", on ? "info" : "success");
                  }}
                  aria-pressed={on}
                  className="card-hover relative flex h-32 w-full flex-col justify-end overflow-hidden rounded-2xl p-4 text-left text-white shadow-md"
                  style={{ background: `linear-gradient(135deg, ${pr.tint}, ${p.color})` }}
                >
                  <span className="hero-sheen absolute inset-0" aria-hidden />
                  <span
                    className={`absolute right-3 top-3 flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${
                      on ? "bg-white text-ink" : "bg-white/20 backdrop-blur"
                    }`}
                  >
                    {on ? <Check size={14} className="pop" aria-hidden /> : <Ticket size={14} aria-hidden />} {on ? "Saved" : "Save"}
                  </span>
                  <span className="relative font-serif text-2xl">{pr.title}</span>
                  <span className="relative text-sm opacity-90">{pr.sub}</span>
                </button>
              </li>
            );
          })}
        </Rail>
      </section>

      {p.sections.map((s) => (
        <section key={s.title} className="mt-8">
          <SectionHead title={s.title} />
          <Rail className="gap-4 pb-3 pt-1">
            {s.bookIds.map((bid) => {
              const b = getBook(bid);
              if (!b) return null;
              return (
                <li key={bid} className="w-28 shrink-0">
                  <Link href={`/book/${b.id}`} className="group block rounded-lg">
                    <BookCover book={b} />
                    <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
                    <Stars value={b.rating} size={11} />
                  </Link>
                </li>
              );
            })}
          </Rail>
        </section>
      ))}

      <section className="mt-8">
        <SectionHead title="Other publishers" />
        <Rail className="gap-3 pb-1">
          {publishers
            .filter((x) => x.id !== p.id)
            .map((x) => (
              <li key={x.id} className="shrink-0">
                <Link
                  href={`/publisher/${x.id}`}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-4 text-sm font-medium shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full font-serif text-white"
                    style={{ background: x.color }}
                    aria-hidden
                  >
                    {[...x.name][0]}
                  </span>
                  {x.name}
                </Link>
              </li>
            ))}
        </Rail>
      </section>
    </>
  );
}
