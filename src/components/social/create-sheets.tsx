"use client";

// "New group" and "Start a club" bottom sheets. Any reader can create either;
// the creator becomes admin (group) or host (club). Saved in this browser.

import { Check, Globe, Lock, MapPin, Search, Video } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useCommunity } from "@/components/social/community-store";
import { useKind } from "@/components/social/community-ui";
import { useToast } from "@/components/toast";
import { Button, Chip, Field, Rail, Switch, field, textareaField, Counter } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { books, getBook, searchBooks } from "@/lib/mock-data";
import type { ClubSection } from "@/lib/mock/clubs";
import type { GroupKind } from "@/lib/mock/social";
import { CLUB_NAME_MAX, GROUP_ABOUT_MAX, GROUP_NAME_MAX } from "@/lib/limits";
import { topGenres } from "@/lib/genres";
import { genreTint } from "@/components/catalog/genre-ui";

const groupTypes = ["Fiction", "Non-fiction", "Poetry", "Children & YA"];
const kinds: GroupKind[] = ["topic", "genre", "author", "place"];
const paces = [2, 3, 4, 6];

/**
 * One choice among chips. Chips wrap (a sheet has room to grow down, and a sideways scroller
 * inside a <fieldset> would not shrink: fieldsets default to min-inline-size: min-content).
 */
function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-ink">{label}</legend>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {children}
      </div>
    </fieldset>
  );
}

export function NewGroupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const term = useTerm();
  const kindLabel = useKind();
  const toast = useToast();
  const { createGroup } = useCommunity();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [kind, setKind] = useState<GroupKind>("genre");
  const [type, setType] = useState(groupTypes[0]);
  const [genre, setGenre] = useState(topGenres[0].slug);
  const [isPrivate, setPrivate] = useState(false);

  return (
    <Sheet open={open} onClose={onClose} title={t("New group", "নতুন গ্রুপ")}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          createGroup({ name: name.trim(), blurb: about.trim(), kind, type, genre, private: isPrivate });
          toast(t("Group created. You're the admin.", "গ্রুপ তৈরি হয়েছে। আপনি অ্যাডমিন।"), "success");
          setName("");
          setAbout("");
          onClose();
        }}
      >
        <Field label={t("Name", "নাম")} aside={<Counter value={name} max={GROUP_NAME_MAX} />}>
          {(a) => <input {...a} value={name} onChange={(e) => setName(e.target.value)} maxLength={GROUP_NAME_MAX} required className={field} />}
        </Field>
        <Field label={t("About", "পরিচিতি")} hint={t("Optional", "ঐচ্ছিক")} aside={<Counter value={about} max={GROUP_ABOUT_MAX} />}>
          {(a) => <textarea {...a} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={GROUP_ABOUT_MAX} rows={2} className={textareaField} />}
        </Field>
        <Choice label={t("Built around", "যা নিয়ে")}>
          {kinds.map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
              {kindLabel(k)}
            </Chip>
          ))}
        </Choice>
        <Choice label={t("Literature type", "সাহিত্যের ধরন")}>
          {groupTypes.map((x) => (
            <Chip key={x} active={type === x} onClick={() => setType(x)}>
              {term(x)}
            </Chip>
          ))}
        </Choice>
        <Choice label={t("Genre", "ধরন")}>
          {topGenres.map((g) => {
            const Icon = g.icon;
            return (
              <Chip key={g.slug} active={genre === g.slug} onClick={() => setGenre(g.slug)}>
                <span aria-hidden className="-ml-2 grid size-6 place-items-center rounded-full" style={genre === g.slug ? undefined : genreTint(g)}>
                  <Icon size={13} />
                </span>
                {t(g.en, g.bn)}
              </Chip>
            );
          })}
        </Choice>
        <Choice label={t("Who can join", "কে যোগ দিতে পারবে")}>
          <Chip active={!isPrivate} onClick={() => setPrivate(false)}>
            <Globe size={14} aria-hidden /> {t("Public · anyone", "পাবলিক · যে কেউ")}
          </Chip>
          <Chip active={isPrivate} onClick={() => setPrivate(true)}>
            <Lock size={14} aria-hidden /> {t("Private · you approve", "প্রাইভেট · আপনি অনুমোদন দেবেন")}
          </Chip>
        </Choice>
        <Button type="submit" className="w-full" disabled={!name.trim()}>
          {t("Create group", "গ্রুপ তৈরি করুন")}
        </Button>
      </form>
    </Sheet>
  );
}

/** Split a book into N weekly sections by pages, due weekly from next week. */
function plan(pages: number, weeks: number): ClubSection[] {
  const per = Math.ceil(pages / weeks);
  const start = new Date();
  return Array.from({ length: weeks }, (_, i) => {
    const due = new Date(start.getTime() + (i + 1) * 7 * 86_400_000);
    return {
      unit: "page" as const,
      from: i * per + 1,
      to: i === weeks - 1 ? undefined : Math.min(pages, (i + 1) * per),
      due: due.toISOString().slice(0, 10),
    };
  });
}

export function StartClubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const num = useNum();
  const term = useTerm();
  const toast = useToast();
  const { createClub } = useCommunity();
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [bookId, setBookId] = useState<string | null>(null);
  const [weeks, setWeeks] = useState(4);
  const [mode, setMode] = useState<"online" | "inperson">("online");
  const [place, setPlace] = useState("");
  const [request, setRequest] = useState(false);
  const [capOn, setCapOn] = useState(false);
  const [cap, setCap] = useState(20);

  const results = (q.trim() ? searchBooks(q) : books).slice(0, 8);
  const book = bookId ? getBook(bookId) : undefined;
  const ok = name.trim() && book && (mode === "online" || place.trim());

  return (
    <Sheet open={open} onClose={onClose} title={t("Start a club", "ক্লাব শুরু করুন")}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || !book) return;
          const sections = plan(book.pages, weeks);
          const first = new Date(`${sections[0].due}T20:00:00`);
          createClub({
            name: name.trim(),
            bookId: book.id,
            sections,
            privacy: request ? "Request" : "Open",
            cap: capOn ? cap : undefined,
            meeting: { at: first.toISOString(), mode, place: mode === "inperson" ? place.trim() : undefined, going: 0 },
          });
          toast(t("Club started. You're the host.", "ক্লাব শুরু হয়েছে। আপনি হোস্ট।"), "success");
          setName("");
          setBookId(null);
          setQ("");
          onClose();
        }}
      >
        <Field label={t("Name", "নাম")} aside={<Counter value={name} max={CLUB_NAME_MAX} />}>
          {(a) => <input {...a} value={name} onChange={(e) => setName(e.target.value)} maxLength={CLUB_NAME_MAX} required className={field} />}
        </Field>

        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-medium text-ink">{t("First book", "প্রথম বই")}</legend>
          <div className="relative">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Title or author", "বইয়ের নাম বা লেখক")}
              aria-label={t("Find a book", "বই খুঁজুন")}
              className={`${field} pl-11`}
            />
          </div>
          <Rail className="mt-3 gap-3" label={t("Books", "বই")} bleed={false}>
            {results.map((b) => (
              <li key={b.id} className="w-16 shrink-0">
                <button
                  type="button"
                  onClick={() => setBookId(b.id)}
                  aria-pressed={bookId === b.id}
                  aria-label={b.title}
                  className={`relative block rounded-md outline-offset-2 transition ${bookId === b.id ? "ring-2 ring-forest ring-offset-2 ring-offset-surface" : "opacity-80 hover:opacity-100"}`}
                >
                  <BookCover book={b} size="sm" />
                  {bookId === b.id && (
                    <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-forest text-on-forest" aria-hidden>
                      <Check size={12} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </Rail>
          {book && (
            <p className="mt-2 text-sm text-ink-soft">
              <span className="font-serif text-ink">{book.title}</span> · {num(book.pages)} {t("pages", "পৃষ্ঠা")}
            </p>
          )}
        </fieldset>

        <Choice label={t("Pace", "গতি")}>
          {paces.map((w) => (
            <Chip key={w} active={weeks === w} onClick={() => setWeeks(w)}>
              {t(`${w} weeks`, `${num(w)} সপ্তাহ`)}
            </Chip>
          ))}
        </Choice>

        <Choice label={t("Meetings", "আড্ডা")}>
          <Chip active={mode === "online"} onClick={() => setMode("online")}>
            <Video size={14} aria-hidden /> {term("Online")}
          </Chip>
          <Chip active={mode === "inperson"} onClick={() => setMode("inperson")}>
            <MapPin size={14} aria-hidden /> {t("In person", "সরাসরি")}
          </Chip>
        </Choice>
        {mode === "inperson" && (
          <Field label={t("Where", "কোথায়")}>
            {(a) => <input {...a} value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} className={field} />}
          </Field>
        )}

        <Choice label={t("Who can join", "কে যোগ দিতে পারবে")}>
          <Chip active={!request} onClick={() => setRequest(false)}>
            <Globe size={14} aria-hidden /> {t("Open", "উন্মুক্ত")}
          </Chip>
          <Chip active={request} onClick={() => setRequest(true)}>
            <Lock size={14} aria-hidden /> {t("Request to join", "অনুরোধে যোগ")}
          </Chip>
        </Choice>

        <div>
          <Switch checked={capOn} onChange={setCapOn} label={t("Limit members", "সদস্যসীমা")} />
          {capOn && (
            <Field label={t("Max members", "সর্বোচ্চ সদস্য")}>
              {(a) => (
                <input
                  {...a}
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={500}
                  value={cap}
                  onChange={(e) => setCap(Math.max(2, Number(e.target.value) || 2))}
                  className={field}
                />
              )}
            </Field>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={!ok}>
          {t("Start club", "ক্লাব শুরু করুন")}
        </Button>
      </form>
    </Sheet>
  );
}
