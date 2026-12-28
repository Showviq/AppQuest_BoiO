"use client";

import { By } from "@/components/names";
import { BookOpen, Heart, Library, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CharacterDot } from "@/components/characters/parts";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { Pager } from "@/components/pager";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, PageTitle, Rail, searchField } from "@/components/ui";
import { type CastPerson, type CharacterId, type PersonHit, type PersonSocial, type Place, getCharacter } from "@/lib/characters";
import { bookHref, seriesHref } from "@/lib/links";

export const placeHref = (p: Place) => (p.type === "series" ? seriesHref : bookHref)(p.slug ?? p.id);

/** Someone without a drawing: their first letter, the size of a CharacterDot. */
function PersonDot({ p, onOpen }: { p: CastPerson; onOpen: () => void }) {
  const t = useT();
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className="group flex w-20 flex-col items-center gap-1 text-center">
      <span className="rounded-full shadow-sm ring-2 ring-surface transition-transform group-hover:-translate-y-0.5 [&>*]:size-16 [&>*]:text-2xl">
        <Avatar name={t(p.en, p.bn)} />
      </span>
      <span className="line-clamp-2 px-1 text-sm font-medium leading-tight group-hover:text-forest">{t(p.en, p.bn)}</span>
    </button>
  );
}

/** Rail items for these people; a tap opens a small sheet. */
export function PeopleDots({ people }: { people: CastPerson[] }) {
  const [open, setOpen] = useState<CastPerson | null>(null);
  return (
    <>
      {people.map((p) => (
        <li key={p.id} className="shrink-0">
          <PersonDot p={p} onOpen={() => setOpen(p)} />
        </li>
      ))}
      <PersonSheet p={open} onClose={() => setOpen(null)} />
    </>
  );
}

function PersonSheet({ p, onClose }: { p: CastPerson | null; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet open={!!p} onClose={onClose} title={p ? t(p.en, p.bn) : ""}>
      {p && <PersonCard key={p.id} p={p} />}
    </Sheet>
  );
}

function PersonCard({ p }: { p: CastPerson }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const me = useMe();
  const [social, setSocial] = useState<PersonSocial | null>(null);
  // Asked again when someone signs in here: the heart may be theirs.
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/characters/${p.id}`, { cache: "no-store", signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => s && setSocial(s))
      .catch(() => {});
    return () => ctl.abort();
  }, [p.id, me?.id]);
  const hearted = !!social?.hearted;
  const heart = async () => {
    if (!guestMay("social")) return;
    const r = await meApi("POST", `/api/me/characters/${p.id}`, { heart: !hearted });
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    else setSocial(r.data as unknown as PersonSocial);
  };
  return (
    <>
      <p className="font-serif text-xl leading-snug">{t(...p.line)}</p>
      <ul className="mt-4 min-h-11">
        {social?.places.map((x) => {
          const Icon = x.type === "series" ? Library : BookOpen;
          return (
            <li key={x.id}>
              <Link href={placeHref(x)} className="flex min-h-11 items-center gap-2 text-forest underline-offset-4 hover:underline">
                <Icon size={16} className="shrink-0" aria-hidden />
                <span className="truncate">
                  <span className="font-medium">{x.title}</span> {x.author && <span className="text-sm text-ink-soft">· <By b={x} /></span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Button
        variant="secondary"
        size="sm"
        disabled={!social}
        aria-pressed={hearted}
        aria-label={hearted ? t("Remove heart", "হার্ট সরান") : t(`Heart ${p.en}`, `${p.bn}: হার্ট দিন`)}
        onClick={() => void heart()}
        className={hearted ? "mt-3 text-rose" : "mt-3"}
      >
        <Heart size={16} fill={hearted ? "currentColor" : "none"} aria-hidden /> <span className="tabular-nums">{num(social?.hearts ?? 0)}</span>
      </Button>
    </>
  );
}

/** Search: people whose name was typed. */
export function PeopleHits({ people }: { people: PersonHit[] }) {
  const t = useT();
  const [open, setOpen] = useState<CastPerson | null>(null);
  if (!people.length) return null;
  return (
    <ul className="mb-4 flex flex-col gap-2">
      {people.map((p) => (
        <li key={p.id}>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen(p)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-left shadow-xs hover:border-line-strong">
            <Avatar name={t(p.en, p.bn)} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{t(p.en, p.bn)}</span>
              <span className="block truncate text-sm text-ink-soft">{p.place.title}</span>
            </span>
            <Badge>{t("Character", "চরিত্র")}</Badge>
          </button>
        </li>
      ))}
      <PersonSheet p={open} onClose={() => setOpen(null)} />
    </ul>
  );
}

/** /characters/all: book by book, those with a page first, the most read first. */
export function PeoplePage({ q, page, pages, list }: { q: string; page: number; pages: number; list: { place: Place; cast: CharacterId[]; people: CastPerson[] }[] }) {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState(q);
  const href = (term: string, n = 1) => {
    const sp = new URLSearchParams();
    if (term) sp.set("q", term);
    if (n > 1) sp.set("page", String(n));
    return `/characters/all${sp.size ? `?${sp}` : ""}`;
  };
  return (
    <>
      <BackButton href="/characters" />
      <PageTitle>{t("All characters", "সব চরিত্র")}</PageTitle>
      <form
        role="search"
        className="relative"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(href(text.trim()));
        }}
      >
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} placeholder={t("A name or a book", "নাম বা বই")} aria-label={t("Search characters", "চরিত্র খুঁজুন")} className={searchField} />
      </form>
      {list.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={SearchX}
            title={t(`No characters match “${q}”`, `“${q}”-এর সাথে মেলে এমন চরিত্র নেই`)}
            action={
              <Button size="sm" variant="outline" onClick={() => router.push(href(""))}>
                {t("Clear search", "খোঁজ মুছুন")}
              </Button>
            }
          />
        </div>
      )}
      {list.map(({ place, cast, people }) => (
        <section key={place.id} aria-labelledby={`p-${place.id}`} className="mt-8">
          <h2 id={`p-${place.id}`} className="mb-3 truncate font-display text-lg font-semibold tracking-tight">
            <Link href={placeHref(place)} className="underline-offset-4 hover:underline">
              {place.title}
            </Link>{" "}
            {place.author && <span className="text-sm font-normal text-ink-soft"><By b={place} /></span>}
          </h2>
          <Rail className="gap-3 pb-1" label={place.title}>
            {cast.map((id) => (
              <li key={id} className="shrink-0">
                <CharacterDot c={getCharacter(id)!} />
              </li>
            ))}
            <PeopleDots people={people} />
          </Rail>
        </section>
      ))}
      <Pager page={page} pages={pages} hasMore={page < pages} href={(n) => href(q, n)} />
    </>
  );
}
