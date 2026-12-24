"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { post } from "@/components/catalog/page-actions";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Button, Chip, Field, SkeletonList, textareaField } from "@/components/ui";
import type { PageOwner } from "@/server/catalog/review";

/** Staff: take the page from an owner. The reason goes to the staff log; the owner is told. */
export function RemoveOwner({ type, id, onDone }: { type: "person" | "publisher"; id: string; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [owners, setOwners] = useState<PageOwner[] | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/admin/catalog/owners?type=${type}&id=${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ owners: PageOwner[] }>) : { owners: [] }))
      .catch(() => ({ owners: [] as PageOwner[] }))
      .then((r) => {
        setOwners(r.owners);
        if (r.owners.length === 1) setWho(r.owners[0].id);
      });
  }, [type, id]);
  if (!owners) return <SkeletonList rows={1} />;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!who || busy) return;
        setBusy(true);
        const err = await post("/api/admin/catalog/owners", { type, id, userId: who, reason });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(t("Owner removed", "মালিক সরানো হয়েছে"), "success");
        onDone();
        router.refresh();
      }}
    >
      <div className="flex flex-wrap gap-2">
        {owners.map((o) => (
          <Chip key={o.id} active={who === o.id} onClick={() => setWho(o.id)}>
            {o.name}
          </Chip>
        ))}
      </div>
      {type === "person" && <p className="mt-3 text-sm text-ink-soft">{t("Their pieces return to their profile. Other posts here are hidden.", "তাঁর রচনাগুলো প্রোফাইলে ফিরে যাবে। এখানকার অন্য পোস্ট লুকানো হবে।")}</p>}
      <Field className="mt-4" label={t("Reason", "কারণ")}>
        {(a) => <textarea {...a} value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} className={textareaField} />}
      </Field>
      <Button type="submit" variant="danger" size="lg" className="mt-4 w-full" loading={busy} disabled={!who || reason.trim().length < 4}>
        {t("Remove owner", "মালিক সরান")}
      </Button>
    </form>
  );
}
