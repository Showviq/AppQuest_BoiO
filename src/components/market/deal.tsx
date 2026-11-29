"use client";

// Deal panels on a listing page: the buyer's own request, or the seller's inbox.

import { Hourglass, MapPin, MessageSquareText, Phone, Truck } from "lucide-react";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, Button, Card, buttonClass } from "@/components/ui";
import { type Listing, sellers } from "@/lib/mock/market";
import { type Method, type Req, maskPhone, market, phoneOf, useAgo, useTaka } from "./my-listings";
import { StatusBadge } from "./listing-card";
import { AcceptSheet, CounterSheet, RateSheet } from "./sheets";

export const partyName = (r: Req) => (r.dir === "out" ? sellers[r.party]?.name ?? r.party : r.party);

function MethodTag({ method }: { method: Method }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-soft">
      {method === "pickup" ? <MapPin size={12} aria-hidden /> : <Truck size={12} aria-hidden />}
      {method === "pickup" ? t("Pickup", "সরাসরি নেওয়া") : t("Delivery", "ডেলিভারি")}
    </span>
  );
}

/** Revealed after accept: phone only (D-015), plus the seller's meet-up note. */
export function ContactCard({ req }: { req: Req }) {
  const t = useT();
  const phone = phoneOf(req.party);
  const name = partyName(req);
  return (
    <div className="rounded-2xl border border-forest/40 bg-forest-soft/60 p-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p className="text-sm tabular-nums text-ink-soft">{maskPhone(phone)}</p>
        </div>
        <MethodTag method={req.method} />
      </div>
      {req.reply && (
        <p className="mt-3 flex gap-2 rounded-xl bg-surface p-3 text-sm">
          <MessageSquareText size={16} className="mt-0.5 shrink-0 text-ink-soft" aria-hidden />
          <span className="break-words">{req.reply}</span>
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href={`tel:${phone}`} className={buttonClass("primary", "md")}>
          <Phone size={16} aria-hidden /> {t("Call", "কল")}
        </a>
        <a href={`sms:${phone}`} className={buttonClass("outline", "md")}>
          <MessageSquareText size={16} aria-hidden /> {t("SMS", "এসএমএস")}
        </a>
      </div>
    </div>
  );
}

function Rated({ value }: { value: number }) {
  const t = useT();
  return (
    <p className="flex items-center gap-2 text-sm text-ink-soft">
      {t("You rated", "আপনার রেটিং")} <Stars value={value} />
    </p>
  );
}

/** Buyer view of their own request on this listing. */
export function BuyerPanel({ req }: { req: Req }) {
  const t = useT();
  const taka = useTaka();
  const ago = useAgo();
  const toast = useToast();
  const [rate, setRate] = useState(false);
  const name = partyName(req);

  return (
    <Card className="mt-6 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="font-medium">
          {req.kind === "buy" ? t("Your request", "আপনার অনুরোধ") : t("Your offer", "আপনার প্রস্তাব")}{" "}
          <span className="tabular-nums">{taka(req.price)}</span>
        </p>
        <StatusBadge status={req.status} />
      </div>

      {req.status === "waiting" && (
        <>
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Hourglass size={14} aria-hidden /> {t(`Sent ${ago(req.at)} ago · waiting for ${name}`, `${ago(req.at)} আগে পাঠানো · ${name}-এর অপেক্ষায়`)}
          </p>
          <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => { market.cancel(req.id); toast(t("Request cancelled", "অনুরোধ বাতিল")); }}>
            {t("Cancel request", "অনুরোধ বাতিল করুন")}
          </Button>
        </>
      )}

      {req.status === "countered" && req.counter && (
        <>
          <p className="text-sm">
            {t(`${name} counters at `, `${name}-এর পাল্টা দাম `)}
            <span className="font-semibold tabular-nums">{taka(req.counter)}</span>
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => { market.acceptCounter(req.id); toast(t("Deal! Contact unlocked", "চুক্তি হয়েছে! নম্বর দেখা যাচ্ছে"), "success"); }}>
              {t(`Accept ${taka(req.counter)}`, `${taka(req.counter)}-এ রাজি`)}
            </Button>
            <Button variant="outline" onClick={() => market.declineCounter(req.id)}>
              {t("Decline", "না")}
            </Button>
          </div>
        </>
      )}

      {req.status === "accepted" && (
        <>
          <ContactCard req={req} />
          <Button size="lg" className="mt-3 w-full" variant="secondary" onClick={() => { market.complete(req.id); setRate(true); }}>
            {t("I received the book", "বই পেয়েছি")}
          </Button>
          <p className="mt-2 text-center text-xs text-ink-soft">{t("Pay cash or bKash on handover", "হাতে পেয়ে নগদ বা বিকাশে দাম দিন")}</p>
        </>
      )}

      {req.status === "declined" && (
        <p className="text-sm text-ink-soft">{t("Not this time. You can send a new request.", "এবার হলো না। নতুন অনুরোধ পাঠাতে পারেন।")}</p>
      )}

      {req.status === "completed" &&
        (req.rated ? (
          <Rated value={req.rated} />
        ) : (
          <Button variant="outline" className="w-full" onClick={() => setRate(true)}>
            {t(`Rate ${name}`, `${name}-কে রেটিং দিন`)}
          </Button>
        ))}

      <RateSheet
        open={rate}
        who={name}
        onClose={() => setRate(false)}
        onRate={(n) => { market.rate(req.id, n); setRate(false); toast(t("Thanks for rating", "রেটিংয়ের জন্য ধন্যবাদ"), "success"); }}
      />
    </Card>
  );
}

/** Seller view: incoming requests and offers on my listing. */
export function SellerPanel({ listing, reqs }: { listing: Listing; reqs: Req[] }) {
  const t = useT();
  const taka = useTaka();
  const ago = useAgo();
  const toast = useToast();
  const [accepting, setAccepting] = useState<Req | null>(null);
  const [countering, setCountering] = useState<Req | null>(null);
  const [rating, setRating] = useState<Req | null>(null);
  const deal = reqs.find((r) => r.status === "accepted");
  const rest = reqs.filter((r) => r !== deal).sort((a, b) => b.at - a.at);

  return (
    <section className="mt-6" aria-labelledby="incoming">
      <h2 id="incoming" className="mb-3 font-display text-lg">
        {t("Requests", "অনুরোধ")} <span className="text-ink-soft tabular-nums">{reqs.length}</span>
      </h2>

      {deal && (
        <Card className="mb-3 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="font-medium">
              {t("Deal with", "চুক্তি:")} {deal.party} · <span className="tabular-nums">{taka(deal.price)}</span>
            </p>
            <StatusBadge status="accepted" />
          </div>
          <ContactCard req={deal} />
          <Button size="lg" variant="secondary" className="mt-3 w-full" onClick={() => { market.complete(deal.id); setRating(deal); }}>
            {t("Mark as sold", "বিক্রি হয়েছে")}
          </Button>
          <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => { market.release(deal.id); toast(t("Deal cancelled · listing is live again", "চুক্তি বাতিল · বিজ্ঞাপন আবার চালু")); }}>
            {t("Cancel deal", "চুক্তি বাতিল")}
          </Button>
        </Card>
      )}

      {reqs.length === 0 && <p className="text-sm text-ink-soft">{t("No requests yet", "এখনো কোনো অনুরোধ নেই")}</p>}

      <ul className="flex flex-col gap-3">
        {rest.map((r) => (
          <li key={r.id}>
            <Card className="p-3">
              <div className="flex items-start gap-3">
                <Avatar name={r.party} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-medium">{r.party}</p>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-sm">
                    {r.kind === "buy" ? t("Buy request", "কেনার অনুরোধ") : t("Offer", "প্রস্তাব")} ·{" "}
                    <span className="font-semibold tabular-nums">{taka(r.price)}</span>
                    {r.status === "countered" && r.counter && (
                      <span className="text-ink-soft"> → {taka(r.counter)}</span>
                    )}
                  </p>
                  <p className="flex items-center gap-2 text-xs text-ink-soft">
                    <MethodTag method={r.method} /> · {ago(r.at)}
                  </p>
                  {r.message && <p className="mt-2 break-words rounded-xl bg-surface-2 px-3 py-2 text-sm">{r.message}</p>}
                </div>
              </div>

              {r.status === "waiting" && listing && (
                <div className={`mt-3 grid gap-2 ${r.kind === "offer" ? "grid-cols-3" : "grid-cols-2"}`}>
                  <Button size="sm" disabled={!!deal} onClick={() => setAccepting(r)}>
                    {t("Accept", "গ্রহণ")}
                  </Button>
                  {r.kind === "offer" && (
                    <Button size="sm" variant="outline" disabled={!!deal} onClick={() => setCountering(r)}>
                      {t("Counter", "পাল্টা দাম")}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => { market.decline(r.id); toast(t("Declined", "বাতিল করা হয়েছে")); }}>
                    {t("Decline", "বাতিল")}
                  </Button>
                </div>
              )}
              {r.status === "waiting" && deal && (
                <p className="mt-2 text-xs text-ink-soft">{t("One deal at a time. Cancel the current deal to accept.", "একবারে একটি চুক্তি। গ্রহণ করতে আগেরটি বাতিল করুন।")}</p>
              )}
              {r.status === "countered" && (
                <p className="mt-2 text-xs text-ink-soft">{t(`Waiting for ${r.party}`, `${r.party}-এর অপেক্ষায়`)}</p>
              )}
              {r.status === "completed" && (
                <div className="mt-3">
                  {r.rated ? (
                    <Rated value={r.rated} />
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setRating(r)}>
                      {t(`Rate ${r.party}`, `${r.party}-কে রেটিং দিন`)}
                    </Button>
                  )}
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>

      <AcceptSheet
        open={!!accepting}
        who={accepting?.party ?? ""}
        onClose={() => setAccepting(null)}
        onAccept={(note) => {
          if (accepting) market.accept(accepting.id, note);
          setAccepting(null);
          toast(t("Accepted · listing reserved", "গৃহীত · বিজ্ঞাপন সংরক্ষিত"), "success");
        }}
      />
      {countering && (
        <CounterSheet
          open
          asking={listing.price}
          offered={countering.price}
          onClose={() => setCountering(null)}
          onCounter={(n) => {
            market.counter(countering.id, n);
            setCountering(null);
            toast(t("Counter sent", "পাল্টা দাম পাঠানো হয়েছে"), "success");
          }}
        />
      )}
      <RateSheet
        open={!!rating}
        who={rating?.party ?? ""}
        onClose={() => setRating(null)}
        onRate={(n) => {
          if (rating) market.rate(rating.id, n);
          setRating(null);
          toast(t("Thanks for rating", "রেটিংয়ের জন্য ধন্যবাদ"), "success");
        }}
      />
    </section>
  );
}
