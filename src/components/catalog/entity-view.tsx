"use client";

import { BookX } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SkeletonWorkRows } from "@/components/catalog/parts";
import { WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { Avatar, BackButton, Card, Chip, EmptyState, Rail, Stat, Tabs } from "@/components/ui";
import { type CatalogFilters, filterQuery } from "@/lib/catalog-params";
import type { Person, Publisher, WorkHit } from "@/server/catalog/db";
import { groupNum } from "@/lib/dates";

/** A publisher's country (catalog.publisher.country); "other" is not shown. */
const COUNTRY: Record<string, [string, string]> = { BD: ["Bangladesh", "বাংলাদেশ"], IN: ["India", "ভারত"] };

const ROLE: Record<string, [string, string]> = {
  author: ["Books", "বই"],
  translator: ["Translated", "অনূদিত"],
  editor: ["Edited", "সম্পাদিত"],
  illustrator: ["Illustrated", "চিত্রিত"],
};

/** Boi-O layer on an author / publisher page (verified profile, storefront …). All optional. */
export type EntityLayer = {
  /** Next to the name, e.g. a verified badge. */
  badge?: React.ReactNode;
  /** Replaces the initial / avatar. */
  avatar?: React.ReactNode;
  /** Under the stats: follow buttons, bio, offers … */
  extra?: React.ReactNode;
  /** More tabs after "Books" (reviews, upcoming …). Without any, the list shows on its own. */
  tabs?: { id: string; label: string; content: React.ReactNode }[];
};

/**
 * The one page per author / publisher (/author/<slug>, /publisher/<slug>): names, counts and all
 * their works from the catalog (Popular / Newest, Load more), plus an optional Boi-O layer.
 */
export function EntityView(
  props: { filters: CatalogFilters; hits: WorkHit[]; hasMore: boolean; layer?: EntityLayer } & (
    | { kind: "author"; person: Person }
    | { kind: "publisher"; publisher: Publisher }
  ),
) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const { filters, hits, hasMore, layer } = props;
  const [tab, setTab] = useState("books");

  const [name, alt] =
    props.kind === "author"
      ? [props.person.name_bn ?? props.person.name_rom ?? "", props.person.name_bn ? props.person.name_rom : null]
      : [props.publisher.name_bn ?? props.publisher.name_en ?? "", props.publisher.name_bn ? props.publisher.name_en : null];
  const born = props.kind === "author" ? (props.person.born ?? props.person.profile?.born?.year) : null;
  const died = props.kind === "author" ? (props.person.died ?? props.person.profile?.died?.year) : null;
  const life =
    born || died
      ? `${born ? num(born) : "?"}–${died ? num(died) : ""}`
      : props.kind === "publisher"
        ? [props.publisher.city, props.publisher.country && COUNTRY[props.publisher.country] && t(...COUNTRY[props.publisher.country])]
            .filter(Boolean)
            .join(", ") || null
        : null;
  const stats: { value: number; label: string }[] =
    props.kind === "author"
      ? props.person.roles.filter((r) => ROLE[r.role]).map((r) => ({ value: r.works, label: t(...ROLE[r.role]) }))
      : [
          { value: props.publisher.works, label: t("Books", "বই") },
          { value: props.publisher.editions, label: t("Editions", "সংস্করণ") },
        ];
  const sort = filters.sort ?? "popular";

  return (
    <>
      <BackButton />

      <div className="relative flex items-center gap-4 overflow-hidden">
        <Kalka className="pointer-events-none absolute -right-2 top-0 h-24 w-18 text-rose opacity-15" />
        {layer?.avatar ? (
          layer.avatar
        ) : props.kind === "author" ? (
          <Avatar name={alt ?? name} size="lg" />
        ) : (
          <span aria-hidden className="grid size-20 shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-3xl text-forest">
            {[...name][0]}
          </span>
        )}
        <div className="relative min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {props.kind === "author" ? t("Writer", "লেখক") : t("Publisher", "প্রকাশক")}
          </p>
          <h1 className="flex flex-wrap items-center gap-1.5 break-words font-serif text-2xl leading-tight">
            {name}
            {layer?.badge}
          </h1>
          {alt && <p className="text-ink-soft">{alt}</p>}
          {life && <p className="text-sm text-ink-soft">{life}</p>}
        </div>
      </div>

      {stats.length > 0 && (
        <Card className="mt-5 flex divide-x divide-line py-4">
          {stats.slice(0, 3).map((s) => (
            <div key={s.label} className="flex-1">
              <Stat value={num(groupNum(s.value))} label={s.label} />
            </div>
          ))}
        </Card>
      )}

      {layer?.extra}

      {layer?.tabs?.length ? (
        <div className="mt-6">
          <Tabs
            tabs={[{ id: "books", label: t("Books", "বই") }, ...layer.tabs.map(({ id, label }) => ({ id, label }))]}
            value={tab}
            onChange={setTab}
            label={props.kind === "author" ? t("Author", "লেখক") : t("Publisher", "প্রকাশক")}
          />
        </div>
      ) : null}
      {tab !== "books" && layer?.tabs?.find((x) => x.id === tab)?.content}

      <div hidden={tab !== "books"}>
      <Rail as="div" role="group" label={t("Sort", "সাজান")} className={`${layer?.tabs?.length ? "" : "mt-6 "}gap-2 pb-1`}>
        {(["popular", "newest"] as const).map((s) => (
          <Chip
            key={s}
            active={sort === s}
            onClick={() => start(() => router.replace(s === "newest" ? `${path}?sort=newest` : path, { scroll: false }))}
          >
            {s === "popular" ? t("Popular", "জনপ্রিয়") : t("Newest", "নতুন")}
          </Chip>
        ))}
      </Rail>

      <div className="mt-3" aria-busy={pending}>
        {pending ? (
          <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
            <SkeletonWorkRows />
          </div>
        ) : (
          <WorkList
            key={filterQuery(filters)}
            initial={hits}
            hasMore={hasMore}
            filters={filters}
            empty={<EmptyState icon={BookX} title={t("No books listed yet", "এখনো কোনো বই তালিকায় নেই")} />}
          />
        )}
      </div>
      </div>
    </>
  );
}
