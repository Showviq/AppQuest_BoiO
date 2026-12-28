"use client";

import { useNames } from "@/components/names";
import { ExternalImg } from "@/components/external-media";
import { Avatar, portraitClass, portraitFrame, PortraitLetter } from "@/components/ui";
import { coverSrc, coverSrcSet } from "@/lib/cover-src";

// An author's bio and facts box (catalog/RULES.md "Author profiles and AI summaries"), used by
// About the author (book page) and the /author page. The bio is a Boi-O summary written from
// facts (quiet "Boi-O summary" label) or people's own text (an owner's bio: "From the author").
// The facts box shows open structured data only: life dates and places, awards with years,
// genres, notable works. No source names on pages (RULES.md principle 7).

import Link from "next/link";
import { useLang, useNum, useT } from "@/components/i18n";
import { getGenre, genreHref } from "@/lib/genres";
import { bookHref } from "@/lib/links";
import type { Label, Person } from "@/server/catalog/db";

/** Bio in the UI language, else the other one. */
export function useBio(p: Person): { text: string; label: string | null } | null {
  const { lang } = useLang();
  const t = useT();
  const text = (lang === "en" ? (p.bio_en ?? p.bio_bn) : (p.bio_bn ?? p.bio_en))?.trim();
  if (!text) return null;
  const label =
    p.bio_source === "boio"
      ? t("Boi-O summary", "বই-ও সারসংক্ষেপ")
      : p.bio_source === "author"
        ? t("From the author", "লেখকের কাছ থেকে")
        : p.bio_source === "librarian"
          ? t("From the Boi-O librarians", "বই-ও লাইব্রেরিয়ানদের লেখা")
          : null;
  return { text, label };
}

/** "1948–2012" from the catalog's years, else the profile's. */
export function useLifeYears(p: Person): string | null {
  const num = useNum();
  const born = p.born ?? p.profile?.born?.year ?? null;
  const died = p.died ?? p.profile?.died?.year ?? null;
  return born || died ? `${born ? num(born) : "?"}–${died ? num(died) : ""}` : null;
}

function useLabel() {
  const { lang } = useLang();
  return (l: Label | undefined | null) => (l ? (lang === "bn" ? (l.bn ?? l.en) : (l.en ?? l.bn)) : null) ?? "";
}

export function AuthorBio({ person, className = "" }: { person: Person; className?: string }) {
  const bio = useBio(person);
  if (!bio) return null;
  return (
    <div className={className}>
      <p className="text-sm leading-relaxed text-ink">{bio.text}</p>
      {bio.label && <p className="mt-1 text-2xs text-ink-soft">{bio.label}</p>}
    </div>
  );
}

/** Awards, one line: "Ekushey Padak 1994 · Bangla Academy Literary Award 1981 +2". */
export function useAwardLine(person: Person, max = 2): string | null {
  const num = useNum();
  const label = useLabel();
  const aw = person.profile?.awards ?? [];
  if (!aw.length) return null;
  // newest first, one entry per award
  const seen = new Set<string>();
  const list = [...aw].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).filter((a) => {
    const k = label(a);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const shown = list.slice(0, max).map((a) => (a.year ? `${label(a)} ${num(a.year)}` : label(a)));
  return shown.join(" · ") + (list.length > max ? ` +${num(list.length - max)}` : "");
}

/** Genre chips: the author's catalog genres (linked), then Wikidata genres not already shown. */
function Genres({ person }: { person: Person }) {
  const t = useT();
  const label = useLabel();
  const gs = (person.genres ?? []).map((s) => getGenre(s)).filter((g) => g !== undefined);
  const names = new Set(gs.flatMap((g) => [g.en.toLowerCase(), g.bn]));
  const extra = (person.profile?.genres ?? []).filter((g) => !names.has((g.en ?? "").toLowerCase()) && !names.has(g.bn ?? "")).slice(0, 3);
  if (!gs.length && !extra.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {gs.map((g) => (
        <li key={g.slug}>
          <Link href={genreHref(g.slug)} className="inline-flex h-8 items-center rounded-full border border-line bg-surface px-3 text-xs hover:border-line-strong hover:bg-surface-2">
            {t(g.en, g.bn)}
          </Link>
        </li>
      ))}
      {extra.map((g) => (
        <li key={label(g)} className="inline-flex h-8 items-center rounded-full border border-line px-3 text-xs text-ink-soft">
          {label(g)}
        </li>
      ))}
    </ul>
  );
}

/** Facts list (the /author page's "Facts" accordion). */
export function AuthorFacts({ person }: { person: Person }) {
  const t = useT();
  const num = useNum();
  const label = useLabel();
  const pr = person.profile ?? {};
  const { lang } = useLang();
  // a full date (YYYY-MM-DD) reads as "13 September 1904" / "১৩ সেপ্টেম্বর ১৯০৪"; a year stays a year
  const date = (d: { year: number; date: string | null } | undefined) => {
    if (!d) return null;
    const m = d.date && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.date);
    if (!m) return num(String(d.year));
    const when = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(when);
  };
  const rows: [string, React.ReactNode][] = [];
  if (pr.born) rows.push([t("Born", "জন্ম"), [date(pr.born), label(pr.born.place)].filter(Boolean).join(", ")]);
  if (pr.died) rows.push([t("Died", "মৃত্যু"), [date(pr.died), label(pr.died.place)].filter(Boolean).join(", ")]);
  const awards = [...(pr.awards ?? [])].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  if (awards.length)
    rows.push([
      t("Awards", "পুরস্কার"),
      <ul key="aw" className="space-y-0.5">
        {awards.map((a, i) => (
          <li key={i}>
            {label(a)}
            {a.year ? <span className="text-ink-soft"> · {num(a.year)}</span> : null}
          </li>
        ))}
      </ul>,
    ]);
  const notable = (pr.notable ?? []).filter((n) => label(n)).slice(0, 6);
  if (notable.length)
    rows.push([
      t("Notable works", "উল্লেখযোগ্য বই"),
      <ul key="nw" className="flex flex-wrap gap-x-2 gap-y-0.5">
        {notable.map((n, i) => (
          <li key={i}>
            {n.work_id ? (
              <Link href={bookHref(n.work_id)} className="font-serif text-forest underline-offset-4 hover:underline">
                {label(n)}
              </Link>
            ) : (
              <span className="font-serif">{label(n)}</span>
            )}
            {i < notable.length - 1 ? <span aria-hidden className="text-ink-soft"> ·</span> : null}
          </li>
        ))}
      </ul>,
    ]);
  const genres = <Genres person={person} />;
  if (!rows.length && !(person.genres?.length || pr.genres?.length)) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-soft">{k}</dt>
          <dd className="text-ink">{v}</dd>
        </div>
      ))}
      {(person.genres?.length || pr.genres?.length) ? (
        <div className="contents">
          <dt className="pt-1.5 text-ink-soft">{t("Genres", "ধরন")}</dt>
          <dd>{genres}</dd>
        </div>
      ) : null}
    </dl>
  );
}

/**
 * An author's photo, with its licence as the image title. A photo whose licence asks for a credit carries a
 * small © linking to its Commons page (photographer and licence there and in the tooltip; CC BY 4.0 §3(a)(2)).
 * `href` makes the photo a link, out of the tab order: the author's name beside it is the same link. Pass it
 * instead of wrapping AuthorPhoto in a Link: the © is a link too, and links cannot nest.
 * `portrait`: the large rounded rectangle of the author's own page (`size` is then its widest, 144).
 */
export function AuthorPhoto({ person, size = 80, href, portrait }: { person: Person; size?: number; href?: string; portrait?: boolean }) {
  const [name] = useNames().person(person);
  const t = useT();
  const ph = person.profile?.photo;
  if (!ph?.url) return null;
  const img = (
    // a photo that fails to load is reported; the initial takes its place
    <ExternalImg
      src={ph.copy ? coverSrc(ph.copy, size > 64 ? 256 : 128) : ph.url}
      srcSet={ph.copy ? coverSrcSet(ph.copy) : undefined}
      sizes={`${size}px`}
      decoding="async"
      kind="photo"
      fallback={portrait ? <PortraitLetter name={person.name_rom ?? name} /> : <Avatar name={person.name_rom ?? name} size="lg" />}
      entity={{ type: "person", id: person.id }}
      alt={t(`Photo of ${name}`, `${name}-এর ছবি`)}
      title={ph.license ?? undefined}
      width={size}
      height={portrait ? size * 1.25 : size}
      loading={portrait ? "eager" : "lazy"}
      className={portrait ? `block bg-surface-2 object-cover object-top ${portraitFrame}` : portraitClass}
      style={portrait ? undefined : { width: size, height: size }}
    />
  );
  const photo = href ? (
    <Link href={href} className="block rounded-full" tabIndex={-1} aria-hidden>
      {img}
    </Link>
  ) : (
    img
  );
  if (!ph.credit || !ph.page) return photo;
  const credit = t(`Photo: ${ph.artist ?? "Wikimedia Commons"} · ${ph.license ?? ""}`, `ছবি: ${ph.artist ?? "উইকিমিডিয়া কমন্স"} · ${ph.license ?? ""}`);
  return (
    <span className="relative inline-block shrink-0" style={portrait ? undefined : { width: size, height: size }}>
      {photo}
      <a
        href={ph.page}
        target="_blank"
        rel="noopener noreferrer license"
        title={credit}
        aria-label={credit}
        className={`absolute grid ${portrait ? "bottom-1.5 right-1.5" : "bottom-0 right-0"} size-4 place-items-center rounded-full bg-surface text-[9px] leading-none text-ink-soft/70 ring-1 ring-line hover:text-ink`}
      >
        ©
      </a>
    </span>
  );
}
