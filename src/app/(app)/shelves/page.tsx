"use client";

import { Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { LibraryNav } from "@/components/library/library-nav";
import { ShelfForm } from "@/components/library/shelf-form";
import { ShelfTile } from "@/components/library/shelf-tile";
import { useShelves } from "@/components/library/shelves-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Button, PageTitle } from "@/components/ui";

export default function Shelves() {
  const { shelves, create } = useShelves();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const num = useNum();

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

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {shelves.map((s) => (
          <li key={s.id}>
            <Link href={`/shelves/${s.id}`} className="group block rounded-2xl">
              <span className="card-hover block rounded-2xl shadow-xs">
                <ShelfTile shelf={s} />
              </span>
              <p className="mt-2 flex min-w-0 items-center gap-1.5 font-medium">
                <span className="truncate underline-offset-4 group-hover:underline">{s.name}</span>
                {!s.isPublic && (
                  <Lock size={13} className="shrink-0 text-ink-soft" role="img" aria-label={t("Private", "প্রাইভেট")} />
                )}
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
            className="grid aspect-[4/3] w-full place-items-center rounded-2xl border-2 border-dashed border-line-strong/50 text-ink-soft transition-colors hover:border-forest hover:bg-forest-soft hover:text-forest"
            aria-label={t("New shelf", "নতুন শেলফ")}
          >
            <Plus size={28} aria-hidden />
          </button>
        </li>
      </ul>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("New shelf", "নতুন শেলফ")}>
        <ShelfForm
          onSave={(d) => {
            const id = create(d);
            toast(t("Shelf created", "শেলফ তৈরি হয়েছে"), "success");
            setOpen(false);
            router.push(`/shelves/${id}`);
          }}
        />
      </Sheet>
    </>
  );
}
