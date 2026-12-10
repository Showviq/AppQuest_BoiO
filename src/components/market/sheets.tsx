"use client";

// Short task sheets for a deal: buy, offer, accept, counter, rate.

import { MapPin, Star, Truck } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Button, Chip, Field, field, textareaField, Counter } from "@/components/ui";
import type { Listing } from "@/lib/mock/market";
import { type Method, useTaka } from "./my-listings";
import { DEAL_MESSAGE_MAX } from "@/lib/limits";

const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);

function MethodPick({ listing, value, onChange }: { listing: Listing; value: Method; onChange: (m: Method) => void }) {
  const t = useT();
  const opts: { id: Method; on: boolean; icon: React.ReactNode; label: string }[] = [
    { id: "pickup", on: listing.pickup, icon: <MapPin size={16} aria-hidden />, label: t("Pickup", "সরাসরি নেওয়া") },
    { id: "delivery", on: listing.delivery, icon: <Truck size={16} aria-hidden />, label: t("Delivery", "ডেলিভারি") },
  ];
  return (
    <div role="radiogroup" aria-label={t("Handover", "হস্তান্তর")} className="flex flex-wrap gap-2">
      {opts
        .filter((o) => o.on)
        .map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors ${
              value === o.id ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface hover:bg-surface-2"
            }`}
          >
            {o.icon} {o.label}
          </button>
        ))}
    </div>
  );
}

function MessageField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const t = useT();
  return (
    <Field label={label ?? t("Message (optional)", "বার্তা (ঐচ্ছিক)")} className="mt-5" aside={<Counter value={value} max={DEAL_MESSAGE_MAX} />}>
      {(a) => (
        <textarea
          {...a}
          rows={2}
          maxLength={DEAL_MESSAGE_MAX}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={textareaField.replace("min-h-28", "min-h-20")}
        />
      )}
    </Field>
  );
}

export type SendPayload = { price: number; method: Method; message?: string };

/** Buy at the asking price. */
export function BuySheet({ listing, open, onClose, onSend }: { listing: Listing; open: boolean; onClose: () => void; onSend: (p: SendPayload) => void }) {
  const t = useT();
  const taka = useTaka();
  const [method, setMethod] = useState<Method>(listing.pickup ? "pickup" : "delivery");
  const [msg, setMsg] = useState("");
  return (
    <Sheet open={open} onClose={onClose} title={t(`Buy for ${taka(listing.price)}`, `${taka(listing.price)}-এ কিনুন`)}>
      <p className="mb-4 text-sm text-ink-soft">
        {t("Asking price. If the seller accepts, you get their number.", "চাওয়া দামেই। বিক্রেতা রাজি হলে নম্বর পাবেন।")}
      </p>
      <MethodPick listing={listing} value={method} onChange={setMethod} />
      <MessageField value={msg} onChange={setMsg} />
      <Button size="lg" className="mt-6 w-full" onClick={() => onSend({ price: listing.price, method, message: msg.trim() || undefined })}>
        {t("Send request", "অনুরোধ পাঠান")}
      </Button>
      <p className="mt-3 text-center text-xs text-ink-soft">{t("Pay cash or bKash on handover", "হাতে পেয়ে নগদ বা বিকাশে দাম দিন")}</p>
    </Sheet>
  );
}

/** Propose a lower price. */
export function OfferSheet({ listing, open, onClose, onSend }: { listing: Listing; open: boolean; onClose: () => void; onSend: (p: SendPayload) => void }) {
  const t = useT();
  const taka = useTaka();
  const [price, setPrice] = useState(round10(listing.price * 0.9));
  const [method, setMethod] = useState<Method>(listing.pickup ? "pickup" : "delivery");
  const [msg, setMsg] = useState("");
  const bad = !price || price >= listing.price;
  return (
    <Sheet open={open} onClose={onClose} title={t("Offer a price", "দাম প্রস্তাব করুন")}>
      <p className="mb-4 text-sm text-ink-soft">
        {t(`Asking ${taka(listing.price)}. The seller can accept, decline or counter.`, `চাওয়া দাম ${taka(listing.price)}। বিক্রেতা রাজি, বাতিল বা পাল্টা দাম দিতে পারেন।`)}
      </p>
      <PriceInput
        value={price}
        onChange={setPrice}
        base={listing.price}
        error={bad ? t("Offer below the asking price", "চাওয়া দামের চেয়ে কম দিন") : undefined}
      />
      <div className="mt-5">
        <MethodPick listing={listing} value={method} onChange={setMethod} />
      </div>
      <MessageField value={msg} onChange={setMsg} />
      <Button size="lg" className="mt-6 w-full" disabled={bad} onClick={() => onSend({ price, method, message: msg.trim() || undefined })}>
        {t(`Offer ${taka(price)}`, `${taka(price)} প্রস্তাব পাঠান`)}
      </Button>
    </Sheet>
  );
}

function PriceInput({ value, onChange, base, error }: { value: number; onChange: (n: number) => void; base: number; error?: string }) {
  const t = useT();
  const num = useNum();
  const taka = useTaka();
  return (
    <>
      <Field label={t("Your price (৳)", "আপনার দাম (৳)")} error={error}>
        {(a) => (
          <input
            {...a}
            type="number"
            inputMode="numeric"
            min={0}
            value={value || ""}
            onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
            className={`${field} text-lg font-semibold tabular-nums`}
          />
        )}
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        {[10, 20, 30].map((p) => {
          const v = round10(base * (1 - p / 100));
          return (
            <Chip key={p} active={value === v} onClick={() => onChange(v)}>
              −{num(p)}% · {taka(v)}
            </Chip>
          );
        })}
      </div>
    </>
  );
}

/** Seller accepts: optional note with meet-up details. */
export function AcceptSheet({ open, onClose, onAccept, who }: { open: boolean; onClose: () => void; onAccept: (note: string) => void; who: string }) {
  const t = useT();
  const [note, setNote] = useState("");
  return (
    <Sheet open={open} onClose={onClose} title={t(`Accept ${who}?`, `${who}-এর অনুরোধ গ্রহণ?`)}>
      <p className="text-sm text-ink-soft">
        {t("You'll both see each other's number. The listing becomes Reserved.", "দুজনেই একে অপরের নম্বর দেখবেন। বিজ্ঞাপনটি সংরক্ষিত হবে।")}
      </p>
      <MessageField value={note} onChange={setNote} label={t("Meet-up note (optional)", "দেখা করার তথ্য (ঐচ্ছিক)")} />
      <Button size="lg" className="mt-6 w-full" onClick={() => onAccept(note)}>
        {t("Accept", "গ্রহণ করুন")}
      </Button>
    </Sheet>
  );
}

/** Seller counters an offer. */
export function CounterSheet({ open, onClose, onCounter, asking, offered }: { open: boolean; onClose: () => void; onCounter: (n: number) => void; asking: number; offered: number }) {
  const t = useT();
  const taka = useTaka();
  const [price, setPrice] = useState(round10((asking + offered) / 2));
  const bad = price <= offered || price > asking;
  return (
    <Sheet open={open} onClose={onClose} title={t("Counter offer", "পাল্টা দাম")}>
      <p className="mb-4 text-sm text-ink-soft">
        {t(`They offered ${taka(offered)} · you ask ${taka(asking)}`, `প্রস্তাব ${taka(offered)} · আপনার দাম ${taka(asking)}`)}
      </p>
      <Field label={t("Counter price (৳)", "পাল্টা দাম (৳)")} error={bad ? t("Between their offer and your price", "প্রস্তাব ও আপনার দামের মাঝে") : undefined}>
        {(a) => (
          <input
            {...a}
            type="number"
            inputMode="numeric"
            value={price || ""}
            onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
            className={`${field} text-lg font-semibold tabular-nums`}
          />
        )}
      </Field>
      <Button size="lg" className="mt-6 w-full" disabled={bad} onClick={() => onCounter(price)}>
        {t(`Counter at ${taka(price)}`, `${taka(price)} পাল্টা দাম পাঠান`)}
      </Button>
    </Sheet>
  );
}

/** 1–5 stars for the other party. */
export function RateSheet({ open, onClose, onRate, who }: { open: boolean; onClose: () => void; onRate: (n: number) => void; who: string }) {
  const t = useT();
  const num = useNum();
  const [v, setV] = useState(0);
  return (
    <Sheet open={open} onClose={onClose} title={t(`Rate ${who}`, `${who}-কে রেটিং দিন`)}>
      <div role="radiogroup" aria-label={t("Rating", "রেটিং")} className="flex justify-center gap-1 py-2 text-gold">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={v === i}
            aria-label={t(`${i} stars`, `${num(i)} তারা`)}
            onClick={() => setV(i)}
            className="grid size-12 place-items-center rounded-full transition-transform hover:scale-110"
          >
            <Star size={36} fill={v >= i ? "currentColor" : "none"} strokeWidth={v >= i ? 0 : 1.5} aria-hidden />
          </button>
        ))}
      </div>
      <Button size="lg" className="mt-4 w-full" disabled={!v} onClick={() => onRate(v)}>
        {t("Submit", "জমা দিন")}
      </Button>
    </Sheet>
  );
}
