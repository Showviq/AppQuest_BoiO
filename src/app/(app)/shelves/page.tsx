"use client";

import { Bookmark, Compass, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ShelfTile } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { LibraryNav } from "@/components/library/library-nav";
import { ShelfForm } from "@/components/library/shelf-form";
import { useShelves } from "@/components/library/shelves-store";
import { useMe } from "@/components/me-store";
import { useSavedShelves } from "@/components/shelf/saved-shelves";
import { ShelfCover } from "@/components/shelf/shelf-cover";
import { Sheet } from "@/components/sheet";
import { shelvesOf, useItems } from "@/components/social/use-items";
import { useToast } from "@/components/toast";
import { BackButton, Button, Chip, EmptyState, PageTitle, buttonClass } from "@/components/ui";

export default function Shelves() {
  const { shelves, create } = useShelves();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"mine" | "saved">("mine");
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const num = useNum();
  const me = useMe();
  const savedIds = new Set(useSavedShelves().ids);
  const { items } = useItems(me ? "/api/me/shelf-saves" : null);
  const saved = shelvesOf(items).filter((s) => savedIds.has(s.id));

  return (
    <>
      <BackButton href="/library" />
      <PageTitle
        action={
          <Button size="sm" className="min-h-10" onClick={() => setOpen(true)}>
            <Plus size={16} aria-hidden /> {t("New", "নতুন")}
          </Button>
        }
      >
        {t("Shelves", "শেলফ")}
      </PageTitle>
      <LibraryNav />

      <div role="group" aria-label={t("Show", "দেখান")} className="mb-5 flex gap-2">
        <Chip active={tab === "mine"} onClick={() => setTab("mine")}>
          {t("Mine", "আমার")}
        </Chip>
        <Chip active={tab === "saved"} onClick={() => setTab("saved")}>
          {t("Saved", "সেভ করা")} {saved.length > 0 && <span className="tabular-nums">{num(saved.length)}</span>}
        </Chip>
        <Link href="/shelves/explore" className={buttonClass("ghost", "sm", "ml-auto text-forest")}>
          <Compass size={16} aria-hidden /> {t("Explore", "খুঁজুন")}
        </Link>
      </div>

      {tab === "saved" ? (
        saved.length === 0 ? (
          <EmptyState compact icon={Bookmark} title={t("No saved shelves", "সেভ করা শেলফ নেই")} />
        ) : (
          <ul className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
            {saved.map((s) => (
              <li key={s.id}>
                <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
          {shelves.map((s) => (
            <li key={s.id}>
              <Link href={`/shelves/${s.id}`} className="group block rounded-2xl">
                <ShelfCover shelf={s} className="shadow-xs transition-transform duration-200 group-hover:-translate-y-0.5" />
                <p className="mt-2 flex min-w-0 items-center gap-1.5 text-lg font-medium leading-snug">
                  <span className="truncate underline-offset-4 group-hover:underline">{s.name}</span>
                  {!s.isPublic && <Lock size={13} className="shrink-0 text-ink-soft" role="img" aria-label={t("Private", "প্রাইভেট")} />}
                </p>
                <p className="text-xs tabular-nums text-ink-soft">
                  {num(s.bookIds.length)} {t("books", "বই")}
                </p>
              </Link>
            </li>
          ))}
          <li>
            <button
              onClick={() => setOpen(true)}
              className="grid aspect-video w-full place-items-center rounded-2xl border-2 border-dashed border-line-strong/50 text-ink-soft transition-colors hover:border-forest hover:bg-forest-soft hover:text-forest"
              aria-label={t("New shelves", "নতুন শেলফ")}
            >
              <Plus size={28} aria-hidden />
            </button>
          </li>
        </ul>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={t("New shelves", "নতুন শেলফ")}>
        <ShelfForm
          onSave={(d) => {
            const id = create(d);
            toast(t("Shelves created", "শেলফ তৈরি হয়েছে"), "success");
            setOpen(false);
            router.push(`/shelves/${id}`);
          }}
        />
      </Sheet>
    </>
  );
}
