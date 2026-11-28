import { MapPin, Truck } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { Badge } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import type { Listing } from "@/lib/mock/market";
import { taka } from "./my-listings";

const conditionTone = {
  "Brand New": "solid",
  "Like New": "forest",
  Good: "neutral",
  Acceptable: "neutral",
} as const;

export function ConditionBadge({ condition }: { condition: string }) {
  return <Badge tone={conditionTone[condition as keyof typeof conditionTone] ?? "neutral"}>{condition}</Badge>;
}

export function ListingCard({ listing }: { listing: Listing }) {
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
        <p className="line-clamp-1 text-xs text-ink-soft">{book.author}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
          <ConditionBadge condition={listing.condition} />
          <span className="flex items-center gap-0.5">
            <MapPin size={12} aria-hidden /> {listing.area}
          </span>
          {listing.delivery && (
            <span className="flex items-center" title="Delivery">
              <Truck size={13} aria-hidden />
              <span className="sr-only">Delivery</span>
            </span>
          )}
          <span className="ml-auto">{listing.ago}</span>
        </div>
      </div>
    </Link>
  );
}
