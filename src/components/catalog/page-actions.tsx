"use client";

import { BadgeCheck, Flag, Hourglass, ImageOff, PenLine, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Badge, Button, SkeletonList, buttonClass } from "@/components/ui";
import type { EntityKind, PageClaim, PageCover, WorkEditable } from "@/lib/catalog-review";

// Few readers open these: each form is fetched when its sheet opens, or when a pointer comes near the buttons.
const forms = () => import("@/components/catalog/page-action-forms");
const loading = () => <SkeletonList rows={3} />;
const ReportForm = dynamic(() => import("@/components/catalog/page-action-forms").then((m) => m.ReportForm), { ssr: false, loading });
const ClaimForm = dynamic(() => import("@/components/catalog/page-action-forms").then((m) => m.ClaimForm), { ssr: false, loading });
const OwnerEditForm = dynamic(() => import("@/components/catalog/page-action-forms").then((m) => m.OwnerEditForm), { ssr: false, loading });
const CoverReportForm = dynamic(() => import("@/components/catalog/cover-report").then((m) => m.CoverReportForm), { ssr: false, loading });
const RemoveOwner = dynamic(() => import("@/components/catalog/remove-owner").then((m) => m.RemoveOwner), { ssr: false, loading });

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
 * (docs/catalog/overview.md "Who may correct what").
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
    <div onPointerEnter={() => void forms().catch(() => {})} className="mt-10 flex flex-wrap items-center gap-2 border-t border-line pt-4">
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
