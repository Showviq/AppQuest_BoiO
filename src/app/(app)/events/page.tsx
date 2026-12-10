"use client";

import {
  CalendarDays,
  CalendarX,
  Check,
  Clock,
  List,
  Map as MapIcon,
  MapPin,
  Store,
  UsersRound,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import {
  BackButton,
  Badge,
  Button,
  Chip,
  EmptyState,
  PageTitle,
  Progress,
  Rail,
  field,
} from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import {
  type EventType,
  type Fair,
  type LitEvent,
  daysUntil,
  districtsWithEvents,
  eventTypes,
  events,
  fairIsOn,
  fairsNow,
  getFair,
} from "@/lib/mock/events";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const days = Array.from({ length: 14 }, (_, i) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + i);
  return d;
});
// Fixed name tables, not toLocaleDateString: Node and the browser ship different locale
// data ("Tue 8 Dec" vs "Tue, 8 Dec"), which breaks hydration.
type Loc = "en-GB" | "bn-BD";
const WEEKDAY: Record<Loc, string[]> = {
  "en-GB": ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  "bn-BD": ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"],
};
const MONTH: Record<Loc, string[]> = {
  "en-GB": [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ],
  "bn-BD": [
    "জানু",
    "ফেব্রু",
    "মার্চ",
    "এপ্রি",
    "মে",
    "জুন",
    "জুলা",
    "আগ",
    "সেপ্টে",
    "অক্টো",
    "নভে",
    "ডিসে",
  ],
};
const bnNum = (x: number | string) =>
  String(x).replace(/\d/g, (c) => "০১২৩৪৫৬৭৮৯"[Number(c)]);
const dayNum = (d: Date, loc: Loc) =>
  loc === "bn-BD" ? bnNum(d.getDate()) : String(d.getDate());
const weekday = (d: Date, loc: Loc) => WEEKDAY[loc][d.getDay()];
const month = (d: Date, loc: Loc) => MONTH[loc][d.getMonth()];
const shortDay = (d: Date, loc: Loc = "en-GB") =>
  `${weekday(d, loc)} ${dayNum(d, loc)} ${month(d, loc)}`;
// "2026-12-08" → local noon, so the day never shifts with the time zone.
const dayLabel = (s: string, loc: Loc = "en-GB") =>
  shortDay(new Date(`${s.slice(0, 10)}T12:00:00`), loc);
const typeTint: Record<EventType, string> = {
  Fair: "#b4235a",
  Signing: "#0f766e",
  "Book launch": "#b08d3c",
  Meetup: "#2c5866",
  Workshop: "#8c2b25",
  "Book club": "#56713f",
};

export default function Events() {
  const toast = useToast();
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const { lang } = useLang();
  const loc: Loc = lang === "bn" ? "bn-BD" : "en-GB";
  const [view, setView] = useState<"list" | "map">("list");
  const [type, setType] = useState<EventType | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [district, setDistrict] = useState<string>("");
  const [fair, setFair] = useState<Fair | null>(null);
  // Deep link to one fair (/events#fair-<id>, used by the side rail): open its sheet.
  useEffect(() => {
    const openFromHash = () => {
      const id = window.location.hash.match(/^#fair-(.+)$/)?.[1];
      const f = id ? getFair(decodeURIComponent(id)) : undefined;
      if (f) setFair(f);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);
  const [open, setOpen] = useState<LitEvent | null>(null);
  const [going, setGoing] = useState<Set<string>>(new Set(["e2"]));

  const today = iso(days[0]);
  const list = events
    .filter(
      (e) =>
        e.date >= today &&
        (!type || e.type === type) &&
        (!date || e.date === date) &&
        (!district || e.district === district),
    )
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
    );
  // Fairs: running or coming up; Ekushey is featured while it runs (D-027).
  const allFairs = fairsNow(365, district || undefined).filter(
    (f) => !district || f.district === district,
  );
  const featured = allFairs.find((f) => f.featured && fairIsOn(f));
  const otherFairs = allFairs.filter((f) => f !== featured);
  const hasEvent = new Set(events.map((e) => e.date));

  const register = (e: LitEvent) => {
    const leaving = going.has(e.id);
    setGoing((s) => {
      const next = new Set(s);
      if (leaving) next.delete(e.id);
      else next.add(e.id);
      return next;
    });
    toast(
      leaving
        ? t("Registration cancelled", "নিবন্ধন বাতিল হয়েছে")
        : t("You're going", "আপনি যাচ্ছেন"),
      leaving ? "info" : "success",
    );
  };

  return (
    <>
      <BackButton href="/more" />
      <PageTitle
        action={
          <div
            role="radiogroup"
            aria-label={t("View", "দেখার ধরন")}
            className="flex rounded-full border border-line bg-surface p-1 shadow-xs"
          >
            {(["list", "map"] as const).map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={view === v}
                aria-label={
                  v === "list"
                    ? t("List view", "তালিকা")
                    : t("Map view", "মানচিত্র")
                }
                onClick={() => setView(v)}
                title={
                  v === "list"
                    ? t("List view", "তালিকা")
                    : t("Map view", "মানচিত্র")
                }
                className={`grid h-9 w-11 place-items-center rounded-full transition-colors ${
                  view === v
                    ? "bg-forest text-on-forest shadow-sm"
                    : "text-ink-soft hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {v === "list" ? (
                  <List size={18} aria-hidden />
                ) : (
                  <MapIcon size={18} aria-hidden />
                )}
              </button>
            ))}
          </div>
        }
      >
        {t("Events", "ইভেন্ট")}
      </PageTitle>

      {featured && (
        <FairCard f={featured} big onOpen={() => setFair(featured)} />
      )}
      {otherFairs.length > 0 && (
        <section aria-labelledby="fairs" className="mb-6 mt-2">
          <h2
            id="fairs"
            className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft"
          >
            {t("Book fairs", "বইমেলা")}
          </h2>
          <Rail className="gap-3 pb-1" label={t("Book fairs", "বইমেলা")}>
            {otherFairs.map((f) => (
              <li key={f.id} className="w-64 shrink-0">
                <FairCard f={f} onOpen={() => setFair(f)} />
              </li>
            ))}
          </Rail>
        </section>
      )}

      <Rail className="gap-2 pb-1" label={t("Dates", "তারিখ")}>
        {days.map((d) => {
          const k = iso(d);
          const on = date === k;
          return (
            <li key={k}>
              <button
                onClick={() => setDate(on ? null : k)}
                aria-pressed={on}
                aria-label={`${shortDay(d, loc)}${hasEvent.has(k) ? t(", has events", ", ইভেন্ট আছে") : ""}`}
                className={`flex h-16 w-12 flex-col items-center justify-center rounded-2xl border text-xs transition-colors ${
                  on
                    ? "border-forest bg-forest text-on-forest shadow-sm"
                    : "border-line bg-surface hover:border-line-strong hover:bg-surface-2"
                }`}
              >
                <span className={on ? "" : "text-ink-soft"}>
                  {weekday(d, loc)}
                </span>
                <span className="text-lg font-semibold leading-tight">
                  {dayNum(d, loc)}
                </span>
                <span
                  aria-hidden
                  className={`size-1.5 rounded-full ${hasEvent.has(k) ? (on ? "bg-on-forest" : "bg-gold") : "bg-transparent"}`}
                />
              </button>
            </li>
          );
        })}
      </Rail>

      <div className="mt-3 flex items-center gap-2">
        {/* min-w-0 on the flex child itself; otherwise the chip row runs under the select. */}
        <div className="min-w-0 flex-1">
          <Rail
            as="div"
            bleed={false}
            className="gap-2 py-0.5"
            role="group"
            label={t("Event type", "ইভেন্টের ধরন")}
          >
            {eventTypes.map((et) => (
              <Chip
                key={et}
                active={type === et}
                onClick={() => setType(type === et ? null : et)}
              >
                {term(et)}
              </Chip>
            ))}
          </Rail>
        </div>
        <label className="shrink-0">
          <span className="sr-only">{t("District", "জেলা")}</span>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className={`${field} h-10 w-auto py-0 pr-8 text-sm`}
          >
            <option value="">{t("All districts", "সব জেলা")}</option>
            {districtsWithEvents.map((d) => (
              <option key={d} value={d}>
                {term(d)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {view === "map" ? <DhakaMap events={list} onOpen={setOpen} /> : null}

      {list.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={CalendarX}
            title={t("No events", "কোনো ইভেন্ট নেই")}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setType(null);
                  setDate(null);
                  setDistrict("");
                }}
              >
                {t("Clear filters", "ফিল্টার মুছুন")}
              </Button>
            }
          />
        </div>
      ) : (
        <ul
          className={`flex flex-col gap-3 ${view === "map" ? "mt-4" : "mt-6"}`}
        >
          {list
            .filter((e) => view === "list" || !e.pin)
            .map((e) => (
              <li key={e.id}>
                <EventCard
                  e={e}
                  going={going.has(e.id)}
                  onOpen={() => setOpen(e)}
                />
              </li>
            ))}
        </ul>
      )}

      <Sheet
        open={!!fair}
        onClose={() => setFair(null)}
        title={t("Book fair", "বইমেলা")}
      >
        {fair && (
          <>
            <p className="font-serif text-2xl leading-snug">
              {t(fair.name, fair.nameBn)}
            </p>
            <ul className="mt-3 flex flex-col gap-2 text-body">
              <li className="flex items-center gap-3">
                <CalendarDays
                  size={18}
                  className="shrink-0 text-forest"
                  aria-hidden
                />{" "}
                {dayLabel(fair.startsOn, loc)} – {dayLabel(fair.endsOn, loc)}
              </li>
              <li className="flex items-center gap-3">
                <MapPin
                  size={18}
                  className="shrink-0 text-forest"
                  aria-hidden
                />{" "}
                {fair.venue}, {term(fair.district)}
              </li>
              {fair.stalls ? (
                <li className="flex items-center gap-3">
                  <Store
                    size={18}
                    className="shrink-0 text-forest"
                    aria-hidden
                  />{" "}
                  {n(fair.stalls)} {t("stalls", "স্টল")}
                </li>
              ) : null}
            </ul>
            {fair.href && (
              <Link
                href={fair.href}
                className="mt-4 inline-flex h-11 items-center rounded-full bg-forest px-5 font-semibold text-on-forest"
              >
                {t("Open fair guide", "মেলার গাইড")}
              </Link>
            )}
            {events.some((e) => e.fairId === fair.id) && (
              <>
                <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  {t("At the fair", "মেলায়")}
                </h3>
                <ul className="flex flex-col gap-2">
                  {events
                    .filter((e) => e.fairId === fair.id)
                    .map((e) => (
                      <li key={e.id}>
                        <EventCard
                          e={e}
                          going={going.has(e.id)}
                          onOpen={() => {
                            setFair(null);
                            setOpen(e);
                          }}
                        />
                      </li>
                    ))}
                </ul>
              </>
            )}
          </>
        )}
      </Sheet>

      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? term(open.type) : ""}
      >
        {open && (
          <>
            <p className="break-words font-serif text-2xl leading-snug">
              {open.title}
            </p>
            <p className="text-sm text-ink-soft">{open.host}</p>
            <ul className="mt-4 flex flex-col gap-2 text-body">
              <li className="flex items-center gap-3">
                <CalendarDays
                  size={18}
                  className="shrink-0 text-forest"
                  aria-hidden
                />{" "}
                {dayLabel(open.date, loc)}
              </li>
              <li className="flex items-center gap-3">
                <Clock size={18} className="shrink-0 text-forest" aria-hidden />{" "}
                {n(open.time)}
              </li>
              <li className="flex items-center gap-3">
                {open.pin ? (
                  <MapPin
                    size={18}
                    className="shrink-0 text-forest"
                    aria-hidden
                  />
                ) : (
                  <Video
                    size={18}
                    className="shrink-0 text-forest"
                    aria-hidden
                  />
                )}
                <span className="min-w-0">
                  {open.district === "Online"
                    ? term(open.venue)
                    : `${open.venue}, ${term(open.area)}`}
                </span>
              </li>
              <li className="flex items-center gap-3">
                <UsersRound
                  size={18}
                  className="shrink-0 text-forest"
                  aria-hidden
                />
                <span className="tabular-nums">
                  {n(open.going + (going.has(open.id) ? 1 : 0))} /{" "}
                  {n(open.seats)}
                </span>
                <span className="sr-only">{t("seats taken", "আসন পূর্ণ")}</span>
              </li>
            </ul>
            <Progress
              value={
                ((open.going + (going.has(open.id) ? 1 : 0)) / open.seats) * 100
              }
              className="mt-3"
            />
            <p className="mt-4 font-serif text-body leading-relaxed">
              {t(open.about, open.aboutBn ?? open.about)}
            </p>
            {open.going >= open.seats && !going.has(open.id) ? (
              <Button
                size="lg"
                className="mt-6 w-full"
                variant="outline"
                onClick={() =>
                  toast(
                    t("Added to waitlist", "অপেক্ষার তালিকায় যোগ হয়েছে"),
                    "success",
                  )
                }
              >
                {t("Join waitlist", "অপেক্ষার তালিকায় যোগ দিন")}
              </Button>
            ) : (
              <Button
                size="lg"
                className="mt-6 w-full"
                variant={going.has(open.id) ? "outline" : "primary"}
                onClick={() => register(open)}
              >
                {going.has(open.id) ? (
                  <>
                    <Check size={18} aria-hidden />{" "}
                    {t("Going · Cancel", "যাচ্ছি · বাতিল")}
                  </>
                ) : open.price ? (
                  t(`Register · ৳${open.price}`, `নিবন্ধন · ৳${n(open.price)}`)
                ) : (
                  t("Register · Free", "নিবন্ধন · বিনামূল্যে")
                )}
              </Button>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

function EventCard({
  e,
  going,
  onOpen,
}: {
  e: LitEvent;
  going: boolean;
  onOpen: () => void;
}) {
  const d = new Date(e.date);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const { lang } = useLang();
  const loc: Loc = lang === "bn" ? "bn-BD" : "en-GB";
  return (
    <button
      onClick={onOpen}
      className="card-hover flex w-full gap-4 rounded-2xl border border-line bg-surface p-3 text-left shadow-xs"
    >
      <span
        aria-hidden
        className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl py-1 text-white"
        style={{ background: typeTint[e.type] }}
      >
        <span className="text-xs font-semibold uppercase">{month(d, loc)}</span>
        <span className="text-2xl font-semibold leading-tight">
          {dayNum(d, loc)}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-medium text-ink-soft">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ background: typeTint[e.type] }}
          />
          {term(e.type)}
          <span className="sr-only">, {shortDay(d, loc)}</span>
        </span>
        <span className="block truncate font-serif text-lg">{e.title}</span>
        <span className="flex flex-wrap items-center gap-x-1 text-xs text-ink-soft">
          {n(e.time)} · {term(e.area)}
          {e.price ? ` · ৳${n(e.price)}` : t(" · Free", " · বিনামূল্যে")}
        </span>
      </span>
      {going && (
        <Badge tone="forest" className="self-start">
          <Check size={12} aria-hidden /> {t("Going", "যাচ্ছি")}
        </Badge>
      )}
    </button>
  );
}

/** A fair: dates, district, "On now" or "in N days". `big` = the featured Ekushey card. */
function FairCard({
  f,
  big = false,
  onOpen,
}: {
  f: Fair;
  big?: boolean;
  onOpen: () => void;
}) {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const { lang } = useLang();
  const loc: Loc = lang === "bn" ? "bn-BD" : "en-GB";
  const on = fairIsOn(f);
  const inDays = daysUntil(f.startsOn);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`card-hover flex w-full flex-col items-start rounded-2xl text-left shadow-xs ${
        big
          ? "stitch mb-6 bg-forest p-5 text-on-forest"
          : "h-full border border-line bg-surface p-4"
      }`}
    >
      <span
        className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wide ${big ? "" : "text-ink-soft"}`}
      >
        <Store size={14} aria-hidden /> {term(f.district)}
      </span>
      <span
        className={`mt-1 font-serif leading-snug ${big ? "text-2xl" : "text-lg"}`}
      >
        {t(f.name, f.nameBn)}
      </span>
      <span className={`mt-1 text-sm ${big ? "" : "text-ink-soft"}`}>
        {dayLabel(f.startsOn, loc)} – {dayLabel(f.endsOn, loc)}
      </span>
      <Badge tone={on ? "forest" : "gold"} className="mt-2">
        {on
          ? t("On now", "চলছে")
          : t(`In ${inDays} days`, `${n(inDays)} দিন পর`)}
      </Badge>
    </button>
  );
}

/** Stylised Dhaka: river, lake, main roads, pins. Not to scale. */
function DhakaMap({
  events: list,
  onOpen,
}: {
  events: LitEvent[];
  onOpen: (e: LitEvent) => void;
}) {
  const pinned = list.filter((e) => e.pin);
  const t = useT();
  const term = useTerm();
  return (
    <div className="relative mt-6 aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-surface-2">
      <svg
        viewBox="0 0 100 75"
        className="absolute inset-0 size-full"
        aria-hidden
        preserveAspectRatio="none"
      >
        <path
          d="M0 68 C 20 60, 35 74, 55 70 S 85 62, 100 66 L100 75 L0 75 Z"
          fill="#2c5866"
          opacity=".25"
        />
        <path
          d="M30 42 c3 -3 7 -2 8 2 c1 4 -3 6 -6 5 c-3 -1 -4 -4 -2 -7z"
          fill="#2c5866"
          opacity=".3"
        />
        <path
          d="M62 10 c4 -2 8 0 7 4 c-1 3 -5 4 -8 2 z"
          fill="#2c5866"
          opacity=".3"
        />
        <g stroke="var(--line)" strokeWidth="1.2" fill="none">
          <path d="M45 0 L48 30 L52 75" />
          <path d="M0 38 L40 40 L100 34" />
          <path d="M20 0 L30 50 L28 75" />
          <path d="M70 0 L66 30 L72 75" />
        </g>
        <g fill="var(--ink-soft)" fontSize="2.6" opacity=".7">
          <text x="62" y="20">
            {term("Gulshan")}
          </text>
          <text x="22" y="34">
            {term("Mohammadpur")}
          </text>
          <text x="33" y="55">
            {term("Dhanmondi")}
          </text>
          <text x="53" y="45">
            {term("Shahbag")}
          </text>
          <text x="40" y="72">
            {term("Buriganga")}
          </text>
        </g>
      </svg>
      {pinned.map((e) => (
        <button
          key={e.id}
          onClick={() => onOpen(e)}
          aria-label={`${e.title}, ${term(e.area)}`}
          title={e.title}
          className="absolute grid size-11 -translate-x-1/2 -translate-y-full place-items-end justify-center rounded-full transition-transform hover:scale-110"
          style={{
            left: `${e.pin!.x}%`,
            top: `${e.pin!.y}%`,
            color: typeTint[e.type],
          }}
        >
          <MapPin
            size={30}
            fill="currentColor"
            stroke="var(--surface)"
            strokeWidth={1.5}
            aria-hidden
          />
        </button>
      ))}
      <p className="absolute bottom-2 right-3 text-2xs text-ink-soft">
        {t("Not to scale", "মাপমতো নয়")}
      </p>
    </div>
  );
}
