"use client";

import {
  Check, ChevronsUpDown, Drama, ExternalLink, Search, Star, Tag, UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookActions } from "@/components/book-actions";
import { CatalogCover } from "@/components/catalog/catalog-cover";

import { KindBadge, SeriesLines, WorkStructure } from "@/components/catalog/work-structure";
import { useLang, useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { isReading, useLibrary } from "@/components/library-store";
import { LogSheet } from "@/components/log/log-sheet";
import { capsOf } from "@/lib/book-types";
import { type AnyLog, nameOf } from "@/components/log/review-card";
import { useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { Sheet } from "@/components/sheet";
import { Accordion, Avatar, BackButton, Badge, Card, Chip, Rail, motionOK, searchField } from "@/components/ui";
import { bookFromRelated, bookFromWork } from "@/lib/catalog-book";
import { rememberContents } from "@/lib/collection-contents";
import { subjectTitle } from "@/lib/catalog-subjects";
import { GenreChips } from "@/components/catalog/genre-ui";
import { bookGenres } from "@/lib/genres";
import { authorHref, bookHref, publisherHref } from "@/lib/links";
import { audiobooksFor } from "@/lib/mock/audio";
import { AudioRow } from "@/components/audio/audio-row";
import { ReadersSay } from "@/components/catalog/readers-say";
import { clubs } from "@/lib/mock/clubs";
import { characters } from "@/lib/mock/fandom";
import { friendLogs, reviewsFor } from "@/lib/mock/logs";
import { rememberBook } from "@/lib/mock-data";
import type { AuthorAbout, Edition, Offer, RelatedWork, Translation, Trivia, Work } from "@/server/catalog/db";
import { WorkTrivia } from "@/components/catalog/trivia";
import { AboutAuthor } from "@/components/catalog/about-author";
import { BookPieces } from "@/components/catalog/piece-ui";
import { groupNum } from "@/lib/dates";

const FORMAT: Record<string, [string, string]> = {
  hardcover: ["Hardcover", "হার্ডকভার"],
  paperback: ["Paperback", "পেপারব্যাক"],
  ebook: ["eBook", "ই-বুক"],
};
const LANG: Record<string, [string, string]> = {
  bn: ["Bangla", "বাংলা"],
  en: ["English", "ইংরেজি"],
  ar: ["Arabic", "আরবি"],
  ur: ["Urdu", "উর্দু"],
  hi: ["Hindi", "হিন্দি"],
  fa: ["Persian", "ফারসি"],
  sa: ["Sanskrit", "সংস্কৃত"],
  fr: ["French", "ফরাসি"],
  de: ["German", "জার্মান"],
  ru: ["Russian", "রুশ"],
  es: ["Spanish", "স্প্যানিশ"],
  pt: ["Portuguese", "পর্তুগিজ"],
  it: ["Italian", "ইতালীয়"],
  ja: ["Japanese", "জাপানি"],
  zh: ["Chinese", "চীনা"],
  ko: ["Korean", "কোরীয়"],
  tr: ["Turkish", "তুর্কি"],
  el: ["Greek", "গ্রিক"],
  la: ["Latin", "লাতিন"],
  und: ["Language unknown", "ভাষা অজানা"],
};
const ADAPTATION: Record<string, [string, string]> = {
  graphic_novel: ["Graphic novel", "গ্রাফিক নভেল"],
  comic: ["Comic", "কমিক"],
  abridged: ["Abridged", "সংক্ষিপ্ত"],
  dramatization: ["Play", "নাট্যরূপ"],
  young_readers: ["Young readers", "কিশোর সংস্করণ"],
};
const SELLER: Record<string, [string, string]> = { rokomari: ["Rokomari", "রকমারি"] };
const DESC_SOURCE: Record<string, [string, string]> = {
  openlibrary: ["Open Library", "ওপেন লাইব্রেরি"],
  wikipedia: ["Wikipedia", "উইকিপিডিয়া"],
  rokomari: ["Rokomari", "রকমারি"],
  community: ["Readers", "পাঠক"],
};
/** Descriptions written for Boi-O (owner edits, librarians): a credit line, not "Source: …". */
const DESC_BY: Record<string, [string, string]> = {
  author: ["From the author", "লেখকের কাছ থেকে"],
  publisher: ["From the publisher", "প্রকাশকের কাছ থেকে"],
  librarian: ["From the Boi-O librarians", "বই-ও লাইব্রেরিয়ানদের লেখা"],
  // written by Boi-O from facts (catalog/RULES.md "Author profiles and AI summaries"); no source named
  boio: ["Boi-O summary", "বই-ও সারসংক্ষেপ"],
};
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_BN = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
/** The edition picker gets a filter box from this many editions. */
const PICKER_SEARCH = 8;
/** Credit roles, in the order the Credits section lists them. */
const ROLES: [string, [string, string]][] = [
  ["translator", ["Translators", "অনুবাদক"]],
  ["editor", ["Editors", "সম্পাদক"]],
  ["illustrator", ["Illustrators", "চিত্রকর"]],
];
type Person = Work["authors"][number];

/** Language name from a code: our labels first, then the browser's, then the code. */
export function useLangName() {
  const t = useT();
  const { lang } = useLang();
  return (code: string) => {
    if (LANG[code]) return t(...LANG[code]);
    try {
      return new Intl.DisplayNames([lang], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
}

/** Titles compared loosely: case, spacing and punctuation ignored. */
const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

function Heading({ id, children, meta }: { id: string; children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 id={id} className="font-display text-lg font-semibold tracking-tight">
        {children}
      </h2>
      {meta && <span className="text-sm text-ink-soft">{meta}</span>}
    </div>
  );
}

const personHref = (a: { id: string; slug: string | null }) => authorHref(a.slug ?? a.id);
const external = { target: "_blank", rel: "noopener nofollow" } as const;

/** Demo half-star distribution (0.5 … 5) shaped around the average. */
function histogram(avg: number) {
  const w = Array.from({ length: 10 }, (_, i) => Math.exp(-(((i + 1) / 2 - avg) ** 2) / 0.9));
  const max = Math.max(...w);
  return w.map((x) => Math.max(4, Math.round((x / max) * 100)));
}
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

/**
 * The book page: one per work (/book/<slug>). Two layers:
 * - catalog (server-fetched): title, people, editions grouped by translation, adaptations, prices, description;
 * - Boi-O (this browser + demo data), keyed by the work id: shelf/log actions, ratings, reviews,
 *   friends, clubs, characters, audiobook, quote card. Demo enrichment exists for a few works only;
 *   every other work shows empty states.
 * Goodreads model: ratings, reviews and shelves belong to the work, so every edition shares them.
 * An edition only changes what the header shows (cover, publisher, pages, ISBN, price).
 */
export function WorkView({
  work,
  editionId,
  about = [],
  trivia = [],
}: { work: Work; editionId?: string; about?: AuthorAbout[]; trivia?: Trivia[] }) {
  const t = useT();
  const num = useNum();
  const book = useMemo(() => bookFromWork(work), [work]);
  // Lists elsewhere (library, diary, profile) can show this work once the reader has used it.
  useEffect(() => rememberBook(book), [book]);
  // A collection: the log sheet offers to mark the linked books inside as read too.
  useEffect(
    () => rememberContents(work.id, work.contents.flatMap((c) => (c.work ? [bookFromRelated(c.work)] : []))),
    [work.id, work.contents],
  );
  const { follows, logs } = useSocial();
  const { library } = useLibrary();
  const [logOpen, setLogOpen] = useState(false);
  const caps = capsOf(work.type);
  const ed: Edition = work.editions.find((e) => e.id === editionId) ?? work.editions[0];
  const authors = work.authors.filter((a) => a.role === "author");
  const langName = useLangName();
  const groups = work.translations;
  const edGroup = groups.find((g) => g.edition_ids.includes(ed.id));
  // Group only when there is more than one translation and every edition has its group.
  const grouped = groups.length > 1 && work.editions.every((e) => groups.some((g) => g.edition_ids.includes(e.id)));
  // Header credits only the author(s) and, for a translation, this edition's translator(s);
  // everyone else (editors, illustrators, other translations' translators) is under Credits.
  const credits = work.authors.filter((a) => a.role !== "author");
  const allTranslators = credits.filter((a) => a.role === "translator");
  const edTranslators: Person[] = edGroup?.translator_ids.length
    ? allTranslators.filter((a) => edGroup.translator_ids.includes(a.id))
    : !edGroup && allTranslators.length === 1
      ? allTranslators
      : [];
  const moreCredits = credits.length - edTranslators.length;
  // Anthologies (catalog/RULES.md): the header credits the editors, else two authors "and N others";
  // everyone is under Contributors.
  const editors = work.anthology ? credits.filter((a) => a.role === "editor") : [];
  const openContributors = () => {
    const box = document.getElementById("w-contributors");
    const d = box?.querySelector("details");
    if (d) d.open = true;
    box?.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
  };
  const personLinks = (list: Person[]) =>
    list.map((a, i) => (
      <span key={a.id}>
        {i > 0 && ", "}
        <Link href={personHref(a)} className="underline-offset-4 hover:underline">
          {a.name}
        </Link>
      </span>
    ));
  const [pickerOpen, setPickerOpen] = useState(false);
  // "+N more": open the Credits accordion (a native <details>) and bring it into view.
  const openCredits = () => {
    const box = document.getElementById("w-credits");
    const d = box?.querySelector("details");
    if (d) d.open = true;
    box?.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
  };
  // Translated works: "Original language: Korean · Original title: 채식주의자" (title only when it differs).
  const foreign = Boolean(work.orig_lang && work.orig_lang !== "bn" && work.orig_lang !== "und");
  const showOrig = Boolean(work.orig_title && norm(work.orig_title) !== norm(work.title));
  // The romanized line would only repeat the original title in lower case.
  const showRom =
    work.title_rom && norm(work.title_rom) !== norm(work.title) && !(showOrig && norm(work.title_rom) === norm(work.orig_title!));
  const workHref = bookHref(work.slug ?? work.id);
  const authorLine = authors.map((a) => a.name).join(", ");
  const friends = [
    ...new Map(friendLogs.filter((l) => l.bookId === work.id && follows[l.handle] === "following").map((l) => [l.handle, l])).values(),
  ];
  const mine: AnyLog[] = logs.filter((l) => l.bookId === work.id && l.review).map((l) => ({ ...l, handle: "me" }));
  const reviews: AnyLog[] = [...mine, ...reviewsFor(work.id)];
  const readingNow = book.readingNow + (isReading(library[work.id]) ? 1 : 0);
  const many = work.editions.length > 1;
  const genres = useMemo(() => bookGenres(work.subjects, book.genres), [work.subjects, book.genres]);
  const recordings = audiobooksFor(work.id);
  const fmt = (e: Edition) =>
    [e.format && FORMAT[e.format] ? t(...FORMAT[e.format]) : null, e.pub_year ? num(e.pub_year) : null, e.publisher]
      .filter(Boolean)
      .join(" · ");
  const taka = (p: string) => `৳${num(Number(p).toFixed(0))}`;
  const asOf = (d: string | null) => {
    const m = d && /^(\d{4})-(\d{2})/.exec(d);
    if (!m) return null;
    const i = Number(m[2]) - 1;
    return t(`as of ${MONTHS_EN[i]} ${m[1]}`, `${MONTHS_BN[i]} ${num(m[1])} অনুযায়ী`);
  };

  return (
    <>
      <BackButton />

      <header className="relative overflow-hidden pb-2">
        <Lotus className="pointer-events-none absolute -right-16 -top-12 size-64 text-marigold opacity-15" />
        <div className="relative flex items-end gap-4">
        <CatalogCover id={work.id} title={ed.title} author={authorLine} url={ed.cover_url} size="md" />
        <div className="min-w-0 flex-1 pb-1">
          <h1 className="break-words font-serif text-3xl leading-tight">{work.title}</h1>
          {(work.kind !== "single" || work.type !== "book") && (
            <p className="mt-1 flex flex-wrap gap-1">
              <KindBadge work={work} />
            </p>
          )}
          {showRom && <p className="text-sm text-ink-soft">{work.title_rom}</p>}
          {foreign ? (
            <p className="text-sm text-ink-soft">
              {t("Original language: ", "মূল ভাষা: ")}
              <span className="text-ink">{langName(work.orig_lang!)}</span>
              {showOrig && (
                <>
                  {" · "}
                  {t("Original title: ", "মূল নাম: ")}
                  <span className="italic text-ink">{work.orig_title}</span>
                </>
              )}
            </p>
          ) : (
            showOrig && (
              <p className="text-sm text-ink-soft">
                {t("Original title: ", "মূল নাম: ")}
                <span className="italic text-ink">{work.orig_title}</span>
              </p>
            )
          )}
          <p className="mt-1 font-medium text-forest">
            {!authors.length ? (
              t("Unknown author", "লেখক অজানা")
            ) : !work.anthology ? (
              personLinks(authors)
            ) : editors.length ? (
              <>
                {t("Edited by ", "সম্পাদনা: ")}
                {personLinks(editors.slice(0, 2))}
                {editors.length > 2 && t(` +${editors.length - 2}`, ` + আরও ${num(editors.length - 2)} জন`)}
              </>
            ) : (
              <>
                {personLinks(authors.slice(0, 2))}
                <button
                  type="button"
                  onClick={openContributors}
                  aria-controls="w-contributors"
                  className="ml-1 inline-flex min-h-9 items-center rounded-full font-medium text-forest underline-offset-4 hover:underline"
                >
                  {t(`and ${num(authors.length - 2)} others`, `সহ আরও ${num(authors.length - 2)} জন`)}
                </button>
              </>
            )}
          </p>
          {(edTranslators.length > 0 || moreCredits > 0) && (
            <p className="text-sm text-ink-soft">
              {edTranslators.length > 0 && (
                <span>
                  {t("Translated by ", "অনুবাদ: ")}
                  {edTranslators.slice(0, 2).map((o, i) => (
                    <span key={o.id}>
                      {i > 0 && ", "}
                      <Link href={personHref(o)} className="text-ink underline-offset-4 hover:underline">
                        {o.name}
                      </Link>
                    </span>
                  ))}
                </span>
              )}
              {moreCredits > 0 && (
                <button
                  type="button"
                  onClick={openCredits}
                  aria-controls="w-credits"
                  className={`inline-flex min-h-9 items-center rounded-full font-medium text-forest underline-offset-4 hover:underline ${edTranslators.length ? "ml-2" : ""}`}
                >
                  {edTranslators.length
                    ? t(`+${num(moreCredits)} more`, `+ আরও ${num(moreCredits)} জন`)
                    : t(`${num(moreCredits)} more ${moreCredits === 1 ? "credit" : "credits"}`, `আরও ${num(moreCredits)} জনের অবদান`)}
                </button>
              )}
            </p>
          )}
          <p className="mt-1 text-sm text-ink-soft">
            {[
              work.first_year ? t(`First published ${num(work.first_year)}`, `প্রথম প্রকাশ ${num(work.first_year)}`) : null,
              ed.pages ? `${num(ed.pages)} ${t("pages", "পৃষ্ঠা")}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <SeriesLines work={work} />
          {work.adapted_from.map((o) => (
            <p key={o.id} className="mt-1 text-sm text-ink-soft">
              {t("Adapted from ", "")}
              <Link href={bookHref(o.slug ?? o.id)} className="font-medium text-forest underline-offset-4 hover:underline">
                {o.title}
              </Link>
              {t("", " অবলম্বনে")}
            </p>
          ))}
          {readingNow > 0 && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink">
              <span className="size-2 rounded-full bg-lime ring-2 ring-forest/30" aria-hidden />
              {t(`${num(groupNum(readingNow))} reading now`, `${num(readingNow)} জন এখন পড়ছেন`)}
            </p>
          )}
        </div>
        </div>
        <GenreChips genres={genres} className="relative mt-3" />
      </header>

      <div className="mt-4">
        <BookActions book={book} caps={caps} />
      </div>

      {many && (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          className="mt-2 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line-strong/60 bg-surface px-3 text-left text-sm text-ink shadow-xs hover:bg-surface-2"
        >
          <span className="shrink-0 text-ink-soft">{t("Edition", "সংস্করণ")}</span>
          <span className="truncate font-medium">{fmt(ed) || ed.title}</span>
          <span className="shrink-0 text-ink-soft">
            {num(work.editions.indexOf(ed) + 1)}/{num(work.editions.length)}
          </span>
          <ChevronsUpDown size={16} className="shrink-0 text-forest" aria-hidden />
        </button>
      )}
      {many && (
        <EditionPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          work={work}
          ed={ed}
          grouped={grouped}
          href={(e) => `${workHref}?edition=${e.id}`}
        />
      )}

      <Price ed={ed} taka={taka} asOf={asOf} />

      {work.description ? (
        <Description work={work} />
      ) : (
        book.blurb && (
          <section aria-labelledby="w-about" className="mt-8">
            <Heading id="w-about">{t("About this book", "বইটি সম্পর্কে")}</Heading>
            <p className="font-serif leading-relaxed text-ink">{book.blurb}</p>
          </section>
        )
      )}
      <WorkTrivia items={trivia} />
      {/* Shared across editions */}
      {caps.rate && (
      <section aria-labelledby="w-rat" className="mt-8">
        <Heading
          id="w-rat"
          meta={many ? t(`all ${num(work.editions.length)} editions`, `${num(work.editions.length)}টি সংস্করণ মিলিয়ে`) : undefined}
        >
          {t("Ratings", "রেটিং")}
        </Heading>
        {book.ratings > 0 ? (
          <div className="flex items-end gap-3">
            <span className="pb-0.5 text-gold" aria-hidden>
              ★
            </span>
            <div
              role="img"
              aria-label={t(`Average ${book.rating.toFixed(1)} out of 5`, `গড় ${num(book.rating.toFixed(1))} / ৫`)}
              className="flex h-14 flex-1 items-end gap-1"
            >
              {histogram(book.rating).map((h, i) => (
                <span key={i} className="flex-1 rounded-t-sm bg-gold/70" style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="flex flex-col items-end">
              <span className="font-display text-2xl font-semibold tabular-nums">{num(book.rating.toFixed(1))}</span>
              <Stars value={book.rating} size={11} />
              <span className="text-2xs text-ink-soft">
                {num(compact(book.ratings))} {t("readers", "পাঠক")}
              </span>
            </div>
          </div>
        ) : (
          <Card className="flex items-center gap-3 px-4 py-4">
            <Star className="text-gold" size={22} aria-hidden />
            <p className="text-sm text-ink-soft">
              {t("No ratings yet. Be the first to rate it.", "এখনো রেটিং নেই। প্রথম রেটিং দিন।")}
            </p>
          </Card>
        )}
      </section>

      )}

      <Extras book={book} />

      {caps.log && friends.length > 0 && (
        <section aria-labelledby="w-fr" className="mt-8">
          <Heading id="w-fr">{t("Friends who read it", "বন্ধুরা যারা পড়েছেন")}</Heading>
          <ul className="flex flex-wrap gap-4">
            {friends.map((f) => (
              <li key={f.handle}>
                <Link
                  href={f.review ? `/review/${f.id}` : `/u/${f.handle}`}
                  className="flex min-w-14 flex-col items-center gap-1 rounded-xl p-1 text-xs hover:bg-surface-2"
                >
                  <Avatar name={nameOf(f.handle)} size="md" />
                  <span className="max-w-16 truncate text-ink">{nameOf(f.handle)}</span>
                  {f.rating ? <Stars value={f.rating} size={10} /> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AboutAuthor authors={about} editors={work.anthology} />

      <Card className="mt-6 px-4">
        <Accordion title={t("Edition details", "সংস্করণের তথ্য")} defaultOpen>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt>{t("Title", "নাম")}</dt>
            <dd className="text-ink">
              {ed.title}
              {ed.subtitle ? `: ${ed.subtitle}` : ""}
            </dd>
            {ed.publisher && (
              <>
                <dt>{t("Publisher", "প্রকাশক")}</dt>
                <dd>
                  {ed.publisher_id ? (
                    <Link href={publisherHref(ed.publisher_slug ?? ed.publisher_id)} className="font-medium text-forest underline-offset-4 hover:underline">
                      {ed.publisher}
                    </Link>
                  ) : (
                    <span className="text-ink">{ed.publisher}</span>
                  )}
                  {ed.self_published && <span className="text-ink-soft"> · {t("Self-published", "লেখক নিজে প্রকাশিত")}</span>}
                </dd>
              </>
            )}
            {ed.edition_stmt && (
              <>
                <dt>{t("Edition", "সংস্করণ")}</dt>
                <dd className="text-ink">{ed.edition_stmt}</dd>
              </>
            )}
            {ed.format && FORMAT[ed.format] && (
              <>
                <dt>{t("Format", "ধরন")}</dt>
                <dd className="text-ink">{t(...FORMAT[ed.format])}</dd>
              </>
            )}
            {ed.lang && (
              <>
                <dt>{t("Language", "ভাষা")}</dt>
                <dd className="text-ink">{langName(ed.lang)}</dd>
              </>
            )}
            {ed.isbn13 && (
              <>
                <dt>ISBN</dt>
                <dd className="font-mono text-ink">{ed.isbn13}</dd>
              </>
            )}
            {work.subjects.length > 0 && (
              <>
                <dt>{t("Subjects", "বিষয়")}</dt>
                <dd className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
                  {work.subjects.map((s) => (
                    <Link key={s} href={`/browse?subject=${encodeURIComponent(s)}`} className="text-ink-soft underline-offset-4 hover:text-forest hover:underline">
                      {t(...subjectTitle(s))}
                    </Link>
                  ))}
                </dd>
              </>
            )}
            {!ed.isbn13 && ed.claimed_isbns.length > 0 && (
              <>
                <dt>ISBN</dt>
                <dd className="text-ink">
                  <span className="font-mono">{ed.claimed_isbns.join(", ")}</span>{" "}
                  <Badge tone="gold">{t("shared with other books", "অন্য বইয়েও ব্যবহৃত")}</Badge>
                </dd>
              </>
            )}
          </dl>
        </Accordion>
        {work.anthology && (
          <div id="w-contributors" className="scroll-mt-20">
            <Accordion title={t("Contributors", "লেখকসূচি")} meta={num(authors.length)}>
              <ul className="flex flex-col gap-1 text-sm">
                {authors.map((a) => (
                  <li key={a.id}>
                    <Link href={personHref(a)} className="font-medium text-forest underline-offset-4 hover:underline">
                      {a.name}
                    </Link>
                    {a.alt && <span className="text-ink-soft"> · {a.alt}</span>}
                  </li>
                ))}
              </ul>
            </Accordion>
          </div>
        )}
        {credits.length > 0 && (
          <div id="w-credits" className="scroll-mt-20">
            <Accordion title={t("Credits", "অবদান")} meta={num(credits.length)}>
              <Credits people={credits} current={edTranslators} />
            </Accordion>
          </div>
        )}
      </Card>

      {many && (
        <EditionRail
          work={work}
          ed={ed}
          grouped={grouped}
          href={(e) => `${workHref}?edition=${e.id}`}
          onAll={() => setPickerOpen(true)}
        />
      )}

      <WorkStructure work={work} />
      <BookPieces pieces={work.pieces} />

      {recordings.length > 0 && (
        <section aria-labelledby="w-audio" className="mt-8">
          <Heading id="w-audio" meta={num(recordings.length)}>
            {t("Audiobooks", "অডিওবুক")}
          </Heading>
          <ul className="divide-y divide-line">
            {recordings.map((r) => (
              <li key={r.id}>
                <AudioRow audioId={r.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {work.adaptations.length > 0 && (
        <section aria-labelledby="w-adapt" className="mt-8">
          <Heading id="w-adapt" meta={num(work.adaptations.length)}>
            {t("Adaptations", "রূপান্তর")}
          </Heading>
          <ul className="divide-y divide-line">
            {work.adaptations.map((a) => (
              <AdaptationRow key={a.id} a={a} />
            ))}
          </ul>
        </section>
      )}

      {/* Reviews and highlights, shared across editions; only what the book's type allows */}
      {caps.review && (
        <ReadersSay
          workId={work.id}
          workHref={workHref}
          reviews={reviews}
          onWrite={() => setLogOpen(true)}
          note={many ? t("Reviews of any edition appear here.", "যেকোনো সংস্করণের রিভিউ এখানে দেখা যাবে।") : undefined}
          highlights={caps.highlight}
        />
      )}

      <LogSheet open={logOpen} onClose={() => setLogOpen(false)} bookId={book.id} />
    </>
  );
}

/** Boi-O extras that exist for some works only: quote card, audiobook, characters, clubs reading it. */
function Extras({ book }: { book: ReturnType<typeof bookFromWork> }) {
  const t = useT();
  const cast = characters.filter((c) => c.books.includes(book.id));
  const reading = clubs.filter((c) => c.bookId === book.id);
  const links = [
    ...cast.map((c) => ({ href: `/characters/${c.id}`, label: t(c.nameAlt, c.name), icon: Drama })),
    ...reading.map((c) => ({ href: `/clubs/${c.id}`, label: c.name, icon: UsersRound })),
  ];
  if (links.length === 0) return null;
  return (
    <ul className="mt-6 flex flex-wrap gap-2" aria-label={t("More with this book", "এই বই নিয়ে আরও")}>
      {links.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 text-sm text-ink transition-colors hover:bg-surface-2"
          >
            <Icon size={15} className="text-forest" aria-hidden /> {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Bangla translation — X", "English · original" … for a translation group. */
function useGroupLabel(work: Work) {
  const t = useT();
  const langName = useLangName();
  return (g: Translation) => {
    const language = langName(g.lang);
    if (g.is_original) return t(`${language} · original`, `${language} · মূল`);
    // No translator: unknown, unless the work's original language is itself unknown.
    if (!g.translators) return g.lang === "und" || !work.orig_lang ? language : t(`${language} · translator unknown`, `${language} · অনুবাদক অজানা`);
    if (g.lang === "und") return `${language} — ${g.translators}`;
    return t(`${language} translation — ${g.translators}`, `${language} অনুবাদ — ${g.translators}`);
  };
}

/** Everyone credited besides the authors, grouped by role. This edition's translators come first. */
function Credits({ people, current }: { people: Person[]; current: Person[] }) {
  const t = useT();
  const num = useNum();
  const mine = new Set(current.map((p) => p.id));
  const known = new Set(ROLES.map(([r]) => r));
  const groups: [string, Person[]][] = [
    ...ROLES.map(([r, label]) => [t(...label), people.filter((p) => p.role === r)] as [string, Person[]]),
    [t("Other", "অন্যান্য"), people.filter((p) => !known.has(p.role))],
  ];
  return (
    <dl className="flex flex-col gap-3">
      {groups
        .filter(([, list]) => list.length > 0)
        .map(([label, list]) => (
          <div key={label}>
            <dt className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">
              {label} <span className="font-normal tabular-nums">{num(list.length)}</span>
            </dt>
            <dd className="flex flex-wrap gap-x-1 gap-y-1 text-sm">
              {[...list.filter((p) => mine.has(p.id)), ...list.filter((p) => !mine.has(p.id))].map((p, i) => (
                <span key={`${p.id}-${p.role}`}>
                  <Link
                    href={personHref(p)}
                    className={`underline-offset-4 hover:underline ${mine.has(p.id) ? "font-medium text-forest" : "text-ink"}`}
                    title={mine.has(p.id) ? t("This edition", "এই সংস্করণ") : undefined}
                  >
                    {p.name}
                  </Link>
                  {i < list.length - 1 && <span aria-hidden>,</span>}
                </span>
              ))}
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** "978-984-…-1234" → "…1234": enough to tell editions apart. */
const isbnTail = (e: Edition) => {
  const i = e.isbn13 ?? e.claimed_isbns[0];
  return i ? `ISBN …${i.replace(/[^0-9Xx]/g, "").slice(-5)}` : null;
};

/**
 * Edition switcher: bottom sheet on mobile, dialog on desktop. Editions grouped by translation
 * (when the work has several), filterable by publisher, year, translator or ISBN once there are many.
 * Picking one sets ?edition= (same URL as before) and closes the sheet.
 */
function EditionPicker({
  open,
  onClose,
  work,
  ed,
  grouped,
  href,
}: {
  open: boolean;
  onClose: () => void;
  work: Work;
  ed: Edition;
  grouped: boolean;
  href: (e: Edition) => string;
}) {
  const t = useT();
  const num = useNum();
  const langName = useLangName();
  const label = useGroupLabel(work);
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(work.editions.map((e) => [e.id, e])), [work.editions]);
  const sections: { key: string; title: string | null; eds: Edition[]; hay: string }[] = grouped
    ? work.translations.map((g) => ({
        key: `${g.lang}-${g.translator_ids.join(",")}`,
        title: label(g),
        eds: g.edition_ids.map((id) => byId.get(id)).filter((e): e is Edition => Boolean(e)),
        hay: `${g.translators} ${langName(g.lang)}`,
      }))
    : [{ key: "all", title: null, eds: work.editions, hay: "" }];
  const needle = norm(q);
  const match = (e: Edition, hay: string) =>
    !needle ||
    norm([hay, e.title, e.publisher, e.pub_year, e.isbn13, ...e.claimed_isbns, e.format && FORMAT[e.format]?.join(" "), e.lang && langName(e.lang)].join(" ")).includes(
      needle,
    );
  const filtered = sections.map((s) => ({ ...s, eds: s.eds.filter((e) => match(e, s.hay)) })).filter((s) => s.eds.length > 0);
  const count = filtered.reduce((n, s) => n + s.eds.length, 0);

  return (
    <Sheet open={open} onClose={onClose} title={t(`Editions · ${num(work.editions.length)}`, `সংস্করণ · ${num(work.editions.length)}টি`)}>
      {work.editions.length >= PICKER_SEARCH && (
        <div className="relative mb-3">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Publisher, year, translator, ISBN", "প্রকাশক, সাল, অনুবাদক, ISBN")}
            aria-label={t("Filter editions", "সংস্করণ খুঁজুন")}
            className={searchField}
          />
        </div>
      )}
      <div className="-mx-2 max-h-[60dvh] overflow-y-auto overscroll-contain px-2" aria-live="polite">
        {count === 0 ? (
          <p className="py-6 text-center text-sm text-ink-soft">{t("No edition matches", "কোনো সংস্করণ মেলেনি")}</p>
        ) : (
          filtered.map((s) => (
            <section key={s.key} aria-label={s.title ?? undefined} className="mb-2">
              {s.title && (
                <h3 className="sticky top-0 z-10 flex items-baseline justify-between gap-2 bg-surface py-2 text-xs font-semibold text-ink-soft">
                  <span className="truncate">{s.title}</span>
                  <span className="shrink-0 font-normal tabular-nums">{num(s.eds.length)}</span>
                </h3>
              )}
              <ul className="divide-y divide-line">
                {s.eds.map((e) => {
                  const current = e.id === ed.id;
                  return (
                    <li key={e.id}>
                      <Link
                        href={href(e)}
                        replace
                        scroll={false}
                        onClick={onClose}
                        aria-current={current ? "true" : undefined}
                        className={`flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2 ${current ? "bg-forest-soft/60" : ""}`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {[e.publisher, e.pub_year ? num(e.pub_year) : null].filter(Boolean).join(" · ") || t("Details unknown", "তথ্য অজানা")}
                          </p>
                          <p className="truncate text-xs text-ink-soft">
                            {[
                              e.format && FORMAT[e.format] ? t(...FORMAT[e.format]) : null,
                              !grouped && e.lang ? langName(e.lang) : null,
                              e.pages ? `${num(e.pages)} ${t("pages", "পৃষ্ঠা")}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                            {isbnTail(e) && <span className="font-mono"> · {isbnTail(e)}</span>}
                          </p>
                          {norm(e.title) !== norm(work.title) && <p className="truncate font-serif text-xs text-ink-soft">{e.title}</p>}
                        </div>
                        {current && <Check size={18} className="shrink-0 text-forest" aria-label={t("Showing", "দেখানো হচ্ছে")} />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </Sheet>
  );
}

/**
 * Editions as a sideways rail of cards that moves one card at a time (D-028): cover, publisher,
 * year, format, language. The edition being viewed is marked and scrolled into view; tapping a
 * card shows it (same ?edition= URL as the picker). Several translations: a chip per translation
 * filters the rail. "All" opens the searchable picker.
 */
function EditionRail({
  work,
  ed,
  grouped,
  href,
  onAll,
}: {
  work: Work;
  ed: Edition;
  grouped: boolean;
  href: (e: Edition) => string;
  onAll: () => void;
}) {
  const t = useT();
  const num = useNum();
  const langName = useLangName();
  const label = useGroupLabel(work);
  const groups = grouped ? work.translations : [];
  const keyOf = (g: Translation) => `${g.lang}-${g.translator_ids.join(",")}`;
  const edGroup = groups.find((g) => g.edition_ids.includes(ed.id));
  const [pick, setPick] = useState<string | null>(edGroup ? keyOf(edGroup) : null);
  const group = groups.find((g) => keyOf(g) === pick);
  const list = group ? work.editions.filter((e) => group.edition_ids.includes(e.id)) : work.editions;
  const box = useRef<HTMLDivElement>(null);

  // Bring the edition being viewed into view inside the rail (not the page).
  useEffect(() => {
    const card = box.current?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    const rail = card?.parentElement;
    if (!card || !rail) return;
    const pad = parseFloat(getComputedStyle(rail).scrollPaddingLeft) || 0;
    rail.scrollLeft += card.getBoundingClientRect().left - rail.getBoundingClientRect().left - pad;
  }, [ed.id, pick]);

  return (
    <section aria-labelledby="w-ed" id="w-editions" className="mt-8 scroll-mt-20">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="w-ed" className="font-display text-lg font-semibold tracking-tight">
          {t("Editions", "সংস্করণ")} <span className="text-sm font-normal tabular-nums text-ink-soft">{num(work.editions.length)}</span>
        </h2>
        <button type="button" onClick={onAll} aria-haspopup="dialog" className="min-h-9 rounded-full text-sm font-semibold text-forest underline-offset-4 hover:underline">
          {t("All", "সব")}
        </button>
      </div>
      {groups.length > 1 && (
        <Rail as="div" role="group" label={t("Translations", "অনুবাদ")} className="mb-3 gap-2 pb-1">
          <Chip active={!group} onClick={() => setPick(null)}>
            {t("All", "সব")} <span className="tabular-nums opacity-70">{num(work.editions.length)}</span>
          </Chip>
          {groups.map((g) => (
            <Chip key={keyOf(g)} active={pick === keyOf(g)} onClick={() => setPick(keyOf(g))}>
              <span className="max-w-56 truncate">{label(g)}</span> <span className="tabular-nums opacity-70">{num(g.edition_ids.length)}</span>
            </Chip>
          ))}
        </Rail>
      )}
      <div ref={box}>
        <Rail step="card" label={t("Editions", "সংস্করণ")} className="gap-3 pb-2 pt-1">
          {list.map((e) => {
            const current = e.id === ed.id;
            return (
              <li key={e.id} className="w-36 shrink-0">
                <Link
                  href={href(e)}
                  replace
                  scroll={false}
                  aria-current={current ? "true" : undefined}
                  className={`group flex h-full flex-col gap-2 rounded-2xl border p-2.5 transition-colors ${
                    current ? "border-forest bg-forest-soft/60" : "border-line bg-surface hover:border-line-strong hover:bg-surface-2"
                  }`}
                >
                  <span className="relative block">
                    <CatalogCover id={work.id} title={e.title} author={work.authors[0]?.name ?? ""} url={e.cover_url} fill />
                    {current && (
                      <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-forest px-2 py-0.5 text-2xs font-semibold text-on-forest shadow">
                        <Check size={11} aria-hidden /> {t("Viewing", "দেখছেন")}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 block text-sm font-medium leading-snug text-ink">
                      {e.publisher ?? t("Publisher unknown", "প্রকাশক অজানা")}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-soft">
                      {[e.pub_year ? num(e.pub_year) : null, e.format && FORMAT[e.format] ? t(...FORMAT[e.format]) : null].filter(Boolean).join(" · ") ||
                        t("Year unknown", "সাল অজানা")}
                    </span>
                    {e.lang && <span className="block truncate text-xs text-ink-soft">{langName(e.lang)}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </Rail>
      </div>
    </section>
  );
}

function AdaptationRow({ a }: { a: RelatedWork }) {
  const t = useT();
  return (
    <li>
      <Link href={bookHref(a.slug ?? a.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
        <CatalogCover id={a.id} title={a.title} author={a.authors ?? ""} url={a.cover_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-serif leading-snug">{a.title}</p>
          {a.authors && <p className="truncate text-sm text-forest">{a.authors}</p>}
          {a.detail && ADAPTATION[a.detail] && (
            <p className="mt-1">
              <Badge tone="gold">{t(...ADAPTATION[a.detail])}</Badge>
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}

/** Where to buy the selected edition, or its list price. Prices go stale, so say when we saw them. */
function Price({ ed, taka, asOf }: { ed: Edition; taka: (p: string) => string; asOf: (d: string | null) => string | null }) {
  const t = useT();
  const offers = ed.offers.filter((o): o is Offer & { price_bdt: string } => Boolean(o.price_bdt));
  if (offers.length === 0 && !ed.price_bdt) return null;
  const note = (d: string | null) => {
    const when = asOf(d);
    return (
      <p className="text-2xs text-ink-soft">
        {t("Price may be out of date", "দাম পরিবর্তিত হতে পারে")}
        {when ? ` · ${when}` : ""}
      </p>
    );
  };

  return (
    <Card className="mt-4 flex flex-col divide-y divide-line px-4">
      {offers.length > 0
        ? offers.map((o) => {
            const seller = SELLER[o.seller] ? t(...SELLER[o.seller]) : o.seller;
            return (
              <div key={o.seller} className="flex min-h-14 items-center gap-3 py-3">
                <Tag size={18} className="shrink-0 text-forest" aria-hidden />
                <div className="min-w-0 flex-1">
                  {o.url ? (
                    <a href={o.url} {...external} className="inline-flex items-center gap-1 font-medium text-forest underline-offset-4 hover:underline">
                      {t(`${taka(o.price_bdt)} on ${seller}`, `${seller}-এ ${taka(o.price_bdt)}`)}
                      <ExternalLink size={14} aria-hidden />
                      <span className="sr-only">{t("(opens in a new tab)", "(নতুন ট্যাবে খুলবে)")}</span>
                    </a>
                  ) : (
                    <p className="font-medium">{taka(o.price_bdt)}</p>
                  )}
                  {note(o.seen_at)}
                </div>
              </div>
            );
          })
        : ed.price_bdt && (
            <div className="flex min-h-14 items-center gap-3 py-3">
              <Tag size={18} className="shrink-0 text-forest" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  <span className="text-ink-soft">{t("List price", "মুদ্রিত মূল্য")}</span> {taka(ed.price_bdt)}
                </p>
                {note(ed.price_date)}
              </div>
            </div>
          )}
    </Card>
  );
}

/** Work description, clamped with "More", with attribution to its source. */
function Description({ work }: { work: Work }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { lang } = useLang();
  // a Boi-O summary has both languages: description (Bangla) and description_en
  const text = (work.description_source === "boio" && lang === "en" && work.description_en ? work.description_en : work.description) ?? "";
  const long = text.length > 280;
  const s = work.description_source;
  const src = !s ? null : DESC_BY[s] ? t(...DESC_BY[s]) : t("Source: ", "উৎস: ") + (DESC_SOURCE[s] ? t(...DESC_SOURCE[s]) : s);
  return (
    <section aria-labelledby="w-about" className="mt-8">
      <Heading id="w-about">{t("About this book", "বইটি সম্পর্কে")}</Heading>
      <p className={`whitespace-pre-line leading-relaxed text-ink ${long && !open ? "line-clamp-4" : ""}`}>{text}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        {src ? (
          work.description_url ? (
            <a href={work.description_url} {...external} className="text-xs text-ink-soft underline-offset-4 hover:underline">
              {src}
              <ExternalLink size={12} aria-hidden className="ml-1 inline" />
              <span className="sr-only">{t("(opens in a new tab)", "(নতুন ট্যাবে খুলবে)")}</span>
            </a>
          ) : (
            <span className="text-xs text-ink-soft">{src}</span>
          )
        ) : (
          <span />
        )}
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="min-h-9 rounded-full px-2 text-sm font-semibold text-forest underline-offset-4 hover:underline"
          >
            {open ? t("Less", "কম") : t("More", "আরও")}
          </button>
        )}
      </div>
    </section>
  );
}
