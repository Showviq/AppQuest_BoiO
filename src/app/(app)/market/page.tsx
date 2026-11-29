"use client";

import { Inbox, Plus, Search, SearchX, SlidersHorizontal, Store, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { partyName } from "@/components/market/deal";
import { FilterSheet, type Filters, activeFilterCount, noFilters, toggleCondition } from "@/components/market/filter-sheet";
import { HowItWorks } from "@/components/market/how-it-works";
import { ListingCard, StatusBadge } from "@/components/market/listing-card";
import { market, useAgo, useMarket, useTaka } from "@/components/market/my-listings";
import { SellSheet } from "@/components/market/sell-sheet";
import { useToast } from "@/components/toast";
import { BackButton, Button, Chip, EmptyState, IconButton, PageTitle, Rail, SkeletonList, Tabs, searchField } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook, searchBooks } from "@/lib/mock-data";
import { conditions, getListing, listings } from "@/lib/mock/market";

type Tab = "buy" | "selling" | "requests";
const TAB_KEY = "boio-market-tab";

export default function Market() {
  const t = useT();
  const num = useNum();
  const term = useTerm();
  const taka = useTaka();
  const ago = useAgo();
  const toast = useToast();
  const m = useMarket();
  const [tab, setTabState] = useState<Tab>("buy");
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filters>(noFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [sellKey, setSellKey] = useState(0);

  // Come back to the same tab after opening a listing.
  useEffect(() => {
    try {
      const v = sessionStorage.getItem(TAB_KEY);
      if (v === "selling" || v === "requests") setTabState(v);
    } catch {}
  }, []);
  const setTab = (v: Tab) => {
    setTabState(v);
    try {
      sessionStorage.setItem(TAB_KEY, v);
    } catch {}
  };

  const results = useMemo(() => {
    const ids = q.trim() ? new Set(searchBooks(q).map((b) => b.id)) : null;
    return listings.filter(
      (l) =>
        (!ids || ids.has(l.bookId)) &&
        (f.conditions.length === 0 || f.conditions.includes(l.condition)) &&
        l.price <= f.max &&
        (!f.area || l.area === f.area) &&
        (!f.delivery || l.delivery) &&
        (!f.pickup || l.pickup)
    );
  }, [q, f]);

  const incoming = m.requests.filter((r) => r.dir === "in");
  const outgoing = m.requests.filter((r) => r.dir === "out").sort((a, b) => b.at - a.at);
  const newIn = incoming.filter((r) => r.status === "waiting").length;
  const activeCount = activeFilterCount(f);

  const openSell = () => {
    setSellKey((k) => k + 1);
    setSellOpen(true);
  };

  const count = (n: number, hot = false) =>
    n > 0 ? (
      <span className={`ml-1 tabular-nums ${hot ? "rounded-full bg-forest px-1.5 text-2xs text-on-forest" : "text-ink-soft"}`}>
        {num(n)}
      </span>
    ) : null;

  return (
    <>
      <BackButton href="/more" />
      <PageTitle
        action={
          <Button size="sm" onClick={openSell}>
            <Plus size={16} aria-hidden /> {t("Sell", "বিক্রি")}
          </Button>
        }
      >
        {t("Marketplace", "মার্কেটপ্লেস")}
      </PageTitle>

      <Tabs
        label={t("Marketplace", "মার্কেটপ্লেস")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "buy", label: t("Buy", "কিনুন") },
          { id: "selling", label: <>{t("Selling", "বিক্রি করছি")}{count(newIn, true)}</> },
          { id: "requests", label: <>{t("My requests", "আমার অনুরোধ")}{count(outgoing.filter((r) => r.status === "accepted" || r.status === "countered").length, true)}</> },
        ]}
      />

      {tab === "buy" && (
        <>
          <HowItWorks />
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Search listings", "বিজ্ঞাপন খুঁজুন")}
                aria-label={t("Search listings", "বিজ্ঞাপন খুঁজুন")}
                className={searchField}
              />
            </div>
            <IconButton
              onClick={() => setFilterOpen(true)}
              label={activeCount > 0 ? t(`Filters, ${activeCount} active`, `ফিল্টার, ${num(activeCount)}টি চালু`) : t("Filters", "ফিল্টার")}
              className="relative size-12 border border-line-strong/50 bg-surface hover:border-line-strong"
            >
              <SlidersHorizontal size={18} aria-hidden />
              {activeCount > 0 && (
                <span aria-hidden className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-forest text-2xs text-on-forest">
                  {num(activeCount)}
                </span>
              )}
            </IconButton>
          </div>

          <Rail as="div" className="mt-3 gap-2">
            {conditions.map((c) => (
              <Chip key={c} active={f.conditions.includes(c)} onClick={() => setF((x) => toggleCondition(x, c))}>
                {term(c)}
              </Chip>
            ))}
          </Rail>

          <ul className="mt-4 flex flex-col gap-3">
            {results.map((l) => (
              <li key={l.id}>
                <ListingCard listing={l} />
              </li>
            ))}
          </ul>
          {results.length === 0 && (
            <EmptyState
              icon={SearchX}
              title={t("No listings match", "মিলছে না")}
              action={
                <Button size="sm" variant="outline" onClick={() => { setF(noFilters); setQ(""); }}>
                  {t("Clear filters", "ফিল্টার মুছুন")}
                </Button>
              }
            />
          )}
        </>
      )}

      {tab === "selling" &&
        (!m.ready ? (
          <SkeletonList rows={2} />
        ) : m.listings.length === 0 ? (
          <EmptyState
            icon={Store}
            title={t("No listings yet", "এখনো কোনো বিজ্ঞাপন নেই")}
            action={
              <Button size="sm" onClick={openSell}>
                <Plus size={16} aria-hidden /> {t("List a book", "বই তালিকাভুক্ত করুন")}
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {m.listings.map((l) => {
              const b = getBook(l.bookId);
              if (!b) return null;
              const reqs = incoming.filter((r) => r.listingId === l.id);
              const waiting = reqs.filter((r) => r.status === "waiting").length;
              return (
                <li key={l.id} className="relative">
                  <Link href={`/market/${l.id}`} className="card-hover flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pr-14 shadow-xs">
                    <BookCover book={b} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-serif">{b.title}</p>
                      <p className="truncate text-sm text-ink-soft">
                        <span className="tabular-nums">{taka(l.price)}</span> · {term(l.condition)} · {term(l.area)}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                        <StatusBadge status={l.status} />
                        {waiting > 0 ? (
                          <span className="font-medium text-forest">{t(`${waiting} new`, `${num(waiting)}টি নতুন`)}</span>
                        ) : (
                          <span>{t(`${reqs.length} requests`, `${num(reqs.length)}টি অনুরোধ`)}</span>
                        )}
                        <span>· {ago(l.at)}</span>
                      </p>
                    </div>
                  </Link>
                  {l.status !== "reserved" && (
                    <IconButton
                      onClick={() => { market.removeListing(l.id); toast(t("Listing removed", "বিজ্ঞাপন সরানো হয়েছে")); }}
                      label={t(`Remove ${b.title}`, `${b.title} সরান`)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-soft hover:text-danger"
                    >
                      <Trash2 size={18} aria-hidden />
                    </IconButton>
                  )}
                </li>
              );
            })}
          </ul>
        ))}

      {tab === "requests" &&
        (!m.ready ? (
          <SkeletonList rows={3} />
        ) : outgoing.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={t("No requests yet", "এখনো কোনো অনুরোধ নেই")}
            action={
              <Button size="sm" variant="outline" onClick={() => setTab("buy")}>
                {t("Browse books", "বই দেখুন")}
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {outgoing.map((r) => {
              const l = getListing(r.listingId);
              const b = l && getBook(l.bookId);
              if (!l || !b) return null;
              return (
                <li key={r.id}>
                  <Link href={`/market/${l.id}`} className="card-hover flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs">
                    <BookCover book={b} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-serif">{b.title}</p>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className="truncate text-sm text-ink-soft">
                        {r.kind === "buy" ? t("Buy", "কেনা") : t("Offer", "প্রস্তাব")}{" "}
                        <span className="tabular-nums">{taka(r.price)}</span>
                        {r.status === "countered" && r.counter && (
                          <span className="font-medium text-ink"> → {taka(r.counter)}</span>
                        )}{" "}
                        · {partyName(r)}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-soft">{ago(r.at)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} f={f} setF={setF} count={results.length} />

      <SellSheet
        key={sellKey}
        open={sellOpen}
        onClose={() => setSellOpen(false)}
        onSubmit={(l) => {
          market.addListing(l);
          setTab("selling");
          toast(t("Listed", "তালিকাভুক্ত হয়েছে"), "success");
          setSellOpen(false);
        }}
      />
    </>
  );
}
