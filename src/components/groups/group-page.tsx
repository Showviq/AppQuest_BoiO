"use client";

// A group or channel (D-083): who it is, what it is reading together, then Talk · Books · Members · Manage.

import { Camera, Flag, ImagePlus, Lock, LogOut, MoreHorizontal, Share2, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useFmt, useNum, useT } from "@/components/i18n";
import { ImageCropper, pickImage } from "@/components/image-cropper";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { ReportSheet } from "@/components/shelf/shelf-talk";
import { useCount } from "@/components/social/community-format";
import { useToast } from "@/components/toast";
import { BackButton, Badge, EmptyState, IconButton, Skeleton, SkeletonList, Tabs, buttonClass } from "@/components/ui";
import { type GroupPage, isIn, runs } from "@/lib/groups";
import { ManageTab } from "./manage";
import { GroupIcon, GroupMarks, JoinButton, groupHref } from "./parts";
import { ReadingCard } from "./reading";
import { BooksTab, MembersTab, TalkTab } from "./tabs";

const TABS = ["talk", "books", "members", "manage"] as const;
type Tab = (typeof TABS)[number];

/** Share a link: the phone's share sheet, else copy it. */
export function useShareLink() {
  const t = useT();
  const toast = useToast();
  return async (path: string, title: string) => {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      toast(t("Link copied", "লিংক কপি হয়েছে"), "success");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(url);
    }
  };
}

export function GroupView({ id, startTab }: { id: string; startTab?: string }) {
  const t = useT();
  const num = useNum();
  const fmt = useFmt();
  const count = useCount();
  const me = useMe();
  const share = useShareLink();
  const toast = useToast();
  const [g, setG] = useState<GroupPage | "missing" | null>(null);
  const [tab, setTab] = useState<Tab>(TABS.includes(startTab as Tab) ? (startTab as Tab) : "talk");
  const [sheet, setSheet] = useState<"menu" | "report" | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/groups/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    setG(r?.ok ? ((await r.json()) as GroupPage) : "missing");
  }, [id]);
  useEffect(() => void load(), [load, me?.handle]);

  const pick = (x: Tab) => {
    setTab(x);
    history.replaceState(history.state, "", x === "talk" ? groupHref(id) : `${groupHref(id)}?tab=${x}`);
  };

  if (g === "missing")
    return (
      <>
        <BackButton href="/community?tab=groups" />
        <EmptyState
          icon={UsersRound}
          title={t("Group not found", "গ্রুপ পাওয়া যায়নি")}
          action={
            <Link href="/community?tab=groups" className={buttonClass("secondary", "sm")}>
              {t("All groups", "সব গ্রুপ")}
            </Link>
          }
        />
      </>
    );
  if (!g)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="pt-12">
        <Skeleton className="size-20 rounded-2xl" />
        <Skeleton className="mb-8 mt-3 h-8 w-1/2" />
        <SkeletonList rows={3} />
      </div>
    );

  const tabs: { id: Tab; label: React.ReactNode }[] = [
    { id: "talk", label: g.channel ? t("Posts", "পোস্ট") : t("Talk", "আলোচনা") },
    { id: "books", label: t("Books", "বই") },
    { id: "members", label: g.channel ? t("Followers", "ফলোয়ার") : t("Members", "সদস্য") },
    ...(runs(g.me) && !g.closed
      ? [
          {
            id: "manage" as const,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {t("Manage", "ব্যবস্থাপনা")}
                {g.waiting > 0 && <Badge tone="solid">{num(g.waiting)}</Badge>}
              </span>
            ),
          },
        ]
      : []),
  ];
  const at = tabs.some((x) => x.id === tab) ? tab : "talk";
  const leave = async () => {
    setSheet(null);
    const r = await meApi("POST", `/api/me/groups/${id}/membership`, { join: false });
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    toast(g.channel ? t("Unfollowed", "আনফলো করা হয়েছে") : t("Left the group", "গ্রুপ ছেড়েছেন"));
    void load();
  };
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  return (
    <>
      <BackButton href="/community?tab=groups" />
      <header className="flex items-start gap-4">
        <GroupPicture g={g} onChange={load} />
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-serif text-2xl leading-tight lg:text-3xl">{g.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm tabular-nums text-ink-soft">
            {g.channel ? t(`${count(g.members)} ${g.members === 1 ? "follower" : "followers"}`, `${count(g.members)} ফলোয়ার`) : t(`${count(g.members)} ${g.members === 1 ? "member" : "members"}`, `${count(g.members)} সদস্য`)}
            <GroupMarks g={g} />
          </p>
        </div>
        <IconButton label={t("More", "আরও")} onClick={() => setSheet("menu")} className="-mr-2 text-ink-soft">
          <MoreHorizontal size={20} aria-hidden />
        </IconButton>
      </header>
      {g.about && <p className="mt-4 break-words leading-relaxed">{g.about}</p>}
      {g.owner && (
        <p className="mt-2 text-sm text-ink-soft">
          {t("By", "পরিচালনায়")}{" "}
          <Link href={`/u/${g.owner.handle}`} className="font-medium text-ink hover:underline">
            {g.owner.name}
          </Link>
        </p>
      )}
      {!g.readOnly && !isIn(g.me) && g.me !== "banned" && (
        <div className="mt-4 [&>button]:w-full sm:[&>button]:w-auto">
          <JoinButton g={g} size="md" onDone={load} />
        </div>
      )}
      {g.readOnly && <Note>{t("Closed: you can read, not post", "বন্ধ: পড়া যাবে, পোস্ট করা যাবে না")}</Note>}
      {g.mutedUntil && <Note>{t(`Muted here until ${fmt.day(g.mutedUntil)}`, `${fmt.day(g.mutedUntil)} পর্যন্ত এখানে মিউট`)}</Note>}

      {g.open ? (
        <>
          <ReadingCard g={g} onChange={load} />
          <div className="mt-6">
            <Tabs label={g.name} value={at} onChange={pick} tabs={tabs} />
          </div>
          <div className="mt-5">
            {at === "talk" && <TalkTab g={g} />}
            {at === "books" && <BooksTab key={g.read?.id ?? ""} g={g} onChange={load} />}
            {at === "members" && <MembersTab g={g} />}
            {at === "manage" && <ManageTab g={g} onChange={load} />}
          </div>
        </>
      ) : (
        <div className="mt-8">
          <EmptyState icon={Lock} title={t("Only members can see inside", "শুধু সদস্যরা ভেতরে দেখতে পান")} />
        </div>
      )}

      <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title={g.name}>
        <button type="button" className={item} onClick={() => (setSheet(null), void share(groupHref(id), g.name))}>
          <Share2 size={18} aria-hidden /> {t("Share", "শেয়ার")}
        </button>
        {g.me !== "owner" && (
          <button type="button" className={item} onClick={() => guestMay("social") && setSheet("report")}>
            <Flag size={18} aria-hidden /> {t("Report", "রিপোর্ট")}
          </button>
        )}
        {isIn(g.me) && g.me !== "owner" && (
          <button type="button" className={`${item} text-danger`} onClick={leave}>
            <LogOut size={18} aria-hidden /> {g.channel ? t("Unfollow", "আনফলো") : t("Leave", "ছেড়ে যান")}
          </button>
        )}
      </Sheet>
      <ReportSheet type="group" id={id} open={sheet === "report"} onClose={() => setSheet(null)} />
    </>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-4 rounded-2xl bg-surface-2 px-4 py-3 text-center text-sm text-ink-soft">{children}</p>;

/** The picture; its owner can change it (cropped on the device, D-028). */
function GroupPicture({ g, onChange }: { g: GroupPage; onChange: () => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const icon = <GroupIcon g={g} size="size-20 text-3xl" />;
  if (g.me !== "owner" || g.closed) return icon;
  const choose = async () => {
    setMenu(false);
    setFile(await pickImage());
  };
  const label = g.picture ? t("Change picture", "ছবি বদলান") : t("Add picture", "ছবি দিন");
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  return (
    <div className="relative shrink-0">
      {icon}
      <button type="button" onClick={() => (g.picture ? setMenu(true) : void choose())} aria-label={label} title={label} className="absolute -bottom-2 -right-2 grid size-9 place-items-center rounded-full border-2 border-bg bg-forest text-on-forest shadow-sm hover:brightness-110">
        <Camera size={15} aria-hidden />
      </button>
      <Sheet open={menu} onClose={() => setMenu(false)} title={t("Group picture", "গ্রুপের ছবি")}>
        <button type="button" className={item} onClick={choose}>
          <ImagePlus size={18} aria-hidden /> {t("Choose a picture", "ছবি বেছে নিন")}
        </button>
        <button
          type="button"
          className={`${item} text-danger`}
          onClick={async () => {
            setMenu(false);
            const r = await meApi("DELETE", `/api/me/groups/${g.id}/picture`);
            if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
            void onChange();
          }}
        >
          <Trash2 size={18} aria-hidden /> {t("Remove picture", "ছবি সরান")}
        </button>
      </Sheet>
      <ImageCropper
        file={file}
        round={false}
        busy={busy}
        title={t("Group picture", "গ্রুপের ছবি")}
        onCancel={() => setFile(null)}
        onDone={async (r) => {
          setBusy(true);
          const res = await fetch(`/api/me/groups/${g.id}/picture`, { method: "POST", headers: { "Content-Type": r.type }, body: r.blob }).catch(() => null);
          setBusy(false);
          if (!res?.ok) return toast(t("Not saved", "সংরক্ষিত হয়নি"), "error");
          setFile(null);
          void onChange();
        }}
      />
    </div>
  );
}
