"use client";

// Block a reader from their profile (docs/app/database.md): both of you disappear from each other, follows both
// ways end. Signed in only. Undo in Settings → Blocked.

import { Ban, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { meApi, reloadMyState } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { forgetLists } from "@/components/social/paged-store";
import { useToast } from "@/components/toast";
import { Button, IconButton } from "@/components/ui";

export function ProfileMenu({ handle, name }: { handle: string; name: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!me) return null;

  const block = async () => {
    setBusy(true);
    const r = await meApi("POST", "/api/me/follows", { action: "block", handle });
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? t("Not blocked.", "ব্লক হয়নি।"), "error");
      return;
    }
    setOpen(false);
    void reloadMyState();
    forgetLists();
    toast(`${name} ${t("blocked", "ব্লক করা হলো")}`, "success");
    router.replace("/");
  };

  return (
    <>
      <IconButton label={t("More", "আরও")} onClick={() => setOpen(true)} className="border border-line text-ink-soft hover:border-line-strong hover:text-ink">
        <MoreHorizontal size={18} aria-hidden />
      </IconButton>
      <Sheet open={open} onClose={() => setOpen(false)} title={`@${handle}`}>
        <p className="mb-4 text-sm text-ink-soft">
          {t("You won't see each other, and follows both ways end. Undo in Settings.", "আপনারা একে অপরকে দেখবেন না, দুই দিকের ফলো বন্ধ হবে। সেটিংসে ফেরানো যায়।")}
        </p>
        <Button variant="danger" className="w-full" disabled={busy} onClick={() => void block()}>
          <Ban size={16} aria-hidden /> {t("Block", "ব্লক")} {name}
        </Button>
      </Sheet>
    </>
  );
}
