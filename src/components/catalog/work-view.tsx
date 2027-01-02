"use client";

import { By, PersonName, useNames } from "@/components/names";
import {
  Check, ChevronsUpDown, ExternalLink, Search, Star,
} from "lucide-react";
import Link from "@/components/link";
import { useEffect, useMemo, useState } from "react";
import { BookActions } from "@/components/book-actions";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { CoverButton } from "@/components/catalog/cover-button";
import { clothFor } from "@/lib/cloth";
import { ExternalImg } from "@/components/external-media";
import type { CastPerson } from "@/lib/characters";
import { coverSrc } from "@/lib/cover-src";

import { SUGGEST_EDIT_ID } from "@/components/catalog/page-actions";
import { KindBadge, SeriesLines, WorkStructure } from "@/components/catalog/work-structure";
import { useLang, useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { isReading, useLibrary } from "@/components/library-store";
import { ShelfRail } from "@/components/shelf/shelf-rail";
import { ReviewSheet } from "@/components/log/sheets";
import { capsOf } from "@/lib/book-types";
import { type AnyLog } from "@/components/log/review-card";
import { Stars } from "@/components/stars";
import { Sheet } from "@/components/sheet";
import { Accordion, BackButton, Badge, Card, motionOK, searchField } from "@/components/ui";
import { bookFromRelated, bookFromWork } from "@/lib/catalog-book";
import { rememberContents } from "@/lib/collection-contents";
import { GenreChips } from "@/components/catalog/genre-ui";
import { TopicChips } from "@/components/catalog/topic-chips";
import type { TopicRef } from "@/lib/topic-ref";
import { bookGenres, NO_BANGLA_MARK } from "@/lib/genres";
import { authorHref, bookHref, publisherHref } from "@/lib/links";
import { audiobooksFor } from "@/lib/mock/audio";
import { AudioRow } from "@/components/audio/audio-row";
import { BookReaders } from "@/components/catalog/book-readers";
import { BookGroups } from "@/components/groups/book-groups";
import { ReadersSay } from "@/components/catalog/readers-say";
import type { WorkStats } from "@/server/reader/library";
import { rememberBook } from "@/lib/mock-data";
import type { AuthorAbout, Edition, RelatedWork, Trivia, Work } from "@/server/catalog/db";
import { EditionCovers } from "@/components/catalog/edition-covers";
import { WorkVolumes } from "@/components/catalog/work-volumes";
import { BookCast } from "@/components/characters/rows";
import { WorkTrivia } from "@/components/catalog/trivia";
import { WhereToBuy } from "@/components/catalog/where-to-buy";
import { AboutAuthor } from "@/components/catalog/about-author";
import { BookPosts } from "@/components/social/author-posts";
import { BookPieces } from "@/components/catalog/piece-ui";
import { groupNum } from "@/lib/dates";
import { FORMAT, editionChoices, editionTitle, volumeLabel, volumeOrder } from "@/lib/editions";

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
  // no librarians beside Boi-O itself yet: their texts are Boi-O's
  librarian: ["Boi-O summary", "বই-ও সারসংক্ষেপ"],
  // written by Boi-O from facts (docs/catalog/abouts.md "Author profiles and AI summaries"); no source named
  boio: ["Boi-O summary", "বই-ও সারসংক্ষেপ"],
};
/** Sources whose text is Boi-O's own. */
const BY_BOIO = new Set(["boio", "librarian"]);
/** A Boi-O summary has both languages: description (Bangla) and description_en. */
const aboutText = (w: Work, lang: string) => (lang === "en" && w.description_en ? w.description_en : w.description) ?? "";
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_BN = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
/** The edition picker gets a filter box from this many editions. */
const PICKER_SEARCH = 8;
/** Credit roles, in the order the Credits section lists them. */
const ROLES: [string, [string, string]][] = [
  ["translator", ["Translators", "অনুবাদক"]],
  ["editor", ["Editors", "সম্পাদক"]],
  ["illustrator", ["Illustrators", "চিত্রকর"]],
  ["narrator", ["Narrated by", "কণ্ঠে"]],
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

/** Bar heights (%) for the half-star counts 0.5 … 5; an empty bar keeps a sliver so the scale reads. */
function histogram(counts: number[]) {
  const max = Math.max(1, ...counts);
  return counts.map((x) => Math.max(4, Math.round((x / max) * 100)));
}
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

/**
 * The book page: one per work (/book/<slug>). Two layers:
 * - catalog (server-fetched): title, people, editions grouped by language, adaptations, prices, description;
 * - Boi-O (this browser + demo data), keyed by the work id: shelf/log actions, ratings, reviews,
 *   readers (BookReaders), groups reading it (BookGroups), characters, audiobook, quote card. Demo enrichment exists for a few works only;
 *   every other work shows empty states.
 * Goodreads model: ratings, reviews and shelves belong to the work, so every edition shares them.
 * An edition only changes what the header shows (cover, publisher, pages, ISBN, price).
 */
export function WorkView({
  work,
  editionId,
  about = [],
  trivia = [],
  cast = [],
  people = [],
  stats,
  topics = [],
}: { work: Work; editionId?: string; about?: AuthorAbout[]; trivia?: Trivia[]; /** Ids of its characters. */ cast?: string[]; people?: CastPerson[]; stats?: WorkStats; topics?: TopicRef[] }) {
  const t = useT();
  const { lang } = useLang();
  const num = useNum();
  // Ratings and "reading now" are the stored counters (library.work_stats), not demo enrichment.
  const book = useMemo(() => {
    const b = bookFromWork(work);
    return stats ? { ...b, rating: stats.rating, ratings: stats.ratings, readingNow: stats.readingNow } : b;
  }, [work, stats]);
  // Lists elsewhere (library, diary, profile) can show this work once the reader has used it.
  useEffect(() => rememberBook(book), [book]);
  // A collection: the review form offers to mark the linked books inside as read too.
  useEffect(
    () => rememberContents(work.id, work.contents.flatMap((c) => (c.work ? [bookFromRelated(c.work)] : []))),
    [work.id, work.contents],
  );
  const { library, logs } = useLibrary();
  const [logOpen, setLogOpen] = useState(false);
  const caps = capsOf(work.type);
  // D-034: an edition picked on this page (?edition=), else the reader's own (the one they logged
  // or reviewed), else today's pick among the most complete editions. Never publisher or partner.
  const mineEd = library[work.id]?.editionId;
  const ed: Edition =
    work.editions.find((e) => e.id === editionId) ??
    work.editions.find((e) => e.id === mineEd) ??
    work.editions.find((e) => e.id === work.default_edition_id) ??
    work.editions[0];
  const authors = work.authors.filter((a) => a.role === "author");
  const langName = useLangName();
  const edGroup = work.translations.find((g) => g.edition_ids.includes(ed.id));
  // Header credits only the author(s) and, for a translation, this edition's translator(s);
  // everyone else (editors, illustrators, other translations' translators) is under Credits.
  const credits = work.authors.filter((a) => a.role !== "author");
  const allTranslators = credits.filter((a) => a.role === "translator");
  // This edition's own credits (catalog.contribution), as the work's people with this edition's role.
  const byId = new Map(work.authors.map((a) => [a.id, a]));
  const authorIds = new Set(authors.map((a) => a.id));
  const edCredits: Person[] = [];
  for (const c of ed.credits ?? []) {
    const p = byId.get(c.id);
    // the author is in the header, whatever role a record gives them; reading their own audiobook is worth saying
    if (!p || (authorIds.has(c.id) && c.role !== "narrator")) continue;
    const role = c.role === "author" ? p.role : c.role; // a minority "author" is shown as the work shows them
    if (!edCredits.some((x) => x.id === p.id && x.role === role)) edCredits.push({ ...p, role });
  }
  const otherCredits = credits.filter((a) => !edCredits.some((x) => x.id === a.id && x.role === a.role));
  const edTranslators: Person[] = edCredits.some((a) => a.role === "translator")
    ? edCredits.filter((a) => a.role === "translator")
    : edGroup?.translator_ids.length
      ? allTranslators.filter((a) => edGroup.translator_ids.includes(a.id))
      : !edGroup && allTranslators.length === 1
        ? allTranslators
        : [];
  // Anthologies (docs/catalog/types.md): the header credits the editors, else two authors "and N others";
  // everyone is under Contributors.
  // A book no one is credited as writing (a memorial volume) names its editors too.
  const editors = work.anthology || !authors.length ? credits.filter((a) => a.role === "editor") : [];
  const openContributors = () => {
    const box = document.getElementById("w-contributors");
    const d = box?.querySelector("details");
    if (d) d.open = true;
    box?.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
  };
  const names = useNames();
  const personLinks = (list: Pick<Person, "id" | "slug" | "name" | "alt">[]) =>
    list.map((a, i) => (
      <span key={a.id}>
        {i > 0 && ", "}
        <Link href={personHref(a)} className="underline-offset-4 hover:underline">
          {names.name(a)}
        </Link>
      </span>
    ));
  const [pickerOpen, setPickerOpen] = useState(false);
  // Translated works: "Original language: Korean · Original title: 채식주의자" (title only when it differs).
  const foreign = Boolean(work.orig_lang && work.orig_lang !== "bn" && work.orig_lang !== "und");
  const showOrig = Boolean(work.orig_title && norm(work.orig_title) !== norm(work.title));
  // The romanized line would only repeat the original title in lower case.
  const showRom =
    work.title_rom && norm(work.title_rom) !== norm(work.title) && !(showOrig && norm(work.title_rom) === norm(work.orig_title!));
  const workHref = bookHref(work.slug ?? work.id);
  const authorLine = authors.map(names.name).join(", ");
  const mine: AnyLog[] = logs.filter((l) => l.bookId === work.id && l.review).map((l) => ({ ...l, handle: "me" }));
  // The counter already includes me if I was reading when the page loaded.
  const readingNow = !caps.shared ? 0 : stats ? book.readingNow : book.readingNow + (isReading(library[work.id]) ? 1 : 0);
  const many = work.editions.length > 1;
  const genres = useMemo(() => bookGenres(work.subjects, book.genres), [work.subjects, book.genres]);
  const recordings = audiobooksFor(work.id);
  const taka = (p: string) => `৳${num(Number(p).toFixed(0))}`;
  // For "Your copy" (D-072) and the review's "Edition you read" (D-034).
  const choices = useMemo(() => editionChoices(work), [work]);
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
        <CoverButton
          name={work.title}
          size="md"
          cover={{
            id: work.id,
            title: editionTitle(work, ed),
            author: authorLine,
            url: ed.cover_url,
            about: BY_BOIO.has(work.description_source ?? "") ? aboutText(work, lang) : "",
            publisher: ed.publisher,
            isbn: ed.isbn13 ?? ed.claimed_isbns[0] ?? null,
            pages: ed.pages ?? book.pages,
          }}
        />
        <div className="min-w-0 flex-1 pb-1">
          <h1 className="break-words font-serif text-3xl leading-tight">{work.title}</h1>
          {(work.kind !== "single" || work.type !== "book") && (
            <p className="mt-1 flex flex-wrap gap-1">
              <KindBadge work={work} />
            </p>
          )}
          {showRom && (
            <p className="text-sm text-ink-soft">
              {work.second_kind === "translation" && t("In English: ", "ইংরেজিতে: ")}
              {work.second_kind === "bangla" && t("Bangla title: ", "বাংলা নাম: ")}
              {work.title_rom}
            </p>
          )}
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
          {work.subjects.includes(NO_BANGLA_MARK) && (
            <p className="text-sm text-ink-soft">
              {t("No Bangla edition found", "বাংলা সংস্করণ পাওয়া যায়নি")}
              {" · "}
              <button
                type="button"
                onClick={() => document.getElementById(SUGGEST_EDIT_ID)?.click()}
                className="inline-flex min-h-9 items-center font-medium text-forest underline-offset-4 hover:underline"
              >
                {t("Know one?", "আপনি জানেন?")}
              </button>
            </p>
          )}
          <p className="mt-1 font-medium text-forest">
            {!authors.length && !editors.length ? (
              // Who made it (docs/catalog/types.md): a translator has a line of their own below; else the publisher; else nothing.
              edTranslators.length ? null : (ed.publisher ?? null)
            ) : authors.length && (!work.anthology || (!editors.length && authors.length < 4)) ? (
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
          {work.about.length > 0 && (
            <p className="text-sm text-ink-soft">
              {t("About ", "যাঁকে নিয়ে: ")}
              {personLinks(work.about)}
            </p>
          )}
          {edTranslators.length > 0 && (
            <p className="text-sm text-ink-soft">
              {(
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
            </p>
          )}
          <p className="mt-1 text-sm text-ink-soft">
            {[
              work.first_year ? t(`First published ${num(work.first_year)}`, `প্রথম প্রকাশ ${num(work.first_year)}`) : null,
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
        <TopicChips topics={topics} className="relative mt-1.5" />
      </header>

      <EditionBox
        work={work}
        ed={ed}
        many={many}
        credits={edCredits}
        others={otherCredits}
        onPick={() => setPickerOpen(true)}
        taka={taka}
        asOf={asOf}
      />

      <div className="mt-4">
        <BookActions book={book} caps={caps} editions={choices} edition={ed.id} />
      </div>

      <WorkVolumes work={work} current={ed} href={(e) => `${workHref}?edition=${e.id}`} />

      {caps.log && caps.shared && <BookReaders workId={work.id} />}
      {caps.shared && <BookGroups workId={work.id} />}

      <WhereToBuy key={ed.id} editions={work.editions} current={ed.id} editionHref={(e) => `${workHref}?edition=${e.id}`} />

      {many && (
        <EditionPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          work={work}
          ed={ed}
          href={(e) => `${workHref}?edition=${e.id}`}
        />
      )}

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
      {caps.shared && <WorkTrivia items={trivia} />}
      {many && <EditionCovers work={work} current={ed} href={(e) => `${workHref}?edition=${e.id}`} />}
      {/* Shared across editions */}
      {caps.rate && caps.shared && (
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
              {histogram(stats?.hist ?? Array(10).fill(0)).map((h, i) => (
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

      {caps.shared && <BookCast ids={cast} people={people} />}

      <AboutAuthor authors={about} editors={work.anthology} />

      {caps.shared && <BookPosts workId={work.id} className="mt-8" />}

      {work.anthology && (
      <Card className="mt-6 px-4">
        {(
          <div id="w-contributors" className="scroll-mt-20">
            <Accordion title={t("Contributors", "লেখকসূচি")} meta={num(authors.length)}>
              <ul className="flex flex-col gap-1 text-sm">
                {authors.map((a) => (
                  <li key={a.id}>
                    <Link href={personHref(a)} className="font-medium text-forest underline-offset-4 hover:underline">
                      {names.name(a)}
                    </Link>
                    {names.pair(a)[1] && <span className="text-ink-soft"> · {names.pair(a)[1]}</span>}
                  </li>
                ))}
              </ul>
            </Accordion>
          </div>
        )}
      </Card>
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
      {(caps.review || caps.highlight) && (
        <ReadersSay
          workId={work.id}
          workHref={workHref}
          mine={mine}
          onWrite={() => setLogOpen(true)}
          note={many ? t("Reviews of any edition appear here.", "যেকোনো সংস্করণের রিভিউ এখানে দেখা যাবে।") : undefined}
          reviews={caps.review}
          highlights={caps.highlight}
        />
      )}

      {caps.shared && caps.shelve && (
        <ShelfRail url={`/api/shelves?book=${work.id}`} id="h-w-shelves" title={t("Shelves with this book", "যেসব শেলফে বইটি আছে")} className="mt-10" />
      )}

      {caps.review && <ReviewSheet open={logOpen} onClose={() => setLogOpen(false)} bookId={book.id} editions={choices} edition={ed.id} />}
    </>
  );
}

/** The editions of a work in one language, whoever translated them (D-071). */
type LangGroup = { lang: string; eds: Edition[] };
function byLanguage(work: Work): LangGroup[] {
  // work.translations is in display order: the original first, then Bangla, then most editions.
  const order = [...new Set([...work.translations.map((g) => g.lang), ...work.editions.map((e) => e.lang ?? "und")])];
  return order
    .map((lang) => ({ lang, eds: work.editions.filter((e) => (e.lang ?? "und") === lang) }))
    .filter((g) => g.eds.length > 0);
}

/** "English · original", "Bangla translation"; just the language when the original's is not known. */
function useGroupLabel(work: Work) {
  const t = useT();
  const langName = useLangName();
  return ({ lang }: LangGroup) => {
    const language = langName(lang);
    if (lang === "und" || !work.orig_lang || work.orig_lang === "und") return language;
    return lang === work.orig_lang ? t(`${language} · original`, `${language} · মূল`) : t(`${language} translation`, `${language} অনুবাদ`);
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
                    <PersonName p={p} />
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
/**
 * Edition switcher: bottom sheet on mobile, dialog on desktop. Editions grouped by language
 * (when the work has several); a row names its translator. Filterable by publisher, year, translator or ISBN once there are many.
 * Picking one sets ?edition= (same URL as before) and closes the sheet.
 */
function EditionPicker({
  open,
  onClose,
  work,
  ed,
  href,
}: {
  open: boolean;
  onClose: () => void;
  work: Work;
  ed: Edition;
  href: (e: Edition) => string;
}) {
  const t = useT();
  const num = useNum();
  const langName = useLangName();
  const label = useGroupLabel(work);
  const [q, setQ] = useState("");
  const groups = useMemo(() => byLanguage(work), [work]);
  const translators = useMemo(() => new Map(work.translations.flatMap((g) => g.edition_ids.map((id) => [id, g.translators]))), [work.translations]);
  const sections = groups.map((g) => ({ key: g.lang, title: groups.length > 1 ? label(g) : null, eds: g.eds }));
  const needle = norm(q);
  const match = (e: Edition) =>
    !needle ||
    norm([e.volume && volumeLabel(e.volume, t, num), translators.get(e.id), e.title, e.publisher, e.pub_year, e.isbn13, ...e.claimed_isbns, e.format && FORMAT[e.format]?.join(" "), e.lang && langName(e.lang)].join(" ")).includes(
      needle,
    );
  const filtered = sections.map((s) => ({ ...s, eds: work.one_book ? s.eds.filter(match).sort((a, b) => volumeOrder(a.volume) - volumeOrder(b.volume)) : s.eds.filter(match) })).filter((s) => s.eds.length > 0);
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
                        <EditionThumb work={work} e={e} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{e.publisher || t("Publisher unknown", "প্রকাশক অজানা")}</p>
                          <p className="truncate text-xs text-ink-soft">
                            {[e.volume && volumeLabel(e.volume, t, num), e.pub_year ? num(e.pub_year) : null, translators.get(e.id)].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <FormatBadge format={e.format} />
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


function AdaptationRow({ a }: { a: RelatedWork }) {
  const t = useT();
  return (
    <li>
      <Link href={bookHref(a.slug ?? a.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
        <CatalogCover id={a.id} title={a.title} author={a.authors ?? ""} authorEn={a.authors_en} url={a.cover_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-serif leading-snug">{a.title}</p>
          {a.authors && <p className="truncate text-sm text-forest"><By b={a} /></p>}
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

/** Work description, clamped with "More", with attribution to its source. */
function Description({ work }: { work: Work }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { lang } = useLang();
  const text = aboutText(work, lang);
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

/** The edition's format, highlighted (paperback, hardcover, e-book, audiobook); nothing when unknown. */
function FormatBadge({ format }: { format: string | null }) {
  const t = useT();
  if (!format || !FORMAT[format]) return null;
  return (
    <Badge tone="gold" className="shrink-0">
      {t(...FORMAT[format])}
    </Badge>
  );
}

/** A small cover for an edition row: its own cover, else the work's cloth cover. */
function EditionThumb({ work, e }: { work: Work; e: Edition }) {
  const cloth = <span aria-hidden className="block aspect-[2/3] w-9 shrink-0 rounded-sm shadow-xs" style={{ background: clothFor(work.id).bg }} />;
  if (!e.cover_url) return cloth;
  return <ExternalImg src={coverSrc(e.cover_url, 128)} kind="cover" entity={{ type: "work", id: work.id }} fallback={cloth} alt="" loading="lazy" className="aspect-[2/3] w-9 shrink-0 rounded-sm object-cover shadow-xs" />;
}

/**
 * One "Edition / সংস্করণ" accordion under the genres (D-034): the edition shown (format first),
 * its details and registry price, who this edition credits (others folded), and "Change edition".
 * Closed by default; its summary line names the edition.
 */
function EditionBox({
  work,
  ed,
  many,
  credits,
  others,
  onPick,
  taka,
  asOf,
}: {
  work: Work;
  ed: Edition;
  many: boolean;
  credits: Person[];
  others: Person[];
  onPick: () => void;
  taka: (p: string) => string;
  asOf: (d: string | null) => string | null;
}) {
  const t = useT();
  const num = useNum();
  const langName = useLangName();
  const fmtLabel = ed.format && FORMAT[ed.format] ? t(...FORMAT[ed.format]) : null;
  const summary = [ed.volume && volumeLabel(ed.volume, t, num), ed.publisher, ed.pub_year ? num(ed.pub_year) : null].filter(Boolean).join(" · ");
  return (
    <Card className="mt-3 px-4">
      <Accordion
        title={t("Edition", "সংস্করণ")}
        meta={
          <span className="inline-flex min-w-0 items-center gap-2">
            {fmtLabel && <FormatBadge format={ed.format} />}
            <span className="truncate">{summary}</span>
            {many && <span className="shrink-0 tabular-nums">{num(work.editions.indexOf(ed) + 1)}/{num(work.editions.length)}</span>}
          </span>
        }
      >
        <div className="flex items-start gap-3">
          <EditionThumb work={work} e={ed} />
          <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            {fmtLabel && (
              <>
                <dt>{t("Format", "ধরন")}</dt>
                <dd>
                  <FormatBadge format={ed.format} />
                </dd>
              </>
            )}
            {ed.volume && (
              <>
                <dt>{t("Volume", "খণ্ড")}</dt>
                <dd className="text-ink">{volumeLabel(ed.volume, t, num)}</dd>
              </>
            )}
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
            {ed.pub_year && (
              <>
                <dt>{t("Published", "প্রকাশ")}</dt>
                <dd className="text-ink">
                  {num(ed.pub_year)}
                  {ed.edition_stmt ? <span className="text-ink-soft"> · {ed.edition_stmt}</span> : null}
                </dd>
              </>
            )}
            {norm(editionTitle(work, ed)) !== norm(work.title) && (
              <>
                <dt>{t("Title", "নাম")}</dt>
                <dd className="text-ink">{ed.title}</dd>
              </>
            )}
            {ed.lang && (
              <>
                <dt>{t("Language", "ভাষা")}</dt>
                <dd className="text-ink">{langName(ed.lang)}</dd>
              </>
            )}
            {ed.pages && (
              <>
                <dt>{t("Pages", "পৃষ্ঠা")}</dt>
                <dd className="text-ink">{num(ed.pages)}</dd>
              </>
            )}
            {(ed.isbn13 || ed.claimed_isbns.length > 0) && (
              <>
                <dt>ISBN</dt>
                <dd className="font-mono text-ink">{ed.isbn13 ?? ed.claimed_isbns.join(", ")}</dd>
              </>
            )}
            {ed.price_bdt && (
              <>
                <dt>{t("List price", "মুদ্রিত মূল্য")}</dt>
                <dd className="text-ink">
                  {taka(ed.price_bdt)}
                  {asOf(ed.price_date) && <span className="text-ink-soft"> · {asOf(ed.price_date)}</span>}
                </dd>
              </>
            )}
          </dl>
        </div>
        {credits.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-ink-soft">{t("Credits for this edition", "এই সংস্করণে")}</p>
            <Credits people={credits} current={[]} />
          </div>
        )}
        {others.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-ink-soft">
              {t(`Credited on other editions · ${num(others.length)}`, `অন্য সংস্করণে · ${num(others.length)} জন`)}
            </summary>
            <div className="mt-2">
              <Credits people={others} current={[]} />
            </div>
          </details>
        )}
        {many && (
          <button
            type="button"
            onClick={onPick}
            aria-haspopup="dialog"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong/60 px-4 text-sm font-medium text-forest hover:bg-surface-2"
          >
            <ChevronsUpDown size={16} aria-hidden />
            {t(`Other editions and translations · ${num(work.editions.length - 1)}`, `অন্য সংস্করণ ও অনুবাদ · ${num(work.editions.length - 1)}টি`)}
          </button>
        )}
      </Accordion>
    </Card>
  );
}
