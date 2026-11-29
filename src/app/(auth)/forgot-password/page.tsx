"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpBoxes } from "@/components/auth/otp-boxes";
import { useNum, useT } from "@/components/i18n";
import { Button, Field, PasswordInput, buttonClass, field } from "@/components/ui";

// Phone → Applink code → new password. Cancelled members verify through /join?reset=1
// (with the consent sheet) and come back here at the password step.
type Step = "account" | "code" | "password" | "done";
const order: Step[] = ["account", "code", "password", "done"];
const RESEND_AFTER = 30;

export default function ForgotPassword() {
  const router = useRouter();
  const t = useT();
  const n = useNum();
  const [step, setStep] = useState<Step>("account");
  const [phone, setPhone] = useState("");
  const [touched, setTouched] = useState(false);
  const [last3, setLast3] = useState("");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("verified") === "1") setStep("password");
  }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const phoneValid = /^(?:\+?88)?01[49]\d{8}$/.test(phone.replace(/[\s-]/g, ""));
  const back = () => {
    setError("");
    if (step === "code") setStep("account");
    else router.push("/login");
  };

  async function call(url: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) return d;
      if (d.code === "session" || d.code === "current") {
        setStep("account");
        setError(t("Verification expired. Start again.", "যাচাইয়ের সময় শেষ। আবার শুরু করুন।"));
      } else setError(d.error ?? t("Something went wrong.", "কিছু একটা সমস্যা হয়েছে।"));
    } catch {
      setError(t("Couldn’t reach Boi-O. Please try again.", "বই-ও-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।"));
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function sendCode() {
    const d = await call("/api/auth/password/forgot", { phone });
    if (!d) return;
    setLast3(d.last3);
    setCode("");
    setCooldown(RESEND_AFTER);
    setStep("code");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (step === "account" && phoneValid) await sendCode();
    else if (step === "code" && code.length === 6) {
      if (await call("/api/auth/otp/verify", { otp: code })) setStep("password");
      else setCode("");
    } else if (step === "password" && pw.length >= 8 && pw === pw2) {
      if (await call("/api/auth/password", { next: pw })) setStep("done");
    }
  }

  const alert = error && (
    <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
      {error}
    </p>
  );

  return (
    <AuthShell onBack={back} progress={step !== "done" ? { step: order.indexOf(step) + 1, of: 3 } : undefined}>
      <form noValidate className="mt-8 flex flex-1 flex-col gap-5" onSubmit={submit}>
        {step === "account" && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{t("Reset password", "পাসওয়ার্ড রিসেট")}</h1>
            <Field
              label={t("Mobile number", "মোবাইল নম্বর")}
              hint={t("Banglalink (014 / 019)", "বাংলালিংক (০১৪ / ০১৯)")}
              error={touched && phone && !phoneValid ? t("Enter a Banglalink number", "বাংলালিংক নম্বর দিন") : ""}
            >
              {(a) => (
                <input
                  {...a}
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => setTouched(true)}
                  autoComplete="tel-national"
                  placeholder="019XXXXXXXX"
                  className={field}
                  autoFocus
                />
              )}
            </Field>
            {alert}
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={!phoneValid} loading={busy}>
              {t("Send code", "কোড পাঠান")}
            </Button>
          </>
        )}

        {step === "code" && (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{t("Enter code", "কোড লিখুন")}</h1>
              <p className="mt-1 text-sm text-ink-soft">
                {t(`If •••• ${last3} is a member, a code is on its way.`, `•••• ${n(last3)} সদস্য হলে কোড যাচ্ছে।`)}
              </p>
            </div>
            <OtpBoxes value={code} onChange={setCode} />
            {alert}
            <div className="flex flex-col items-start gap-3 text-sm">
              <button
                type="button"
                onClick={sendCode}
                disabled={cooldown > 0 || busy}
                className="rounded-md font-medium text-forest underline-offset-4 hover:underline disabled:text-ink-soft disabled:no-underline"
              >
                {cooldown > 0 ? t(`Resend in ${cooldown}s`, `${n(cooldown)} সেকেন্ড পর আবার পাঠান`) : t("Resend code", "আবার কোড পাঠান")}
              </button>
              <Link href="/join?reset=1" className="text-ink-soft underline-offset-4 hover:underline">
                {t("Membership cancelled? Join again", "মেম্বারশিপ বাতিল? আবার যোগ দিন")}
              </Link>
            </div>
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={code.length !== 6} loading={busy}>
              {t("Verify", "যাচাই করুন")}
            </Button>
          </>
        )}

        {step === "password" && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{t("New password", "নতুন পাসওয়ার্ড")}</h1>
            <Field
              label={t("New password", "নতুন পাসওয়ার্ড")}
              hint={t("At least 8 characters", "কমপক্ষে ৮ অক্ষর")}
              error={pw && pw.length < 8 ? t("At least 8 characters", "কমপক্ষে ৮ অক্ষর") : ""}
            >
              {(a) => <PasswordInput {...a} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />}
            </Field>
            <Field
              label={t("Confirm password", "পাসওয়ার্ড নিশ্চিত করুন")}
              error={pw2 && pw !== pw2 ? t("Passwords don’t match", "পাসওয়ার্ড মেলেনি") : ""}
            >
              {(a) => <PasswordInput {...a} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
            </Field>
            {alert}
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={pw.length < 8 || pw !== pw2} loading={busy}>
              {t("Save password", "পাসওয়ার্ড সংরক্ষণ করুন")}
            </Button>
          </>
        )}

        {step === "done" && (
          <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <span className="grid size-20 place-items-center rounded-full bg-forest-soft text-forest">
              <CircleCheck size={40} strokeWidth={1.75} aria-hidden />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight">{t("Password updated", "পাসওয়ার্ড আপডেট হয়েছে")}</h1>
            <Link href="/" className={buttonClass("primary", "lg", "mt-2 px-8")}>
              {t("Continue", "এগিয়ে যান")}
            </Link>
          </div>
        )}
      </form>
    </AuthShell>
  );
}
