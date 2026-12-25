"use client";

import { BadgeCheck, Flag, Hourglass, ImageOff, PenLine, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RemoveOwner } from "@/components/catalog/remove-owner";
import { CoverReportForm } from "@/components/catalog/cover-report";
import { EntityPicker } from "@/components/catalog/entity-picker";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Badge, Button, Chip, Field, buttonClass, field, textareaField } from "@/components/ui";
import { CLAIM_RELATIONS, type Choice, type EntityKind, type PageClaim, type PageCover, REPORT_REASONS, STAFF_NOTE, type WorkEditable } from "@/lib/catalog-review";

export async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return null;
    return (await r.json().catch(() => ({}))).error ?? `Error ${r.status}`;
  } catch {
    return "Offline";
  }
}

/** The button's id: "Know one?" in the book page's header opens the same sheet (work-view.tsx). */
export const SUGGEST_EDIT_ID = "suggest-edit";

/**
 * Footer of a book / author / publisher page: "Suggest an edit", "Claim this page" (authors,
 * publishers), "Report the cover" (books with one, D-078) and, for a verified owner of this book, "Edit"
 * (docs/07-catalog-plan.md D).
 * Catalog staff also get "Note for the curator". Series pages have their own form (series-suggest.tsx).
 */
export function CatalogPageActions({
  type,
  id,
  claim,
  editable,
  staff = false,
  covers = [],
  dead = false,
}: {
  type: EntityKind;
  id: string;
  claim?: PageClaim;
  editable?: WorkEditable | null;
  staff?: boolean;
  covers?: PageCover[];
  /** An author who has died: only their family or estate may look after the page. */
  dead?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState<"report" | "cover" | "claim" | "edit" | "owner" | null>(null);
  const [sent, setSent] = useState(false);
  const close = () => setOpen(null);

  return (
    <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-line pt-4">
      {editable && (
        <Button variant="secondary" size="sm" onClick={() => setOpen("edit")}>
          <PenLine size={16} aria-hidden /> {t("Edit", "সম্পাদনা")}
        </Button>
      )}
      <Button id={SUGGEST_EDIT_ID} variant="ghost" size="sm" className="text-ink-soft" onClick={() => guestMay("social") && setOpen("report")}>
        <Flag size={16} aria-hidden /> {t("Suggest an edit", "সংশোধনের প্রস্তাব")}
      </Button>
      {!!covers.length && (
        <Button variant="ghost" size="sm" className="text-ink-soft" onClick={() => setOpen("cover")}>
          <ImageOff size={16} aria-hidden /> {t("Report the cover", "প্রচ্ছদ রিপোর্ট")}
        </Button>
      )}
      {claim &&
        (claim.mine ? (
          <Badge tone="forest">
            <ShieldCheck size={14} aria-hidden /> {t("You manage this page", "এই পাতা আপনার")}
          </Badge>
        ) : claim.pending || sent ? (
          <Badge>
            <Hourglass size={14} aria-hidden /> {t("Claim sent", "দাবি পাঠানো হয়েছে")}
          </Badge>
        ) : (
          <Button variant="ghost" size="sm" className="text-ink-soft" onClick={() => setOpen("claim")}>
            <BadgeCheck size={16} aria-hidden /> {dead ? t("Family or estate?", "পরিবার বা উত্তরাধিকারী?") : type === "person" ? t("Are you this author?", "আপনিই কি এই লেখক?") : t("Claim this page", "পাতাটি দাবি করুন")}
          </Button>
        ))}

      {staff && claim?.claimed && (
        <Button variant="ghost" size="sm" className="text-ink-soft" onClick={() => setOpen("owner")}>
          <UserX size={16} aria-hidden /> {t("Remove owner", "মালিক সরান")}
        </Button>
      )}
      <Sheet open={open === "owner"} onClose={close} title={t("Remove owner", "মালিক সরান")}>
        {open === "owner" && <RemoveOwner type={type as "person" | "publisher"} id={id} onDone={close} />}
      </Sheet>

      <Sheet open={open === "report"} onClose={close} title={t("Suggest an edit", "সংশোধনের প্রস্তাব")}>
        <ReportForm type={type} id={id} staff={staff} onDone={close} />
      </Sheet>
      {!!covers.length && (
        <Sheet open={open === "cover"} onClose={close} title={t("Report the cover", "প্রচ্ছদ রিপোর্ট")}>
          <CoverReportForm work={id} covers={covers} onDone={close} />
        </Sheet>
      )}
      {claim && (
        <Sheet open={open === "claim"} onClose={close} title={t("Claim this page", "পাতাটি দাবি করুন")}>
          {claim.signedIn ? (
            <ClaimForm
              type={type as "person" | "publisher"}
              id={id}
              dead={dead}
              onDone={() => {
                setSent(true);
                close();
              }}
            />
          ) : (
            <Link href="/login" className={buttonClass("primary", "lg", "w-full")}>
              {t("Sign in to claim", "দাবি করতে সাইন ইন করুন")}
            </Link>
          )}
        </Sheet>
      )}
      {editable && (
        <Sheet open={open === "edit"} onClose={close} title={t("Edit book", "বই সম্পাদনা")}>
          <OwnerEditForm work={id} initial={editable} onDone={close} />
        </Sheet>
      )}
    </div>
  );
}

function ReportForm({ type, id, staff, onDone }: { type: EntityKind; id: string; staff: boolean; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [reason, setReason] = useState<string | null>(staff ? STAFF_NOTE : null);
  const [target, setTarget] = useState<Choice | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const reasons = [
    ...(staff ? [{ id: STAFF_NOTE, label: ["Note for the curator", "কিউরেটরের জন্য নোট"] as [string, string] }] : []),
    ...REPORT_REASONS.filter((r) => !r.ownerOnly && r.types.includes(type)),
  ];
  const staffNote = reason === STAFF_NOTE;
  const ok = reason && (!(reason === "other" || staffNote) || note.trim()) && (reason !== "duplicate" || target || note.trim());

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        const err = await post("/api/catalog/report", { type, id, reason, target: target?.id, note });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(staff ? t("Note saved", "নোট রাখা হয়েছে") : t("Thanks · a librarian will check it", "ধন্যবাদ · একজন লাইব্রেরিয়ান দেখবেন"), "success");
        onDone();
      }}
    >
      {reasons.length > 1 && (
        <fieldset>
          <legend className="sr-only">{t("What's wrong?", "কী ভুল?")}</legend>
          <div className="flex flex-wrap gap-2">
            {reasons.map((r) => (
              <Chip key={r.id} active={reason === r.id} onClick={() => setReason(r.id)}>
                {t(r.label[0], r.label[1])}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      {(reason === "duplicate" || staffNote) && (
        <div className="mt-4">
          <EntityPicker
            type={type}
            exclude={id}
            value={target}
            onChange={setTarget}
            label={
              staffNote
                ? t("Related page (optional)", "সম্পর্কিত পাতা (ঐচ্ছিক)")
                : type === "work"
                  ? t("Search the other book", "অন্য বইটি খুঁজুন")
                  : t("Search the other page", "অন্য পাতাটি খুঁজুন")
            }
          />
        </div>
      )}
      <Field
        className={reasons.length > 1 || staffNote ? "mt-4" : ""}
        label={staffNote ? t("Note for the curator", "কিউরেটরের জন্য নোট") : t("Note", "নোট")}
        hint={reason === "other" || staffNote ? undefined : t("Optional", "ঐচ্ছিক")}
      >
        {(a) => (
          <textarea {...a} value={note} maxLength={staffNote ? 4000 : 1000} onChange={(e) => setNote(e.target.value)} rows={staffNote ? 5 : 3} className={textareaField} />
        )}
      </Field>
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={!ok} loading={busy}>
        {t("Send", "পাঠান")}
      </Button>
    </form>
  );
}

function ClaimForm({ type, id, dead, onDone }: { type: "person" | "publisher"; id: string; dead: boolean; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [relation, setRelation] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const linkBad = !!link.trim() && !/^https?:\/\/\S+$/i.test(link.trim());
  const ok = evidence.trim().length >= 10 && !linkBad && (!dead || !!relation);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        const err = await post("/api/catalog/claim", { type, id, evidence, link, relation });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(t("Sent · we'll verify it", "পাঠানো হয়েছে · আমরা যাচাই করব"), "success");
        onDone();
      }}
    >
      {dead && (
        <fieldset className="mb-4">
          <legend className="mb-2 text-sm font-medium">{t("Who are you to this author?", "এই লেখকের আপনি কে?")}</legend>
          <div className="flex flex-wrap gap-2">
            {CLAIM_RELATIONS.map((r) => (
              <Chip key={r.id} active={relation === r.id} onClick={() => setRelation(r.id)}>
                {t(...r.label)}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <Field
        label={type === "person" && !dead ? t("How can we verify it's you?", "কীভাবে যাচাই করব এটা আপনি?") : t("How can we verify you represent it?", "কীভাবে যাচাই করব আপনি প্রতিনিধি?")}
        hint={t("At least 10 characters", "অন্তত ১০টি অক্ষর")}
      >
        {(a) => <textarea {...a} value={evidence} maxLength={1000} onChange={(e) => setEvidence(e.target.value)} rows={3} className={textareaField} />}
      </Field>
      <Field className="mt-4" label={t("Link (website, page)", "লিংক (ওয়েবসাইট, পেজ)")} error={linkBad ? t("Starts with https://", "https:// দিয়ে শুরু") : undefined}>
        {(a) => <input {...a} type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" className={field} />}
      </Field>
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={!ok} loading={busy}>
        {t("Send claim", "দাবি পাঠান")}
      </Button>
    </form>
  );
}

const asForm = (w: WorkEditable) => ({
  subtitle: w.subtitle ?? "",
  first_year: w.first_year != null ? String(w.first_year) : "",
  series: w.series ?? "",
  series_pos: w.series_pos ?? "",
  description: w.description ?? "",
  contents: w.contents.join("\n"),
});

function OwnerEditForm({ work, initial, onDone }: { work: string; initial: WorkEditable; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const start = asForm(initial);
  const [v, setV] = useState(start);
  const [busy, setBusy] = useState(false);
  const changes = Object.fromEntries(Object.entries(v).filter(([k, x]) => x.trim() !== start[k as keyof typeof start].trim()));
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !Object.keys(changes).length) return;
        setBusy(true);
        const err = await post("/api/catalog/owner-edit", { work, changes });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(t("Saved", "সেভ হয়েছে"), "success");
        onDone();
        router.refresh();
      }}
      className="grid gap-4"
    >
      <Field label={t("Subtitle", "উপশিরোনাম")}>{(a) => <input {...a} value={v.subtitle} maxLength={300} onChange={set("subtitle")} className={field} />}</Field>
      <div className="grid grid-cols-[1fr_2fr_1fr] gap-3">
        <Field label={t("Year", "সাল")}>
          {(a) => <input {...a} inputMode="numeric" value={v.first_year} maxLength={4} onChange={set("first_year")} className={field} />}
        </Field>
        <Field label={t("Series", "সিরিজ")}>{(a) => <input {...a} value={v.series} maxLength={300} onChange={set("series")} className={field} />}</Field>
        <Field label={t("No.", "ক্রম")}>
          {(a) => <input {...a} inputMode="decimal" value={v.series_pos} maxLength={6} onChange={set("series_pos")} className={field} />}
        </Field>
      </div>
      <Field label={t("Description", "বিবরণ")}>
        {(a) => <textarea {...a} value={v.description} maxLength={4000} onChange={set("description")} rows={5} className={textareaField} />}
      </Field>
      <Field label={t("Contents", "সূচি")} hint={t("One per line", "প্রতি লাইনে একটি")}>
        {(a) => <textarea {...a} value={v.contents} onChange={set("contents")} rows={4} className={textareaField} />}
      </Field>
      <p className="text-xs text-ink-soft">{t("Shown now · checked by a librarian later", "এখনই দেখাবে · পরে লাইব্রেরিয়ান দেখবেন")}</p>
      <Button type="submit" size="lg" className="w-full" disabled={!Object.keys(changes).length} loading={busy}>
        {t("Save", "সেভ")}
      </Button>
    </form>
  );
}
