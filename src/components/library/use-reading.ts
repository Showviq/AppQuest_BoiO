"use client";

// Every change to a book's reading, with its message and Undo (docs/14-reading-model.md). Screens call
// these; what each one does is in lib/reading.ts.

import { useT } from "@/components/i18n";
import { type Act, useLibrary } from "@/components/library-store";
import { type ToastKind, useToast } from "@/components/toast";
import type { Entry } from "@/lib/reader-data";
import { type BookState, type ReviewInput, type Update, addDate, clear, editNote, editSession, finish, hasRead, isRereading, keep, myReview, rate, removeReview, review, setDate, setStarted, start, stop, update, wantIt } from "@/lib/reading";

export function useReading() {
  const t = useT();
  const toast = useToast();
  const { act } = useLibrary();

  /** `text` may depend on the book as it was when the change took effect, not as the screen showed it. */
  const run = (bookId: string, rule: Act, text: string | ((was: BookState) => string), kind: ToastKind = "success", total?: number) => {
    const undo: () => boolean = act(bookId, rule, total, (was) => undoable(bookId, typeof text === "string" ? text : text(was), () => undo(), kind));
  };
  const undoable = (bookId: string, text: string, undo: () => boolean, kind: ToastKind = "info") =>
    toast(text, kind, {
      label: t("Undo", "ফেরান"),
      about: bookId,
      onClick: () => {
        // Undoing over a newer change would lose that one.
        if (!undo()) toast(t("Changed since, so it stays", "এরপর বদলেছে, তাই থাকল"));
      },
    });

  return {
    undoable,
    /** `copy`: the edition on screen, the reader's copy from now unless they have one (D-072). */
    start: (id: string, copy?: Pick<Entry, "editionId" | "pages">) => {
      const text = ({ entry: e }: BookState) => (e?.shelf === "dnf" ? t("Reading again from where you stopped", "যেখানে থেমেছিলেন সেখান থেকে") : hasRead(e) ? t("Re-reading", "আবার পড়ছেন") : t("Reading now", "এখন পড়ছেন"));
      run(id, (s, c) => {
        const next = start(s, c);
        const mine = next.entry;
        return copy && mine && !mine.editionId && !mine.pages ? { ...next, entry: { ...mine, ...copy } } : next;
      }, text);
    },
    finish: (id: string, total?: number) =>
      run(id, (s, c) => finish(s, c), (was) => was.entry?.shelf === "reading" ? t("Finished today", "আজ শেষ করলেন") : t("Marked read", "পড়া হয়েছে"), "success", total),
    stop: (id: string) => run(id, (s, c) => stop(s, c), (was) => isRereading(was.entry) ? t("Stopped. Still in Read", "থামালেন। পড়া বইয়েই আছে") : t("Moved to Not finished", "অসমাপ্ত-তে রাখা হলো"), "info"),
    want: (id: string) => run(id, wantIt, t("On your reading list", "পড়ার তালিকায় যোগ হয়েছে")),
    /** Take off the status that is on. */
    clear: (id: string) =>
      run(id, clear, ({ entry }) => entry?.shelf === "want" ? t("Off your reading list", "তালিকা থেকে সরানো হয়েছে") : entry?.shelf === "read" ? t("No longer in Read", "পড়া বই থেকে সরানো হয়েছে") : t("No longer reading", "পড়ছি থেকে সরানো হয়েছে"), "info"),
    keep: (id: string) => {
      act(id, keep, undefined, () => toast(t("Keep going!", "চালিয়ে যান!"), "success"));
    },
    rate: (id: string, stars: number) => run(id, (s, c) => rate(s, c, stars), stars ? t("Rated", "রেটিং দেওয়া হয়েছে") : t("Stars removed", "রেটিং সরানো হয়েছে"), stars ? "success" : "info"),
    /** True when this update finished the book. */
    update: (id: string, u: Update, total?: number) => {
      let done = false;
      run(id, (s, c) => {
        const next = update(s, c, u);
        done = next.entry?.shelf === "read" && s.entry?.shelf !== "read";
        return next;
      }, () => (done ? t("Finished! Marked as read", "শেষ! পড়া হয়েছে") : t("Saved", "সংরক্ষিত")), "success", total);
      return done;
    },
    review: (id: string, r: ReviewInput) => {
      const text = (was: BookState) => {
        const had = !!myReview(was.logs);
        return r.text.trim() ? (had ? t("Review updated", "রিভিউ বদলানো হয়েছে") : t("Reviewed", "রিভিউ হয়েছে")) : had ? t("Review deleted", "রিভিউ মুছে ফেলা হয়েছে") : t("Saved", "সংরক্ষিত");
      };
      run(id, (s, c) => review(s, c, r), text);
    },
    deleteReview: (id: string, logId: string) => run(id, (s, c) => removeReview(s, c, logId), t("Review deleted", "রিভিউ মুছে ফেলা হয়েছে"), "info"),
    addDate: (id: string, day: string) => run(id, (s, c) => addDate(s, c, day), t("Date added", "তারিখ যোগ হয়েছে")),
    setDate: (id: string, logId: string, day: string) => run(id, (s, c) => setDate(s, c, logId, day), day ? t("Date changed", "তারিখ বদলানো হয়েছে") : t("Date removed", "তারিখ সরানো হয়েছে"), day ? "success" : "info"),
    setStarted: (id: string, logId: string, day: string) => run(id, (s, c) => setStarted(s, c, logId, day), day ? t("Date changed", "তারিখ বদলানো হয়েছে") : t("Date removed", "তারিখ সরানো হয়েছে"), day ? "success" : "info"),
    editPages: (id: string, line: string, p: { pages: number; minutes: number }) => run(id, (s, c) => editSession(s, c, line, p), p.pages || p.minutes ? t("Saved", "সংরক্ষিত") : t("Deleted", "মুছে ফেলা হয়েছে")),
    editNote: (id: string, line: string, text: string) => run(id, (s, c) => editNote(s, c, line, text), text ? t("Saved", "সংরক্ষিত") : t("Deleted", "মুছে ফেলা হয়েছে")),
  };
}
