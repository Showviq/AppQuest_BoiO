"use client";

// "Reading now" and "Read by" on a book page (D-079): a few faces, people I follow first; tap for everyone.
// Who may be named is the server's decision (reader/match.ts), so the header's count can be higher.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { ReaderRow } from "@/components/social/reader-row";
import { useRead } from "@/components/social/use-read";
import { Stars } from "@/components/stars";
import { Avatar, Button, ErrorState, SkeletonList, Tabs } from "@/components/ui";
import type { BookReader, BookReaderFaces, BookReaderPage, BookReaderStatus } from "@/lib/reader-match";

const ORDER: BookReaderStatus[] = ["reading", "read"];

export function BookReaders({ workId }: { workId: string }) {
  const t = useT();
  const { data } = useRead<BookReaderFaces>(`/api/books/${workId}/readers`);
  const [tab, setTab] = useState<BookReaderStatus>("read");
  const [open, setOpen] = useState(false);
  const label = { reading: t("Reading now", "এখন পড়ছেন"), read: t("Read by", "পড়েছেন") };
  const groups = ORDER.filter((s) => data?.[s].readers.length);
  if (!data || !groups.length) return null;

  return (
    <>
      <div className="mt-6 flex gap-2">
        {groups.map((s) => (
          <button
            key={s}
            type="button"
            aria-haspopup="dialog"
            aria-label={`${label[s]}: ${data[s].readers.map((r) => r.name).join(", ")}`}
            onClick={() => {
              setTab(s);
              setOpen(true);
            }}
            className="min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3 py-2 text-left shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <span className="block text-xs text-ink-soft">{label[s]}</span>
            <span className="mt-1 flex -space-x-2">
              {data[s].readers.map((r) => (
                <span key={r.handle} className="rounded-full ring-2 ring-surface">
                  <Avatar name={r.name} src={r.avatar} size="sm" />
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={groups.length > 1 ? t("Readers", "পাঠক") : label[groups[0]]}>
        {groups.length > 1 && <Tabs label={t("Readers", "পাঠক")} value={tab} onChange={setTab} tabs={groups.map((s) => ({ id: s, label: label[s] }))} />}
        {open && <FullList key={tab} workId={workId} status={tab} onOpen={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function FullList({ workId, status, onOpen }: { workId: string; status: BookReaderStatus; onOpen: () => void }) {
  const t = useT();
  const [page, setPage] = useState(0);
  const [list, setList] = useState<BookReader[]>([]);
  const { data, failed, retry } = useRead<BookReaderPage>(`/api/books/${workId}/readers?status=${status}&page=${page}`);
  useEffect(() => {
    // Someone new may have pushed a reader onto the next page: show each once.
    if (data) setList((l) => [...l, ...data.readers.filter((r) => !l.some((x) => x.handle === r.handle))]);
  }, [data]);

  return (
    <>
      <ul className="divide-y divide-line">
        {list.map((r) => (
          <li key={r.handle}>
            <ReaderRow
              r={r}
              onOpen={onOpen}
              why={r.rating ? <Stars value={r.rating} size={12} /> : undefined}
              extra={
                r.reviewId && (
                  <Link href={`/review/${r.reviewId}`} onClick={onOpen} className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-medium text-forest underline-offset-4 hover:underline">
                    {t("Review", "রিভিউ")}
                  </Link>
                )
              }
            />
          </li>
        ))}
      </ul>
      {failed ? (
        <ErrorState onRetry={retry} />
      ) : !data ? (
        <SkeletonList rows={list.length ? 1 : 4} />
      ) : (
        data.more && (
          <Button variant="outline" className="mt-3 w-full" onClick={() => setPage((p) => p + 1)}>
            {t("Show more", "আরও দেখুন")}
          </Button>
        )
      )}
    </>
  );
}
