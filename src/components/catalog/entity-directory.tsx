"use client";

// /authors and /publishers: the catalog's people and publishers, most works first, with a
// search of their own (Bangla, English or Banglish). The query and the page live in the URL (?q=&page=).

import { useNames } from "@/components/names";
import { BadgeCheck, DatabaseZap, SearchX, Users } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AuthorRows, genreAuthorsHref } from "@/components/catalog/authors-by-genre";
import { LiveSearch } from "@/components/catalog/live-search";
import { useNum, useT } from "@/components/i18n";
import { Pager } from "@/components/pager";
import { Avatar, BackButton, Chip, EmptyState, PageTitle, Rail, buttonClass } from "@/components/ui";
import { authorHref, publisherHref } from "@/lib/links";
import { getGenre, topGenres } from "@/lib/genres";
import type { EntityHit, GenreAuthors } from "@/server/catalog/entities";
import { groupNum } from "@/lib/dates";
import { pageHref } from "@/lib/catalog-params";

type Kind = "person" | "publisher";

export function entityHref(kind: Kind, h: Pick<EntityHit, "id" | "slug">) {
  return kind === "person" ? authorHref(h.slug ?? h.id) : publisherHref(h.slug ?? h.id);
}

/** One author or publisher row (also used by grouped search results). */
export function EntityRow({ kind, h }: { kind: Kind; h: EntityHit }) {
  const t = useT();
  const num = useNum();
  const names = useNames();
  const [name, alt] = kind === "person" ? names.pair(h) : [h.name, h.alt];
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
          <span className="truncate font-serif">{name}</span>
          {h.verified && (
            <BadgeCheck size={15} className="shrink-0 text-forest" role="img" aria-label={t("Verified", "যাচাইকৃত")} />
          )}
        </span>
        <span className="block truncate text-sm text-ink-soft">
          {[alt, years, `${num(groupNum(h.works))} ${t("books", "বই")}`].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
  );
}

/**
 * A searchable list with numbered pages. Authors have three views of it (D-124): `/authors` (rows of authors by genre,
 * given as `explore`, until something is searched), one genre's authors (`genre`), and everyone (`everyone`).
 */
export function EntityDirectory({
  kind,
  q,
  hits,
  page,
  pages,
  genre,
  everyone = false,
  explore,
  offline = false,
}: {
  kind: Kind;
  q: string;
  hits: EntityHit[];
  page: number;
  pages: number;
  genre?: string;
  everyone?: boolean;
  explore?: GenreAuthors[];
  offline?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const people = kind === "person";
  const g = getGenre(genre);
  const base = !people ? "/publishers" : everyone ? "/authors/all" : "/authors";
  const query = (v: string) => [g ? `genre=${g.slug}` : "", v ? `q=${encodeURIComponent(v)}` : ""].filter(Boolean).join("&");
  const search = (v: string) => start(() => router.replace(pageHref(base, query(v), 1), { scroll: false }));

  const title = !people ? t("Publishers", "প্রকাশক") : g ? t(`${g.en}: authors`, `${g.bn}: লেখক`) : everyone ? t("All authors", "সব লেখক") : t("Authors", "লেখক");
  const rows = explore && !q ? explore : null;

  return (
    <>
      <BackButton href={people && (g || everyone) ? "/authors" : undefined} />
      <PageTitle
        action={
          people && !everyone ? (
            <Link href="/authors/all" className={buttonClass("outline", "sm", "min-h-10")}>
              <Users size={16} aria-hidden /> {t("All authors", "সব লেখক")}
            </Link>
          ) : undefined
        }
      >
        {title}
      </PageTitle>
      <LiveSearch
        q={q}
        onSearch={search}
        busy={pending}
        placeholder={people ? t("Name, Bangla or Banglish", "নাম, বাংলা বা বাংলিশ") : t("Publisher name", "প্রকাশকের নাম")}
        label={people ? t("Search authors", "লেখক খুঁজুন") : t("Search publishers", "প্রকাশক খুঁজুন")}
        className="mb-4"
      />
      {people && !everyone && !q && <GenrePicks at={g?.slug} />}

      {offline ? (
        <EmptyState icon={DatabaseZap} title={t("Catalog is being updated", "ক্যাটালগ হালনাগাদ হচ্ছে")} />
      ) : rows ? (
        <AuthorRows rows={rows} />
      ) : hits.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={t("No matches", "কিছু পাওয়া যায়নি")}
          action={
            g && q ? (
              <Link href={`/authors?q=${encodeURIComponent(q)}`} className={buttonClass("secondary", "sm")}>
                {t("Search all authors", "সব লেখকের মধ্যে খুঁজুন")}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className={`divide-y divide-line transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
            {hits.map((h) => (
              <li key={h.id}>
                <EntityRow kind={kind} h={h} />
              </li>
            ))}
          </ul>
          <Pager page={page} pages={pages} hasMore={page < pages} href={(n) => pageHref(base, query(q), n)} />
        </>
      )}
    </>
  );
}

/** From one genre's authors to another's; "All" is the page of rows. */
function GenrePicks({ at }: { at?: string }) {
  const t = useT();
  const router = useRouter();
  // The chosen one first after "All": it is seen without scrolling.
  const list = [...topGenres].sort((a, b) => Number(b.slug === at) - Number(a.slug === at));
  return (
    <Rail as="div" role="group" label={t("Genre", "ধরন")} className="gap-2 pb-2">
      <Chip active={!at} onClick={() => router.push("/authors")}>
        {t("All", "সব")}
      </Chip>
      {list.map((g) => (
        <Chip key={g.slug} active={g.slug === at} onClick={() => router.push(genreAuthorsHref(g.slug))}>
          {t(g.en, g.bn)}
        </Chip>
      ))}
    </Rail>
  );
}
