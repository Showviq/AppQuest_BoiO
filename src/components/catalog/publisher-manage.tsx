"use client";

// A publisher's own page, for its team (D-087): the update box, and Manage (books, team, events,
// promotions, insights). Readers see none of it. An invited person answers here too.

import { ChevronRight, LogOut, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { AuthorPostList } from "@/components/social/author-posts";
import { postsChanged } from "@/components/social/posts-store";
import { Analytics } from "@/components/studio/dashboard";
import { PublisherEvents, PublisherPromotions } from "@/components/studio/publisher-tabs";
import { Composer } from "@/components/studio/studio-posts";
import { StudioWorks } from "@/components/studio/studio-works";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, Chip, DemoBadge, Field, Rail, SkeletonList, field } from "@/components/ui";
import type { AuthorPost, PostList, PublisherRole, PublisherTeam } from "@/lib/reader-data";

const roleName: Record<PublisherRole, [string, string]> = { admin: ["Admin", "অ্যাডমিন"], editor: ["Editor", "সম্পাদক"] };
type Member = PublisherTeam["members"][number];

export function PublisherUpdates({ id, team, initial }: { id: string; team: boolean; initial?: PostList }) {
  const q = useQueryState();
  const edit = team ? q.get("edit") : null;
  const [editing, setEditing] = useState<AuthorPost | null>(null);
  useEffect(() => {
    if (!edit) return setEditing(null);
    let live = true;
    fetch(`/api/posts/${edit}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AuthorPost>) : null))
      .catch(() => null)
      .then((p) => live && setEditing(p?.mine && p.author.publisherId === id ? p : null));
    return () => {
      live = false;
    };
  }, [edit, id]);
  return (
    <div className="mt-4 flex flex-col gap-4">
      {team && (
        <Composer
          key={editing?.id ?? "new"}
          page={null}
          publisher={id}
          post={editing}
          onCancel={() => q.set({ edit: null })}
          onDone={() => {
            if (edit) q.set({ edit: null });
            postsChanged();
          }}
        />
      )}
      <AuthorPostList personId={id} initial={initial} />
    </div>
  );
}

type Tool = "books" | "team" | "events" | "promotions" | "insights";
const TOOLS: [Tool, string, string][] = [
  ["books", "Books", "বই"],
  ["team", "Team", "দল"],
  ["events", "Events & stall", "ইভেন্ট ও স্টল"],
  ["promotions", "Promotions", "প্রচার"],
  ["insights", "Insights", "বিশ্লেষণ"],
];

export function PublisherManage({ id }: { id: string }) {
  const t = useT();
  const [tool, setTool] = useState<Tool>("books");
  return (
    <div className="mt-4">
      <Rail as="div" className="mb-4 gap-2" role="group" label={t("Tools", "টুল")}>
        {TOOLS.map(([x, en, bn]) => (
          <Chip key={x} active={tool === x} onClick={() => setTool(x)}>
            {t(en, bn)}
          </Chip>
        ))}
      </Rail>
      {tool !== "books" && tool !== "team" && (
        <p className="mb-3">
          <DemoBadge />
        </p>
      )}
      {tool === "books" && <StudioWorks page={id} />}
      {tool === "team" && <Team id={id} />}
      {tool === "events" && <PublisherEvents />}
      {tool === "promotions" && <PublisherPromotions />}
      {tool === "insights" && <Analytics />}
    </div>
  );
}

function Team({ id }: { id: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [team, setTeam] = useState<PublisherTeam | null>(null);
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState<PublisherRole>("editor");
  const [open, setOpen] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/me/publishers/${id}/team`;
  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setTeam((await r.json()) as PublisherTeam);
  }, [url]);
  useEffect(() => void load(), [load]);
  if (!team) return <SkeletonList rows={2} />;

  const admin = team.role === "admin";
  const change = async (b: Record<string, unknown>) => {
    setBusy(true);
    const r = await meApi("POST", url, b);
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      return false;
    }
    setOpen(null);
    const next = r.data as unknown as Partial<PublisherTeam>;
    // Changing my own place changes what this page shows me.
    if (!next.members || next.role !== team.role) router.refresh();
    else setTeam(next as PublisherTeam);
    return true;
  };
  return (
    <>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 shadow-xs">
        {team.members.map((m) => {
          const row = (
            <>
              <Avatar name={m.name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{m.name}</span>
                <span className="block truncate text-xs text-ink-soft">
                  @{m.handle}
                  {m.invited && ` · ${t("invited", "আমন্ত্রিত")}`}
                </span>
              </span>
              <Badge tone={m.role === "admin" ? "forest" : "neutral"}>{t(...roleName[m.role])}</Badge>
            </>
          );
          const cls = "flex min-h-14 w-full items-center gap-3 py-2 text-left";
          return (
            <li key={m.id}>
              {admin || m.me ? (
                <button type="button" onClick={() => setOpen(m)} className={cls}>
                  {row}
                  <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-hidden />
                </button>
              ) : (
                <div className={cls}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {admin && (
        <form
          className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!handle.trim() || busy) return;
            if (await change({ action: "invite", handle, role })) {
              setHandle("");
              toast(t("Invitation sent", "আমন্ত্রণ পাঠানো হয়েছে"), "success");
            }
          }}
        >
          <Field label={t("Invite by handle", "হ্যান্ডেল দিয়ে আমন্ত্রণ")}>
            {(a) => <input {...a} value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={31} autoCapitalize="none" autoCorrect="off" placeholder="@handle" className={field} />}
          </Field>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("Role", "ভূমিকা")}>
            {(["editor", "admin"] as const).map((r) => (
              <Chip key={r} active={role === r} onClick={() => setRole(r)}>
                {t(...roleName[r])}
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            {role === "admin" ? t("Posts, books and the team", "পোস্ট, বই ও দল") : t("Posts and books", "পোস্ট ও বই")}
          </p>
          <Button type="submit" size="sm" className="mt-3" loading={busy} disabled={!handle.trim()}>
            <UserPlus size={16} aria-hidden /> {t("Invite", "আমন্ত্রণ")}
          </Button>
        </form>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ""}>
        {open && (
          <div className="flex flex-col gap-3">
            {open.invited ? (
              <Button variant="danger" loading={busy} onClick={() => void change({ action: "cancel", userId: open.id })}>
                {t("Cancel the invitation", "আমন্ত্রণ বাতিল")}
              </Button>
            ) : (
              <>
                {admin && (
                  <Button variant="outline" loading={busy} onClick={() => void change({ action: "role", userId: open.id, role: open.role === "admin" ? "editor" : "admin" })}>
                    {open.role === "admin" ? t("Make editor", "সম্পাদক করুন") : t("Make admin", "অ্যাডমিন করুন")}
                  </Button>
                )}
                <Button variant="danger" loading={busy} onClick={() => void change(open.me ? { action: "leave" } : { action: "remove", userId: open.id })}>
                  {open.me ? <LogOut size={16} aria-hidden /> : null} {open.me ? t("Leave the team", "দল ছাড়ুন") : t("Remove from the team", "দল থেকে সরান")}
                </Button>
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

export function TeamInvite({ id, role }: { id: string; role: PublisherRole }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const answer = async (action: "accept" | "decline") => {
    setBusy(true);
    const r = await meApi("POST", `/api/me/publishers/${id}/team`, { action });
    setBusy(false);
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    router.refresh();
  };
  return (
    <div className="mt-4 rounded-2xl border border-forest/40 bg-surface p-4 shadow-xs">
      <p className="font-medium">{t(`You're invited to the team as ${roleName[role][0].toLowerCase()}`, `আপনাকে ${roleName[role][1]} হিসেবে দলে আমন্ত্রণ জানানো হয়েছে`)}</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" loading={busy} onClick={() => void answer("accept")}>
          {t("Join", "যোগ দিন")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void answer("decline")}>
          {t("Decline", "না")}
        </Button>
      </div>
    </div>
  );
}
