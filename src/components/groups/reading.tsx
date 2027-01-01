"use client";

// "Reading together" (D-083): the book, this week's part, my progress; each part has its own thread.

import { Check, ChevronRight, Lock, MessageCircle, Pencil } from "lucide-react";
import Link from "@/components/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useFmt, useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Chip, Field, IconButton, Progress, cn, field } from "@/components/ui";
import { addDays, dayKey } from "@/lib/dates";
import { type GroupPage, type GroupRead, READ_WEEKS, isIn, runs, splitParts } from "@/lib/groups";
import { READ_PART_MAX } from "@/lib/limits";
import { bookHref } from "@/lib/links";
import { BookField } from "./book-field";
import { threadHref, useBooks, usePartName } from "./parts";

export function ReadingCard({ g, onChange }: { g: GroupPage; onChange: () => void }) {
  const t = useT();
  const num = useNum();
  const fmt = useFmt();
  const toast = useToast();
  const partName = usePartName();
  const [all, setAll] = useState(false);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const r = g.read;
  const book = useBooks([r?.book.id])(r?.book.id);
  if (!r) return null;

  const today = dayKey();
  const upcoming = r.starts > today;
  const over = r.parts.at(-1)!.due < today;
  const now = r.parts.find((p) => p.due >= today) ?? r.parts.at(-1)!;
  const done = r.parts.filter((p) => p.done).length;
  const next = r.parts.find((p) => !p.done);
  const mine = isIn(g.me) && !g.readOnly;
  const mark = async (partId: string, on: boolean) => {
    setBusy(partId);
    const res = await meApi("POST", `/api/me/groups/${g.id}/reading`, { action: "done", partId, on });
    setBusy(null);
    if (!res.ok) return toast(res.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    onChange();
  };
  return (
    <section aria-labelledby="h-reading" className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <div className="flex gap-4">
        <Link href={bookHref(r.book.id)} className="w-20 shrink-0" tabIndex={-1} aria-hidden>
          {book && <BookCover book={book} fill />}
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h2 id="h-reading" className="flex-1 text-xs font-semibold uppercase tracking-wider text-forest">
              {t("Reading together", "একসাথে পড়ছি")}
            </h2>
            {runs(g.me) && !g.readOnly && (
              <IconButton label={t("Change the reading", "পড়ার সূচি বদলান")} onClick={() => setEdit(true)} className="-mr-2 -mt-2 text-ink-soft">
                <Pencil size={16} aria-hidden />
              </IconButton>
            )}
          </div>
          <Link href={bookHref(r.book.id)} className="block break-words font-serif text-xl leading-snug hover:text-forest">
            {book?.title ?? r.book.title}
          </Link>
          <p className="mt-1 text-sm tabular-nums text-ink-soft">
            {upcoming ? t(`Starts ${fmt.day(r.starts)}`, `শুরু ${fmt.day(r.starts)}`) : `${partName(now)} · ${t(`by ${fmt.day(now.due)}`, `${fmt.day(now.due)} পর্যন্ত`)}`}
          </p>
        </div>
      </div>

      {mine && !upcoming && (
        <div className="mt-3">
          <Progress value={(done / r.parts.length) * 100} />
          <div className="mt-3 flex flex-wrap gap-2">
            {next ? (
              <Button size="sm" loading={busy === next.id} onClick={() => mark(next.id, true)}>
                <Check size={15} aria-hidden /> {t(`Part ${next.n} done`, `পর্ব ${num(next.n)} শেষ`)}
              </Button>
            ) : (
              <Link href={bookHref(r.book.id)} className="inline-flex h-9 items-center rounded-full bg-forest px-4 text-sm font-medium text-on-forest">
                {t("Rate it", "রেটিং দিন")}
              </Link>
            )}
            {runs(g.me) && over && (
              <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
                {t("Finish the book", "বইটি শেষ করুন")}
              </Button>
            )}
          </div>
        </div>
      )}

      <ul className="mt-3 divide-y divide-line border-t border-line">
        {(all ? r.parts : r.parts.filter((p) => p.id === now.id)).map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            {mine && all && !upcoming && (
              <button
                type="button"
                role="checkbox"
                aria-checked={p.done}
                aria-label={t(`Part ${p.n} done`, `পর্ব ${num(p.n)} শেষ`)}
                disabled={busy !== null}
                onClick={() => mark(p.id, !p.done)}
                className="grid size-11 shrink-0 place-items-center"
              >
                <span className={cn("grid size-6 place-items-center rounded-md border", p.done ? "border-forest bg-forest text-on-forest" : "border-line-strong")}>{p.done && <Check size={15} aria-hidden />}</span>
              </button>
            )}
            <Link href={threadHref(p.threadId)} className="-mx-1 flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 text-sm hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {partName(p)}
                </span>
                {all && (
                  <span className="block text-xs tabular-nums text-ink-soft">
                    {fmt.day(p.due)}
                    {p.doneBy > 0 && ` · ${t(`${p.doneBy} finished`, `${num(p.doneBy)} জন শেষ করেছেন`)}`}
                  </span>
                )}
              </span>
              {!p.done && <Lock size={13} className="shrink-0 text-ink-soft" aria-label={t("Spoilers", "স্পয়লার")} />}
              <span className="flex shrink-0 items-center gap-1 tabular-nums text-ink-soft" aria-label={t(`${p.comments} replies`, `${num(p.comments)}টি উত্তর`)}>
                <MessageCircle size={15} aria-hidden /> {num(p.comments)}
              </span>
              <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {r.parts.length > 1 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-1 min-h-9 text-sm font-medium text-forest hover:underline">
          {all ? t("Only this week", "শুধু এই সপ্তাহ") : t("All parts", "সব পর্ব")}
        </button>
      )}
      <Sheet open={edit} onClose={() => setEdit(false)} title={t("Reading together", "একসাথে পড়ছি")}>
        {edit && (
          <EditReading
            g={g}
            read={r}
            onDone={() => {
              setEdit(false);
              onChange();
            }}
          />
        )}
      </Sheet>
    </section>
  );
}

type Part = { label: string; due: string };
function PartFields({ parts, onChange, min }: { parts: Part[]; onChange: (p: Part[]) => void; min: string }) {
  const t = useT();
  const num = useNum();
  const set = (i: number, x: Partial<Part>) => onChange(parts.map((p, j) => (j === i ? { ...p, ...x } : p)));
  return (
    <ul className="flex flex-col gap-2">
      {parts.map((p, i) => (
        <li key={i} className="flex items-center gap-2">
          <span className="w-5 shrink-0 text-center text-sm tabular-nums text-ink-soft">{num(i + 1)}</span>
          <input
            value={p.label}
            onChange={(e) => set(i, { label: e.target.value })}
            maxLength={READ_PART_MAX}
            placeholder={t("Chapters 1–5", "অধ্যায় ১–৫")}
            aria-label={t(`Pages or chapters of part ${i + 1}`, `পর্ব ${num(i + 1)}-এর পৃষ্ঠা বা অধ্যায়`)}
            className={cn(field, "min-w-0 flex-1 px-3")}
          />
          <input type="date" value={p.due} min={i ? parts[i - 1].due : min} onChange={(e) => set(i, { due: e.target.value })} aria-label={t(`Read part ${i + 1} by`, `পর্ব ${num(i + 1)} পড়ার শেষ দিন`)} className={cn(field, "w-36 shrink-0 px-2 text-sm")} />
        </li>
      ))}
    </ul>
  );
}
const partsOk = (parts: Part[]) => parts.every((p, i) => p.due && (!i || p.due > parts[i - 1].due));

function EditReading({ g, read, onDone }: { g: GroupPage; read: GroupRead; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [parts, setParts] = useState<Part[]>(read.parts.map(({ n, label, due }) => ({ label: label === String(n) ? "" : label, due })));
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async (body: object) => {
    setBusy(true);
    const r = await meApi("POST", `/api/me/groups/${g.id}/reading`, body);
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    onDone();
  };
  return (
    <>
      <PartFields parts={parts} onChange={setParts} min={read.starts} />
      <Button className="mt-4 w-full" loading={busy && !ending} disabled={!partsOk(parts)} onClick={() => send({ action: "edit", parts })}>
        {t("Save", "সেভ")}
      </Button>
      <Button
        variant="outline"
        className="mt-2 w-full"
        loading={busy && ending}
        onClick={() => (ending ? void send({ action: "finish" }) : setEnding(true))}
      >
        {ending ? t("Tap again to finish for everyone", "সবার জন্য শেষ করতে আবার চাপুন") : t("Finish the book", "বইটি শেষ করুন")}
      </Button>
    </>
  );
}

/** Choose the book, the start day and how many weeks; the app splits the pages. `first`: a suggestion picked. */
export function StartReading({ g, first, onDone }: { g: { id: string }; first?: string; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [work, setWork] = useState(first);
  const [weeks, setWeeks] = useState<number>(4);
  const [starts, setStarts] = useState(() => addDays(dayKey(), 1));
  const [own, setOwn] = useState<Part[] | null>(null);
  const [busy, setBusy] = useState(false);
  const book = useBooks([work])(work);
  const parts = own ?? splitParts(book?.pages ?? 0, weeks, starts || dayKey());
  const start = async () => {
    setBusy(true);
    const r = await meApi("POST", `/api/me/groups/${g.id}/reading`, { action: "start", workId: work, starts, parts });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    toast(t("Everyone has been told", "সবাইকে জানানো হয়েছে"), "success");
    onDone();
  };
  return (
    <div className="flex flex-col gap-4">
      <BookField
        value={work}
        onChange={(id) => {
          setWork(id);
          setOwn(null);
        }}
      />
      {work && (
        <>
          <Field label={t("Starts", "শুরু")}>
            {(a) => (
              <input
                {...a}
                type="date"
                value={starts}
                min={dayKey()}
                onChange={(e) => {
                  setStarts(e.target.value);
                  setOwn(null);
                }}
                className={field}
              />
            )}
          </Field>
          <div role="group" aria-label={t("Weeks", "সপ্তাহ")} className="flex flex-wrap gap-2">
            {READ_WEEKS.map((n) => (
              <Chip
                key={n}
                active={weeks === n}
                onClick={() => {
                  setWeeks(n);
                  setOwn(null);
                }}
              >
                {t(`${n} weeks`, `${num(n)} সপ্তাহ`)}
              </Chip>
            ))}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t("Pages or chapters each week", "প্রতি সপ্তাহে পৃষ্ঠা বা অধ্যায়")}</p>
            <PartFields parts={parts} onChange={setOwn} min={starts} />
          </div>
          <Button loading={busy} disabled={!starts || !partsOk(parts)} onClick={start}>
            {t("Start", "শুরু করুন")}
          </Button>
        </>
      )}
    </div>
  );
}
