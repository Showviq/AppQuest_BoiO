"use client";

import { By, PersonName, useNames } from "@/components/names";
import { reportBrokenLink } from "@/lib/link-report";

// Famous poems, short stories, novellas and essays (catalog.piece; docs/catalog/pieces.md "Pieces").
// A piece is not a book: no log, rating, review or highlight, only a heart (an experimental signal
// of which famous pieces readers care about; hearts: components/social/hearts.tsx). Its page shows
// the public-domain text to read here (server-rendered children: piece-text.tsx), free recordings,
// the author's previous / next piece and the catalog books that hold it.

import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Feather, Headphones, Info, Search as SearchIcon, X } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { Sheet } from "@/components/sheet";
import { HeartButton, useHearts } from "@/components/social/hearts";
import { Accordion, BackButton, Badge, Card, Chip, DemoBadge, EmptyState, Rail } from "@/components/ui";
import { authorHref, bookHref, pieceHref } from "@/lib/links";
import type { Piece, PieceHit, PieceKind, PieceRef } from "@/server/catalog/db";

export const PIECE_KIND: Record<PieceKind, [string, string]> = {
  poem: ["Poem", "কবিতা"],
  story: ["Short story", "ছোটগল্প"],
  novella: ["Novella", "বড়গল্প"],
  essay: ["Essay", "প্রবন্ধ"],
};
/** Plural, for filters and "all poems" links. */
export const PIECE_KINDS: Record<PieceKind, [string, string]> = {
  poem: ["Poems", "কবিতা"],
  story: ["Stories", "গল্প"],
  novella: ["Novellas", "বড়গল্প"],
  essay: ["Essays", "প্রবন্ধ"],
};
const KIND_ORDER: PieceKind[] = ["poem", "story", "novella", "essay"];
/** As db.ts AUTHOR_PIECES: the author page carries this many; more → "See all". */
const AUTHOR_PIECES = 100;

const href = (p: Pick<PieceRef, "id" | "slug">) => pieceHref(p.slug ?? p.id);
/** The full list of an author's pieces (/piece?by=<person id>&kind=…). */
export const pieceListHref = (personId: string, kind?: PieceKind | null, q?: string | null) =>
  `/piece?by=${personId}${kind ? `&kind=${kind}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

/** Loose title match for the author page's in-list search (the server search: db.ts pieceMatch). */
const fold = (s: string) => s.normalize("NFC").replace(/[\u200c\u200d]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const titleHas = (p: PieceRef, term: string) =>
  fold(p.title).includes(term) || (p.title_en ? fold(p.title_en).includes(term) : false);

/** A small search field for an author's pieces: filters as you type; Enter submits (onSubmit). */
function PieceSearch({
  value,
  onChange,
  onSubmit,
  name,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  name?: string;
}) {
  const t = useT();
  return (
    <div className="relative">
      <SearchIcon size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
      <input
        type="search"
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        enterKeyHint="search"
        placeholder={t("Find a poem or story", "কবিতা বা গল্প খুঁজুন")}
        aria-label={t("Search this writer's poems and stories", "এই লেখকের কবিতা ও গল্প খুঁজুন")}
        className="h-11 w-full rounded-full border border-line-strong/50 bg-surface pl-10 pr-11 text-ink outline-none placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("Clear search", "মুছুন")}
          className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * /piece/<slug>: title, author, kind and year, the heart; the text to read (children, rendered on
 * the server) or a link to it; recordings; previous / next; the books that hold it.
 */
export function PieceView({ piece, children }: { piece: Piece; children?: React.ReactNode }) {
  const t = useT();
  const num = useNum();
  const [info, setInfo] = useState(false);
  const kind = PIECE_KIND[piece.kind];
  const hasText = !!piece.text && !!children;
  const hasInfo = hasText || piece.audio.length > 0;
  return (
    <>
      <BackButton />
      <header className="relative overflow-hidden pb-2">
        <Lotus className="pointer-events-none absolute -right-16 -top-12 size-64 text-marigold opacity-15" />
        <div className="relative">
          <p className="flex flex-wrap items-center gap-1">
            <Badge tone="forest">
              <Feather size={12} aria-hidden /> {t(...kind)}
            </Badge>
          </p>
          <h1 className="mt-2 break-words font-serif text-3xl leading-tight">{piece.title}</h1>
          {piece.title_en && piece.title_en !== piece.title && <p className="text-sm text-ink-soft">{piece.title_en}</p>}
          <p className="mt-1 font-medium text-forest">
            <Link href={authorHref(piece.author.slug ?? piece.author.id)} className="underline-offset-4 hover:underline">
              <PersonName p={piece.author} />
            </Link>
            {piece.year ? <span className="font-normal text-ink-soft"> · {num(piece.year)}</span> : null}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <HeartButton kind="piece" id={piece.id} className="border border-line px-3" />
            <DemoBadge />
            {!hasText && piece.read_url && (
              <a
                href={piece.read_url}
                target="_blank"
                rel="noopener nofollow"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium text-forest hover:bg-surface-2"
              >
                <BookOpen size={15} aria-hidden /> {t("Read free", "বিনামূল্যে পড়ুন")} <ExternalLink size={13} aria-hidden />
              </a>
            )}
            {hasInfo && (
              <button
                type="button"
                onClick={() => setInfo(true)}
                aria-label={t("About this text", "এই লেখা সম্পর্কে")}
                className="grid size-9 place-items-center rounded-full border border-line text-ink-soft hover:bg-surface-2"
              >
                <Info size={16} aria-hidden />
              </button>
            )}
          </div>
        </div>
      </header>

      {piece.audio.length > 0 && (
        <section aria-label={t("Listen", "শুনুন")} className="mt-4 space-y-2">
          {piece.audio.map((a) => (
            <div key={a.file} className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
              <Headphones size={18} className="shrink-0 text-marigold" aria-hidden />
              {/* preload="none": nothing is downloaded until the reader presses play */}
              <audio controls preload="none" src={a.url} className="h-10 min-w-0 flex-1" onError={() => reportBrokenLink(a.url, "audio", { type: "piece", id: piece.id })}>
                <a href={a.url}>{t("Listen", "শুনুন")}</a>
              </audio>
              {a.duration_s ? <span className="shrink-0 text-xs text-ink-soft tabular-nums">{num(mmss(a.duration_s))}</span> : null}
            </div>
          ))}
        </section>
      )}

      {hasText && (
        <article aria-label={piece.title} className="mt-8 border-t border-line pt-8">
          {children}
        </article>
      )}

      <PieceNav piece={piece} />

      <section aria-labelledby="p-in" className="mt-8">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="p-in" className="font-display text-lg font-semibold tracking-tight">
            {t("Appears in", "যে বইয়ে আছে")}
          </h2>
          {piece.books.length > 0 && <span className="text-sm text-ink-soft">{num(piece.books.length)}</span>}
        </div>
        {piece.books.length === 0 ? (
          <EmptyState compact icon={BookOpen} title={t("No book on Boi-O lists it yet", "বই-ও-তে এখনো কোনো বইয়ে তালিকাভুক্ত নয়")} />
        ) : (
          <Card className="px-4">
            <ul className="divide-y divide-line">
              {piece.books.map((b) => (
                <li key={b.id}>
                  <Link href={bookHref(b.slug ?? b.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
                    <CatalogCover id={b.id} title={b.title} author={b.authors ?? ""} authorEn={b.authors_en} url={b.cover_url} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="font-serif leading-snug">{b.title}</p>
                      {b.authors && <p className="truncate text-sm text-forest"><By b={b} /></p>}
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {hasInfo && (
        <Sheet open={info} onClose={() => setInfo(false)} title={t("About this text", "এই লেখা সম্পর্কে")}>
          <dl className="space-y-4 text-sm">
            {piece.text && (
              <div>
                <dt className="font-medium text-ink">{t("Text", "পাঠ")}</dt>
                <dd className="text-ink-soft">
                  <a href={piece.text.source_url} target="_blank" rel="noopener nofollow" className="inline-flex items-center gap-1 text-forest underline-offset-4 hover:underline">
                    {t("Bangla Wikisource", "বাংলা উইকিসংকলন")} <ExternalLink size={12} aria-hidden />
                  </a>
                  <span className="block">{t("Public domain", "পাবলিক ডোমেইন")}</span>
                </dd>
              </div>
            )}
            {piece.audio.map((a) => (
              <div key={a.file}>
                <dt className="font-medium text-ink">{t("Recording", "আবৃত্তি")}</dt>
                <dd className="text-ink-soft">
                  {a.artist && <span className="block">{a.artist}</span>}
                  <span className="block">
                    {a.licence_url ? (
                      <a href={a.licence_url} target="_blank" rel="noopener nofollow license" className="text-forest underline-offset-4 hover:underline">
                        {a.licence}
                      </a>
                    ) : (
                      a.licence
                    )}
                    {" · "}
                    <a
                      href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(a.file)}`}
                      target="_blank"
                      rel="noopener nofollow"
                      className="text-forest underline-offset-4 hover:underline"
                    >
                      Wikimedia Commons
                    </a>
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </Sheet>
      )}
    </>
  );
}

/** Previous / next piece of the same kind by the author (by year, then Bangla title), and "all". */
function PieceNav({ piece }: { piece: Piece }) {
  const t = useT();
  const num = useNum();
  const { prev, next, index, total } = piece.nav;
  if (!prev && !next) return null;
  const [en, bn] = PIECE_KIND[piece.kind];
  const [ens, bns] = PIECE_KINDS[piece.kind];
  const cell = "flex min-h-16 min-w-0 flex-col justify-center rounded-2xl border border-line bg-surface px-3 py-2 hover:bg-surface-2";
  return (
    <nav aria-label={t(`More ${ens.toLowerCase()}`, `আরও ${bns}`)} className="mt-10">
      <div className="grid grid-cols-2 gap-2">
        {prev ? (
          <Link href={href(prev)} className={cell}>
            <span className="flex items-center gap-0.5 text-xs text-ink-soft">
              <ChevronLeft size={14} aria-hidden /> {t(`Previous ${en.toLowerCase()}`, `আগের ${bn}`)}
            </span>
            <span className="truncate font-serif text-ink">{prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={href(next)} className={`${cell} items-end text-right`}>
            <span className="flex items-center gap-0.5 text-xs text-ink-soft">
              {t(`Next ${en.toLowerCase()}`, `পরের ${bn}`)} <ChevronRight size={14} aria-hidden />
            </span>
            <span className="max-w-full truncate font-serif text-ink">{next.title}</span>
          </Link>
        ) : (
          <span />
        )}
      </div>
      <p className="mt-2 text-center text-xs text-ink-soft">
        <Link href={pieceListHref(piece.author.id, piece.kind)} className="underline-offset-4 hover:underline">
          {t(`All ${ens.toLowerCase()}`, `সব ${bns}`)} · {num(index)}/{num(total)}
        </Link>
      </p>
    </nav>
  );
}

/** One piece in a list: title, kind (and year), heart count. */
export function PieceRow({ p, detail, onOpen }: { p: PieceRef; detail?: string | null; onOpen?: () => void }) {
  const t = useT();
  const num = useNum();
  return (
    <li className="flex items-center gap-2">
      <Link
        href={href(p)}
        onClick={onOpen}
        className="-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2"
      >
        <Feather size={16} className="shrink-0 text-marigold" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif leading-snug text-ink">{p.title}</span>
          <span className="block text-xs text-ink-soft">
            {[detail, t(...PIECE_KIND[p.kind]), p.year ? num(p.year) : null].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
      <HeartButton kind="piece" id={p.id} />
    </li>
  );
}

/** A piece in search results: title, then its author and kind. */
export function PieceHitRow({ p }: { p: PieceHit }) {
  const t = useT();
  const names = useNames();
  return (
    <li className="flex items-center gap-2">
      <Link href={href(p)} className="-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
        <Feather size={16} className="shrink-0 text-marigold" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif leading-snug text-ink">{p.title}</span>
          <span className="block truncate text-xs text-ink-soft">{[names.name(p.author), t(...PIECE_KIND[p.kind])].join(" · ")}</span>
        </span>
      </Link>
      <HeartButton kind="piece" id={p.id} />
    </li>
  );
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
type ListState = { sort: "order" | "loved"; kind: PieceKind | null; y?: number };
const HASH = "#pieces";

/**
 * "Famous pieces" on a popular author's page (catalog pieces are only notable ones, so "famous" fits;
 * pieces authors post themselves are "Pieces", D-059): an accordion with the author's notable pieces in
 * reading order (by year, then Bangla title), or by readers' hearts ("Most loved"), filtered by kind.
 * Back from a piece finds it as it was left: an open accordion puts #pieces in the URL (replaced,
 * not pushed) and its sort / filter / scroll go to sessionStorage, restored only with that hash.
 */
export function FamousPieces({ pieces, author }: { pieces: PieceRef[]; author: { id: string } }) {
  const t = useT();
  const num = useNum();
  const { count } = useHearts();
  const key = `boio:pieces:${author.id}`;
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ListState>({ sort: "order", kind: null });
  const [term, setTerm] = useState("");

  // restore before paint, so scroll restoration lands on the open list
  useIsoLayoutEffect(() => {
    if (location.hash !== HASH) return;
    let saved: ListState | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    } catch {}
    setOpen(true);
    if (saved) setState({ sort: saved.sort === "loved" ? "loved" : "order", kind: saved.kind ?? null });
    const y = saved?.y;
    if (typeof y === "number") requestAnimationFrame(() => Math.abs(window.scrollY - y) > 80 && window.scrollTo(0, y));
  }, [key]);

  const remember = (s: ListState, y?: number) => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ...s, y }));
    } catch {}
  };
  const update = (s: ListState) => {
    setState(s);
    remember(s);
  };
  const toggle = (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    const now = e.currentTarget.open;
    if (now === open) return;
    setOpen(now);
    const url = location.pathname + location.search + (now ? HASH : "");
    history.replaceState(history.state, "", url);
  };

  const kinds = useMemo(() => KIND_ORDER.filter((k) => pieces.some((p) => p.kind === k)), [pieces]);
  const list = useMemo(() => {
    const q = fold(term);
    let l = state.kind ? pieces.filter((p) => p.kind === state.kind) : pieces;
    if (q) l = l.filter((p) => titleHas(p, q));
    return state.sort === "loved" ? [...l].sort((a, b) => count("piece", b.id) - count("piece", a.id)) : l;
  }, [pieces, state, count, term]);
  // The page holds only the most famous AUTHOR_PIECES, and this filter is plain text: when there may
  // be more (or nothing matched, e.g. a Banglish query), offer the full server search (db.ts pieceMatch).
  const more = pieces.length >= AUTHOR_PIECES;
  const server = Boolean(term.trim()) && (more || list.length === 0);
  const searchAll = () => {
    remember(state, window.scrollY);
    location.assign(pieceListHref(author.id, state.kind, term.trim()));
  };
  if (pieces.length === 0) return null;
  return (
    <Card className="mt-4 px-4">
      <details id="pieces" open={open} onToggle={toggle} className="group scroll-mt-20">
        <summary className="flex min-h-14 items-center justify-between gap-3 py-3">
          <span className="font-medium">{t("Famous pieces", "বিখ্যাত রচনা")}</span>
          <span className="flex items-center gap-2 text-sm text-ink-soft">
            {num(pieces.length)}
            <ChevronDown size={18} className="chev transition-transform" aria-hidden />
          </span>
        </summary>
        <div className="pb-4 text-body leading-relaxed text-ink-soft">
          {pieces.length > 1 && (
            <Rail as="div" role="group" label={t("Sort and filter", "সাজান ও বাছুন")} bleed={false} className="gap-2 pb-2">
              <Chip active={state.sort === "order"} onClick={() => update({ ...state, sort: "order" })}>
                {t("By year", "সাল অনুযায়ী")}
              </Chip>
              <Chip active={state.sort === "loved"} onClick={() => update({ ...state, sort: "loved" })}>
                {t("Most loved", "সবচেয়ে প্রিয়")}
              </Chip>
              {kinds.length > 1 && (
                <>
                  <span className="mx-1 w-px shrink-0 self-stretch bg-line" aria-hidden />
                  {kinds.map((k) => (
                    <Chip key={k} active={state.kind === k} onClick={() => update({ ...state, kind: state.kind === k ? null : k })}>
                      {t(...PIECE_KINDS[k])}
                    </Chip>
                  ))}
                </>
              )}
            </Rail>
          )}
          {pieces.length > 8 && (
            <div className="pb-2">
              <PieceSearch value={term} onChange={setTerm} onSubmit={server ? searchAll : undefined} />
            </div>
          )}
          <ul className="divide-y divide-line">
            {list.map((p) => (
              <PieceRow key={p.id} p={p} onOpen={() => remember(state, window.scrollY)} />
            ))}
          </ul>
          {server ? (
            <Link
              href={pieceListHref(author.id, state.kind, term.trim())}
              onClick={() => remember(state, window.scrollY)}
              className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest underline-offset-4 hover:underline"
            >
              {t(`Search all their pieces for “${term.trim()}”`, `সব লেখায় খুঁজুন: “${term.trim()}”`)} <ChevronRight size={14} aria-hidden />
            </Link>
          ) : more && (
            <Link
              href={pieceListHref(author.id, state.kind)}
              onClick={() => remember(state, window.scrollY)}
              className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest underline-offset-4 hover:underline"
            >
              {t("See all", "সব দেখুন")} <ChevronRight size={14} aria-hidden />
            </Link>
          )}
        </div>
      </details>
    </Card>
  );
}

/** On a book page: famous pieces in this book that are not on a Contents line. */
export function BookPieces({ pieces }: { pieces: (PieceRef & { detail: string | null })[] }) {
  const t = useT();
  const num = useNum();
  if (pieces.length === 0) return null;
  return (
    <Card className="mt-6 px-4">
      <Accordion title={t("Famous pieces in this book", "এই বইয়ের বিখ্যাত লেখা")} meta={num(pieces.length)}>
        <ul className="divide-y divide-line">
          {pieces.map((p) => (
            <PieceRow key={p.id} p={p} />
          ))}
        </ul>
      </Accordion>
    </Card>
  );
}

/** /piece?by=<person id>&kind=…&page=…: all of an author's pieces in reading order, a page at a time. */
export function PieceListView({
  author,
  kind,
  kinds,
  pieces,
  page,
  size,
  q = "",
}: {
  author: Piece["author"];
  kind: PieceKind | null;
  kinds: Partial<Record<PieceKind, number>>;
  pieces: PieceRef[];
  page: number;
  size: number;
  /** The title search (/piece?…&q=), "" for none. */
  q?: string;
}) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [term, setTerm] = useState(q);
  useEffect(() => setTerm(q), [q]);
  const total = kind ? (kinds[kind] ?? 0) : Object.values(kinds).reduce((a, b) => a + (b ?? 0), 0);
  const pages = Math.max(1, Math.ceil(total / size));
  const at = (k: PieceKind | null, p = 1, s = q) => `${pieceListHref(author.id, k, s)}${p > 1 ? `&page=${p}` : ""}`;
  const search = (s: string) => router.replace(at(kind, 1, s.trim()), { scroll: false });
  const present = KIND_ORDER.filter((k) => kinds[k]);
  return (
    <>
      <BackButton href={authorHref(author.slug ?? author.id)} />
      <h1 className="font-serif text-3xl leading-tight">
        <Link href={authorHref(author.slug ?? author.id)} className="underline-offset-4 hover:underline">
          {author.name}
        </Link>
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        {kind ? t(...PIECE_KINDS[kind]) : t("Poems and stories", "কবিতা ও গল্প")} · {num(total)}
      </p>
      <form
        role="search"
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          search(term);
        }}
      >
        <PieceSearch
          value={term}
          onChange={(v) => {
            setTerm(v);
            if (!v && q) search("");
          }}
          onSubmit={() => search(term)}
        />
      </form>
      {present.length > 1 && (
        <Rail as="div" role="group" label={t("Filter", "বাছুন")} bleed={false} className="mt-3 gap-2">
          {present.map((k) => (
            <Link
              key={k}
              href={at(kind === k ? null : k)}
              aria-current={kind === k ? "page" : undefined}
              className={`inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-sm ${
                kind === k ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface text-ink hover:bg-surface-2"
              }`}
            >
              {t(...PIECE_KINDS[k])} <span className="ms-1.5 opacity-70">{num(kinds[k] ?? 0)}</span>
            </Link>
          ))}
        </Rail>
      )}
      {pieces.length === 0 ? (
        <p className="mt-4 text-sm text-ink-soft">
          {t(`No poem or story matches “${q}”.`, `“${q}” নামে কোনো কবিতা বা গল্প পাওয়া যায়নি।`)}
        </p>
      ) : (
        <Card className="mt-4 px-4">
          <ul className="divide-y divide-line">
            {pieces.map((p) => (
              <PieceRow key={p.id} p={p} />
            ))}
          </ul>
        </Card>
      )}
      {pages > 1 && (
        <nav aria-label={t("Pages", "পাতা")} className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={at(kind, page - 1)} className="inline-flex min-h-11 items-center gap-1 font-medium text-forest">
              <ChevronLeft size={16} aria-hidden /> {t("Previous", "আগের")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-soft">
            {num(page)}/{num(pages)}
          </span>
          {page < pages ? (
            <Link href={at(kind, page + 1)} className="inline-flex min-h-11 items-center gap-1 font-medium text-forest">
              {t("Next", "পরের")} <ChevronRight size={16} aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
