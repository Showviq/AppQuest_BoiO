"use client";

// The card an invited person answers on the publisher's page (D-087).

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import type { PublisherRole } from "@/lib/reader-data";

export const roleName: Record<PublisherRole, [string, string]> = { admin: ["Admin", "অ্যাডমিন"], editor: ["Editor", "সম্পাদক"] };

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
