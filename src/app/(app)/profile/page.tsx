"use client";

import { BadgeCheck, ChevronRight, Crown, LogOut, MapPin, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useLibrary } from "@/components/library-store";
import { usePartner } from "@/components/partner-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Accordion, Badge, Button, CountUp, Hero, PageTitle, Skeleton, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getPerson } from "@/lib/mock/people";

type Me = { id: string; name: string | null; phone: string; subscriptionStatus: string; profileComplete: boolean };
type Theme = "system" | "light" | "dark";
const statusText = { pending: "Under review", approved: "Verified", rejected: "Not approved" };
const statusTone = { pending: "gold", approved: "forest", rejected: "danger" } as const;

export default function Profile() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [proOpen, setProOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
  const [signingOut, setSigningOut] = useState(false);
  const { library } = useLibrary();
  const toast = useToast();
  const partner = usePartner();

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setMe(d.user))
      .catch(() => setMe(null));
    try {
      setTheme((localStorage.getItem("boio-theme") as Theme) || "system");
    } catch {}
  }, []);

  const applyTheme = (t: Theme) => {
    setTheme(t);
    try {
      if (t === "system") {
        localStorage.removeItem("boio-theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("boio-theme", t);
        document.documentElement.dataset.theme = t;
      }
    } catch {}
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMe(null);
      toast("Signed out", "success");
    } catch {
      toast("Couldn't sign out. Try again.", "error");
    } finally {
      setSigningOut(false);
    }
  };

  const entries = Object.entries(library);
  const stats = [
    { label: "Read", value: entries.filter(([, e]) => e.shelf === "read").length },
    { label: "Reading", value: entries.filter(([, e]) => e.shelf === "reading").length },
    { label: "Pages", value: entries.reduce((n, [, e]) => n + e.page, 0) },
  ];
  const favourites = entries
    .filter(([, e]) => e.rating)
    .sort(([, a], [, b]) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 4)
    .map(([id]) => getBook(id))
    .filter((b) => b !== undefined);

  const demo = getPerson("me")!; // bio/location/cover are demo data until the profile API stores them

  if (me === undefined) {
    return (
      <div role="status" aria-label="Loading" className="flex flex-col gap-4 pt-2">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <>
      <PageTitle
        action={
          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <Settings size={22} aria-hidden />
          </Link>
        }
      >
        Profile
      </PageTitle>

      {me ? (
        <>
          <Hero
            background={demo.cover}
            avatar={
              <span aria-hidden className="grid size-20 place-items-center rounded-full bg-forest font-serif text-3xl text-on-forest shadow-lg ring-4 ring-bg">
                {(me.name ?? "B").charAt(0).toUpperCase()}
              </span>
            }
            actions={
              <Link href="/u/me" className={buttonClass("outline", "md", "gap-1 pr-3 text-sm")}>
                Public profile <ChevronRight size={16} className="text-ink-soft" aria-hidden />
              </Link>
            }
          />
          <h2 className="mt-3 break-words text-2xl font-semibold tracking-tight">{me.name ?? "Reader"}</h2>
          <p className="flex items-center gap-1 text-sm text-ink-soft">
            {me.phone} <BadgeCheck size={14} className="text-forest" aria-hidden />
            <span className="sr-only">Verified</span>
          </p>
          <p className="mt-2 break-words">{demo.bio}</p>
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
            <MapPin size={14} aria-hidden /> {demo.location}
          </p>
        </>
      ) : (
        <div className="rounded-2xl bg-forest p-6 text-on-forest shadow-sm">
          <h2 className="font-serif text-2xl">Save your reading</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/join"
              className="inline-flex min-h-11 items-center rounded-full bg-on-forest px-5 font-semibold text-forest shadow-sm transition hover:brightness-95"
            >
              Join
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-full border border-on-forest/40 px-5 font-semibold transition-colors hover:border-on-forest hover:bg-on-forest/10"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface py-4 text-center shadow-xs">
        {stats.map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col-reverse">
            <dt className="text-xs text-ink-soft">{s.label}</dt>
            <dd className="text-2xl font-semibold">
              <CountUp value={s.value} />
            </dd>
          </div>
        ))}
      </dl>

      {favourites.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">Favourites</h2>
          <ul className="grid grid-cols-4 gap-3 sm:grid-cols-5">
            {favourites.map((b) => (
              <li key={b.id}>
                <Link href={`/book/${b.id}`} className="block rounded-md transition-transform duration-200 hover:-translate-y-0.5">
                  <BookCover book={b} size="sm" fill />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title="Boi-O Pro" meta={<Crown size={16} className="text-gold" aria-hidden />}>
          <ul className="list-disc pl-5">
            <li>Reading stats</li>
            <li>Boi Mela wishlist & budget</li>
            <li>Daily quote by SMS</li>
          </ul>
          <Button className="mt-4" onClick={() => setProOpen(true)}>
            See plan
          </Button>
        </Accordion>
        <Accordion
          title="Authors & Publishers"
          meta={
            partner.app ? <Badge tone={statusTone[partner.app.status]}>{statusText[partner.app.status]}</Badge> : undefined
          }
        >
          <div className="flex flex-wrap gap-3">
            <Link href={partner.app?.status === "approved" ? "/studio" : "/partner"} className={buttonClass("primary")}>
              {partner.app?.status === "approved" ? "Open Studio" : partner.app ? "See application" : "Apply"}
            </Link>
          </div>
        </Accordion>
        <Accordion title="Appearance">
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
            {(["system", "light", "dark"] as Theme[]).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                onClick={() => applyTheme(t)}
                className={`h-11 rounded-xl border text-sm capitalize transition-colors ${
                  theme === t
                    ? "border-forest bg-forest-soft font-semibold text-forest"
                    : "border-line text-ink hover:border-line-strong hover:bg-surface-2"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </Accordion>
        {me && (
          <Accordion title="Account">
            <Button variant="ghost" className="-ml-3 text-danger hover:bg-danger-soft" onClick={signOut} loading={signingOut}>
              {!signingOut && <LogOut size={18} aria-hidden />} Sign out
            </Button>
          </Accordion>
        )}
      </div>

      <Sheet open={proOpen} onClose={() => setProOpen(false)} title="Boi-O Pro">
        <p className="text-3xl font-semibold">
          ৳30 <span className="text-base font-normal text-ink-soft">/ month</span>
        </p>
        <p className="mt-1 text-sm text-ink-soft">From your mobile balance. Cancel anytime.</p>
        <Button className="mt-5 w-full" disabled>
          Coming soon
        </Button>
      </Sheet>
    </>
  );
}
