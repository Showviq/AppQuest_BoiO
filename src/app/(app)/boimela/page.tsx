"use client";

import { BookPlus, Clock, MapPin, Minus, Phone, Plus, Search, SearchX, Store, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Accordion, BackButton, Button, EmptyState, Field, IconButton, PageTitle, Progress, Tabs, buttonClass, field, Rail } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { books, getBook } from "@/lib/mock-data";
import { type Crowd, type MelaStall, crowd, crowdByHour, melaStalls, signings } from "@/lib/mock/events";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";
import { bookHref, mockPublisherHref } from "@/lib/links";

type Tab = "map" | "stalls" | "schedule" | "wishlist";
type Wish = { bookId: string; price: number; qty: number };

const crowdTint: Record<Crowd, string> = { Low: "bg-forest", Medium: "bg-gold", High: "bg-danger" };
const crowdBar: Record<Crowd, number> = { Low: 33, Medium: 66, High: 100 };
const WKEY = "boio-mela-wishlist-v1";

/** "Pavilion 12" → "প্যাভিলিয়ন ১২" in Bangla. */
function useStall() {
  const { lang } = useLang();
  const n = useNum();
  return (s: string) => (lang === "bn" ? n(s.replace("Pavilion", "প্যাভিলিয়ন").replace("Stall", "স্টল")) : s);
}

export default function BoiMela() {
  const [tab, setTab] = useState<Tab>("map");
  const [q, setQ] = useState("");
  const [stall, setStall] = useState<MelaStall | null>(null);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const st = useStall();

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s
      ? melaStalls.filter((x) => x.publisher.includes(q.trim()) || x.stall.toLowerCase().includes(s) || x.publisherId?.includes(s))
      : melaStalls;
  }, [q]);
  const highlight = new Set(q.trim() ? matches.map((m) => m.id) : []);

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Boi Mela", "বইমেলা")}</PageTitle>

      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
          <Phone size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t("No internet? Dial *XXX#", "ইন্টারনেট নেই? ডায়াল করুন *XXX#")}</p>
          <p className="text-sm text-ink-soft">{t("Any Banglalink phone", "যেকোনো বাংলালিংক ফোন")}</p>
        </div>
      </div>

      <div className="relative mb-4">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Publisher or stall no.", "প্রকাশক বা স্টল নং")}
          aria-label={t("Find a publisher or stall", "প্রকাশক বা স্টল খুঁজুন")}
          className={`${field} rounded-full pl-11`}
        />
      </div>

      <Tabs
        label={t("Boi Mela", "বইমেলা")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "map", label: t("Map", "মানচিত্র") },
          { id: "stalls", label: t("Stalls", "স্টল") },
          { id: "schedule", label: t("Today", "আজ") },
          { id: "wishlist", label: t("Wishlist", "কেনার তালিকা") },
        ]}
      />

      {tab === "map" && (
        <>
          <VenueMap highlight={highlight} onPick={setStall} />
          {q.trim() && (
            <p role="status" className={`mt-2 text-sm ${matches.length ? "text-ink-soft" : "font-medium text-danger"}`}>
              {matches.length ? t(`${matches.length} found`, `${n(matches.length)}টি পাওয়া গেছে`) : t("No stall found", "কোনো স্টল পাওয়া যায়নি")}
            </p>
          )}
          <section className="mt-8" aria-label={t("Crowd", "ভিড়")}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
              <UsersRound size={18} aria-hidden /> {t("Crowd now", "এখনকার ভিড়")}
            </h2>
            <ul className="grid grid-cols-2 gap-3">
              {crowd.map((c) => (
                <li key={c.zone} className="min-w-0 rounded-2xl border border-line bg-surface p-3 shadow-xs">
                  <p className="break-words text-sm">{term(c.zone)}</p>
                  <p className="mt-1 flex items-center gap-2 font-semibold">
                    <span aria-hidden className={`size-2.5 rounded-full ${crowdTint[c.level]}`} /> {term(c.level)}
                  </p>
                  <p className="text-xs text-ink-soft">{t(c.updated, c.updatedBn ?? c.updated)}</p>
                </li>
              ))}
            </ul>
            <div className="mt-3 rounded-2xl border border-line bg-surface p-3 shadow-xs">
              <p className="mb-2 text-xs font-medium text-ink-soft">{t("Usually busy", "সাধারণত ভিড়")}</p>
              <ul className="flex h-20 items-end gap-2">
                {crowdByHour.map((h) => (
                  <li key={h.hour} className="flex flex-1 flex-col items-center gap-1">
                    <span
                      role="img"
                      className={`w-full rounded-t-md ${crowdTint[h.level]} opacity-80`}
                      style={{ height: `${crowdBar[h.level] * 0.5}px` }}
                      aria-label={`${t(h.hour, h.hourBn ?? h.hour)}: ${term(h.level)}`}
                    />
                    <span className="text-2xs text-ink-soft">{t(h.hour, h.hourBn ?? h.hour)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </>
      )}

      {tab === "stalls" && (
        <ul className="divide-y divide-line">
          {matches.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setStall(s)}
                className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-surface-2"
              >
                <MapPin size={18} className="shrink-0 text-gold" aria-hidden />
                <span className="min-w-0 flex-1 font-medium">{s.publisher}</span>
                <span className="shrink-0 text-right text-sm text-ink-soft">
                  {st(s.stall)}
                  <br />
                  {term(s.zone)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === "stalls" && matches.length === 0 && (
        <EmptyState
          compact
          icon={SearchX}
          title={t("No publisher found", "কোনো প্রকাশক পাওয়া যায়নি")}
          action={
            <Button size="sm" variant="outline" onClick={() => setQ("")}>
              {t("Clear search", "খোঁজ মুছুন")}
            </Button>
          }
        />
      )}

      {tab === "schedule" && (
        <ol className="relative ml-2 border-l border-line">
          {signings.map((s) => (
            <li key={s.time + s.author} className="relative pb-5 pl-5">
              <span className="absolute -left-[5px] top-1.5 size-2.5 rounded-full bg-gold" aria-hidden />
              <p className="flex items-center gap-1 text-sm font-semibold text-forest">
                <Clock size={14} aria-hidden /> {n(s.time)}
              </p>
              <p className="font-medium">{s.author}</p>
              <p className="text-sm text-ink-soft">
                {s.book} · {st(s.stall)}
              </p>
            </li>
          ))}
        </ol>
      )}

      {tab === "wishlist" && <Wishlist />}

      <div className="mt-8 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Trending at the fair", "মেলায় জনপ্রিয়")}>
          <Rail className="gap-3 pb-1" bleed={false}>
            {[...books]
              .filter((b) => b.lang === "bn")
              .sort((a, b) => b.ratings - a.ratings)
              .slice(0, 6)
              .map((b) => (
                <li key={b.id} className="w-20 shrink-0">
                  <Link href={bookHref(b.id)} aria-label={b.title} className="block rounded-lg transition-opacity hover:opacity-85">
                    <BookCover book={b} size="sm" />
                  </Link>
                </li>
              ))}
          </Rail>
        </Accordion>
      </div>
      <p className="mt-4 text-center text-xs text-ink-soft">{t("Demo stall data", "ডেমো স্টল তথ্য")}</p>

      <Sheet open={!!stall} onClose={() => setStall(null)} title={stall?.publisher ?? ""}>
        {stall && (
          <>
            <p className="flex items-center gap-2 text-lg">
              <MapPin size={20} className="text-gold" aria-hidden /> {st(stall.stall)}
            </p>
            <p className="text-ink-soft">{term(stall.zone)}</p>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              {signings
                .filter((s) => s.stall === stall.stall)
                .map((s) => (
                  <li key={s.time} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
                    <Clock size={14} className="shrink-0" aria-hidden /> {n(s.time)} · {s.author}
                  </li>
                ))}
            </ul>
            {stall.publisherId && (
              <Link
                href={mockPublisherHref(stall.publisherId)}
                className={buttonClass("primary", "lg", "mt-6 w-full")}
              >
                <Store size={18} aria-hidden /> {t("Storefront", "দোকান")}
              </Link>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

/** Two venue zones on one stylised plan. Not the real layout. */
function VenueMap({ highlight, onPick }: { highlight: Set<string>; onPick: (s: MelaStall) => void }) {
  const dim = highlight.size > 0;
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const st = useStall();
  return (
    <div className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-surface-2 sm:aspect-[4/3]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <rect x="4" y="56" width="38" height="40" rx="4" fill="var(--gold)" opacity=".15" />
        <rect x="46" y="4" width="50" height="62" rx="4" fill="var(--forest)" opacity=".12" />
        <path d="M0 50 L100 50" stroke="var(--line)" strokeWidth="3" />
        <path d="M44 0 L44 100" stroke="var(--line)" strokeWidth="2" strokeDasharray="2 2" />
        <g fontSize="3.2" fill="var(--ink-soft)">
          <text x="6" y="62">{term("Bangla Academy")}</text>
          <text x="48" y="10">{term("Suhrawardy Udyan")}</text>
          <text x="6" y="48">{t("TSC →", "টিএসসি →")}</text>
          <text x="10" y="30">{t("Entrance", "প্রবেশপথ")}</text>
        </g>
      </svg>
      {melaStalls.map((s) => {
        const hit = highlight.has(s.id);
        const pav = s.stall.startsWith("Pavilion");
        return (
          <button
            key={s.id}
            onClick={() => onPick(s)}
            aria-label={`${s.publisher}, ${st(s.stall)}`}
            className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-lg border text-2xs font-semibold transition hover:z-10 hover:scale-110 hover:border-forest ${
              pav ? "h-8 w-11" : "h-6 w-9"
            } ${
              hit
                ? "z-10 scale-125 border-gold bg-gold text-[#2a1f0a] shadow-lg"
                : `border-line-strong/50 bg-surface ${dim ? "opacity-40" : ""}`
            }`}
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
          >
            {pav ? `${t("P", "প্যা")}${n(s.stall.split(" ")[1])}` : n(s.stall.split(" ")[1])}
          </button>
        );
      })}
    </div>
  );
}

function Wishlist() {
  const toast = useToast();
  const t = useT();
  const n = useNum();
  const [items, setItems] = useState<Wish[]>([
    { bookId: W.himu, price: 200, qty: 1 },
    { bookId: W.dipu, price: 250, qty: 1 },
  ]);
  const [budget, setBudget] = useState(1500);
  const [addOpen, setAddOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      migrateBookIds();
      const raw = localStorage.getItem(WKEY);
      if (raw) {
        const d = JSON.parse(raw);
        setItems(d.items);
        setBudget(d.budget);
      }
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(WKEY, JSON.stringify({ items, budget }));
    } catch {}
  }, [items, budget, loaded]);

  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const left = budget - total;
  const discount = Math.round(total * 0.25); // fair-wide 25% commission discount

  return (
    <>
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t("Budget", "বাজেট")}</span>
          <span className="flex items-center gap-1">
            ৳
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={budget}
              onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))}
              className="h-11 w-28 rounded-xl border border-line-strong/50 bg-bg px-3 text-right text-lg font-semibold tabular-nums outline-none transition-colors hover:border-line-strong"
              aria-label={t("Budget in taka", "বাজেট (টাকায়)")}
            />
          </span>
        </label>
        <Progress value={budget ? (total / budget) * 100 : 100} className="mt-3" />
        <div className="mt-4 grid grid-cols-3 gap-2 text-center tabular-nums">
          <div>
            <p className="font-semibold">৳{n(total)}</p>
            <p className="text-xs text-ink-soft">{t("List price", "মুদ্রিত মূল্য")}</p>
          </div>
          <div>
            <p className="font-semibold">৳{n(total - discount)}</p>
            <p className="text-xs text-ink-soft">{t("With 25% off", "২৫% ছাড়ে")}</p>
          </div>
          <div>
            <p className={`font-semibold ${left < 0 ? "text-danger" : "text-forest"}`}>
              {left < 0 ? `−৳${n(-left)}` : `৳${n(left)}`}
            </p>
            <p className="text-xs text-ink-soft">{left < 0 ? t("Over", "বেশি") : t("Left", "বাকি")}</p>
          </div>
        </div>
      </div>

      {items.length === 0 && (
        <div className="mt-4">
          <EmptyState compact icon={BookPlus} title={t("Wishlist is empty", "তালিকা খালি")} />
        </div>
      )}
      <ul className="mt-4 divide-y divide-line">
        {items.map((i) => {
          const b = getBook(i.bookId)!;
          const setQty = (qty: number) =>
            setItems((xs) => (qty <= 0 ? xs.filter((x) => x.bookId !== i.bookId) : xs.map((x) => (x.bookId === i.bookId ? { ...x, qty } : x))));
          return (
            <li key={i.bookId} className="flex items-center gap-3 py-3">
              <BookCover book={b} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif">{b.title}</p>
                <p className="text-sm tabular-nums text-ink-soft">৳{n(i.price)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <IconButton
                  onClick={() => setQty(i.qty - 1)}
                  label={i.qty === 1 ? t(`Remove ${b.title}`, `${b.title} সরান`) : t(`One less ${b.title}`, `${b.title} একটি কম`)}
                  className={`size-10 border border-line-strong/50 ${i.qty === 1 ? "hover:text-danger" : ""}`}
                >
                  {i.qty === 1 ? <Trash2 size={14} aria-hidden /> : <Minus size={14} aria-hidden />}
                </IconButton>
                <span className="w-6 text-center tabular-nums" aria-label={t(`Quantity ${i.qty}`, `পরিমাণ ${n(i.qty)}`)}>
                  {n(i.qty)}
                </span>
                <IconButton onClick={() => setQty(i.qty + 1)} label={t(`One more ${b.title}`, `${b.title} আরও একটি`)} className="size-10 border border-line-strong/50">
                  <Plus size={14} aria-hidden />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ul>
      <Button variant="outline" className="mt-3 w-full" onClick={() => setAddOpen(true)}>
        <Plus size={18} aria-hidden /> {t("Add book", "বই যোগ করুন")}
      </Button>

      {addOpen && (
        <AddWish
          exclude={items.map((i) => i.bookId)}
          onClose={() => setAddOpen(false)}
          onAdd={(w) => {
            setItems((xs) => [...xs, w]);
            setAddOpen(false);
            toast(t("Added to wishlist", "তালিকায় যোগ হয়েছে"), "success");
          }}
        />
      )}
    </>
  );
}

function AddWish({ exclude, onClose, onAdd }: { exclude: string[]; onClose: () => void; onAdd: (w: Wish) => void }) {
  const options = books.filter((b) => !exclude.includes(b.id));
  const [bookId, setBookId] = useState(options[0]?.id ?? "");
  const [price, setPrice] = useState(250);
  const t = useT();
  return (
    <Sheet open onClose={onClose} title={t("Add to wishlist", "তালিকায় যোগ করুন")}>
      {options.length === 0 ? (
        <EmptyState compact icon={BookPlus} title={t("All books added", "সব বই যোগ করা হয়েছে")} />
      ) : (
        <>
          <Field label={t("Book", "বই")}>
            {(a) => (
              <select {...a} value={bookId} onChange={(e) => setBookId(e.target.value)} className={field}>
                {options.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("Price (৳)", "দাম (৳)")} className="mt-4">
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
          <Button size="lg" className="mt-6 w-full" disabled={!bookId} onClick={() => onAdd({ bookId, price, qty: 1 })}>
            {t("Add", "যোগ করুন")}
          </Button>
        </>
      )}
    </Sheet>
  );
}
