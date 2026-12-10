"use client";

import { BadgeCheck, Coins, Megaphone, Store, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { publisherPlans, roleLabel, roleLabelBn, usePartner, type PlanId } from "@/components/partner-store";
import { Sheet } from "@/components/sheet";
import { Analytics, Campaigns, Inventory, Releases } from "@/components/studio/dashboard";
import { StudioPosts } from "@/components/studio/studio-posts";
import { StudioWorks } from "@/components/studio/studio-works";
import { useAuthorPosts } from "@/components/social/author-posts";
import { useToast } from "@/components/toast";
import { Accordion, BackButton, Badge, Button, Card, Field, PageTitle, Skeleton, Tabs, buttonClass, field } from "@/components/ui";
import { books } from "@/lib/mock-data";

/** Studio tabs (D-027). */
type StudioTab = "overview" | "works" | "posts" | "events" | "promotions" | "insights";

export default function Studio() {
  const p = usePartner();
  const toast = useToast();
  const [tab, setTab] = useState<StudioTab>("overview");
  const { mine } = useAuthorPosts();
  const [plan, setPlan] = useState<PlanId | null>(null);
  const [bookId, setBookId] = useState(books[0].id);
  const [stall, setStall] = useState<string | null>(null);
  const t = useT();
  const n = useNum();
  const { lang } = useLang();

  if (!p.ready)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <Skeleton className="mt-16 h-9 w-1/3" />
        <Skeleton className="mt-6 h-24 rounded-2xl" />
      </div>
    );

  if (p.app?.status !== "approved") {
    return (
      <>
        <BackButton href="/more" />
        <PageTitle>{t("Studio", "স্টুডিও")}</PageTitle>
        <Card className="p-5">
          <p className="flex items-center gap-2 font-medium">
            <BadgeCheck size={18} className="shrink-0 text-forest" aria-hidden /> {t("For verified authors and publishers", "যাচাইকৃত লেখক ও প্রকাশকদের জন্য")}
          </p>
          <Link href="/partner" className={buttonClass("primary", "md", "mt-4")}>
            {p.app ? t("See application", "আবেদন দেখুন") : t("Apply", "আবেদন করুন")}
          </Link>
        </Card>
      </>
    );
  }

  const { role, name } = p.app;
  const isPub = role === "publisher";
  const chosen = publisherPlans.find((x) => x.id === plan);
  const tabs: { id: StudioTab; label: string }[] = [
    { id: "overview", label: t("Overview", "সারসংক্ষেপ") },
    { id: "works", label: t("Works", "বই") },
    { id: "posts", label: t("Posts", "পোস্ট") },
    { id: "events", label: t("Events & stall", "ইভেন্ট ও স্টল") },
    { id: "promotions", label: t("Promotions", "প্রচার") },
    { id: "insights", label: t("Insights", "বিশ্লেষণ") },
  ];

  const stats = isPub
    ? [
        { label: t("Followers", "অনুসারী"), value: n(0), icon: UsersRound },
        { label: t("Promotions", "প্রচার"), value: n(p.plans.length), icon: Megaphone },
        { label: t("Stall", "স্টল"), value: p.stall || "—", icon: Store },
      ]
    : [
        { label: t("Followers", "অনুসারী"), value: n(0), icon: UsersRound },
        { label: t("Posts", "পোস্ট"), value: n(mine.length), icon: Megaphone },
        { label: t("Tips", "টিপস"), value: `৳${n(0)}`, icon: Coins },
      ];

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Studio", "স্টুডিও")}</PageTitle>

      <div className="flex items-center gap-4">
        <div aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-forest font-serif text-2xl text-on-forest">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-1 break-words text-xl font-semibold">
            {name} <BadgeCheck size={18} className="shrink-0 text-forest" aria-hidden />
            <span className="sr-only">{t("(verified)", "(যাচাইকৃত)")}</span>
          </p>
          <p className="text-sm text-ink-soft">{t(roleLabel[role], roleLabelBn[role])}</p>
        </div>
      </div>


      <div className="mt-6">
        <Tabs label={t("Studio", "স্টুডিও")} value={tab} onChange={setTab} tabs={tabs} />
      </div>

      {tab === "overview" && (
        <>
          <dl className="grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface py-4 text-center shadow-xs">
            {stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col-reverse px-1">
                <dt className="flex items-center justify-center gap-1 text-xs text-ink-soft">
                  <s.icon size={12} aria-hidden /> {s.label}
                </dt>
                <dd className="truncate text-2xl font-semibold tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
          {isPub ? (
            <section className="mt-6">
              <h2 className="mb-1 font-semibold">{t("Inventory", "মজুদ")}</h2>
              <Inventory />
            </section>
          ) : (
            <div className="mt-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
              <Accordion title={t("Tips", "টিপস")} meta="CaaS">
                <p>{t("Readers tip ৳2 / ৳5 / ৳10 from mobile balance. Boi-O keeps 15%.", "পাঠকেরা মোবাইল ব্যালেন্স থেকে ৳২ / ৳৫ / ৳১০ টিপ দেন। বই-ও রাখে ১৫%।")}</p>
                <p className="mt-2 text-sm">{t("Opens when Applink CaaS is live.", "Applink CaaS চালু হলে খুলবে।")}</p>
              </Accordion>
            </div>
          )}
        </>
      )}

      {tab === "works" && <StudioWorks />}
      {tab === "posts" && <StudioPosts />}

      {tab === "events" && (
        <>
          {isPub && (
            <div className="mb-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
              <Accordion title={t("Boi Mela stall", "বইমেলার স্টল")} meta={p.stall}>
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!stall?.trim()) return;
                    p.setStall(stall.trim());
                    toast(t("Stall saved", "স্টল সংরক্ষিত"), "success");
                  }}
                >
                  <Field label={t("Stall number", "স্টল নম্বর")} className="min-w-0 flex-1">
                    {(a) => (
                      <input
                        {...a}
                        className={field}
                        placeholder={t("e.g. Stall 214", "যেমন Stall 214")}
                        autoComplete="off"
                        value={stall ?? p.stall ?? ""}
                        onChange={(e) => setStall(e.target.value)}
                      />
                    )}
                  </Field>
                  <Button type="submit" className="h-12 shrink-0" disabled={!(stall ?? p.stall ?? "").trim()}>
                    {t("Save", "সংরক্ষণ")}
                  </Button>
                </form>
                <p className="mt-2 text-sm">{t("Shown on the Boi Mela page.", "বইমেলা পাতায় দেখানো হয়।")}</p>
              </Accordion>
            </div>
          )}
          <h2 className="mb-1 font-semibold">{t("Releases and launches", "প্রকাশ ও উন্মোচন")}</h2>
          <Releases />
        </>
      )}

      {tab === "promotions" && (
        <>
          {isPub && (
            <div className="mb-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
              <Accordion title={t("Promote", "প্রচার করুন")} meta={t("Invoice", "ইনভয়েস")}>
                <ul className="grid gap-3">
                  {publisherPlans.map((x) => (
                    <li key={x.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="font-semibold text-ink">{t(x.name, x.nameBn ?? x.name)}</span>
                        <span className="text-sm tabular-nums">{t(x.price, x.priceBn ?? x.price)}</span>
                      </div>
                      <ul className="mt-1 list-disc pl-5 text-sm">
                        {x.perks.map((k, i) => (
                          <li key={k}>{t(k, x.perksBn?.[i] ?? k)}</li>
                        ))}
                      </ul>
                      <Button variant="outline" size="sm" className="mt-3" onClick={() => setPlan(x.id)}>
                        {t("Request", "অনুরোধ")}
                      </Button>
                    </li>
                  ))}
                </ul>
                {p.plans.length > 0 && (
                  <ul className="mt-4 divide-y divide-line text-sm">
                    {p.plans.map((r) => (
                      <li key={r.at} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="min-w-0 text-ink">
                          {(() => {
                            const pl = publisherPlans.find((x) => x.id === r.plan);
                            return pl ? t(pl.name, pl.nameBn ?? pl.name) : null;
                          })()}
                          {r.bookId &&
                            ` · ${(() => {
                              const b = books.find((x) => x.id === r.bookId);
                              return lang === "bn" ? b?.title : b?.titleAlt;
                            })()}`}
                        </span>
                        <Badge tone="gold">{t("Invoice requested", "ইনভয়েস চাওয়া হয়েছে")}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Accordion>
            </div>
          )}
          <h2 className="mb-1 font-semibold">{t("Campaigns", "ক্যাম্পেইন")}</h2>
          <Campaigns />
        </>
      )}

      {tab === "insights" && <Analytics />}
      {(tab === "overview" || tab === "events" || tab === "promotions" || tab === "insights") && (
        <p className="mt-6 text-center text-xs text-ink-soft">{t("Demo data", "ডেমো তথ্য")}</p>
      )}

      <Sheet open={plan !== null} onClose={() => setPlan(null)} title={chosen ? t(chosen.name, chosen.nameBn ?? chosen.name) : ""}>
        {chosen && (
          <>
            <p className="text-2xl font-semibold">{t(chosen.price, chosen.priceBn ?? chosen.price)}</p>
            {chosen.id === "boost" && (
              <Field label={t("Book", "বই")} className="mt-4">
                {(a) => (
                  <select {...a} className={field} value={bookId} onChange={(e) => setBookId(e.target.value)}>
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {lang === "bn" ? b.title : b.titleAlt}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <p className="mt-3 text-sm text-ink-soft">{t("We email an invoice. Starts after payment.", "আমরা ইমেইলে ইনভয়েস পাঠাই। পেমেন্টের পর শুরু হবে।")}</p>
            <Button
              size="lg"
              className="mt-6 w-full"
              onClick={() => {
                p.requestPlan(chosen.id, chosen.id === "boost" ? bookId : undefined);
                setPlan(null);
                toast(t("Invoice requested", "ইনভয়েস চাওয়া হয়েছে"), "success");
              }}
            >
              {t("Request invoice", "ইনভয়েস চান")}
            </Button>
          </>
        )}
      </Sheet>
    </>
  );
}
