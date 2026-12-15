"use client";

import { CheckCircle2, Coins, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { Button, buttonClass, field } from "@/components/ui";
import { TIP_AMOUNTS_BDT } from "@/lib/limits";

type Tip = { id: string; state: string; amount: number; triesLeft: number; error?: string };

/** What the reader sees for each state the server reports. */
const DONE = new Set(["charged", "partial", "failed", "expired", "unknown"]);

async function call(path: string, body?: unknown): Promise<{ ok: boolean; tip?: Tip; error?: string }> {
  try {
    const r = await fetch(path, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: typeof d.error === "string" ? d.error : undefined };
    return { ok: true, tip: d as Tip };
  } catch {
    return { ok: false };
  }
}

/**
 * Tip an author from mobile balance (Applink CaaS, D-042): pick ৳2/5/10, see exactly what will be
 * charged, get a code by SMS, type it. Paid only when Applink's charging notification says so.
 */
export function TipSheet({ open, onClose, personId, name }: { open: boolean; onClose: () => void; personId: string; name: string }) {
  const t = useT();
  const n = useNum();
  const me = useMe();
  const [amount, setAmount] = useState<number | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setAmount(null);
    setTip(null);
    setOtp("");
    setError("");
  };
  const close = () => {
    onClose();
    if (!tip || DONE.has(tip.state)) reset();
  };

  // After the code: wait for Applink's charging notification (the only "paid").
  useEffect(() => {
    if (tip?.state !== "verified") return;
    let tries = 0;
    const id = setInterval(async () => {
      const r = await call(`/api/tips/${tip.id}`);
      if (r.tip && r.tip.state !== "verified") setTip(r.tip);
      if (++tries >= 20) clearInterval(id);
    }, 2000);
    return () => clearInterval(id);
  }, [tip?.id, tip?.state]);

  const start = async () => {
    if (!amount) return;
    setBusy(true);
    setError("");
    const r = await call("/api/tips", { personId, amount });
    setBusy(false);
    if (!r.ok || !r.tip) return setError(r.error ?? t("Couldn't start the tip. Nothing was charged.", "টিপ শুরু করা যায়নি। কোনো টাকা কাটা হয়নি।"));
    setTip(r.tip);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tip || busy) return;
    setBusy(true);
    setError("");
    const r = await call(`/api/tips/${tip.id}/verify`, { otp });
    setBusy(false);
    if (!r.ok || !r.tip) return setError(r.error ?? t("Something went wrong.", "কিছু একটা সমস্যা হয়েছে।"));
    setTip(r.tip);
    setOtp("");
    if (r.tip.error) setError(r.tip.error);
  };

  const body = () => {
    if (me === null)
      return (
        <Link href="/login" className={buttonClass("primary", "md", "w-full")}>
          {t("Sign in to tip", "টিপ দিতে সাইন ইন করুন")}
        </Link>
      );
    if (tip?.state === "charged" || tip?.state === "partial")
      return (
        <div className="flex flex-col items-center gap-2 py-2 text-center">
          <CheckCircle2 size={40} className="text-forest" aria-hidden />
          <p className="text-lg font-semibold text-ink">{t(`৳${n(tip.amount)} sent`, `৳${n(tip.amount)} পাঠানো হয়েছে`)}</p>
          <Button variant="ghost" onClick={close}>
            {t("Done", "ঠিক আছে")}
          </Button>
        </div>
      );
    if (tip && DONE.has(tip.state))
      return (
        <div className="flex flex-col gap-3 text-center">
          <p className="text-ink">
            {tip.state === "unknown"
              ? t("No answer from the operator yet. If it was charged, it will show here.", "অপারেটর থেকে এখনো উত্তর আসেনি। টাকা কাটা হলে এখানে দেখাবে।")
              : t("Not charged.", "টাকা কাটা হয়নি।")}
          </p>
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button variant="outline" onClick={reset}>
            {t("Start again", "আবার শুরু করুন")}
          </Button>
        </div>
      );
    if (tip?.state === "verified")
      return (
        <p className="flex items-center justify-center gap-2 py-4 text-ink" role="status">
          <Coins size={18} aria-hidden /> {t("Confirming with the operator…", "অপারেটরের সাথে নিশ্চিত করা হচ্ছে…")}
        </p>
      );
    if (tip?.state === "otp_sent")
      return (
        <form onSubmit={verify} className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-ink">
            <Smartphone size={18} aria-hidden /> {t("Enter the code sent by SMS", "SMS-এ আসা কোডটি লিখুন")}
          </p>
          <input
            className={field}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            aria-label={t("Code", "কোড")}
            autoFocus
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" loading={busy} disabled={otp.length < 4}>
            {t(`Pay ৳${n(tip.amount)}`, `৳${n(tip.amount)} দিন`)}
          </Button>
        </form>
      );
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label={t("Amount", "পরিমাণ")}>
          {TIP_AMOUNTS_BDT.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={amount === v}
              onClick={() => setAmount(v)}
              className={`h-14 rounded-2xl border text-lg font-semibold transition ${amount === v ? "border-forest bg-forest-soft text-ink" : "border-line-strong/60 text-ink-soft hover:border-forest"}`}
            >
              ৳{n(v)}
            </button>
          ))}
        </div>
        {amount && (
          <p className="text-sm text-ink-soft">
            {t(
              `৳${n(amount)} from your mobile balance, once. VAT, SD and SC may be added. You confirm with a code by SMS.`,
              `আপনার মোবাইল ব্যালেন্স থেকে একবার ৳${n(amount)}। ভ্যাট, এসডি ও এসসি যোগ হতে পারে। SMS-এ আসা কোড দিয়ে নিশ্চিত করবেন।`
            )}
          </p>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button onClick={start} loading={busy} disabled={!amount || me === undefined}>
          {t("Send code", "কোড পাঠান")}
        </Button>
      </div>
    );
  };

  return (
    <Sheet open={open} onClose={close} title={t(`Tip ${name}`, `${name}-কে টিপ`)}>
      {body()}
    </Sheet>
  );
}
