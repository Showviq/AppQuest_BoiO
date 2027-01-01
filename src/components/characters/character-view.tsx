"use client";

import { BookOpenCheck, Heart } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { CharacterDot, metIn, nextBook } from "@/components/characters/parts";
import { Emblem } from "@/components/characters/emblem";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { isRead, useLibrary } from "@/components/library-store";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { useToast } from "@/components/toast";
import { BackButton, Button, Chip, Rail, cn } from "@/components/ui";
import { type CastBook, type CastIndex, type Character, type CharacterId, type CharacterSocial, type CharacterText, TRAITS, TRAITS_PER_READER, type TraitId, getCharacter, worldOf, writerOf } from "@/lib/characters";
import { bookHref, seriesHref } from "@/lib/links";
import { share } from "@/lib/polls";

/** One character: who they are, how far I know them, how readers see them, the people around them, their books. */
type Props = { id: CharacterId; text: CharacterText; /** The first of their books, and all of them in short. */ books: CastBook[]; all: CastIndex["lists"][number]; total: number; social: CharacterSocial };
export function CharacterView({ id, text, books, all, total, social: first }: Props) {
  const c = getCharacter(id)!;
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const me = useMe();
  const { library } = useLibrary();
  const [social, setSocial] = useState(first);
  // The page came with what is mine; only signing in or out here changes whose that is.
  const stale = me !== undefined && !!me !== social.known;
  useEffect(() => {
    if (!stale) return;
    fetch(`/api/characters/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => s && setSocial(s))
      .catch(() => {});
  }, [id, stale]);
  const change = async (body: { heart: boolean } | { traits: TraitId[] }) => {
    const r = await meApi("POST", `/api/me/characters/${id}`, body);
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    else setSocial(r.data as unknown as CharacterSocial);
  };
  const world = worldOf(c);
  const { read, of, met } = metIn(all, library);
  const next = nextBook(text.start, met, books, library);
  const hearted = social.hearted;
  return (
    <>
      <BackButton href="/characters" />
      <header className="flex items-end gap-4 overflow-hidden rounded-3xl p-5 text-[#fdfaf0]" style={{ background: `linear-gradient(rgb(12 18 24 / 0.5), rgb(12 18 24 / 0.72)), ${c.ground}` }}>
        <Emblem id={c.id} now className="size-28 shrink-0 rounded-2xl shadow-lg sm:size-36" />
        <div className="min-w-0 pb-1">
          <p className="text-sm">
            {t(world.en, world.bn)} · {t(...writerOf(c))}
          </p>
          <h1 className="break-words font-serif text-4xl leading-tight sm:text-5xl">{t(c.en, c.bn)}</h1>
          <p className="mt-1">{t(...text.line)}</p>
        </div>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          aria-pressed={hearted}
          aria-label={hearted ? t("Remove heart", "হার্ট সরান") : t(`Heart ${c.en}`, `${c.bn}: হার্ট দিন`)}
          onClick={() => guestMay("social") && void change({ heart: !hearted })}
          className={hearted ? "text-rose" : ""}
        >
          <Heart size={16} fill={hearted ? "currentColor" : "none"} aria-hidden /> <span className="tabular-nums">{num(social.hearts)}</span>
        </Button>
        {total > 0 && (
          <span className={cn("inline-flex items-center gap-1.5 text-sm tabular-nums", met ? "font-medium text-forest" : "text-ink-soft")}>
            <BookOpenCheck size={16} aria-hidden />
            {met && read ? t(`Met in ${read} of ${of} books`, `${num(of)}টি বইয়ের ${num(read)}টিতে দেখা`) : met ? t("Met", "দেখা হয়েছে") : t("Not met yet", "এখনো দেখা হয়নি")}
          </span>
        )}
      </div>

      <p className="mt-5 max-w-prose leading-relaxed">{t(...text.about)}</p>

      {next && (
        <Link href={bookHref(next.slug ?? next.id)} className="card-hover mt-5 flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 shadow-xs">
          <span className="w-14 shrink-0">
            <CatalogCover id={next.id} title={next.title} author={next.author ?? ""} authorEn={next.authorAlt} url={next.cover} size="sm" fill />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-forest">{met ? t("Meet again in", "আবার দেখা হোক") : t("Start here", "এখান থেকে শুরু")}</span>
            <span className="block font-serif text-lg leading-tight">{next.title}</span>
          </span>
        </Link>
      )}

      <Traits c={c} traits={text.traits} social={social} onSave={(traits) => change({ traits })} />
      <Around c={c} ties={text.ties} />

      <section aria-labelledby="c-books" className="mt-10">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="c-books" className="font-display text-lg font-semibold tracking-tight">
            {t("Books", "বই")} <span className="text-sm font-normal tabular-nums text-ink-soft">{num(total)}</span>
            {text.partial && <span className="text-sm font-normal text-ink-soft"> · {t("partial list", "আংশিক তালিকা")}</span>}
          </h2>
          {text.series && (
            <Link href={seriesHref(text.series)} className="text-sm font-semibold text-forest underline-offset-4 hover:underline">
              {t("The series", "পুরো সিরিজ")}
            </Link>
          )}
        </div>
        <Rail className="gap-3 pb-2" label={t("Books", "বই")}>
          {books.map((b) => (
            <li key={b.id} className="w-24 shrink-0">
              <Link href={bookHref(b.slug ?? b.id)} className="group block">
                <CatalogCover id={b.id} title={b.title} author={b.author ?? ""} authorEn={b.authorAlt} url={b.cover} size="sm" fill />
                <span className="mt-1.5 line-clamp-2 text-xs leading-snug group-hover:text-forest">{b.title}</span>
                {isRead(library[b.id]) && <span className="text-xs font-medium text-forest">{t("Read", "পড়েছি")}</span>}
              </Link>
            </li>
          ))}
          {text.series && total > books.length && (
            <li className="w-24 shrink-0">
              <Link href={seriesHref(text.series)} className="grid aspect-[2/3] place-items-center rounded-md border border-line bg-surface text-sm font-semibold tabular-nums text-forest hover:border-line-strong">
                +{num(total - books.length)}
              </Link>
            </li>
          )}
        </Rail>
      </section>
    </>
  );
}

/** "How do you see Himu?": pick up to three, then see what other readers picked. */
function Traits({ c, traits, social, onSave }: { c: Character; traits: TraitId[]; social: CharacterSocial; onSave: (x: TraitId[]) => Promise<void> }) {
  const t = useT();
  const num = useNum();
  const [picked, setPicked] = useState<TraitId[] | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = social.mine;
  const choosing = picked !== null || !mine.length;
  const now = picked ?? mine;
  const toggle = (x: TraitId) => {
    if (!guestMay("social")) return;
    setPicked(now.includes(x) ? now.filter((y) => y !== x) : now.length < TRAITS_PER_READER ? [...now, x] : now);
  };
  const save = async () => {
    setBusy(true);
    await onSave(now);
    setBusy(false);
    setPicked(null);
  };
  const votes = social.votes ?? {};
  const voters = social.voters;
  const ranked = traits.toSorted((a, b) => (votes[b] ?? 0) - (votes[a] ?? 0));
  return (
    <section aria-labelledby="c-traits" className="mt-10">
      <h2 id="c-traits" className="font-display text-lg font-semibold tracking-tight">
        {t(`How do you see ${c.en}?`, `${c.bn} আপনার চোখে কেমন?`)}
      </h2>
      {choosing ? (
        <>
          <p className="mb-3 text-sm text-ink-soft">{t(`Up to ${TRAITS_PER_READER}`, `সর্বোচ্চ ${num(TRAITS_PER_READER)}টি`)}</p>
          <div className="flex flex-wrap gap-2">
            {traits.map((x) => (
              <Chip key={x} active={now.includes(x)} onClick={() => toggle(x)}>
                {t(TRAITS[x][0], TRAITS[x][1])}
              </Chip>
            ))}
          </div>
          {picked !== null && (
            <div className="mt-4 flex gap-2">
              <Button size="sm" loading={busy} disabled={!now.length && !mine.length} onClick={() => void save()}>
                {t("Save", "সেভ")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
                {t("Cancel", "বাতিল")}
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <ul className="mt-3 flex flex-col gap-2.5">
            {ranked
              .filter((x) => votes[x])
              .map((x) => {
                const pct = share(votes[x] ?? 0, voters);
                const own = mine.includes(x);
                return (
                  <li key={x} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3 text-sm">
                    <span className={cn("truncate", own && "font-semibold text-forest")}>{t(TRAITS[x][0], TRAITS[x][1])}</span>
                    <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                      <span className={cn("block h-full rounded-full transition-[width] duration-500", own ? "bg-forest" : "bg-line-strong")} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-ink-soft">{num(pct)}%</span>
                  </li>
                );
              })}
          </ul>
          <p className="mt-2 flex items-center gap-1 text-xs tabular-nums text-ink-soft">
            {t(`${voters} ${voters === 1 ? "reader" : "readers"}`, `${num(voters)} জন পাঠক`)}
            <Button size="sm" variant="ghost" onClick={() => setPicked(mine)}>
              {t("Change mine", "আমারটি বদলান")}
            </Button>
          </p>
        </>
      )}
    </section>
  );
}

/** The people around them, as a map: the character in the middle, a line to each. Tap to walk on. */
function Around({ c, ties }: { c: Character; ties: CharacterText["ties"] }) {
  const t = useT();
  if (!ties.length) return null;
  // Evenly round the centre; two sit left and right, so the labels have room on a phone.
  const at = ties.map((_, i) => {
    const a = (2 * Math.PI * i) / ties.length + (ties.length === 2 ? Math.PI : -Math.PI / 2);
    return { x: 50 + 36 * Math.cos(a), y: 50 + (ties.length < 3 ? 0 : 34) * Math.sin(a) };
  });
  // A lone one on top leaves the lower part empty: three sit a little further down.
  const drop = ties.length === 3 ? 7 : 0;
  for (const p of at) p.y += drop;
  const flat = ties.length <= 2;
  if (ties.length === 1) at[0] = { x: 80, y: 50 };
  const centre = ties.length === 1 ? 20 : 50;
  return (
    <section aria-labelledby="c-around" className="mt-10">
      <h2 id="c-around" className="mb-3 font-display text-lg font-semibold tracking-tight">
        {t("Around them", "আশপাশের মানুষ")}
      </h2>
      <div className={cn("relative mx-auto max-w-md rounded-3xl border border-line bg-surface", flat ? "h-44" : "h-[24rem]")}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full text-line-strong">
          {at.map((p, i) => (
            <line key={i} x1={centre} y1={50 + drop} x2={p.x} y2={p.y} stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span aria-hidden className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${centre}%`, top: `${50 + drop}%` }}>
          <Emblem id={c.id} className="size-20 rounded-full shadow-md ring-4 ring-surface" />
        </span>
        <ul>
          {ties.map((tie, i) => (
            <li key={tie.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at[i].x}%`, top: `${at[i].y}%` }}>
              <CharacterDot c={getCharacter(tie.id)!} note={t(...tie.is)} onMap className="w-24" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
