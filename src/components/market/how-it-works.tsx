"use client";

import { HandCoins, Phone, Send, Star } from "lucide-react";
import { useNum, useT } from "@/components/i18n";
import { Accordion } from "@/components/ui";

/** Four-step explainer, collapsed by default. */
export function HowItWorks() {
  const t = useT();
  const num = useNum();
  const steps = [
    { icon: Send, text: t("Buy at the price, or offer your own", "দামে কিনুন, বা নিজের দাম প্রস্তাব করুন") },
    { icon: Phone, text: t("Seller accepts: you get their number", "বিক্রেতা রাজি হলে নম্বর পাবেন") },
    { icon: HandCoins, text: t("Meet or get delivery · pay cash or bKash", "দেখা করুন বা ডেলিভারি · নগদ বা বিকাশে দিন") },
    { icon: Star, text: t("Mark it done and rate each other", "সম্পন্ন করুন, একে অপরকে রেটিং দিন") },
  ];
  return (
    <div className="mb-4 rounded-2xl border border-line bg-surface px-4 shadow-xs">
      <Accordion title={t("How it works", "কীভাবে কাজ করে")}>
        <ol className="grid gap-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
                <s.icon size={18} aria-hidden />
                <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-forest text-2xs font-semibold text-on-forest">
                  {num(i + 1)}
                </span>
              </span>
              <span className="text-sm text-ink">{s.text}</span>
            </li>
          ))}
        </ol>
      </Accordion>
    </div>
  );
}
