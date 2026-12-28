"use client";

import { By } from "@/components/names";
import { Bookmark, Check, MapPin, ShieldCheck, Star, Truck, X } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { BuyerPanel, SellerPanel } from "@/components/market/deal";
import { ConditionBadge, StatusBadge } from "@/components/market/listing-card";
import { ME, market, sellerStats, useAgo, useMarket, useTaka } from "@/components/market/my-listings";
import { BuySheet, OfferSheet, type SendPayload } from "@/components/market/sheets";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, BackButton, Button, IconButton } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook } from "@/lib/mock-data";
import { getListing, listings } from "@/lib/mock/market";

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const num = useNum();
  const term = useTerm();
  const taka = useTaka();
  const ago = useAgo();
  const toast = useToast();
  const m = useMarket();
  const [saved, setSaved] = useState(false);
  const [sheet, setSheet] = useState<"buy" | "offer" | null>(null);
  const mine = m.listings.find((l) => l.id === id);
  const listing = getListing(id) ?? mine;

  // Own listings load from localStorage after mount; wait before 404-ing those.
  if (!listing) {
    if (!m.ready) return <div className="mt-24 h-24 skeleton rounded-2xl" aria-label={t("Loading", "লোড হচ্ছে")} />;
    notFound();
  }
  const book = getBook(listing.bookId);
  if (!book) notFound();
  const isMine = listing.seller === ME;
  const seller = sellerStats(listing.seller, m.ratings);
  const more = listings.filter((l) => l.seller === listing.seller && l.id !== listing.id);
  const reqs = m.requests.filter((r) => r.listingId === listing.id);
  // My latest request on this listing; a declined one lets me try again.
  const myReq = reqs.filter((r) => r.dir === "out").sort((a, b) => b.at - a.at)[0];
  const canAsk = !isMine && seller && (!myReq || myReq.status === "declined");

  const send = (kind: "buy" | "offer") => (p: SendPayload) => {
    market.send({ ...p, kind, listingId: listing.id, party: listing.seller });
    setSheet(null);
    toast(
      kind === "buy" ? t(`Request sent to ${seller?.name}`, `${seller?.name}-কে অনুরোধ পাঠানো হয়েছে`) : t("Offer sent", "প্রস্তাব পাঠানো হয়েছে"),
      "success"
    );
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <BackButton href="/market" />
        {!isMine && (
          <IconButton
            onClick={() => { setSaved((s) => !s); toast(saved ? t("Removed from saved", "সংরক্ষণ থেকে সরানো হয়েছে") : t("Saved", "সংরক্ষিত"), saved ? "info" : "success"); }}
            aria-pressed={saved}
            label={t("Save listing", "বিজ্ঞাপন সংরক্ষণ")}
            className={saved ? "text-forest" : ""}
          >
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} aria-hidden />
          </IconButton>
        )}
      </div>

      <div className="-mx-4 flex justify-center bg-surface-2 py-8 lg:mx-0 lg:rounded-2xl">
        <BookCover book={book} size="lg" />
      </div>

      <div className="mt-6 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl leading-tight">{book.title}</h1>
          <p className="text-ink-soft"><By b={book} /></p>
        </div>
        <p className="shrink-0 text-2xl font-semibold tabular-nums">{taka(listing.price)}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {mine && <StatusBadge status={mine.status} />}
        <ConditionBadge condition={listing.condition} />
        <span className="flex items-center gap-1 text-ink-soft">
          <MapPin size={14} aria-hidden /> {term(listing.area)}
        </span>
        <span className="text-ink-soft">· {mine ? ago(mine.at) : ago(listing.ago)}</span>
      </div>

      <ul className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
        <Opt on={listing.pickup} icon={<MapPin size={18} aria-hidden />} label={t("Pickup", "সরাসরি নেওয়া")} />
        <Opt on={listing.delivery} icon={<Truck size={18} aria-hidden />} label={t("Delivery", "ডেলিভারি")} />
      </ul>

      {listing.note && <p className="mt-4 break-words font-serif text-body leading-relaxed">{listing.note}</p>}

      {isMine ? (
        <SellerPanel listing={listing} reqs={reqs.filter((r) => r.dir === "in")} />
      ) : (
        <>
          {seller && (
            <Link
              href={`/u/${seller.handle}`}
              className="card-hover mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs"
            >
              <Avatar name={seller.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{seller.name}</p>
                <p className="flex items-center gap-1 text-sm text-ink-soft">
                  <Star size={12} className="text-gold" fill="currentColor" aria-hidden />
                  <span className="sr-only">{t("Rating", "রেটিং")}</span> {num(seller.rating)} ·{" "}
                  {t(`${seller.deals} deals`, `${num(seller.deals)}টি লেনদেন`)}
                </p>
              </div>
              <span title={t("Verified phone", "যাচাই করা ফোন")} className="text-forest">
                <ShieldCheck size={18} aria-hidden />
                <span className="sr-only">{t("Verified phone", "যাচাই করা ফোন")}</span>
              </span>
            </Link>
          )}

          {myReq && myReq.status !== "declined" && <BuyerPanel req={myReq} />}

          {canAsk && (
            <>
              {myReq?.status === "declined" && <BuyerPanel req={myReq} />}
              <div className="mt-6 flex flex-col gap-2">
                <Button size="lg" onClick={() => setSheet("buy")}>
                  {t(`Buy for ${taka(listing.price)}`, `${taka(listing.price)}-এ কিনুন`)}
                </Button>
                <Button variant="outline" onClick={() => setSheet("offer")}>
                  {t("Offer a price", "দাম প্রস্তাব করুন")}
                </Button>
              </div>
              <BuySheet listing={listing} open={sheet === "buy"} onClose={() => setSheet(null)} onSend={send("buy")} />
              <OfferSheet listing={listing} open={sheet === "offer"} onClose={() => setSheet(null)} onSend={send("offer")} />
            </>
          )}
        </>
      )}

      <div className="mt-8 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Safety tips", "নিরাপত্তা টিপস")}>
          <ul className="list-disc pl-5">
            <li>{t("Meet in a public place", "জনসমাগমের জায়গায় দেখা করুন")}</li>
            <li>{t("Check the book before paying", "দাম দেওয়ার আগে বই দেখে নিন")}</li>
            <li>{t("Pay cash or bKash on handover, never in advance", "হাতে পেয়ে নগদ বা বিকাশে দিন, আগে কখনো নয়")}</li>
          </ul>
        </Accordion>
        {!isMine && more.length > 0 && (
          <Accordion title={t(`More from ${seller?.name}`, `${seller?.name}-এর আরও বই`)} meta={num(more.length)}>
            <ul className="flex flex-wrap gap-3">
              {more.map((l) => (
                <li key={l.id}>
                  <Link href={`/market/${l.id}`} className="block w-14 rounded-lg text-center transition-opacity hover:opacity-85">
                    <BookCover book={getBook(l.bookId)!} size="sm" />
                    <span className="text-xs text-ink">{taka(l.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Accordion>
        )}
      </div>
    </>
  );
}

function Opt({ on, icon, label }: { on: boolean; icon: React.ReactNode; label: string }) {
  const t = useT();
  return (
    <li
      className={`flex flex-col items-center gap-1 rounded-xl border py-3 ${
        on ? "border-forest/40 bg-forest-soft text-forest" : "border-dashed border-line text-ink-soft"
      }`}
    >
      {icon}
      <span className={`flex items-center gap-0.5 ${on ? "font-medium" : "line-through"}`}>
        {on ? <Check size={11} aria-hidden /> : <X size={11} aria-hidden />} {label}
        <span className="sr-only">{on ? t("available", "আছে") : t("not available", "নেই")}</span>
      </span>
    </li>
  );
}
