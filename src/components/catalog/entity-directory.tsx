"use client";

// /authors and /publishers: the catalog's people and publishers, most works first, with a
// search of their own (Bangla, English or Banglish). The query lives in the URL (?q=).

import { BadgeCheck, DatabaseZap, Search as SearchIcon, SearchX, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useNum, useT } from "@/components/i18n";
import { Avatar, BackButton, Button, EmptyState, PageTitle, Spinner } from "@/components/ui";
import { authorHref, publisherHref } from "@/lib/links";
import type { EntityHit } from "@/server/catalog/entities";
import { groupNum } from "@/lib/dates";

type Kind = "person" | "publisher";

export function entityHref(kind: Kind, h: Pick<EntityHit, "id" | "slug">) {
  return kind === "person" ? authorHref(h.slug ?? h.id) : publisherHref(h.slug ?? h.id);
}

/** One author or publisher row (also used by grouped search results). */
export function EntityRow({ kind, h }: { kind: Kind; h: EntityHit }) {
  const t = useT();
  const num = useNum();
  const years = h.born || h.died ? `${h.born ? num(h.born) : "?"}–${h.died ? num(h.died) : ""}` : null;
  return (
    <Link href={entityHref(kind, h)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2">
      {kind === "person" ? (
        <Avatar name={h.alt ?? h.name} photo={h.photo} />
      ) : (
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-soft font-serif text-lg text-forest">
          {[...h.name][0]}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-medium">
          <span className="truncate font-serif">{h.name}</span>
          {h.verified && (
            <BadgeCheck size={15} className="shrink-0 text-forest" role="img" aria-label={t("Verified", "যাচাইকৃত")} />
          )}
        </span>
        <span className="block truncate text-sm text-ink-soft">
          {[h.alt, years, `${num(groupNum(h.works))} ${t("books", "বই")}`].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
  );
}

export function EntityDirectory({
  kind,
  q,
  initial,
  hasMore,
  offline = false,
}: {
  kind: Kind;
  q: string;
  initial: EntityHit[];
  hasMore: boolean;
  offline?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [term, setTerm] = useState(q);
  const [items, setItems] = useState(initial);
  const [more, setMore] = useState(hasMore);
  const [loading, setLoading] = useState(false);
  const first = useRef(true);
  const base = kind === "person" ? "/authors" : "/publishers";

  useEffect(() => {
    setItems(initial);
    setMore(hasMore);
  }, [initial, hasMore]);

  // Search as you type (debounced): the server page re-renders with ?q=.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const v = term.trim();
    const timer = setTimeout(() => start(() => router.replace(v ? `${base}?q=${encodeURIComponent(v)}` : base, { scroll: false })), 300);
    return () => clearTimeout(timer);
  }, [term, base, router]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/catalog/entities?kind=${kind}&q=${encodeURIComponent(q)}&offset=${items.length}`);
      const data = (await res.json()) as { hits: EntityHit[]; hasMore: boolean };
      setItems((x) => [...x, ...data.hits.filter((h) => !x.some((y) => y.id === h.id))]);
      setMore(data.hasMore);
    } finally {
      setLoading(false);
    }
  };

  const title = kind === "person" ? t("Authors", "লেখক") : t("Publishers", "প্রকাশক");

  return (
    <>
      <BackButton />
      <PageTitle>{title}</PageTitle>
      <form
        role="search"
        className="relative mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          const v = term.trim();
          start(() => router.replace(v ? `${base}?q=${encodeURIComponent(v)}` : base, { scroll: false }));
        }}
      >
        <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          enterKeyHint="search"
          placeholder={kind === "person" ? t("Name, Bangla or Banglish", "নাম, বাংলা বা বাংলিশ") : t("Publisher name", "প্রকাশকের নাম")}
          aria-label={kind === "person" ? t("Search authors", "লেখক খুঁজুন") : t("Search publishers", "প্রকাশক খুঁজুন")}
          className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 shadow-xs outline-none placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
        />
        <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
          {pending && <Spinner size={16} className="mr-1 text-ink-soft" />}
          {term && (
            <button
              type="button"
              onClick={() => setTerm("")}
              aria-label={t("Clear search", "মুছুন")}
              className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              <X size={16} aria-hidden />
            </button>
          )}
        </span>
      </form>

      {offline ? (
        <EmptyState icon={DatabaseZap} title={t("Catalog is being updated", "ক্যাটালগ হালনাগাদ হচ্ছে")} />
      ) : items.length === 0 ? (
        <EmptyState icon={SearchX} title={t("No matches", "কিছু পাওয়া যায়নি")} />
      ) : (
        <>
          <ul className={`divide-y divide-line transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
            {items.map((h) => (
              <li key={h.id}>
                <EntityRow kind={kind} h={h} />
              </li>
            ))}
          </ul>
          {more && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={loadMore} loading={loading}>
                {t("Load more", "আরও দেখুন")}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
