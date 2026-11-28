"use client";

import { BookOpen, Camera, Plus, Search, SearchX, SlidersHorizontal, Store, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ListingCard } from "@/components/market/listing-card";
import { ME, taka, useMyListings } from "@/components/market/my-listings";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Badge, BackButton, Button, Card, Chip, EmptyState, Field, IconButton, PageTitle, Switch, Tabs, field, Rail } from "@/components/ui";
import { books, getBook, searchBooks } from "@/lib/mock-data";
import { type Area, type Condition, areas, conditions, listings } from "@/lib/mock/market";

type Filters = { conditions: Condition[]; max: number; area: Area | null; delivery: boolean; pickup: boolean };
const noFilters: Filters = { conditions: [], max: 500, area: null, delivery: false, pickup: false };

export default function Market() {
  const [tab, setTab] = useState<"buy" | "sell">("buy");
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filters>(noFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const { mine, add, remove } = useMyListings();
  const toast = useToast();

  const activeCount =
    f.conditions.length + (f.max < 500 ? 1 : 0) + (f.area ? 1 : 0) + (f.delivery ? 1 : 0) + (f.pickup ? 1 : 0);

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

  return (
    <>
      <BackButton href="/more" />
      <PageTitle
        action={
          <Button size="sm" onClick={() => setSellOpen(true)}>
            <Plus size={16} aria-hidden /> Sell
          </Button>
        }
      >
        Marketplace
      </PageTitle>

      <Tabs
        label="Marketplace"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "buy", label: "Buy" },
          { id: "sell", label: <>My listings <span className="tabular-nums text-ink-soft">{mine.length}</span></> },
        ]}
      />

      {tab === "buy" ? (
        <>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search listings"
                aria-label="Search listings"
                className={`${field} rounded-full pl-11`}
              />
            </div>
            <IconButton
              onClick={() => setFilterOpen(true)}
              label={activeCount > 0 ? `Filters, ${activeCount} active` : "Filters"}
              className="relative size-12 border border-line-strong/50 bg-surface hover:border-line-strong"
            >
              <SlidersHorizontal size={18} aria-hidden />
              {activeCount > 0 && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-forest text-2xs text-on-forest"
                >
                  {activeCount}
                </span>
              )}
            </IconButton>
          </div>

          <Rail as="div" className="mt-3 gap-2">
            {conditions.map((c) => (
              <Chip
                key={c}
                active={f.conditions.includes(c)}
                onClick={() =>
                  setF((x) => ({
                    ...x,
                    conditions: x.conditions.includes(c) ? x.conditions.filter((y) => y !== c) : [...x.conditions, c],
                  }))
                }
              >
                {c}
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
              title="No listings match"
              action={
                <Button size="sm" variant="outline" onClick={() => { setF(noFilters); setQ(""); }}>
                  Clear filters
                </Button>
              }
            />
          )}
        </>
      ) : mine.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No listings yet"
          action={
            <Button size="sm" onClick={() => setSellOpen(true)}>
              <Plus size={16} aria-hidden /> List a book
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {mine.map((l) => {
            const b = getBook(l.bookId)!;
            return (
              <li key={l.id}>
                <Card className="flex items-center gap-3 p-3">
                  <BookCover book={b} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif">{b.title}</p>
                    <p className="truncate text-sm text-ink-soft">
                      {taka(l.price)} · {l.condition} · {l.area}
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-ink-soft">
                      <Badge tone="forest">Active</Badge> 0 views
                    </p>
                  </div>
                  <IconButton
                    onClick={() => { remove(l.id); toast("Listing removed"); }}
                    label={`Remove ${b.title}`}
                    className="text-ink-soft hover:text-danger"
                  >
                    <Trash2 size={18} aria-hidden />
                  </IconButton>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filters">
        <p className="mb-2 text-sm font-medium">Condition</p>
        <div className="flex flex-wrap gap-2">
          {conditions.map((c) => (
            <Chip
              key={c}
              active={f.conditions.includes(c)}
              onClick={() =>
                setF((x) => ({
                  ...x,
                  conditions: x.conditions.includes(c) ? x.conditions.filter((y) => y !== c) : [...x.conditions, c],
                }))
              }
            >
              {c}
            </Chip>
          ))}
        </div>
        <label htmlFor="max-price" className="mb-1 mt-6 flex justify-between text-sm font-medium">
          Max price <span className="font-semibold tabular-nums">{f.max >= 500 ? "Any" : taka(f.max)}</span>
        </label>
        <input
          id="max-price"
          type="range"
          min={50}
          max={500}
          step={10}
          value={f.max}
          onChange={(e) => setF((x) => ({ ...x, max: Number(e.target.value) }))}
          aria-valuetext={f.max >= 500 ? "Any" : taka(f.max)}
          className="h-11 w-full cursor-pointer accent-[var(--forest)]"
        />
        <p className="mb-2 mt-6 text-sm font-medium">Location</p>
        <div className="flex flex-wrap gap-2">
          {areas.map((a) => (
            <Chip key={a} active={f.area === a} onClick={() => setF((x) => ({ ...x, area: x.area === a ? null : a }))}>
              {a}
            </Chip>
          ))}
        </div>
        <div className="mt-4 divide-y divide-line">
          <Switch label="Pickup" checked={f.pickup} onChange={(v) => setF((x) => ({ ...x, pickup: v }))} />
          <Switch label="Delivery" checked={f.delivery} onChange={(v) => setF((x) => ({ ...x, delivery: v }))} />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setF(noFilters)} disabled={activeCount === 0}>
            Reset
          </Button>
          <Button onClick={() => setFilterOpen(false)}>Show {results.length}</Button>
        </div>
      </Sheet>

      {sellOpen && (
        <SellSheet
          onClose={() => setSellOpen(false)}
          onSubmit={(l) => {
            add(l);
            setTab("sell");
            toast("Listed", "success");
            setSellOpen(false);
          }}
        />
      )}
    </>
  );
}

function SellSheet({ onClose, onSubmit }: { onClose: () => void; onSubmit: (l: (typeof listings)[number]) => void }) {
  const [bookId, setBookId] = useState(books[0].id);
  const [condition, setCondition] = useState<Condition>("Good");
  const [price, setPrice] = useState(150);
  const [area, setArea] = useState<Area>("Dhanmondi");
  const [pickup, setPickup] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [photos, setPhotos] = useState(0);
  const book = getBook(bookId)!;

  return (
    <Sheet open onClose={onClose} title="Sell a book">
      <div className="flex items-end gap-3">
        <BookCover book={book} size="sm" />
        <Field label="Book" className="min-w-0 flex-1">
          {(a) => (
            <select {...a} value={bookId} onChange={(e) => setBookId(e.target.value)} className={field}>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <p className="mb-2 mt-6 text-sm font-medium">Photos</p>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: photos }).map((_, i) => (
          <div
            key={i}
            role="img"
            className="grid size-16 place-items-center rounded-xl"
            style={{ background: book.cover.bg, color: book.cover.fg }}
            aria-label={`Photo ${i + 1}`}
          >
            <BookOpen size={18} aria-hidden />
          </div>
        ))}
        {photos < 4 && (
          <button
            onClick={() => setPhotos((n) => n + 1)}
            aria-label="Add photo"
            className="grid size-16 place-items-center rounded-xl border border-dashed border-line-strong text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Camera size={20} aria-hidden />
          </button>
        )}
      </div>

      <p className="mb-2 mt-6 text-sm font-medium">Condition</p>
      <div className="flex flex-wrap gap-2">
        {conditions.map((c) => (
          <Chip key={c} active={condition === c} onClick={() => setCondition(c)}>
            {c}
          </Chip>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Field label="Price (৳)" error={!price ? "Enter a price" : undefined}>
          {(a) => (
            <input
              {...a}
              type="number"
              inputMode="numeric"
              min={0}
              value={price}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
              className={field}
            />
          )}
        </Field>
        <Field label="Area">
          {(a) => (
            <select {...a} value={area} onChange={(e) => setArea(e.target.value as Area)} className={field}>
              {areas.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="mt-3 divide-y divide-line">
        <Switch label="Pickup" checked={pickup} onChange={setPickup} />
        <Switch label="Delivery" checked={delivery} onChange={setDelivery} />
      </div>
      {!pickup && !delivery && (
        <p role="alert" className="mt-1 text-xs text-danger">
          Choose pickup or delivery
        </p>
      )}

      <Button
        size="lg"
        className="mt-6 w-full"
        disabled={!price || (!pickup && !delivery)}
        onClick={() =>
          onSubmit({
            id: `m${Date.now()}`,
            bookId,
            seller: ME,
            condition,
            price,
            area,
            pickup,
            delivery,
            ago: "now",
          })
        }
      >
        List for {taka(price)}
      </Button>
    </Sheet>
  );
}
