"use client";

import { By } from "@/components/names";
import { MapPin, Truck } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useT } from "@/components/i18n";
import { Badge } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook } from "@/lib/mock-data";
import type { Listing } from "@/lib/mock/market";
import { type ListingStatus, type ReqStatus, useAgo, useTaka } from "./my-listings";

const conditionTone = {
  "Brand New": "solid",
  "Like New": "forest",
  Good: "neutral",
  Acceptable: "neutral",
} as const;

export function ConditionBadge({ condition }: { condition: string }) {
  const term = useTerm();
  return <Badge tone={conditionTone[condition as keyof typeof conditionTone] ?? "neutral"}>{term(condition)}</Badge>;
}

const reqTone = { waiting: "neutral", accepted: "forest", countered: "gold", declined: "danger", completed: "solid" } as const;
const listTone = { active: "forest", reserved: "gold", sold: "neutral" } as const;

export function StatusBadge({ status }: { status: ReqStatus | ListingStatus }) {
  const t = useT();
  const label: Record<ReqStatus | ListingStatus, string> = {
    waiting: t("Waiting", "অপেক্ষায়"),
    accepted: t("Accepted", "গৃহীত"),
    countered: t("Countered", "পাল্টা দাম"),
    declined: t("Declined", "বাতিল"),
    completed: t("Completed", "সম্পন্ন"),
    active: t("Active", "চালু"),
    reserved: t("Reserved", "সংরক্ষিত"),
    sold: t("Sold", "বিক্রি হয়েছে"),
  };
  const tone = status in reqTone ? reqTone[status as ReqStatus] : listTone[status as ListingStatus];
  return <Badge tone={tone}>{label[status]}</Badge>;
}

export function ListingCard({ listing }: { listing: Listing }) {
  const t = useT();
  const term = useTerm();
  const taka = useTaka();
  const ago = useAgo();
  const book = getBook(listing.bookId);
  if (!book) return null;
  return (
    <Link
      href={`/market/${listing.id}`}
      className="card-hover flex gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs"
    >
      <BookCover book={book} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-1 min-w-0 font-serif">{book.title}</p>
          <p className="shrink-0 font-semibold tabular-nums">{taka(listing.price)}</p>
        </div>
        <p className="line-clamp-1 text-xs text-ink-soft"><By b={book} /></p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
          <ConditionBadge condition={listing.condition} />
          <span className="flex items-center gap-0.5">
            <MapPin size={12} aria-hidden /> {term(listing.area)}
          </span>
          {listing.delivery && (
            <span className="flex items-center" title={t("Delivery", "ডেলিভারি")}>
              <Truck size={13} aria-hidden />
              <span className="sr-only">{t("Delivery", "ডেলিভারি")}</span>
            </span>
          )}
          <span className="ml-auto">{ago(listing.ago)}</span>
        </div>
      </div>
    </Link>
  );
}
