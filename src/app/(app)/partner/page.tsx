"use client";

import { BadgeCheck, ChevronRight, Clock, Feather, Landmark, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { usePartner, roleLabel, roleLabelBn, type PartnerRole } from "@/components/partner-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Accordion, BackButton, Button, Card, Field, PageTitle, Skeleton, buttonClass, field } from "@/components/ui";
import { PARTNER_PROOF, fits } from "@/lib/limits";

type Pair = [string, string];
const roles: { role: PartnerRole; icon: typeof Feather; blurb: Pair; nameLabel: Pair; proofLabel: Pair }[] = [
  {
    role: "author",
    icon: Feather,
    blurb: ["Profile, posts, tips", "প্রোফাইল, পোস্ট, টিপস"],
    nameLabel: ["Pen name", "ছদ্মনাম"],
    proofLabel: ["ISBN of a published book", "প্রকাশিত বইয়ের ISBN"],
  },
  {
    role: "publisher",
    icon: Landmark,
    blurb: ["Catalog, stall, promotions", "ক্যাটালগ, স্টল, প্রচার"],
    nameLabel: ["Publishing house", "প্রকাশনা সংস্থা"],
    proofLabel: ["Trade licence no.", "ট্রেড লাইসেন্স নং"],
  },
];

export default function Partner() {
  const p = usePartner();
  const toast = useToast();
  const t = useT();
  const { lang } = useLang();
  const rl = (r: PartnerRole) => (lang === "bn" ? roleLabelBn[r] : roleLabel[r]);
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [form, setForm] = useState<PartnerRole | null>(null);
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [proof, setProof] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setSignedIn(Boolean(d.user)))
      .catch(() => setSignedIn(false));
  }, []);

  if (signedIn === undefined || !p.ready) {
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <Skeleton className="mt-16 h-9 w-2/3" />
        <Skeleton className="mt-6 h-24 rounded-2xl" />
      </div>
    );
  }

  const meta = form ? roles.find((r) => r.role === form)! : null;
  const nameOk = name.trim().length >= 2;
  const linkOk = /^https?:\/\/\S+\.\S+/.test(link.trim());
  const proofOk = fits(proof, PARTNER_PROOF.max, PARTNER_PROOF.min);
  const valid = nameOk && linkOk && proofOk;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !valid) return;
    p.apply({ role: form, name: name.trim(), link: link.trim(), proof: proof.trim() });
    setForm(null);
    toast(t("Application sent", "আবেদন পাঠানো হয়েছে"), "success");
  };

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Authors & Publishers", "লেখক ও প্রকাশক")}</PageTitle>

      {!signedIn ? (
        <Card className="p-5">
          <p className="font-medium">{t("Sign in with your phone first", "আগে ফোন দিয়ে সাইন ইন করুন")}</p>
          <p className="mt-1 text-sm text-ink-soft">{t("One Boi-O account for reading and publishing.", "পড়া ও প্রকাশের জন্য একটাই বই-ও অ্যাকাউন্ট।")}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/join" className={buttonClass("primary", "md")}>
              {t("Join", "যোগ দিন")}
            </Link>
            <Link href="/login" className={buttonClass("outline", "md")}>
              {t("Sign in", "সাইন ইন")}
            </Link>
          </div>
        </Card>
      ) : !p.app ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {roles.map(({ role, icon: Icon, blurb }) => (
            <li key={role}>
              <button
                onClick={() => {
                  setForm(role);
                  setName("");
                  setLink("");
                  setProof("");
                }}
                className="card-hover flex h-full w-full items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-xs"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
                  <Icon size={22} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {t(`I'm ${role === "author" ? "an" : "a"} ${roleLabel[role]}`, `আমি ${roleLabelBn[role]}`)}
                  </span>
                  <span className="text-sm text-ink-soft">{t(...blurb)}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <StatusCard />
      )}

      <div className="mt-8 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("How verification works", "যাচাই কীভাবে হয়")}>
          <ol className="list-decimal pl-5">
            <li>{t("Apply with proof", "প্রমাণসহ আবেদন করুন")}</li>
            <li>{t("Our team checks it (1–3 days)", "আমাদের দল যাচাই করে (১–৩ দিন)")}</li>
            <li>{t("Approved: badge + Studio", "অনুমোদিত: ব্যাজ + স্টুডিও")}</li>
          </ol>
          <p className="mt-2">{t("Paid plans never buy a badge.", "টাকা দিয়ে ব্যাজ কেনা যায় না।")}</p>
        </Accordion>
      </div>

      <Sheet open={form !== null} onClose={() => setForm(null)} title={meta ? t(`Apply as ${roleLabel[meta.role]}`, `${roleLabelBn[meta.role]} হিসেবে আবেদন`) : ""}>
        {meta && (
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <Field label={t(...meta.nameLabel)} error={name && !nameOk ? t("At least 2 characters", "অন্তত ২টি অক্ষর") : undefined}>
              {(a) => (
                <input
                  {...a}
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete={meta.role === "publisher" ? "organization" : "nickname"}
                  required
                />
              )}
            </Field>
            <Field
              label={t("Official link", "অফিশিয়াল লিংক")}
              error={link && !linkOk ? t("Use a full link, e.g. https://example.com", "পূর্ণ লিংক দিন, যেমন https://example.com") : undefined}
            >
              {(a) => (
                <input
                  {...a}
                  className={field}
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  placeholder="https://"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  required
                />
              )}
            </Field>
            <Field label={t(...meta.proofLabel)} error={proof && !proofOk ? t("At least 4 characters", "অন্তত ৪টি অক্ষর") : undefined}>
              {(a) => (
                <input
                  {...a}
                  className={field}
                  value={proof}
                  maxLength={PARTNER_PROOF.max}
                  onChange={(e) => setProof(e.target.value)}
                  autoComplete="off"
                  required
                />
              )}
            </Field>
            <Button type="submit" size="lg" className="mt-2" disabled={!valid}>
              {t("Send for review", "যাচাইয়ের জন্য পাঠান")}
            </Button>
          </form>
        )}
      </Sheet>
    </>
  );

  function StatusCard() {
    const a = p.app!;
    const view = {
      pending: { icon: Clock, title: t("Under review", "যাচাই চলছে"), tone: "text-gold" },
      approved: { icon: BadgeCheck, title: t("Verified", "যাচাইকৃত"), tone: "text-forest" },
      rejected: { icon: XCircle, title: t("Not approved", "অনুমোদিত হয়নি"), tone: "text-danger" },
    }[a.status];
    const Icon = view.icon;
    return (
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <Icon size={28} className={`shrink-0 ${view.tone}`} aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold">{view.title}</p>
            <p className="text-sm text-ink-soft">
              {rl(a.role)} · {a.name}
            </p>
          </div>
        </div>
        {a.status === "rejected" && a.reason && <p className="mt-3 text-sm text-ink-soft">{a.reason}</p>}
        <div className="mt-4 flex flex-wrap gap-3">
          {a.status === "approved" && (
            <Link href="/studio" className={buttonClass("primary", "md")}>
              {t("Open Studio", "স্টুডিও খুলুন")}
            </Link>
          )}
          {a.status === "pending" && (
            <Link href="/admin/verify" className={buttonClass("outline", "md", "text-sm")}>
              {t("Review as admin (demo)", "অ্যাডমিন হিসেবে যাচাই (ডেমো)")}
            </Link>
          )}
          {a.status !== "approved" && (
            <Button variant="ghost" onClick={p.withdraw}>
              {a.status === "rejected" ? t("Apply again", "আবার আবেদন") : t("Withdraw", "প্রত্যাহার")}
            </Button>
          )}
        </div>
      </Card>
    );
  }
}
