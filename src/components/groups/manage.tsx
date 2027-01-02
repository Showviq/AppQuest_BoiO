"use client";

// For those who run a group (D-083): requests, reports, details, people, closing it.

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { useRead } from "@/components/social/use-read";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, Badge, Button, ErrorState, IconButton, SkeletonList } from "@/components/ui";
import type { GroupDesk, GroupMember, GroupPage } from "@/lib/groups";
import type { ReportReason } from "@/lib/reader-data";
import { EditGroup } from "./forms";
import { threadHref } from "./parts";
import { MembersTab } from "./tabs";

export function ManageTab({ g, onChange }: { g: GroupPage; onChange: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const router = useRouter();
  const { data, failed, retry } = useRead<GroupDesk>(`/api/me/groups/${g.id}`);
  const [seen, setSeen] = useState<GroupDesk | null>(null);
  if (data && data !== seen) setSeen(data);
  const desk = data ?? seen;
  const [who, setWho] = useState<GroupMember | null>(null);
  const [closing, setClosing] = useState(false);
  const reason: Record<ReportReason, string> = {
    spam: t("Spam", "স্প্যাম"),
    harassment: t("Abuse", "গালাগাল"),
    religion: t("Offends religion", "ধর্ম অবমাননা"),
    sexual: t("Sexual", "যৌন বিষয়"),
    piracy: t("Piracy", "পাইরেসি"),
    spoiler: t("Spoiler", "স্পয়লার"),
    other: t("Other", "অন্য"),
  };
  const send = async (part: string, body: object, done?: string) => {
    const r = await meApi("POST", `/api/me/groups/${g.id}/${part}`, body);
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    else if (done) toast(done, "success");
    retry();
    onChange();
  };
  const act = (handle: string, action: string, done?: string) => send("members", { handle, action }, done);
  if (!desk) return failed ? <ErrorState onRetry={retry} /> : <SkeletonList rows={3} />;
  const n = (x: number) => (x ? <Badge tone="solid">{num(x)}</Badge> : undefined);
  return (
    <>
      {(g.private || desk.requests.length > 0) && (
        <Accordion title={t("Requests", "অনুরোধ")} meta={n(desk.requests.length)} defaultOpen={desk.requests.length > 0}>
          {desk.requests.length === 0 && t("None waiting", "কোনো অনুরোধ নেই")}
          <ul className="divide-y divide-line text-ink">
            {desk.requests.map((r) => (
              <li key={r.handle} className="flex items-center gap-2 py-2">
                <Link href={`/u/${r.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={r.name} src={r.avatar} size="sm" />
                  <span className="truncate font-medium">{r.name}</span>
                </Link>
                <Button size="sm" onClick={() => void act(r.handle, "approve")}>
                  <Check size={15} aria-hidden /> {t("Accept", "গ্রহণ")}
                </Button>
                <IconButton label={`${t("Decline", "বাতিল")} ${r.name}`} onClick={() => void act(r.handle, "decline")} className="border border-line text-ink-soft">
                  <X size={18} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        </Accordion>
      )}

      <Accordion title={t("Reports", "রিপোর্ট")} meta={n(desk.reports.length)} defaultOpen={desk.reports.length > 0}>
        {desk.reports.length === 0 && t("None", "কিছু নেই")}
        <ul className="flex flex-col gap-3 text-ink">
          {desk.reports.map((r) => (
            <li key={r.id} className="rounded-2xl border border-line p-3">
              <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                <Badge tone="danger">{reason[r.reason as ReportReason]}</Badge>
                {r.count > 1 && <span className="tabular-nums">× {num(r.count)}</span>}
                <span>{r.by}</span>
                {r.hidden && <span className="text-danger">{t("Hidden for now", "আপাতত লুকানো")}</span>}
              </p>
              <Link href={threadHref(r.threadId)} className="mt-2 line-clamp-4 whitespace-pre-line break-words hover:underline">
                {r.text}
              </Link>
              {r.notes.map((x, i) => (
                <p key={i} className="mt-1 break-words text-sm text-ink-soft">
                  “{x}”
                </p>
              ))}
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => void send("reports", { targetId: r.targetId, keep: true })}>
                  {t("Keep", "রাখুন")}
                </Button>
                <Button size="sm" variant="danger" onClick={() => void send("reports", { targetId: r.targetId, keep: false }, t("Removed", "সরানো হয়েছে"))}>
                  {t("Remove", "সরান")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Accordion>

      <Accordion title={t("People", "সদস্য")}>
        <div className="text-ink">
          <MembersTab g={g} onAct={setWho} />
          {desk.banned.length > 0 && (
            <>
              <h3 className="mb-1 mt-4 text-sm font-medium">{t("Banned", "নিষিদ্ধ")}</h3>
              <ul>
                {desk.banned.map((b) => (
                  <li key={b.handle} className="flex min-h-11 items-center justify-between gap-2">
                    <span className="truncate">{b.name}</span>
                    <Button size="sm" variant="outline" onClick={() => void act(b.handle, "unban")}>
                      {t("Allow back", "ফিরতে দিন")}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Accordion>

      {g.me === "owner" && (
        <>
          <Accordion title={t("Details", "বিবরণ")}>
            <div className="text-ink">
              <EditGroup g={g} onDone={onChange} />
            </div>
          </Accordion>
          <Accordion title={t("Close", "বন্ধ করুন")}>
            <p>{t("Nobody can post any more. This can't be undone. To leave instead, make someone else the owner.", "আর কেউ পোস্ট করতে পারবে না। এটি ফেরানো যায় না। ছেড়ে যেতে চাইলে অন্য কাউকে মালিক করুন।")}</p>
            <Button
              variant="danger"
              className="mt-3"
              onClick={async () => {
                if (!closing) return setClosing(true);
                const r = await meApi("DELETE", `/api/me/groups/${g.id}`);
                if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
                toast(t("Closed", "বন্ধ হয়েছে"));
                router.replace("/community?tab=groups");
              }}
            >
              {closing ? t("Tap again to close it for good", "চিরতরে বন্ধ করতে আবার চাপুন") : g.channel ? t("Close the channel", "চ্যানেল বন্ধ করুন") : t("Close the group", "গ্রুপ বন্ধ করুন")}
            </Button>
          </Accordion>
        </>
      )}

      <Sheet open={Boolean(who)} onClose={() => setWho(null)} title={who?.name ?? ""}>
        {who && (
          <PersonActions
            owner={g.me === "owner"}
            m={who}
            onPick={(action) => {
              setWho(null);
              void act(who.handle, action, t("Done", "হয়েছে"));
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function PersonActions({ owner, m, onPick }: { owner: boolean; m: GroupMember; onPick: (action: string) => void }) {
  const t = useT();
  const [sure, setSure] = useState<string | null>(null);
  const items: { id: string; name: string; ask?: boolean }[] = [
    ...(owner ? [m.role === "mod" ? { id: "unmod", name: t("Remove as moderator", "মডারেটর থেকে সরান") } : { id: "mod", name: t("Make moderator", "মডারেটর করুন") }, { id: "transfer", name: t("Make owner", "মালিক করুন"), ask: true }] : []),
    m.muted ? { id: "unmute", name: t("Unmute", "মিউট তুলে নিন") } : { id: "mute", name: t("Mute for 7 days", "৭ দিনের জন্য মিউট") },
    { id: "remove", name: t("Remove from the group", "গ্রুপ থেকে সরান"), ask: true },
    { id: "ban", name: t("Ban", "নিষিদ্ধ করুন"), ask: true },
  ];
  return (
    <div className="flex flex-col">
      {items.map((x) => (
        <button
          key={x.id}
          type="button"
          onClick={() => (x.ask && sure !== x.id ? setSure(x.id) : onPick(x.id))}
          className={`min-h-12 rounded-xl px-3 text-left hover:bg-surface-2 ${x.ask ? "text-danger" : ""}`}
        >
          {sure === x.id ? `${x.name}: ${t("tap again", "আবার চাপুন")}` : x.name}
        </button>
      ))}
    </div>
  );
}
