"use client";

import { useState } from "react";
import { post } from "@/components/catalog/page-actions";
import { ExternalImg } from "@/components/external-media";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Button, Chip, Field, cn, field, textareaField } from "@/components/ui";
import { coverSrc } from "@/lib/cover-src";
import { isContact, type PageCover } from "@/lib/catalog-review";

/**
 * "Report the cover" on a book page: a wrong cover (a reader's report, needs an account like every suggestion,
 * D-066), or a rights holder asking for it to be removed (no account needed, D-078).
 */
export function CoverReportForm({ work, covers, onDone }: { work: string; covers: PageCover[]; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [kind, setKind] = useState<"wrong" | "rights" | null>(null);
  const [cover, setCover] = useState<string | null>(covers.length === 1 ? covers[0].url : null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const rights = kind === "rights";
  const contactBad = !!contact.trim() && !isContact(contact);
  const ok = cover && (kind === "wrong" || (rights && name.trim().length > 1 && isContact(contact)));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        const err = rights
          ? await post("/api/catalog/cover-removal", { work, cover, name, contact, note })
          : await post("/api/catalog/report", { type: "work", id: work, reason: "wrong_cover", cover, note });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(
          rights ? t("Sent · we'll contact you to confirm", "পাঠানো হয়েছে · নিশ্চিত করতে যোগাযোগ করব") : t("Thanks · a librarian will check it", "ধন্যবাদ · একজন লাইব্রেরিয়ান দেখবেন"),
          "success",
        );
        onDone();
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Chip active={kind === "wrong"} onClick={() => guestMay("social") && setKind("wrong")}>
          {t("Wrong cover", "ভুল প্রচ্ছদ")}
        </Chip>
        <Chip active={rights} onClick={() => setKind("rights")}>
          {t("I hold the rights: remove it", "স্বত্ব আমার: সরান")}
        </Chip>
      </div>
      {kind && covers.length > 1 && (
        <fieldset className="mt-4 min-w-0">
          <legend className="mb-2 text-sm font-medium">{t("Which cover?", "কোন প্রচ্ছদ?")}</legend>
          <div className="grid max-h-72 grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2 overflow-y-auto overscroll-contain p-0.5">
            {covers.map((c) => (
              <label key={c.url} className={cn("relative min-w-0 cursor-pointer rounded-lg border-2 p-1 text-center text-xs text-ink-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-forest", cover === c.url ? "border-forest" : "border-transparent")}>
                <input type="radio" name="cover" className="sr-only" checked={cover === c.url} onChange={() => setCover(c.url)} />
                <ExternalImg
                  src={coverSrc(c.url, 128)}
                  kind="cover"
                  entity={{ type: "work", id: work }}
                  fallback={<span className="block aspect-[2/3] w-full rounded bg-surface-2" />}
                  alt=""
                  loading="lazy"
                  className="aspect-[2/3] w-full rounded object-cover"
                />
                <span className="mt-1 line-clamp-2">{c.label || t("Cover", "প্রচ্ছদ")}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {rights && (
        <>
          <Field className="mt-4" label={t("Name and organisation", "নাম ও প্রতিষ্ঠান")}>
            {(a) => <input {...a} value={name} maxLength={200} autoComplete="name" onChange={(e) => setName(e.target.value)} className={field} />}
          </Field>
          <Field
            className="mt-4"
            label={t("Official email or phone", "অফিসিয়াল ইমেইল বা ফোন")}
            hint={t("Only to confirm it's you", "শুধু আপনাকে নিশ্চিত করতে")}
            error={contactBad ? t("Email or phone number", "ইমেইল বা ফোন নম্বর দিন") : undefined}
          >
            {(a) => <input {...a} value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} className={field} />}
          </Field>
        </>
      )}
      {kind && (
        <Field className="mt-4" label={t("Note", "নোট")} hint={t("Optional", "ঐচ্ছিক")}>
          {(a) => <textarea {...a} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={3} className={textareaField} />}
        </Field>
      )}
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={!ok} loading={busy}>
        {t("Send", "পাঠান")}
      </Button>
    </form>
  );
}
