"use client";

import { Check, ChevronLeft, ChevronRight, ExternalLink, Inbox, SkipForward, Undo2, X, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { EntityPicker } from "@/components/catalog/entity-picker";
import { useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Accordion, Badge, Button, Card, EmptyState, PageTitle, buttonClass, cn, field } from "@/components/ui";
import { type Choice, type DecideBody, FIELD_LABEL, KIND_LABEL, type QueueItem, type QueueStatus, type Ref } from "@/lib/catalog-review";
import { groupNum } from "@/lib/dates";

const STATUS: { id: QueueStatus; label: [string, string] }[] = [
  { id: "open", label: ["Open", "খোলা"] },
  { id: "skipped", label: ["Skipped", "পরে দেখা"] },
  { id: "decided", label: ["Decided", "সিদ্ধান্ত হয়েছে"] },
];

const chip = (on: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors",
    on ? "border-forest bg-forest font-medium text-on-forest shadow-sm" : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2",
  );

const qs = (p: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v != null && v !== "" && !(k === "page" && v === 1) && !(k === "status" && v === "open")) s.set(k, String(v));
  const q = s.toString();
  return `/staff/review${q ? `?${q}` : ""}`;
};

/** /staff/review: the librarians' queue (pipeline review items, reader reports, claims, owner edits). */
export function ReviewQueue({
  status,
  kind,
  page,
  counts,
  items,
  hasMore,
  role,
}: {
  status: QueueStatus;
  kind: string | null;
  page: number;
  counts: { kind: string; n: number }[];
  items: QueueItem[];
  hasMore: boolean;
  role: string;
}) {
  const t = useT();
  const n = useNum();
  const total = counts.reduce((s, c) => s + c.n, 0);
  const kl = (k: string) => (KIND_LABEL[k] ? t(...KIND_LABEL[k]) : k);

  return (
    <>
      <PageTitle action={<Badge tone="gold">{role}</Badge>}>{t("Review queue", "রিভিউ সারি")}</PageTitle>

      <nav aria-label={t("Status", "অবস্থা")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {STATUS.map((s) => (
          <Link key={s.id} href={qs({ status: s.id, kind })} className={chip(status === s.id)} aria-current={status === s.id ? "page" : undefined}>
            {t(...s.label)}
          </Link>
        ))}
      </nav>
      <nav aria-label={t("Kind", "ধরন")} className="no-scrollbar -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 pb-2">
        <Link href={qs({ status })} className={chip(!kind)} aria-current={!kind ? "page" : undefined}>
          {t("All", "সব")} <span className="opacity-70">{n(groupNum(total))}</span>
        </Link>
        {counts.map((c) => (
          <Link key={c.kind} href={qs({ status, kind: c.kind })} className={chip(kind === c.kind)} aria-current={kind === c.kind ? "page" : undefined}>
            {kl(c.kind)} <span className="opacity-70">{n(groupNum(c.n))}</span>
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={Inbox} title={t("Nothing here", "এখানে কিছু নেই")} />
        </div>
      ) : (
        <ul className="mt-4 grid gap-4">
          {items.map((it) => (
            <li key={it.ref}>
              <ItemCard it={it} kindLabel={kl(it.kind)} />
            </li>
          ))}
        </ul>
      )}

      {(page > 1 || hasMore) && (
        <nav aria-label={t("Pages", "পাতা")} className="mt-6 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={qs({ status, kind, page: page - 1 })} className={buttonClass("outline", "sm")}>
              <ChevronLeft size={16} aria-hidden /> {t("Previous", "আগের")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-ink-soft">{n(page)}</span>
          {hasMore ? (
            <Link href={qs({ status, kind, page: page + 1 })} className={buttonClass("outline", "sm")}>
              {t("Next", "পরের")} <ChevronRight size={16} aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

function RefRow({ r }: { r: Ref }) {
  const body = (
    <>
      <span className="block font-medium">
        {r.label}
        {r.alt && <span className="font-normal text-ink-soft"> · {r.alt}</span>}
      </span>
      {r.sub && <span className="block text-xs text-ink-soft">{r.sub}</span>}
    </>
  );
  return r.href ? (
    <Link href={r.href} target="_blank" className="block rounded-lg px-2 py-1.5 hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <div className="px-2 py-1.5">{body}</div>
  );
}

function ItemCard({ it, kindLabel }: { it: QueueItem; kindLabel: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(it.preset ?? (it.choices?.length === 1 && !it.needChoice ? it.choices[0].id : null));
  const [picked, setPicked] = useState<Choice | null>(null);
  const [fixField, setFixField] = useState("");
  const [fixValue, setFixValue] = useState("");
  const [note, setNote] = useState(it.note ?? "");
  // translator_author: who of the credited people is the translator (one credited → ticked).
  const [people, setPeople] = useState<string[]>(it.people?.length === 1 ? [it.people[0].id] : []);
  const needPeople = !!it.people?.length && people.length === 0;
  const decided = it.decided_at && it.status !== "skipped";
  const chosen = picked?.id ?? choice;

  async function act(action: DecideBody["action"]) {
    setBusy(action);
    const body: DecideBody = { ref: it.ref, action, note: note.trim() || undefined };
    if (action === "approve") {
      if (chosen) body.choice = chosen;
      if (fixField) Object.assign(body, { field: fixField, value: fixValue });
      if (it.people?.length) body.people = people;
    }
    try {
      const r = await fetch("/api/admin/catalog/decide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return toast(j.error ?? `Error ${r.status}`, "error");
      toast(t("Saved", "সেভ হয়েছে"), "success");
      start(() => router.refresh());
    } catch {
      toast(t("Offline", "অফলাইন"), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className={cn("p-4", pending && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <Badge tone={it.kind === "staff_note" ? "forest" : it.kind === "cover_removal" || it.kind === "user_report" || it.kind === "claim" || it.kind === "owner_edit" ? "gold" : "neutral"}>
          {kindLabel}
        </Badge>
        <span>{it.created_at.slice(0, 10)}</span>
        <span className="ml-auto font-mono">{it.ref}</span>
      </div>
      {it.rule && <p className="mt-2 text-sm text-ink-soft">{it.rule}</p>}

      {it.refs.map((g, i) => (
        <div key={i} className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{t(...g.k)}</p>
          <div className="-mx-2 mt-1 divide-y divide-line">
            {g.items.length ? g.items.map((r) => <RefRow key={r.type + r.id} r={r} />) : <p className="px-2 py-1.5 text-sm text-ink-soft">—</p>}
          </div>
        </div>
      ))}

      {it.warn && !decided && (
        <p role="note" className="mt-3 flex items-center gap-2 rounded-xl border border-danger/40 px-3 py-2 text-sm font-medium text-danger">
          <TriangleAlert size={16} className="shrink-0" aria-hidden /> {t(...it.warn)}
        </p>
      )}

      {it.image && (
        <a href={it.image} target="_blank" rel="noopener noreferrer" className="mt-3 block w-24">
          {/* eslint-disable-next-line @next/next/no-img-element -- staff only, a picture sent with a request */}
          <img src={it.image} alt={t("Cover sent", "পাঠানো প্রচ্ছদ")} className="w-full rounded-lg border border-line" />
        </a>
      )}
      {it.facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {it.facts.map((f, i) => (
            <div key={i} className="contents">
              <dt className="text-ink-soft">{t(...f.k)}</dt>
              <dd className="min-w-0 whitespace-pre-line break-words">
                {/^https?:\/\//.test(f.v) ? (
                  <a href={f.v} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all text-forest hover:underline">
                    {f.v} <ExternalLink size={12} aria-hidden />
                  </a>
                ) : (
                  f.v
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {decided ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
          <Badge tone={it.status === "rejected" ? "danger" : "forest"}>
            {/* The verdict in the item's own words (Needs split, Same book …) where it has them. */}
            {it.status === "rejected" && it.reject[0] !== "Reject"
              ? t(...it.reject)
              : (it.status === "accepted" || it.status === "approved") && it.approve[0] !== "Approve"
                ? t(...it.approve)
                : it.status}
          </Badge>
          <span className="text-ink-soft">
            {it.decided_by?.slice(0, 8)} · {it.decided_at?.slice(0, 10)}
          </span>
          {it.note && <span className="min-w-0 break-words">{it.note}</span>}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => act("undo")} loading={busy === "undo"}>
            <Undo2 size={16} aria-hidden /> {t("Undo", "ফিরিয়ে নিন")}
          </Button>
        </div>
      ) : (
        <div className="mt-4 border-t border-line pt-3">
          {!!it.choices?.length && (
            <fieldset className="mb-3">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("Pick", "বাছুন")}</legend>
              <div className="grid gap-1">
                {it.choices.map((c) => (
                  <label key={c.id} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2", choice === c.id && !picked && "bg-forest-soft")}>
                    <input
                      type="radio"
                      name={`c-${it.ref}`}
                      className="mt-1 accent-forest"
                      checked={choice === c.id && !picked}
                      onChange={() => {
                        setChoice(c.id);
                        setPicked(null);
                      }}
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium">{c.label}</span>
                      {c.sub && <span className="block text-xs text-ink-soft">{c.sub}</span>}
                    </span>
                    {c.href && (
                      <a href={c.href} target="_blank" rel="noopener noreferrer" className="ml-auto shrink-0 p-1 text-ink-soft hover:text-forest" aria-label={t("Open", "খুলুন")}>
                        <ExternalLink size={14} aria-hidden />
                      </a>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {!!it.people?.length && (
            <fieldset className="mb-3">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("Translator", "অনুবাদক")}</legend>
              <div className="grid gap-1">
                {it.people.map((c) => {
                  const on = people.includes(c.id);
                  return (
                    <label key={c.id} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2", on && "bg-forest-soft")}>
                      <input
                        type="checkbox"
                        className="mt-1 accent-forest"
                        checked={on}
                        onChange={() => setPeople(on ? people.filter((x) => x !== c.id) : [...people, c.id])}
                      />
                      <span className="min-w-0 text-sm">
                        <span className="block font-medium">{c.label}</span>
                        {c.sub && <span className="block text-xs text-ink-soft">{c.sub}</span>}
                      </span>
                      {c.href && (
                        <a href={c.href} target="_blank" rel="noopener noreferrer" className="ml-auto shrink-0 p-1 text-ink-soft hover:text-forest" aria-label={t("Open", "খুলুন")}>
                          <ExternalLink size={14} aria-hidden />
                        </a>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          {(it.pick || it.fix) && (
            <div className="mb-3 rounded-xl border border-line px-3">
              {it.pick && (
                <Accordion title={t("Search another", "অন্যটি খুঁজুন")}>
                  <EntityPicker type={it.pick} value={picked} onChange={setPicked} label={t("Search", "খুঁজুন")} />
                </Accordion>
              )}
              {it.fix && (
                <Accordion title={t("Fix a field", "একটি ঘর ঠিক করুন")}>
                  <div className="grid grid-cols-[auto_1fr] gap-2">
                    <select aria-label={t("Field", "ঘর")} value={fixField} onChange={(e) => setFixField(e.target.value)} className={cn(field, "w-auto pr-8")}>
                      <option value="">—</option>
                      {it.fix.fields.map((f) => (
                        <option key={f} value={f}>
                          {FIELD_LABEL[f] ? t(...FIELD_LABEL[f]) : f}
                        </option>
                      ))}
                    </select>
                    {fixField === "visibility" ? (
                      <select aria-label={t("Value", "মান")} value={fixValue} onChange={(e) => setFixValue(e.target.value)} className={field}>
                        <option value="">—</option>
                        <option value="listed">listed</option>
                        <option value="unlisted">unlisted</option>
                        <option value="hidden">hidden</option>
                      </select>
                    ) : (
                      <input aria-label={t("Value", "মান")} value={fixValue} onChange={(e) => setFixValue(e.target.value)} disabled={!fixField} className={field} />
                    )}
                  </div>
                </Accordion>
              )}
            </div>
          )}
          <input
            aria-label={t("Note", "নোট")}
            placeholder={t("Note (optional)", "নোট (ঐচ্ছিক)")}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            className={cn(field, "h-10 text-sm")}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => act("approve")} disabled={(it.needChoice && !chosen) || needPeople || !!busy} loading={busy === "approve"}>
              <Check size={16} aria-hidden /> {t(...it.approve)}
            </Button>
            <Button size="sm" variant="outline" onClick={() => act("reject")} disabled={!!busy} loading={busy === "reject"}>
              <X size={16} aria-hidden /> {t(...it.reject)}
            </Button>
            {it.status !== "skipped" && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => act("skip")} disabled={!!busy} loading={busy === "skip"}>
                <SkipForward size={16} aria-hidden /> {t("Skip", "পরে")}
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
