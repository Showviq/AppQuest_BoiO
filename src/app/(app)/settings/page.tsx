"use client";

import { Download, KeyRound, LogOut, Pencil, UserX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LangToggle, useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { type MeUser, setMe, useMe } from "@/components/me-store";
import { type A11y, type Motion, type TextSize, a11yDefaults, applyA11y, loadA11y } from "@/components/settings/a11y";
import { Sheet } from "@/components/sheet";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, BackButton, Badge, Button, EmptyState, Field, PageTitle, PasswordInput, Skeleton, Switch, buttonClass } from "@/components/ui";
import { blockedDemo } from "@/lib/mock/people";
import { clearMyState, meApi } from "@/components/me-data";
import { refreshReaders } from "@/components/social/readers-store";

type Theme = "system" | "light" | "dark";
const memberLabel = {
  active: ["Active", "চালু", "forest"],
  pending: ["Activating", "চালু হচ্ছে", "gold"],
  blocked: ["Payment failed", "পেমেন্ট হয়নি", "danger"],
  inactive: ["Not active", "চালু নেই", "neutral"],
} as const;
const FREQ: Record<string, readonly [string, string]> = {
  daily: ["day", "দিন"],
  weekly: ["week", "সপ্তাহ"],
  monthly: ["month", "মাস"],
  yearly: ["year", "বছর"],
};
const sizes: { id: TextSize; label: string; bn: string }[] = [
  { id: "sm", label: "S", bn: "ছোট" },
  { id: "md", label: "M", bn: "মাঝারি" },
  { id: "lg", label: "L", bn: "বড়" },
  { id: "xl", label: "XL", bn: "খুব বড়" },
];

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-11 rounded-xl border text-sm capitalize transition-colors ${
            value === o.id
              ? "border-forest bg-forest-soft font-semibold text-forest"
              : "border-line text-ink hover:border-line-strong hover:bg-surface-2"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function Settings() {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const me = useMe();
  const myId = me === undefined ? undefined : (me?.id ?? null);
  const [offers, setOffers] = useState<{ on: boolean; price: number; available: boolean } | null>(null);
  const [offerAsk, setOfferAsk] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const social = useSocial();
  const { library, logs } = useLibrary();
  const [a11y, setA11y] = useState<A11y>(a11yDefaults);
  const [theme, setTheme] = useState<Theme>("system");
  const [blocked, setBlocked] = useState<{ handle: string; name: string }[]>([]);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [signingOut, setSigningOut] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const pwShort = pw.next.length > 0 && pw.next.length < 8;

  useEffect(() => {
    setA11y(loadA11y());
    try {
      setTheme((localStorage.getItem("boio-theme") as Theme) || "system");
    } catch {}
  }, []);

  useEffect(() => {
    // Signed out: the sample list. Signed in: the people I really blocked.
    if (myId === undefined) return;
    if (myId === null) return setBlocked(blockedDemo);
    setBlocked([]);
    fetch("/api/me/offers")
      .then((r) => (r.ok ? r.json() : null))
      .then(setOffers)
      .catch(() => {});
    fetch("/api/me/follows")
      .then((r) => r.json())
      .then((b) => setBlocked(Array.isArray(b.blocked) ? b.blocked : []))
      .catch(() => {});
  }, [myId]);

  const cancelMembership = async () => {
    setCancelling(true);
    setCancelError("");
    try {
      const res = await fetch("/api/subscription/cancel", { method: "POST" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setMe(d.user);
      setCancelOpen(false);
      toast(t("Membership cancelled", "মেম্বারশিপ বাতিল হয়েছে"), "success");
    } catch {
      setCancelError(t("Not cancelled yet. Please try again.", "এখনো বাতিল হয়নি। আবার চেষ্টা করুন।"));
    } finally {
      setCancelling(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwBusy || !pw.current || pw.next.length < 8) return;
    setPwBusy(true);
    setPwError("");
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pw),
      });
      if (!res.ok) {
        const { code } = await res.json().catch(() => ({}));
        setPwError(
          code === "current"
            ? t("Current password is wrong.", "বর্তমান পাসওয়ার্ড ভুল।")
            : code === "limit"
              ? t("Too many attempts. Try again in 15 minutes.", "অনেকবার চেষ্টা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।")
              : code === "session"
                ? t("Sign in first.", "আগে সাইন ইন করুন।")
                : t("Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।")
        );
        return;
      }
      setPwOpen(false);
      setPw({ current: "", next: "" });
      toast(t("Password updated", "পাসওয়ার্ড আপডেট হয়েছে"), "success");
    } catch {
      setPwError(t("Couldn’t reach Boi-O. Please try again.", "বই-ও-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।"));
    } finally {
      setPwBusy(false);
    }
  };

  const charge = (c: MeUser["charge"]) => {
    if (Number(c.amount) === 0) return t("Free", "ফ্রি");
    const f = FREQ[c.frequency] ?? [c.frequency, c.frequency];
    return `৳${num(c.amount)} / ${t(f[0], f[1])}`;
  };

  const updateA11y = (patch: Partial<A11y>) => {
    const next = { ...a11y, ...patch };
    setA11y(next);
    applyA11y(next);
  };

  const applyTheme = (th: Theme) => {
    setTheme(th);
    try {
      if (th === "system") {
        localStorage.removeItem("boio-theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("boio-theme", th);
        document.documentElement.dataset.theme = th;
      }
    } catch {}
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), library, privateAccount: social.isPrivate, logs }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "boio-my-data.json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast(t("Export downloaded", "এক্সপোর্ট ডাউনলোড হয়েছে"), "success");
  };

  const signOut = async () => {
    setSigningOut(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setSigningOut(false);
    clearMyState();
    setMe(null);
    toast(t("Signed out", "সাইন আউট হয়েছে"), "success");
  };

  return (
    <>
      <BackButton />
      <PageTitle>{t("Settings", "সেটিংস")}</PageTitle>

      <div className="rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Account", "অ্যাকাউন্ট")} defaultOpen>
          <div className="text-ink">
            <Switch
              label={
                <span className="block">
                  <span className="block">{t("Private account", "প্রাইভেট অ্যাকাউন্ট")}</span>
                  <span className="block text-sm text-ink-soft">{t("Followers must be approved", "ফলোয়ারদের অনুমোদন লাগবে")}</span>
                </span>
              }
              checked={social.ready ? social.isPrivate : !!me?.isPrivate}
              onChange={(v) => {
                social.setPrivate(v);
                toast(v ? t("Account is private", "অ্যাকাউন্ট প্রাইভেট") : t("Account is public", "অ্যাকাউন্ট পাবলিক"), "success");
              }}
            />
            {me && (
              <Switch
                label={
                  <span className="block">
                    <span className="block">{t("Show me to other readers", "অন্য পাঠকদের আমাকে দেখান")}</span>
                    <span className="block text-sm text-ink-soft">{t("On book pages and in Readers", "বইয়ের পাতায় ও পাঠক তালিকায়")}</span>
                  </span>
                }
                checked={me.showInReaders}
                onChange={async (on) => {
                  setMe({ ...me, showInReaders: on });
                  const r = await meApi("PATCH", "/api/auth/profile", { showInReaders: on });
                  if (r.ok) return toast(on ? t("You are shown", "আপনাকে দেখানো হবে") : t("You are hidden", "আপনাকে আর দেখানো হবে না"), "success");
                  setMe({ ...me, showInReaders: !on });
                  toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
                }}
              />
            )}
            <div className="flex min-h-12 items-center justify-between gap-4">
              <span>{t("Language", "ভাষা")}</span>
              <LangToggle />
            </div>
          </div>
          <div className="mt-2 flex flex-col items-start">
            {me === undefined ? (
              <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-4 py-3">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-5 w-28" />
              </div>
            ) : me ? (
              <>
                <Link href="/settings/profile" className={buttonClass("ghost", "md", "-ml-3")}>
                  <Pencil size={18} aria-hidden /> {t("Edit profile", "প্রোফাইল সম্পাদনা")}
                </Link>
                <Button variant="ghost" className="-ml-3" onClick={() => setPwOpen(true)}>
                  <KeyRound size={18} aria-hidden /> {t("Change password", "পাসওয়ার্ড বদলান")}
                </Button>
                <Button variant="ghost" className="-ml-3 text-danger hover:bg-danger-soft" onClick={signOut} loading={signingOut}>
                  {!signingOut && <LogOut size={18} aria-hidden />} {t("Sign out", "সাইন আউট")}
                </Button>
              </>
            ) : (
              <Link href="/login" className={buttonClass("primary")}>
                {t("Sign in", "সাইন ইন")}
              </Link>
            )}
          </div>
        </Accordion>

        {me && (
          <Accordion
            title={t("Membership", "মেম্বারশিপ")}
            meta={<Badge tone={memberLabel[me.membership][2]}>{t(memberLabel[me.membership][0], memberLabel[me.membership][1])}</Badge>}
          >
            {me.membership === "inactive" ? (
              <Link href="/join" className={buttonClass("primary")}>
                {t("Join again", "আবার যোগ দিন")}
              </Link>
            ) : (
              <>
                <p className="text-ink">{charge(me.charge)}</p>
                {me.membership === "blocked" && <p>{t("Recharge your balance to continue.", "চালু রাখতে ব্যালেন্স রিচার্জ করুন।")}</p>}
                <Button variant="ghost" className="-ml-3 mt-1 text-danger hover:bg-danger-soft" onClick={() => setCancelOpen(true)}>
                  {t("Cancel membership", "মেম্বারশিপ বাতিল করুন")}
                </Button>
              </>
            )}
          </Accordion>
        )}

        {me && offers?.available && (
          <Accordion title={t("Offers by SMS", "SMS-এ অফার")} meta={offers.on ? <Badge tone="forest">{t("On", "চালু")}</Badge> : undefined}>
            <Switch
              label={t(`Book offers by SMS · ৳${num(offers.price)} each`, `SMS-এ বইয়ের অফার · প্রতিটি ৳${num(offers.price)}`)}
              checked={offers.on}
              onChange={async (on) => {
                if (on) return setOfferAsk(true); // the price is confirmed first
                const r = await meApi("POST", "/api/me/offers", { on: false });
                if (r.ok) setOffers({ ...offers, on: false });
                else toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
              }}
            />
          </Accordion>
        )}

        <Sheet open={offerAsk} onClose={() => setOfferAsk(false)} title={t("Offers by SMS", "SMS-এ অফার")}>
          <p className="text-ink">
            {t(
              `Each offer SMS costs ৳${num(offers?.price ?? 2)} from your mobile balance. Turn off any time.`,
              `প্রতিটি অফার SMS-এর জন্য মোবাইল ব্যালেন্স থেকে ৳${num(offers?.price ?? 2)} কাটা হবে। যেকোনো সময় বন্ধ করা যাবে।`,
            )}
          </p>
          <Button
            className="mt-5 w-full"
            onClick={async () => {
              const r = await meApi("POST", "/api/me/offers", { on: true });
              setOfferAsk(false);
              if (r.ok && offers) setOffers({ ...offers, on: true });
              else toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
            }}
          >
            {t("Turn on", "চালু করুন")}
          </Button>
        </Sheet>

        <Accordion title={t("Blocked users", "ব্লক করা ব্যবহারকারী")} meta={blocked.length || undefined}>
          {blocked.length === 0 ? (
            <EmptyState compact icon={UserX} title={t("No one blocked", "কাউকে ব্লক করা হয়নি")} />
          ) : (
            <ul className="flex flex-col gap-2">
              {blocked.map((u) => (
                <li key={u.handle} className="flex items-center gap-3 text-ink">
                  <Avatar name={u.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.name}</span>
                    <span className="block truncate text-sm text-ink-soft">@{u.handle}</span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      if (me) {
                        const r = await meApi("POST", "/api/me/follows", { action: "unblock", handle: u.handle });
                        if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
                        refreshReaders();
                      }
                      setBlocked(blocked.filter((x) => x.handle !== u.handle));
                      toast(t(`Unblocked ${u.name}`, `${u.name}-কে আনব্লক করা হয়েছে`));
                    }}
                  >
                    {t("Unblock", "আনব্লক")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Accordion>

        <Accordion title={t("Accessibility", "অ্যাক্সেসিবিলিটি")}>
          <div className="flex flex-col gap-1 text-ink">
            <p className="mb-2 text-sm text-ink-soft">{t("Text size", "লেখার আকার")}</p>
            <Segmented
              options={sizes.map((o) => ({ id: o.id, label: t(o.label, o.bn) }))}
              value={a11y.text}
              onChange={(text) => updateA11y({ text })}
              label={t("Text size", "লেখার আকার")}
            />
            <div className="mt-2">
              <Switch label={t("Dyslexia-friendly font", "ডিসলেক্সিয়া-বান্ধব ফন্ট")} checked={a11y.font} onChange={(font) => updateA11y({ font })} />
              <Switch label={t("High contrast", "উচ্চ কনট্রাস্ট")} checked={a11y.contrast} onChange={(contrast) => updateA11y({ contrast })} />
            </div>
            <p className="mb-2 mt-2 text-sm text-ink-soft">{t("Animations", "অ্যানিমেশন")}</p>
            <Segmented<Motion>
              options={[
                { id: "system", label: t("System", "সিস্টেম") },
                { id: "on", label: t("On", "চালু") },
                { id: "off", label: t("Off", "বন্ধ") },
              ]}
              value={a11y.motion}
              onChange={(motion) => updateA11y({ motion })}
              label={t("Animations", "অ্যানিমেশন")}
            />
            <p className="mb-2 mt-4 text-sm text-ink-soft">{t("Theme", "থিম")}</p>
            <Segmented
              options={[
                { id: "system", label: t("System", "সিস্টেম") },
                { id: "light", label: t("Light", "লাইট") },
                { id: "dark", label: t("Dark", "ডার্ক") },
              ]}
              value={theme}
              onChange={applyTheme}
              label={t("Theme", "থিম")}
            />
          </div>
        </Accordion>

        <Accordion title={t("Your data", "আপনার তথ্য")}>
          <Button variant="outline" onClick={exportData}>
            <Download size={18} aria-hidden /> {t("Export my data", "আমার তথ্য এক্সপোর্ট করুন")}
          </Button>
        </Accordion>

      </div>

      <Sheet
        open={cancelOpen}
        onClose={() => {
          setCancelOpen(false);
          setCancelError("");
        }}
        title={t("Cancel membership?", "মেম্বারশিপ বাতিল করবেন?")}
        dismissible={!cancelling}
      >
        <p className="text-ink-soft">{t("Charges stop. Your account and books stay.", "চার্জ বন্ধ হবে। আপনার অ্যাকাউন্ট ও বই থাকবে।")}</p>
        {cancelError && (
          <p className="mt-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
            {cancelError}
          </p>
        )}
        <Button className="mt-5 w-full" onClick={cancelMembership} loading={cancelling}>
          {t("Yes, cancel", "হ্যাঁ, বাতিল করুন")}
        </Button>
      </Sheet>

      <Sheet open={pwOpen} onClose={() => { setPwOpen(false); setPwError(""); setPw({ current: "", next: "" }); }} title={t("Change password", "পাসওয়ার্ড বদলান")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={changePassword}
        >
          <Field
            label={t("Current password", "বর্তমান পাসওয়ার্ড")}
            aside={
              <Link href="/forgot-password" className="text-sm font-medium text-forest underline-offset-4 hover:underline">
                {t("Forgot?", "ভুলে গেছেন?")}
              </Link>
            }
          >
            {(a) => (
              <PasswordInput
                {...a}
                autoComplete="current-password"
                required
                value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })}
              />
            )}
          </Field>
          <Field
            label={t("New password", "নতুন পাসওয়ার্ড")}
            hint={pwShort ? undefined : t("At least 8 characters", "কমপক্ষে ৮ অক্ষর")}
            error={pwShort ? t("At least 8 characters", "কমপক্ষে ৮ অক্ষর") : undefined}
          >
            {(a) => (
              <PasswordInput
                {...a}
                autoComplete="new-password"
                minLength={8}
                required
                value={pw.next}
                onChange={(e) => setPw({ ...pw, next: e.target.value })}
              />
            )}
          </Field>
          {pwError && (
            <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
              {pwError}
            </p>
          )}
          <Button type="submit" className="mt-2 w-full" disabled={!pw.current || pw.next.length < 8} loading={pwBusy}>
            {t("Save", "সংরক্ষণ করুন")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
