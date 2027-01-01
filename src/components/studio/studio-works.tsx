"use client";

// Studio → Works (D-027): the catalog works of the page I own (catalog.owner), with
// "Request to add a book" (book-request.tsx) and "Request removal" (with a reason). Requests go to the catalog
// review queue (catalog.suggestion) and show here as Pending until staff decide.

import { By } from "@/components/names";
import { BookPlus, Clock, Trash2 } from "lucide-react";
import Link from "@/components/link";
import { useCallback, useEffect, useState } from "react";
import { BookRequestForm, RequestList } from "@/components/catalog/book-request";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Badge, Button, Counter, EmptyState, Field, IconButton, SkeletonList, textareaField } from "@/components/ui";
import { REPORT_NOTE_MAX } from "@/lib/limits";
import type { WorkHit } from "@/server/catalog/db";
import type { OwnedEntity, OwnerRequest } from "@/server/catalog/review";

type Data = {
  owned: OwnedEntity[];
  entity?: OwnedEntity;
  hits: WorkHit[];
  hasMore: boolean;
  requests: OwnerRequest[];
  demo: boolean;
  signedIn?: boolean;
  error?: string;
};

export function StudioWorks({ page }: { page: string }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [more, setMore] = useState<WorkHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ kind: "add" } | { kind: "remove"; work: WorkHit } | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/studio/works?entity=${page}`);
    setData(await r.json().catch(() => ({ error: "error" })));
  }, [page]);
  useEffect(() => {
    load();
  }, [load]);

  if (!data) return <SkeletonList rows={4} />;
  if (data.error) return <p className="text-sm text-danger">{data.error}</p>;
  if (!data.entity)
    return <EmptyState compact icon={BookPlus} title={t("No verified page yet", "এখনো যাচাইকৃত পাতা নেই")} />;

  const entity = data.entity;
  const hits = [...data.hits, ...more];
  const pendingRemoval = new Set(data.requests.filter((r) => r.workId && (r.status === "open" || r.status === "skipped")).map((r) => r.workId));

  const send = async () => {
    if (sheet?.kind !== "remove") return;
    setBusy(true);
    setError("");
    const r = await fetch("/api/studio/works", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "remove", entity: entity.id, workId: sheet.work.work_id, note }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error ?? t("Could not send", "পাঠানো যায়নি"));
    setData({ ...data, requests: j.requests ?? data.requests });
    setSheet(null);
    setNote("");
    toast(t("Sent for review", "যাচাইয়ের জন্য পাঠানো হয়েছে"), "success");
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button size="sm" onClick={() => setSheet({ kind: "add" })} disabled={!data.signedIn}>
          <BookPlus size={16} aria-hidden /> {t("Request a book", "বই যোগের অনুরোধ")}
        </Button>
      </div>
      {data.demo && (
        <p className="mb-3 rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink-soft">
          {t("Demo: showing a sample publisher page.", "ডেমো: একটি নমুনা প্রকাশকের পাতা দেখানো হচ্ছে।")}
          {!data.signedIn && ` ${t("Sign in to send requests.", "অনুরোধ পাঠাতে সাইন ইন করুন।")}`}
        </p>
      )}

      {data.requests.length > 0 && (
        <section aria-labelledby="req" className="mb-5">
          <h3 id="req" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {t("Your requests", "আপনার অনুরোধ")}
          </h3>
          <RequestList requests={data.requests} />
        </section>
      )}

      <ul className="divide-y divide-line">
        {hits.map((w) => (
          <li key={w.work_id} className="flex items-center gap-3 py-2.5">
            <Link href={`/book/${w.slug ?? w.work_id}`} className="w-10 shrink-0">
              <CatalogCover id={w.work_id} title={w.title} author={w.authors ?? ""} authorEn={w.authors_en} url={w.cover_url} size="sm" fill />
            </Link>
            <Link href={`/book/${w.slug ?? w.work_id}`} className="min-w-0 flex-1">
              <span className="block truncate font-serif">{w.title}</span>
              <span className="block truncate text-xs text-ink-soft">
                <By b={w} />
                {w.year ? ` · ${num(w.year)}` : ""}
              </span>
            </Link>
            {pendingRemoval.has(w.work_id) ? (
              <Badge tone="gold">
                <Clock size={12} aria-hidden /> {t("Pending", "অপেক্ষমাণ")}
              </Badge>
            ) : (
              <IconButton
                label={t(`Request removal of ${w.title}`, `${w.title} সরানোর অনুরোধ`)}
                onClick={() => setSheet({ kind: "remove", work: w })}
                disabled={!data.signedIn}
                className="-mr-2"
              >
                <Trash2 size={16} aria-hidden />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {hits.length === 0 && <EmptyState compact icon={BookPlus} title={t("No works listed yet", "এখনো কোনো বই নেই")} />}
      {data.hasMore && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={async () => {
            const r = await fetch(`/api/studio/works?entity=${entity.id}&offset=${hits.length}`);
            const j = (await r.json()) as Data;
            setMore((m) => [...m, ...j.hits]);
            setData((d) => (d ? { ...d, hasMore: j.hasMore } : d));
          }}
        >
          {t("Show more", "আরও দেখুন")}
        </Button>
      )}

      <Sheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet?.kind === "remove" ? t("Request removal", "সরানোর অনুরোধ") : t("Request a book", "বই যোগের অনুরোধ")}
      >
        {sheet?.kind === "add" && (
          <BookRequestForm
            page={entity}
            onSent={() => {
              setSheet(null);
              void load();
            }}
          />
        )}
        {sheet?.kind === "remove" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex flex-col gap-4"
          >
            <p className="font-serif text-lg">{sheet.work.title}</p>
            <Field
              label={t("Reason", "কারণ")}
              hint={t("e.g. not ours, wrong publisher, withdrawn", "যেমন আমাদের নয়, ভুল প্রকাশক, প্রত্যাহার করা")}
              aside={<Counter value={note} max={REPORT_NOTE_MAX} />}
            >
              {(a) => (
                <textarea {...a} value={note} onChange={(e) => setNote(e.target.value)} maxLength={REPORT_NOTE_MAX} rows={3} required className={textareaField} />
              )}
            </Field>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <p className="text-xs text-ink-soft">{t("Boi-O staff check every request.", "প্রতিটি অনুরোধ বই-ও স্টাফ যাচাই করেন।")}</p>
            <Button type="submit" disabled={busy || note.trim().length < 4}>
              {t("Send for review", "যাচাইয়ে পাঠান")}
            </Button>
          </form>
        )}
      </Sheet>
    </div>
  );
}
