"use client";

// Put my shelf's books in order (D-079): drag by the handle, or the arrow buttons (keyboard and screen
// readers); a note on each book; remove. Rows have one height, so the drop place is simple arithmetic.

import { ArrowDown, ArrowUp, GripVertical, MessageSquareText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Button, Counter, Field, IconButton, textareaField } from "@/components/ui";
import { SHELF_NOTE_MAX } from "@/lib/limits";
import { getBook } from "@/lib/mock-data";

const ROW = 84;
const EDGE = 110; // px from the screen's top or bottom where dragging scrolls the page

type Drag = { from: number; to: number; dy: number };

export function ArrangeBooks({
  bookIds,
  notes = {},
  onOrder,
  onNote,
  onRemove,
}: {
  bookIds: string[];
  notes?: Record<string, string>;
  onOrder: (ids: string[]) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useT();
  const num = useNum();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const [text, setText] = useState("");
  const live = useRef<{ from: number; startY: number; startScroll: number; y: number; timer: number } | null>(null);
  useEffect(() => () => window.clearInterval(live.current?.timer), []);

  const place = () => {
    const l = live.current;
    if (!l) return null;
    const dy = l.y - l.startY + (window.scrollY - l.startScroll);
    const to = Math.min(bookIds.length - 1, Math.max(0, l.from + Math.round(dy / ROW)));
    return { from: l.from, to, dy };
  };
  const reorder = (from: number, to: number) => {
    if (from === to) return;
    const ids = [...bookIds];
    ids.splice(to, 0, ...ids.splice(from, 1));
    onOrder(ids);
  };
  const start = (e: React.PointerEvent, i: number) => {
    if (e.button !== 0 || live.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = {
      from: i,
      startY: e.clientY,
      startScroll: window.scrollY,
      y: e.clientY,
      timer: window.setInterval(() => {
        const y = live.current!.y;
        const by = y < EDGE ? -12 : y > window.innerHeight - EDGE ? 12 : 0;
        if (!by) return;
        window.scrollBy(0, by);
        setDrag(place());
      }, 16),
    };
    setDrag({ from: i, to: i, dy: 0 });
  };
  const moveTo = (e: React.PointerEvent) => {
    if (!live.current) return;
    live.current.y = e.clientY;
    setDrag(place());
  };
  const end = (keep: boolean) => {
    const at = place();
    window.clearInterval(live.current?.timer);
    live.current = null;
    setDrag(null);
    if (keep && at) reorder(at.from, at.to);
  };

  const shift = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -ROW;
    if (i < drag.from && i >= drag.to) return ROW;
    return 0;
  };
  const noteBook = noting ? getBook(noting) : undefined;

  return (
    <>
      <ol className={drag ? "select-none" : ""}>
        {bookIds.map((id, i) => {
          const b = getBook(id);
          const title = b?.title ?? "…";
          const held = drag?.from === i;
          return (
            <li
              key={id}
              className={`flex items-center gap-2 border-b border-line ${held ? "relative z-10 rounded-xl border-transparent bg-surface shadow-lg" : drag ? "transition-transform duration-150" : ""}`}
              style={{ height: ROW, transform: drag ? `translateY(${shift(i)}px)` : undefined }}
            >
              <span
                aria-hidden
                onPointerDown={(e) => start(e, i)}
                onPointerMove={moveTo}
                onPointerUp={() => end(true)}
                onPointerCancel={() => end(false)}
                className="grid h-full w-8 shrink-0 cursor-grab touch-none place-items-center text-ink-soft active:cursor-grabbing"
              >
                <GripVertical size={18} />
              </span>
              <span className="w-10 shrink-0">{b && <BookCover book={b} size="sm" fill />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif">
                  <span className="sr-only">{num(i + 1)}. </span>
                  {title}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setText(notes[id] ?? "");
                    setNoting(id);
                  }}
                  className={`flex h-8 max-w-full items-center gap-1 text-xs hover:text-forest ${notes[id] ? "text-ink-soft" : "font-semibold text-forest"}`}
                >
                  <MessageSquareText size={13} className="shrink-0" aria-hidden />
                  <span className="truncate">{notes[id] ?? t("Add a note", "নোট লিখুন")}</span>
                </button>
              </div>
              <div className="flex shrink-0 flex-col">
                <IconButton disabled={i === 0} onClick={() => reorder(i, i - 1)} label={t(`Move ${title} up`, `${title} উপরে নিন`)} className="h-9 w-9 disabled:hover:bg-transparent">
                  <ArrowUp size={15} aria-hidden />
                </IconButton>
                <IconButton disabled={i === bookIds.length - 1} onClick={() => reorder(i, i + 1)} label={t(`Move ${title} down`, `${title} নিচে নিন`)} className="h-9 w-9 disabled:hover:bg-transparent">
                  <ArrowDown size={15} aria-hidden />
                </IconButton>
              </div>
              <IconButton onClick={() => onRemove(id)} label={t(`Remove ${title}`, `${title} সরান`)} className="-ml-1 text-ink-soft hover:text-danger">
                <X size={16} aria-hidden />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <Sheet open={noting !== null} onClose={() => setNoting(null)} title={noteBook?.title ?? t("Note", "নোট")}>
        <Field label={t("Why is it here?", "কেন এই শেলফে?")} aside={<Counter value={text} max={SHELF_NOTE_MAX} />}>
          {(a) => <textarea {...a} autoFocus rows={4} maxLength={SHELF_NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} className={textareaField} />}
        </Field>
        <Button
          className="mt-4 w-full"
          onClick={() => {
            onNote(noting!, text.trim());
            setNoting(null);
          }}
        >
          {t("Save", "সেভ")}
        </Button>
      </Sheet>
    </>
  );
}
