"use client";

import { BadgeCheck, Check, ChevronRight, MapPin, Share2, Ticket } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "@/components/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { EntityView } from "@/components/catalog/entity-view";
import { type PickHit, StaffPicks } from "@/components/catalog/staff-picks";
import { RailHead } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { IconButton, Rail, SkeletonList } from "@/components/ui";
import { WorkTabList } from "@/components/catalog/work-list";
import { type CatalogFilters } from "@/lib/catalog-params";
import { useTerm } from "@/lib/i18n-terms";
import { AuthorFollowButton, AuthorPostList } from "@/components/social/author-posts";
import { LookPreview } from "@/components/catalog/look-preview";
import { PublisherBand, PublisherCover, PublisherLogo, PublisherSections, PublisherTexture } from "@/components/catalog/publisher-home";
import { TeamInvite } from "@/components/catalog/team-invite";
import { type Colours, type PublisherLook, type ShownSection, themeVars } from "@/lib/publisher-page";
import type { PostList, PublisherRole } from "@/lib/reader-data";
import { bookHref, mockPublisherHref, publisherHref } from "@/lib/links";
import { mockPublisherFor } from "@/lib/mock/catalog-map";
import { getPublisher as getStore, publishers as stores } from "@/lib/mock/market";
import { getBook } from "@/lib/mock-data";
import type { Publisher, WorkPage } from "@/server/catalog/db";

/** Fills the whole column (its padding in (app)/layout.tsx), to the bottom of the screen. */
const GROUND = "pub-ground relative -mx-4 -mb-28 -mt-4 min-h-dvh px-4 pb-28 pt-4 lg:-mx-8 lg:-mb-12 lg:px-8 lg:pb-12";

// The team's tools: readers never load them.
const PublisherManage = dynamic(() => import("@/components/catalog/publisher-manage").then((m) => m.PublisherManage), { loading: () => <SkeletonList rows={3} /> });
const PublisherUpdates = dynamic(() => import("@/components/catalog/publisher-manage").then((m) => m.PublisherUpdates), { loading: () => <SkeletonList rows={2} /> });

/**
 * /publisher/<slug>: the catalog publisher (names, counts, all books) plus, for a publisher that
 * has claimed its page on Boi-O (demo: lib/mock/market), the storefront: follow, Boi Mela stall,
 * offers and curated shelves. Its own rows of books come first (D-089).
 */
export function PublisherView({
  publisher,
  filters,
  list,
  verified,
  picks = [],
  reports,
  study,
  followers = 0,
  posts,
  team,
  invite,
  tab,
  look: saved = {},
  sections = [],
  footer,
}: {
  publisher: Publisher;
  filters: CatalogFilters;
  list: WorkPage;
  /** Claimed and verified (catalog.owner; the demo storefronts are owners 'demo:<id>'). */
  verified?: boolean;
  /** The publisher's Staff picks (seed; Studio edits on this device replace them). */
  picks?: PickHit[];
  /** Its reports and documents (unlisted, docs/catalog/types.md "Book types"): a Reports tab when any. */
  reports?: { list: WorkPage; filters: CatalogFilters };
  /** Its study books, the same way. */
  study?: { list: WorkPage; filters: CatalogFilters };
  followers?: number;
  /** Its updates, first page. */
  posts?: PostList;
  /** My role on its team: brings the update box and Manage. */
  team?: PublisherRole | null;
  /** The role I am invited to. */
  invite?: PublisherRole | null;
  /** The tab to open (?tab=). */
  tab?: string;
  /** Its own colours, cover and logo, and its rows of books (D-089). */
  look?: PublisherLook;
  sections?: ShownSection[];
  /** Under everything, on the same background. */
  footer?: React.ReactNode;
}) {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const toast = useToast();
  const [claimed, setClaimed] = useState<string[]>([]);
  const storeId = mockPublisherFor(publisher.id);
  const p = storeId ? getStore(storeId) : undefined;
  const name = publisher.name_bn ?? publisher.name_en ?? "";
  const stall = (s: string) => t(s, n(s.replace(/^Pavilion/, "প্যাভিলিয়ন").replace(/^Stall/, "স্টল")));

  const badge = <BadgeCheck size={22} className="shrink-0 text-forest" role="img" aria-label={t("Verified publisher", "যাচাই করা প্রকাশক")} />;
  const [tried, setTried] = useState<Colours | null>();
  const look: PublisherLook = tried === undefined ? saved : { ...saved, colours: tried ?? undefined };
  const home = sections.length ? <PublisherSections sections={sections} path={publisherHref(publisher.slug ?? publisher.id)} colours={look.colours} /> : undefined;
  const custom = Boolean(look.cover || look.logo || look.colours);
  const cover = saved.cover ? <PublisherCover look={look} /> : undefined;
  const band = look.colours && <PublisherBand colours={look.colours} />;
  // Always the same wrapper: trying colours must not remount the page (and the form they are tried in).
  const themed = (view: React.ReactNode) => (
    <LookPreview.Provider value={setTried}>
      <div className={look.colours ? `pub-theme ${look.colours.background ? GROUND : ""}` : undefined} style={look.colours && (themeVars(look.colours) as React.CSSProperties)}>
        {look.colours?.background && <PublisherTexture colours={look.colours} />}
        <div className="relative">
          {view}
          {footer}
        </div>
      </div>
    </LookPreview.Provider>
  );
  // The sample picks and storefront rows give way to what the publisher chose.
  const pickSection = home ? null : <StaffPicks publisherId={publisher.id} seed={picks} />;
  const tabs = [
    ...(team || posts?.posts.length ? [{ id: "posts", label: t("Updates", "আপডেট"), content: team ? <PublisherUpdates id={publisher.id} team initial={posts} /> : <div className="mt-4"><AuthorPostList personId={publisher.id} initial={posts} /></div> }] : []),
    ...([
      ["study", t("Study", "পড়াশোনা"), study],
      ["reports", t("Reports", "প্রতিবেদন"), reports],
    ] as const).flatMap(([id, label, of]) =>
      of
        ? [
            {
              id,
              label,
              content: (
                <div className="mt-4">
                  <WorkTabList first={of.list} filters={of.filters} />
                </div>
              ),
            },
          ]
        : [],
    ),
    ...(team ? [{ id: "manage", label: t("Manage", "পরিচালনা"), content: <PublisherManage id={publisher.id} name={name} samples={(sections.find((s) => s.hits.length)?.hits ?? list.hits).slice(0, 4)} /> }] : []),
  ];
  const follow = (
    <>
      {invite && <TeamInvite id={publisher.id} role={invite} />}
      <div className="mt-4 flex items-center gap-3">
        {!team && <AuthorFollowButton publisher personId={publisher.id} name={name} nameEn={publisher.name_en ?? undefined} size="md" className="flex-1" />}
        {followers > 0 && (
          <span className="shrink-0 text-sm text-ink-soft">
            {n(followers)} {t(followers === 1 ? "follower" : "followers", "ফলোয়ার")}
          </span>
        )}
      </div>
    </>
  );
  if (!p)
    return themed(
      <EntityView
        kind="publisher"
        publisher={publisher}
        filters={filters}
        list={list}
        layer={{
          badge: verified ? badge : undefined,
          avatar: custom ? <PublisherLogo look={look} name={name} /> : undefined,
          cover,
          band,
          home,
          extra: (
            <>
              {follow}
              {verified && pickSection}
            </>
          ),
          tabs,
          tab,
        }}
      />,
    );

  const extra = (
    <>
      <p className="mt-3 text-sm text-ink-soft">
        {t("Since", "প্রতিষ্ঠা")} {n(p.since)}
      </p>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">{follow}</div>
        <IconButton
          onClick={() => toast(t("Link copied", "লিংক কপি হলো"), "success")}
          label={t("Share", "শেয়ার")}
          className="border border-line bg-surface shadow-xs hover:border-line-strong"
        >
          <Share2 size={18} aria-hidden />
        </IconButton>
      </div>

      {pickSection}

      <Link
        href="/boimela"
        className="card-hover mt-4 flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-xs"
        style={{ background: p.color }}
      >
        <MapPin size={20} className="shrink-0" aria-hidden />
        <span className="min-w-0 truncate font-medium">
          {t("Boi Mela", "বইমেলা")} · {stall(p.stall)}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5 text-sm font-medium">
          {t("Map", "ম্যাপ")} <ChevronRight size={16} aria-hidden />
        </span>
      </Link>

      <section className="mt-8" aria-labelledby="h-offers">
        <RailHead id="h-offers" title={t("Offers", "অফার")} />
        <Rail className="gap-3 pb-3 pt-1" label={t("Offers", "অফার")}>
          {p.promos.map((pr) => {
            const on = claimed.includes(pr.title);
            return (
              <li key={pr.title} className="w-[78%] max-w-72 shrink-0">
                <button
                  onClick={() => {
                    setClaimed((c) => (on ? c.filter((x) => x !== pr.title) : [...c, pr.title]));
                    toast(
                      on ? t("Offer removed", "অফার সরানো হলো") : t("Offer saved · show it at the stall", "অফার সেভ হলো · স্টলে দেখান"),
                      on ? "info" : "success",
                    );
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
                    {on ? <Check size={14} className="pop" aria-hidden /> : <Ticket size={14} aria-hidden />} {on ? t("Saved", "সেভ করা") : t("Save", "সেভ")}
                  </span>
                  <span className="relative font-serif text-2xl">{term(pr.title)}</span>
                  <span className="relative text-sm opacity-90">{term(pr.sub)}</span>
                </button>
              </li>
            );
          })}
        </Rail>
      </section>

      {!home && p.sections.map((s) => (
        <section key={s.title} className="mt-8">
          <RailHead title={term(s.title)} />
          <Rail className="gap-4 pb-3 pt-1">
            {s.bookIds.map((bid) => {
              const b = getBook(bid);
              if (!b) return null;
              return (
                <li key={bid} className="w-28 shrink-0">
                  <Link href={bookHref(b.id)} className="group block rounded-lg">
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
        <RailHead title={t("Other publishers", "অন্য প্রকাশক")} href="/publishers" />
        <Rail className="gap-3 pb-1">
          {stores
            .filter((x) => x.id !== p.id)
            .map((x) => (
              <li key={x.id} className="shrink-0">
                <Link
                  href={mockPublisherHref(x.id)}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-4 text-sm font-medium shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full font-serif text-white" style={{ background: x.color }} aria-hidden>
                    {[...x.name][0]}
                  </span>
                  {x.name}
                </Link>
              </li>
            ))}
        </Rail>
      </section>

      <h2 className="mt-10 font-display text-xl font-extrabold tracking-tight">{t("All books", "সব বই")}</h2>
    </>
  );

  return themed(
    <EntityView
      kind="publisher"
      publisher={publisher}
      filters={filters}
      list={list}
      layer={{
        cover,
        band,
        home,
        avatar: custom ? (
          <PublisherLogo look={look} name={name} />
        ) : (
          <span
            aria-hidden
            className="grid size-20 shrink-0 place-items-center rounded-2xl font-serif text-3xl text-white shadow-lg"
            style={{ background: p.color }}
          >
            {[...name][0]}
          </span>
        ),
        badge,
        extra,
        tabs,
        tab,
      }}
    />,
  );
}
