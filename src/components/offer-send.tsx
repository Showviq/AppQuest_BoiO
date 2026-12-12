"use client";

import { Send } from "lucide-react";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Counter, PageTitle, Stat, textareaField } from "@/components/ui";
import { OFFER_SMS_PRICE_BDT } from "@/lib/limits";

/** Admin: one offer SMS to every opted-in member. Each recipient pays ৳2, so it asks first. */
export function OfferSend() {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const [info, setInfo] = useState<{ audience: number; available: boolean; maxChars: number } | null>(null);
  const [text, setText] = useState("");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/admin/offers")
      .then((r) => (r.ok ? r.json() : null))
      .then(setInfo)
      .catch(() => {});
  }, []);

  const send = async () => {
    setBusy(true);
    const r = await meApi("POST", "/api/admin/offers", { message: text.trim() });
    setBusy(false);
    setAsk(false);
    if (!r.ok) return toast(r.error ?? t("Not sent", "পাঠানো হয়নি"), "error");
    toast(t(`Sent ${n(Number(r.data?.sent ?? 0))}, failed ${n(Number(r.data?.failed ?? 0))}`, `পাঠানো ${n(Number(r.data?.sent ?? 0))}, ব্যর্থ ${n(Number(r.data?.failed ?? 0))}`), "success");
    setText("");
  };

  const max = info?.maxChars ?? 70;
  const audience = info?.audience ?? 0;
  return (
    <>
      <PageTitle>{t("Offers by SMS", "SMS-এ অফার")}</PageTitle>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Stat value={n(audience)} label={t("Opted in", "সম্মত")} />
        <Stat value={`৳${n(audience * OFFER_SMS_PRICE_BDT)}`} label={t("Readers pay in total", "পাঠকদের মোট খরচ")} />
      </div>
      <textarea className={textareaField} maxLength={max} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("Message", "বার্তা")} />
      <Counter value={text} max={max} />
      <Button className="mt-4 w-full" disabled={!info?.available || !text.trim() || audience === 0} onClick={() => setAsk(true)}>
        <Send size={18} aria-hidden /> {t("Send", "পাঠান")}
      </Button>
      {info && !info.available && <p className="mt-2 text-sm text-ink-soft">{t("SMS is not configured.", "SMS চালু নেই।")}</p>}
      <Sheet open={ask} onClose={() => setAsk(false)} title={t("Send offer", "অফার পাঠান")}>
        <p className="text-ink">
          {t(
            `${n(audience)} readers, ৳${n(OFFER_SMS_PRICE_BDT)} each. One send an hour.`,
            `${n(audience)} জন পাঠক, প্রত্যেকে ৳${n(OFFER_SMS_PRICE_BDT)}। ঘণ্টায় একবার।`,
          )}
        </p>
        <Button className="mt-5 w-full" loading={busy} onClick={send}>
          {t("Send", "পাঠান")}
        </Button>
      </Sheet>
    </>
  );
}
