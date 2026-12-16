"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button, Field, PasswordInput, field } from "@/components/ui";
import { moveDeviceCopyToAccount } from "@/components/device-copy";
import { reloadMyState } from "@/components/me-data";
import { refreshMe } from "@/components/me-store";
import { nextPath, useNextQuery } from "@/components/guest-gate";

type Plan = { amount: string; frequency: string; free: boolean };
type Step = "phone" | "otp" | "profile";

type Tr = (en: string, bn: string) => string;

async function post(url: string, body: unknown, t: Tr) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      navigator.onLine
        ? t("Couldn’t reach Boi-O. Please try again.", "বই-ও-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।")
        : t("You’re offline. Check your connection.", "আপনি অফলাইনে আছেন। সংযোগ দেখুন।")
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? t("Something went wrong.", "কিছু একটা সমস্যা হয়েছে।"));
  return data;
}

const RESEND_AFTER = 30;
const FREQ_BN: Record<string, string> = { daily: "দৈনিক", weekly: "সাপ্তাহিক", monthly: "মাসিক", day: "দিন", week: "সপ্তাহ", month: "মাস" };

export function JoinFlow({
  plan,
  mock,
  resume,
  reset,
}: {
  plan: Plan;
  mock: boolean;
  resume: boolean; // signed in, profile not finished
  reset: boolean; // came from "forgot password"
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const nextQuery = useNextQuery();
  const n = useNum();
  const [step, setStep] = useState<Step>(resume ? "profile" : "phone");
  const [phone, setPhone] = useState("");
  const [last3, setLast3] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const phoneValid = /^(?:\+?88)?01[49]\d{8}$/.test(phone.replace(/[\s-]/g, ""));
  const price = plan.free
    ? t("Free", "ফ্রি")
    : `৳${n(plan.amount)} / ${t(plan.frequency, FREQ_BN[plan.frequency] ?? plan.frequency)}`;

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await post("/api/auth/otp/request", { phone, consent: true }, t);
      setLast3(d.last3);
      setConsentOpen(false);
      setStep("otp");
      setOtp("");
      setCooldown(RESEND_AFTER);
      setTimeout(() => otpRef.current?.focus(), 50);
    } catch (e) {
      setConsentOpen(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await post("/api/auth/otp/verify", { otp }, t);
      const active = d.user.membership === "active";
      if (!active) toast(t("Number verified. Membership isn’t active yet.", "নম্বর যাচাই হয়েছে। মেম্বারশিপ এখনো চালু হয়নি।"));
      if (d.user.profileComplete) {
        if (active) toast(t("Welcome back", "আবার স্বাগতম"), "success");
        router.push(reset ? "/forgot-password?verified=1" : nextPath());
      } else {
        setStep("profile");
      }
    } catch (err) {
      setError((err as Error).message);
      setOtp("");
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/profile", { name, password }, t);
      // A new account takes what this device saved while signed out (D-060).
      const { moved, left } = await moveDeviceCopyToAccount();
      // The next page reads the account, not what this tab knew before signing up.
      await Promise.all([refreshMe(), reloadMyState()]);
      toast(t("Welcome to Boi-O", "বই-ও-তে স্বাগতম"), "success");
      if (moved) toast(t(`${moved} saved on this device, now in your account`, `এই ডিভাইসের ${n(moved)}টি এখন আপনার অ্যাকাউন্টে`), "success");
      if (left) toast(t(`${left} couldn’t move; still on this device`, `${n(left)}টি সরানো যায়নি; এই ডিভাইসে আছে`), "error");
      router.push(nextPath());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const back = () => {
    setError("");
    if (step === "otp") setStep("phone");
    else router.push("/");
  };

  return (
    <AuthShell onBack={step !== "profile" ? back : undefined} progress={{ step: { phone: 1, otp: 2, profile: 3 }[step], of: 3 }}>

      {step === "phone" && (
        <form
          className="mt-8 flex flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (phoneValid) setConsentOpen(true);
          }}
        >
          <h1 className="text-2xl font-semibold tracking-tight">{t("Your mobile number", "আপনার মোবাইল নম্বর")}</h1>
          <label htmlFor="phone" className="sr-only">
            {t("Mobile number", "মোবাইল নম্বর")}
          </label>
          <div
            className={`mt-5 flex h-14 items-center rounded-2xl border bg-surface transition-[border-color,box-shadow] focus-within:border-forest focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--forest)_25%,transparent)] ${
              error ? "border-danger" : "border-line-strong/50 hover:border-line-strong"
            }`}
          >
            <span className="pl-4 pr-2 text-ink-soft">+88</span>
            <input
              id="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="019XXXXXXXX"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent pr-4 text-lg tracking-wide outline-none focus-visible:!shadow-none"
              aria-invalid={Boolean(error)}
              aria-describedby="phone-hint"
              autoFocus
            />
          </div>
          <p id="phone-hint" className={`mt-2 text-sm ${error ? "text-danger" : "text-ink-soft"}`} role={error ? "alert" : undefined}>
            {error || t("Banglalink (014 / 019)", "বাংলালিংক (০১৪ / ০১৯)")}
          </p>
          <Button type="submit" size="lg" className="mt-auto w-full" disabled={!phoneValid}>
            {t("Continue", "এগিয়ে যান")}
          </Button>
          <p className="mt-4 text-center text-sm text-ink-soft">
            {t("Have an account?", "অ্যাকাউন্ট আছে?")}{" "}
            <Link href={`/login${nextQuery}`} className="font-semibold text-forest underline-offset-4 hover:underline">
              {t("Sign in", "সাইন ইন")}
            </Link>
          </p>
        </form>
      )}

      {step === "otp" && (
        <form className="mt-8 flex flex-1 flex-col" onSubmit={verify}>
          <h1 className="text-2xl font-semibold tracking-tight">{t("Enter the code", "কোডটি লিখুন")}</h1>
          <p className="mt-1 text-ink-soft">{t(`Sent to •••••••••${last3}`, `•••••••••${n(last3)}-এ পাঠানো হয়েছে`)}</p>
          <label htmlFor="otp" className="sr-only">
            {t("Verification code", "যাচাই কোড")}
          </label>
          <input
            ref={otpRef}
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            className={`mt-5 h-16 w-full rounded-2xl border bg-surface text-center text-3xl tracking-[0.5em] outline-none ${
              error ? "border-danger" : "border-line-strong/50"
            }`}
            aria-invalid={Boolean(error)}
          />
          {error && (
            <p className="mt-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          {mock && <p className="mt-2 text-xs text-ink-soft">{t("Test mode · code 123456", "টেস্ট মোড · কোড 123456")}</p>}
          <button
            type="button"
            disabled={cooldown > 0 || busy}
            onClick={sendCode}
            className="mt-4 self-start rounded-md text-sm font-medium text-forest underline-offset-4 hover:underline disabled:text-ink-soft disabled:no-underline"
          >
            {cooldown > 0 ? t(`Resend in ${cooldown}s`, `${n(cooldown)} সেকেন্ড পর আবার পাঠান`) : t("Resend code", "আবার কোড পাঠান")}
          </button>
          <Button type="submit" size="lg" className="mt-auto w-full" disabled={otp.length < 4} loading={busy}>
            {busy ? t("Verifying…", "যাচাই হচ্ছে…") : t("Verify", "যাচাই করুন")}
          </Button>
        </form>
      )}

      {step === "profile" && (
        <form className="mt-8 flex flex-1 flex-col gap-4" onSubmit={saveProfile}>
          <h1 className="text-2xl font-semibold tracking-tight">{t("Set up your profile", "প্রোফাইল সাজান")}</h1>
          <Field label={t("Name", "নাম")}>
            {(a) => (
              <input {...a} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus />
            )}
          </Field>
          <Field
            label={t("Password", "পাসওয়ার্ড")}
            hint={t("At least 8 characters", "কমপক্ষে ৮ অক্ষর")}
            error={
              password && password.length < 8
                ? t(`${8 - password.length} more to go`, `আরও ${n(8 - password.length)}টি অক্ষর`)
                : ""
            }
          >
            {(a) => (
              <PasswordInput {...a} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
          </Field>
          {error && (
            <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="mt-auto w-full" disabled={name.trim().length < 2 || password.length < 8} loading={busy}>
            {t("Start reading", "পড়া শুরু করুন")}
          </Button>
        </form>
      )}

      <Sheet open={consentOpen} onClose={() => setConsentOpen(false)} title={t("Join Boi-O", "বই-ও-তে যোগ দিন")}>
        <ul className="flex flex-col gap-3 text-body">
          <li className="flex justify-between gap-4 border-b border-line pb-3">
            <span className="text-ink-soft">{t("Number", "নম্বর")}</span>
            <span className="font-medium">{phone}</span>
          </li>
          <li className="flex justify-between gap-4 border-b border-line pb-3">
            <span className="text-ink-soft">{t("Charge", "চার্জ")}</span>
            <span className="font-medium">{price}</span>
          </li>
          <li className="flex items-center gap-2 text-ink-soft">
            <Check size={16} className="text-forest" /> {t("Cancel anytime", "যেকোনো সময় বাতিল করুন")}
          </li>
        </ul>
        <Button size="lg" className="mt-6 w-full" onClick={sendCode} loading={busy}>
          {busy ? t("Sending…", "পাঠানো হচ্ছে…") : t("Agree & send code", "সম্মত, কোড পাঠান")}
        </Button>
      </Sheet>
    </AuthShell>
  );
}
