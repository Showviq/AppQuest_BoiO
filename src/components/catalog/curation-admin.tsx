"use client";

// /staff: the catalog staff area. Dashboard, staff notes and the curation log
// (catalog/sql/006_curation.sql); the review queue is review-queue.tsx. Staff only.

import { Bot, ChartColumn, ChevronLeft, ChevronRight, ClipboardList, History, Inbox, LayoutDashboard, MessageSquare, NotebookPen, ShieldCheck, Undo2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Accordion, Badge, Button, Card, EmptyState, PageTitle, Progress, buttonClass, cn, field } from "@/components/ui";
import { ACTION_LABEL, type CurationAction, type CurationRun, KIND_LABEL, type Ref, type StaffNote } from "@/lib/catalog-review";
import type { Dashboard, LinkIssue, LogFilter, NoteStatus } from "@/server/catalog/curation";
import { groupNum } from "@/lib/dates";

const NAV = [
  { href: "/staff", label: ["Dashboard", "ড্যাশবোর্ড"], icon: LayoutDashboard },
  { href: "/staff/review", label: ["Review queue", "রিভিউ সারি"], icon: ClipboardList },
  { href: "/staff/notes", label: ["Notes", "নোট"], icon: NotebookPen },
  { href: "/staff/log", label: ["Log", "লগ"], icon: History },
  { href: "/staff/polls", label: ["Polls", "পোল"], icon: ChartColumn },
] as const;

const OFFERS = { href: "/staff/offers", label: ["Offer SMS", "অফার SMS"], icon: MessageSquare } as const;

const chip = (on: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors",
    on ? "border-forest bg-forest font-medium text-on-forest shadow-sm" : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2",
  );

const day = (s: string | null) => (s ? s.slice(0, 16).replace("T", " ") : "—");
const fmt = (n: number) => groupNum(n);

/** Top of every staff page: where I am, who I am, the way back to the site. */
export function StaffBar({ name, role }: { name: string; role: "librarian" | "admin" }) {
  const t = useT();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
        <Link href="/staff" className="flex min-w-0 items-center gap-2 font-display text-lg font-bold">
          <ShieldCheck size={20} className="shrink-0 text-forest" aria-hidden /> {t("Boi-O Staff", "বই-ও স্টাফ")}
        </Link>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-ink-soft">
          {name} · {role === "admin" ? t("Admin", "অ্যাডমিন") : t("Librarian", "লাইব্রেরিয়ান")}
        </span>
        <Link href="/" className={buttonClass("outline", "sm", "shrink-0")}>
          {t("Site", "সাইট")}
        </Link>
      </div>
    </header>
  );
}

/** Dashboard / Review queue / Notes / Log, and Offers for admins. */
export function AdminNav({ admin = false }: { admin?: boolean }) {
  const t = useT();
  const path = usePathname();
  return (
    <nav aria-label={t("Catalog admin", "ক্যাটালগ অ্যাডমিন")} className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto border-b border-line px-4 pb-3">
      {[...NAV, ...(admin ? [OFFERS] : [])].map(({ href, label, icon: Icon }) => {
        const on = href === "/staff" ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} className={chip(on)} aria-current={on ? "page" : undefined}>
            <Icon size={15} aria-hidden /> {t(label[0], label[1])}
          </Link>
        );
      })}
    </nav>
  );
}

function RefLink({ r, raw }: { r: Ref | null; raw?: string | null }) {
  if (!r) return raw ? <span className="font-mono text-xs text-ink-soft">{raw}</span> : null;
  const body = (
    <>
      <span className="font-medium">{r.label}</span>
      {r.alt && <span className="text-ink-soft"> · {r.alt}</span>}
      {r.sub && <span className="block text-xs text-ink-soft">{r.sub}</span>}
    </>
  );
  return r.href ? (
    <Link href={r.href} target="_blank" className="block min-w-0 rounded-lg px-2 py-1 hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <span className="block px-2 py-1">{body}</span>
  );
}

// ───────────────────────── actions ─────────────────────────

export function ActionList({ items }: { items: CurationAction[] }) {
  const t = useT();
  if (!items.length) return <EmptyState compact icon={Bot} title={t("No curation actions yet", "এখনো কোনো কিউরেশন নেই")} />;
  return (
    <ul className="grid gap-3">
      {items.map((a) => (
        <li key={a.id}>
          <ActionCard a={a} />
        </li>
      ))}
    </ul>
  );
}

function ActionCard({ a }: { a: CurationAction }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();

  async function revoke() {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/catalog/revoke", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: a.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return toast(j.error ?? `Error ${r.status}`, "error");
      toast(t("Revoked", "প্রত্যাহার হয়েছে"), "success");
      start(() => router.refresh());
    } catch {
      toast(t("Offline", "অফলাইন"), "error");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <Card className={cn("p-4", (pending || a.revoked_at) && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <Badge tone={a.revoked_at ? "danger" : "forest"}>{ACTION_LABEL[a.action] ? t(...ACTION_LABEL[a.action]) : a.action}</Badge>
        {a.confidence && <Badge tone={a.confidence === "high" ? "neutral" : "gold"}>{a.confidence}</Badge>}
        <span>{day(a.at)}</span>
        {a.run_id && (
          <Link href={`/staff/log?run=${a.run_id}`} className="hover:text-forest hover:underline">
            {t("run", "রান")} #{a.run_id}
          </Link>
        )}
        <span className="ml-auto font-mono">#{a.id}</span>
      </div>
      <div className="-mx-2 mt-2 grid gap-1 text-sm">
        <RefLink r={a.entity} raw={a.entity_raw} />
        {a.object && (
          <div className="flex items-start gap-1">
            <span className="px-2 py-1 text-ink-soft">→</span>
            <RefLink r={a.object} />
          </div>
        )}
      </div>
      <p className="mt-2 text-sm">{a.reason}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        {a.pattern && (
          <Link href={`/staff/log?pattern=${encodeURIComponent(a.pattern)}`} className="rounded-full bg-surface-2 px-2 py-0.5 font-mono hover:text-forest">
            {a.pattern}
          </Link>
        )}
        {a.decision && (
          <span>
            {t("decision", "সিদ্ধান্ত")} {a.decision.kind} #{a.decision.id}
            {a.decision.revoked_at ? ` · ${t("revoked", "প্রত্যাহৃত")}` : ` · ${t("live", "চালু")}`}
          </span>
        )}
        {a.override && (
          <span className="break-all">
            {a.override.field} = {a.override.value}
          </span>
        )}
        {a.queue_ref && (
          <Link href={queueHref(a.queue_ref)} className="font-mono hover:text-forest hover:underline">
            {a.queue_ref}
          </Link>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
        {a.revoked_at ? (
          <span className="text-ink-soft">
            {t("Revoked", "প্রত্যাহৃত")} · {a.revoked_by} · {day(a.revoked_at)}
          </span>
        ) : confirm ? (
          <>
            <span className="text-ink-soft">{t("Undo this change?", "এই বদল ফিরিয়ে নেবেন?")}</span>
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setConfirm(false)} disabled={busy}>
              {t("Keep", "থাকুক")}
            </Button>
            <Button size="sm" onClick={revoke} loading={busy}>
              <Undo2 size={16} aria-hidden /> {t("Revoke", "প্রত্যাহার")}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setConfirm(true)}>
            <Undo2 size={16} aria-hidden /> {t("Revoke", "প্রত্যাহার")}
          </Button>
        )}
      </div>
    </Card>
  );
}

/** A queue item → the review queue's decided list (where its Undo lives). */
const queueHref = (ref: string) => (ref.startsWith("review:") ? "/staff/review?status=decided" : "/staff/notes?status=all");

// ───────────────────────── runs ─────────────────────────

function RunList({ runs }: { runs: CurationRun[] }) {
  const t = useT();
  const n = useNum();
  if (!runs.length) return <EmptyState compact icon={Bot} title={t("No runs yet", "এখনো কোনো রান নেই")} />;
  return (
    <Card className="px-4">
      {runs.map((r) => (
        <Accordion
          key={r.id}
          title={`#${r.id} · ${r.mode} · ${r.actor}`}
          meta={
            <>
              <span className="tabular-nums">
                {n(r.actions)} {t("actions", "কাজ")}
              </span>
              {r.revoked > 0 && <Badge tone="danger">{n(r.revoked)}</Badge>}
              {!r.finished_at && <Badge tone="gold">{t("running", "চলছে")}</Badge>}
            </>
          }
        >
          <p className="text-sm">
            {day(r.started_at)} → {r.finished_at ? day(r.finished_at) : "…"}
          </p>
          {Object.keys(r.summary).length > 0 && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {Object.entries(r.summary).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-mono text-xs leading-5">{k}</dt>
                  <dd className="min-w-0 break-words text-ink">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
          <Link href={`/staff/log?run=${r.id}`} className="mt-2 inline-flex items-center gap-0.5 text-sm font-medium text-forest hover:underline">
            {t("Its actions", "এর কাজগুলো")} <ChevronRight size={16} aria-hidden />
          </Link>
        </Accordion>
      ))}
    </Card>
  );
}

// ───────────────────────── notes ─────────────────────────

const noteTone = (s: string) => (s === "accepted" ? "forest" : s === "rejected" ? "danger" : s === "skipped" ? "neutral" : "gold");
const noteStatus: Record<string, [string, string]> = {
  open: ["Open", "খোলা"],
  skipped: ["Skipped", "পরে দেখা"],
  accepted: ["Resolved", "মীমাংসিত"],
  rejected: ["Won't fix", "বদল হবে না"],
};

function NoteCard({ note }: { note: StaffNote }) {
  const t = useT();
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <Badge tone={noteTone(note.status)}>{noteStatus[note.status] ? t(...noteStatus[note.status]) : note.status}</Badge>
        <span>
          {note.by} · {day(note.created_at)}
        </span>
        <Link href={`/staff/review?kind=staff_note${note.status === "open" ? "" : `&status=${note.status === "skipped" ? "skipped" : "decided"}`}`} className="ml-auto font-mono hover:text-forest hover:underline">
          {note.ref}
        </Link>
      </div>
      <div className="-mx-2 mt-2 text-sm">
        <RefLink r={note.entity} />
        {note.target && (
          <div className="flex items-start gap-1">
            <span className="px-2 py-1 text-ink-soft">→</span>
            <RefLink r={note.target} />
          </div>
        )}
      </div>
      {note.note && <p className="mt-2 whitespace-pre-line break-words text-sm">{note.note}</p>}
      {(note.resolution || note.pattern || note.decided_at) && (
        <div className="mt-3 border-t border-line pt-3 text-sm">
          {note.resolution && <p className="whitespace-pre-line break-words">{note.resolution}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            {note.pattern && (
              <Link href={`/staff/log?pattern=${encodeURIComponent(note.pattern)}`} className="rounded-full bg-surface-2 px-2 py-0.5 font-mono hover:text-forest">
                {note.pattern}
              </Link>
            )}
            {note.decided_by && (
              <span>
                {note.decided_by} · {day(note.decided_at)}
              </span>
            )}
          </p>
        </div>
      )}
    </Card>
  );
}

function NoteList({ notes }: { notes: StaffNote[] }) {
  const t = useT();
  if (!notes.length)
    return (
      <EmptyState
        compact
        icon={NotebookPen}
        title={t("No staff notes", "কোনো স্টাফ নোট নেই")}
        body={t("Leave one from “Suggest an edit” on any page.", "যেকোনো পাতার “সংশোধনের প্রস্তাব” থেকে রাখুন।")}
      />
    );
  return (
    <ul className="grid gap-3">
      {notes.map((x) => (
        <li key={x.id}>
          <NoteCard note={x} />
        </li>
      ))}
    </ul>
  );
}

export function NotesView({ status, notes }: { status: NoteStatus; notes: StaffNote[] }) {
  const t = useT();
  const tabs: { id: NoteStatus; label: [string, string] }[] = [
    { id: "open", label: ["Open", "খোলা"] },
    { id: "resolved", label: ["Resolved", "মীমাংসিত"] },
    { id: "all", label: ["All", "সব"] },
  ];
  return (
    <>
      <PageTitle>{t("Staff notes", "স্টাফ নোট")}</PageTitle>
      <nav aria-label={t("Status", "অবস্থা")} className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map((x) => (
          <Link key={x.id} href={x.id === "open" ? "/staff/notes" : `/staff/notes?status=${x.id}`} className={chip(status === x.id)} aria-current={status === x.id ? "page" : undefined}>
            {t(...x.label)}
          </Link>
        ))}
      </nav>
      <NoteList notes={notes} />
    </>
  );
}

// ───────────────────────── dashboard ─────────────────────────

function Tile({ href, value, label, tone }: { href: string; value: number; label: string; tone?: boolean }) {
  const n = useNum();
  return (
    <Link href={href} className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2">
      <span className={cn("block text-2xl font-semibold tabular-nums", tone && value > 0 && "text-gold")}>{n(fmt(value))}</span>
      <span className="block text-xs text-ink-soft">{label}</span>
    </Link>
  );
}

function Section({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-display text-lg font-bold tracking-tight">{title}</h2>
        {href && (
          <Link href={href} className="inline-flex items-center gap-0.5 text-sm font-medium text-forest underline-offset-4 hover:underline">
            {t("All", "সব")} <ChevronRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function DashboardView({ d, role }: { d: Dashboard; role: string }) {
  const t = useT();
  const n = useNum();
  const count = (k: string) => d.queue.find((x) => x.kind === k)?.n ?? 0;
  const total = d.queue.reduce((s, x) => s + x.n, 0);
  const pipeline = d.queue.filter((x) => !["staff_note", "cover_removal", "user_report", "claim", "owner_edit"].includes(x.kind));
  const works = d.works.reduce((s, x) => s + x.n, 0);
  const by = (key: "visibility" | "kind") =>
    Object.entries(d.works.reduce<Record<string, number>>((m, x) => ({ ...m, [x[key]]: (m[x[key]] ?? 0) + x.n }), {})).sort((a, b) => b[1] - a[1]);
  const kl = (k: string) => (KIND_LABEL[k] ? t(...KIND_LABEL[k]) : k);

  return (
    <>
      <PageTitle action={<Badge tone="gold">{role}</Badge>} subtitle={t(`${fmt(total)} open items`, `${n(fmt(total))}টি খোলা কাজ`)}>
        {t("Catalog", "ক্যাটালগ")}
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Tile href="/staff/links" value={d.links.confirmed + d.links.reported} label={t("Broken links", "ভাঙা লিংক")} tone />
        <Tile href="/staff/notes" value={count("staff_note")} label={t("Staff notes", "স্টাফ নোট")} tone />
        <Tile href="/staff/review?kind=user_report" value={count("user_report")} label={t("Reader reports", "পাঠকের রিপোর্ট")} tone />
        <Tile href="/staff/review?kind=claim" value={count("claim")} label={t("Claims", "দাবি")} tone />
        <Tile href="/staff/review?kind=owner_edit" value={count("owner_edit")} label={t("Owner edits to check", "মালিকের সম্পাদনা")} tone />
      </div>

      <Section title={t("Review queue", "রিভিউ সারি")} href="/staff/review">
        {pipeline.length ? (
          <div className="flex flex-wrap gap-2">
            {pipeline.map((x) => (
              <Link key={x.kind} href={`/staff/review?kind=${x.kind}`} className={chip(false)}>
                {kl(x.kind)} <span className="tabular-nums opacity-70">{n(fmt(x.n))}</span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState compact icon={Inbox} title={t("Queue is empty", "সারি খালি")} />
        )}
      </Section>

      <Section title={t("Open staff notes", "খোলা স্টাফ নোট")} href="/staff/notes">
        <NoteList notes={d.notes} />
      </Section>

      <Section title={t("Curation runs", "কিউরেশন রান")}>
        <RunList runs={d.runs} />
      </Section>

      <Section title={t("Recent actions", "সাম্প্রতিক কাজ")} href="/staff/log">
        <ActionList items={d.actions} />
      </Section>

      <Section title={t("Catalog", "ক্যাটালগ")}>
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-3">
            <div>
              <p className="text-2xl font-semibold tabular-nums">{n(fmt(works))}</p>
              <p className="text-xs text-ink-soft">{t("Works", "বই")}</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{n(fmt(d.series))}</p>
              <p className="text-xs text-ink-soft">{t("Series", "সিরিজ")}</p>
            </div>
            {d.coverage && (
              <div className="col-span-2 sm:col-span-1">
                <p className="text-2xl font-semibold tabular-nums">
                  {n(fmt(d.coverage.audited))}
                  <span className="text-base font-normal text-ink-soft"> / {n(fmt(d.coverage.of))}</span>
                </p>
                <p className="text-xs text-ink-soft">{t("Top books audited", "জনপ্রিয় বই যাচাই")}</p>
                <Progress value={d.coverage.of ? (100 * d.coverage.audited) / d.coverage.of : 0} className="mx-auto mt-2 max-w-40" />
              </div>
            )}
          </div>
          <div className="mt-4 rounded-xl border border-line px-3">
            <Accordion title={t("By visibility and kind", "দৃশ্যমানতা ও ধরন অনুযায়ী")}>
              <div className="grid gap-4 sm:grid-cols-2">
                {(["visibility", "kind"] as const).map((key) => (
                  <dl key={key} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                    {by(key).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="font-mono text-xs leading-5">{k}</dt>
                        <dd className="text-right tabular-nums text-ink">{n(fmt(v))}</dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </div>
            </Accordion>
          </div>
        </Card>
      </Section>
    </>
  );
}

// ───────────────────────── log ─────────────────────────

export function LogView({
  filter,
  facets,
  items,
  page,
  hasMore,
}: {
  filter: LogFilter;
  facets: { actions: string[]; patterns: string[]; types: string[]; runs: string[] };
  items: CurationAction[];
  page: number;
  hasMore: boolean;
}) {
  const t = useT();
  const n = useNum();
  const router = useRouter();
  const [entity, setEntity] = useState(filter.entity ?? "");
  const url = (patch: Partial<Record<keyof LogFilter | "page", string | number | boolean | undefined>>) => {
    const all = { run: filter.run, action: filter.action, pattern: filter.pattern, type: filter.type, entity: filter.entity, revoked: filter.revoked, page: undefined, ...patch };
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(all)) if (v != null && v !== "" && !(k === "page" && v === 1)) s.set(k, String(v));
    return `/staff/log${s.size ? `?${s}` : ""}`;
  };
  const set = (k: keyof LogFilter) => (e: React.ChangeEvent<HTMLSelectElement>) => router.push(url({ [k]: e.target.value || undefined }));
  const any = Object.values(filter).some((v) => v != null && v !== "");
  const label = (a: string) => (ACTION_LABEL[a] ? t(...ACTION_LABEL[a]) : a);
  const sel = cn(field, "h-10 w-auto min-w-0 pr-8 text-sm");

  return (
    <>
      <PageTitle>{t("Curation log", "কিউরেশন লগ")}</PageTitle>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(url({ entity: entity.trim() || undefined }));
        }}
      >
        <select aria-label={t("Run", "রান")} value={filter.run ?? ""} onChange={set("run")} className={sel}>
          <option value="">{t("Any run", "সব রান")}</option>
          {facets.runs.map((r) => (
            <option key={r} value={r}>
              #{r}
            </option>
          ))}
        </select>
        <select aria-label={t("Action", "কাজ")} value={filter.action ?? ""} onChange={set("action")} className={sel}>
          <option value="">{t("Any action", "সব কাজ")}</option>
          {facets.actions.map((a) => (
            <option key={a} value={a}>
              {label(a)}
            </option>
          ))}
        </select>
        <select aria-label={t("Pattern", "প্যাটার্ন")} value={filter.pattern ?? ""} onChange={set("pattern")} className={sel}>
          <option value="">{t("Any pattern", "সব প্যাটার্ন")}</option>
          {facets.patterns.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select aria-label={t("Entity type", "ধরন")} value={filter.type ?? ""} onChange={set("type")} className={sel}>
          <option value="">{t("Any type", "সব ধরন")}</option>
          {facets.types.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          aria-label={t("State", "অবস্থা")}
          value={filter.revoked == null ? "" : filter.revoked ? "1" : "0"}
          onChange={(e) => router.push(url({ revoked: e.target.value === "" ? undefined : e.target.value === "1" }))}
          className={sel}
        >
          <option value="">{t("Live and revoked", "সব")}</option>
          <option value="0">{t("Live", "চালু")}</option>
          <option value="1">{t("Revoked", "প্রত্যাহৃত")}</option>
        </select>
        <input
          aria-label={t("Entity id", "আইডি")}
          placeholder={t("Entity id (UUID)", "আইডি (UUID)")}
          value={entity}
          onChange={(e) => setEntity(e.target.value)}
          className={cn(field, "h-10 w-72 max-w-full font-mono text-sm")}
        />
        {any && (
          <Link href="/staff/log" className={buttonClass("ghost", "sm")}>
            {t("Clear", "মুছুন")}
          </Link>
        )}
      </form>

      <div className="mt-4">
        <ActionList items={items} />
      </div>

      {(page > 1 || hasMore) && (
        <nav aria-label={t("Pages", "পাতা")} className="mt-6 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={url({ page: page - 1 })} className={buttonClass("outline", "sm")}>
              <ChevronLeft size={16} aria-hidden /> {t("Previous", "আগের")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-ink-soft">{n(page)}</span>
          {hasMore ? (
            <Link href={url({ page: page + 1 })} className={buttonClass("outline", "sm")}>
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

/** Outside links that failed for readers or the checker (catalog.link_issue, docs/catalog/pieces.md "External links"). */
export function LinksView({ items }: { items: LinkIssue[] }) {
  const t = useT();
  const n = useNum();
  const st = (s: string) =>
    ({ confirmed: t("Broken", "ভাঙা"), reported: t("Reported", "রিপোর্ট হয়েছে"), ok: t("Works again", "আবার চলছে"), fixed: t("Fixed", "ঠিক করা") })[s] ?? s;
  return (
    <>
      <PageTitle subtitle={t("Confirmed by the checker first. Fix in a curation session or by hand.", "চেকার নিশ্চিত করেছে এমনগুলো আগে। কিউরেশনে বা হাতে ঠিক করুন।")}>
        {t("Broken links", "ভাঙা লিংক")}
      </PageTitle>
      {items.length ? (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {items.map((x) => (
            <li key={x.url} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
              <Badge tone={x.status === "confirmed" ? "gold" : undefined}>{st(x.status)}</Badge>
              <span className="text-ink-soft">{x.kind}</span>
              <a href={x.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-forest underline-offset-4 hover:underline">
                {decodeURIComponent(x.url)}
              </a>
              <span className="tabular-nums text-ink-soft">
                {x.http_status ?? "—"} · ×{n(fmt(x.reports))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-soft">{t("No broken links.", "কোনো ভাঙা লিংক নেই।")}</p>
      )}
    </>
  );
}
