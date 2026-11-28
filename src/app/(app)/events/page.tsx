"use client";

import { CalendarDays, CalendarX, Check, Clock, List, Map as MapIcon, MapPin, UsersRound, Video } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Badge, Button, Chip, EmptyState, PageTitle, Progress, Rail } from "@/components/ui";
import { type EventType, type LitEvent, eventTypes, events } from "@/lib/mock/events";

const TODAY = new Date("2026-11-27");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const days = Array.from({ length: 14 }, (_, i) => {
  const d = new Date(TODAY);
  d.setDate(d.getDate() + i);
  return d;
});
// Built from single-field formats so server and browser render the same text.
const shortDay = (d: Date) =>
  `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" })}`;
const dayLabel = (s: string) => new Date(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const typeTint: Record<EventType, string> = {
  "Book launch": "#b08d3c",
  Meetup: "#2c5866",
  Workshop: "#8c2b25",
  "Book club": "#56713f",
};

export default function Events() {
  const toast = useToast();
  const [view, setView] = useState<"list" | "map">("list");
  const [type, setType] = useState<EventType | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [open, setOpen] = useState<LitEvent | null>(null);
  const [going, setGoing] = useState<Set<string>>(new Set(["e2"]));

  const list = events.filter((e) => (!type || e.type === type) && (!date || e.date === date));
  const hasEvent = new Set(events.map((e) => e.date));

  const register = (e: LitEvent) => {
    const leaving = going.has(e.id);
    setGoing((s) => {
      const n = new Set(s);
      if (leaving) n.delete(e.id);
      else n.add(e.id);
      return n;
    });
    toast(leaving ? "Registration cancelled" : "You're going", leaving ? "info" : "success");
  };

  return (
    <>
      <BackButton href="/more" />
      <PageTitle
        action={
          <div role="radiogroup" aria-label="View" className="flex rounded-full border border-line bg-surface p-1 shadow-xs">
            {(["list", "map"] as const).map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={view === v}
                aria-label={v === "list" ? "List view" : "Map view"}
                onClick={() => setView(v)}
                title={v === "list" ? "List view" : "Map view"}
                className={`grid h-9 w-11 place-items-center rounded-full transition-colors ${
                  view === v ? "bg-forest text-on-forest shadow-sm" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {v === "list" ? <List size={18} aria-hidden /> : <MapIcon size={18} aria-hidden />}
              </button>
            ))}
          </div>
        }
      >
        Events
      </PageTitle>

      <Rail className="gap-2 pb-1" label="Dates">
        {days.map((d) => {
          const k = iso(d);
          const on = date === k;
          return (
            <li key={k}>
              <button
                onClick={() => setDate(on ? null : k)}
                aria-pressed={on}
                aria-label={`${shortDay(d)}${hasEvent.has(k) ? ", has events" : ""}`}
                className={`flex h-16 w-12 flex-col items-center justify-center rounded-2xl border text-xs transition-colors ${
                  on ? "border-forest bg-forest text-on-forest shadow-sm" : "border-line bg-surface hover:border-line-strong hover:bg-surface-2"
                }`}
              >
                <span className={on ? "" : "text-ink-soft"}>{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
                <span className="text-lg font-semibold leading-tight">{d.getDate()}</span>
                <span aria-hidden className={`size-1.5 rounded-full ${hasEvent.has(k) ? (on ? "bg-on-forest" : "bg-gold") : "bg-transparent"}`} />
              </button>
            </li>
          );
        })}
      </Rail>

      <Rail as="div" className="mt-3 gap-2" role="group" label="Event type">
        {eventTypes.map((t) => (
          <Chip key={t} active={type === t} onClick={() => setType(type === t ? null : t)}>
            {t}
          </Chip>
        ))}
      </Rail>

      {view === "map" ? (
        <DhakaMap events={list} onOpen={setOpen} />
      ) : null}

      {list.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={CalendarX}
            title="No events"
            action={
              <Button size="sm" variant="outline" onClick={() => { setType(null); setDate(null); }}>
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <ul className={`flex flex-col gap-3 ${view === "map" ? "mt-4" : "mt-6"}`}>
          {list
            .filter((e) => view === "list" || !e.pin)
            .map((e) => (
              <li key={e.id}>
                <EventCard e={e} going={going.has(e.id)} onOpen={() => setOpen(e)} />
              </li>
            ))}
        </ul>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.type ?? ""}>
        {open && (
          <>
            <p className="break-words font-serif text-2xl leading-snug">{open.title}</p>
            <p className="text-sm text-ink-soft">{open.host}</p>
            <ul className="mt-4 flex flex-col gap-2 text-body">
              <li className="flex items-center gap-3">
                <CalendarDays size={18} className="shrink-0 text-forest" aria-hidden /> {dayLabel(open.date)}
              </li>
              <li className="flex items-center gap-3">
                <Clock size={18} className="shrink-0 text-forest" aria-hidden /> {open.time}
              </li>
              <li className="flex items-center gap-3">
                {open.pin ? (
                  <MapPin size={18} className="shrink-0 text-forest" aria-hidden />
                ) : (
                  <Video size={18} className="shrink-0 text-forest" aria-hidden />
                )}
                <span className="min-w-0">
                  {open.venue}
                  {open.pin && `, ${open.area}`}
                </span>
              </li>
              <li className="flex items-center gap-3">
                <UsersRound size={18} className="shrink-0 text-forest" aria-hidden />
                <span className="tabular-nums">
                  {open.going + (going.has(open.id) ? 1 : 0)} / {open.seats}
                </span>
                <span className="sr-only">seats taken</span>
              </li>
            </ul>
            <Progress value={((open.going + (going.has(open.id) ? 1 : 0)) / open.seats) * 100} className="mt-3" />
            <p className="mt-4 font-serif text-body leading-relaxed">{open.about}</p>
            {open.going >= open.seats && !going.has(open.id) ? (
              <Button size="lg" className="mt-6 w-full" variant="outline" onClick={() => toast("Added to waitlist", "success")}>
                Join waitlist
              </Button>
            ) : (
              <Button size="lg" className="mt-6 w-full" variant={going.has(open.id) ? "outline" : "primary"} onClick={() => register(open)}>
                {going.has(open.id) ? (
                  <>
                    <Check size={18} aria-hidden /> Going · Cancel
                  </>
                ) : open.price ? (
                  `Register · ৳${open.price}`
                ) : (
                  "Register · Free"
                )}
              </Button>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

function EventCard({ e, going, onOpen }: { e: LitEvent; going: boolean; onOpen: () => void }) {
  const d = new Date(e.date);
  return (
    <button onClick={onOpen} className="card-hover flex w-full gap-4 rounded-2xl border border-line bg-surface p-3 text-left shadow-xs">
      <span
        aria-hidden
        className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl py-1 text-white"
        style={{ background: typeTint[e.type] }}
      >
        <span className="text-xs font-semibold uppercase">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
        <span className="text-2xl font-semibold leading-tight">{d.getDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-medium text-ink-soft">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: typeTint[e.type] }} />
          {e.type}
          <span className="sr-only">, {shortDay(d)}</span>
        </span>
        <span className="block truncate font-serif text-lg">{e.title}</span>
        <span className="flex flex-wrap items-center gap-x-1 text-xs text-ink-soft">
          {e.time} · {e.pin ? e.area : "Online"}
          {e.price ? ` · ৳${e.price}` : " · Free"}
        </span>
      </span>
      {going && (
        <Badge tone="forest" className="self-start">
          <Check size={12} aria-hidden /> Going
        </Badge>
      )}
    </button>
  );
}

/** Stylised Dhaka: river, lake, main roads, pins. Not to scale. */
function DhakaMap({ events: list, onOpen }: { events: LitEvent[]; onOpen: (e: LitEvent) => void }) {
  const pinned = list.filter((e) => e.pin);
  return (
    <div className="relative mt-6 aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-surface-2">
      <svg viewBox="0 0 100 75" className="absolute inset-0 size-full" aria-hidden preserveAspectRatio="none">
        <path d="M0 68 C 20 60, 35 74, 55 70 S 85 62, 100 66 L100 75 L0 75 Z" fill="#2c5866" opacity=".25" />
        <path d="M30 42 c3 -3 7 -2 8 2 c1 4 -3 6 -6 5 c-3 -1 -4 -4 -2 -7z" fill="#2c5866" opacity=".3" />
        <path d="M62 10 c4 -2 8 0 7 4 c-1 3 -5 4 -8 2 z" fill="#2c5866" opacity=".3" />
        <g stroke="var(--line)" strokeWidth="1.2" fill="none">
          <path d="M45 0 L48 30 L52 75" />
          <path d="M0 38 L40 40 L100 34" />
          <path d="M20 0 L30 50 L28 75" />
          <path d="M70 0 L66 30 L72 75" />
        </g>
        <g fill="var(--ink-soft)" fontSize="2.6" opacity=".7">
          <text x="62" y="20">Gulshan</text>
          <text x="22" y="34">Mohammadpur</text>
          <text x="33" y="55">Dhanmondi</text>
          <text x="53" y="45">Shahbag</text>
          <text x="40" y="72">Buriganga</text>
        </g>
      </svg>
      {pinned.map((e) => (
        <button
          key={e.id}
          onClick={() => onOpen(e)}
          aria-label={`${e.title}, ${e.area}`}
          title={e.title}
          className="absolute grid size-11 -translate-x-1/2 -translate-y-full place-items-end justify-center rounded-full transition-transform hover:scale-110"
          style={{ left: `${e.pin!.x}%`, top: `${e.pin!.y}%`, color: typeTint[e.type] }}
        >
          <MapPin size={30} fill="currentColor" stroke="var(--surface)" strokeWidth={1.5} aria-hidden />
        </button>
      ))}
      <p className="absolute bottom-2 right-3 text-2xs text-ink-soft">Not to scale</p>
    </div>
  );
}
