"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpBoxes } from "@/components/auth/otp-boxes";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Button, Field, PasswordInput, field } from "@/components/ui";

type Method = "phone" | "email";

const phoneOk = (v: string) => /^(?:\+?88)?01\d{9}$/.test(v.replace(/[\s-]/g, ""));
const emailOk = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

export default function Login() {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<Method>("phone");
  const [email, setEmail] = useState("");
  const [useCode, setUseCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  // Show format errors only after the user leaves the field.
  const [touched, setTouched] = useState(false);

  const id = method === "phone" ? phone : email;
  const idValid = method === "phone" ? phoneOk(phone) : emailOk(email);
  const idError = touched && id && !idValid ? (method === "phone" ? t("Enter an 11-digit mobile number", "১১ সংখ্যার মোবাইল নম্বর দিন") : t("Enter a valid email", "সঠিক ইমেইল দিন")) : "";
  const canSubmit = useCode ? idValid && (!codeSent || code.length === 6) : idValid && Boolean(password);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !canSubmit) return;
    // Email and code sign-in are UI mockups only; the phone + password path is real.
    if (method === "email") return toast(t("Email sign-in is coming soon", "ইমেইল দিয়ে সাইন ইন শিগগিরই আসছে"));
    if (useCode) {
      if (!codeSent) {
        setCodeSent(true);
        return toast(t("Code sent (demo)", "কোড পাঠানো হয়েছে (ডেমো)"), "success");
      }
      return toast(t("Code sign-in is coming soon", "কোড দিয়ে সাইন ইন শিগগিরই আসছে"));
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error ?? t("Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"));
        return;
      }
      toast(t("Welcome back", "আবার স্বাগতম"), "success");
      router.push("/");
    } catch {
      setError(navigator.onLine
          ? t("Couldn’t reach Boi-O. Please try again.", "বই-ও-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।")
          : t("You’re offline. Check your connection.", "আপনি অফলাইনে আছেন। সংযোগ দেখুন।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell onBack={() => router.back()}>
      <form onSubmit={submit} noValidate className="mt-8 flex flex-1 flex-col gap-5">
        <h1 className="text-2xl font-semibold tracking-tight">{t("Sign in", "সাইন ইন")}</h1>

        <div role="group" aria-label={t("Sign in with", "সাইন ইনের মাধ্যম")} className="grid grid-cols-2 rounded-full bg-surface-2 p-1">
          {(["phone", "email"] as Method[]).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={method === m}
              onClick={() => {
                setMethod(m);
                setError("");
                setTouched(false);
              }}
              className={`h-10 rounded-full text-sm capitalize transition ${
                method === m ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"
              }`}
            >
              {m === "phone" ? t("Phone", "ফোন") : t("Email", "ইমেইল")}
            </button>
          ))}
        </div>

        {method === "phone" ? (
          <Field label={t("Mobile number", "মোবাইল নম্বর")} error={idError}>
            {(a) => (
              <input
                {...a}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="019XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => setTouched(true)}
                className={field}
                autoFocus
              />
            )}
          </Field>
        ) : (
          <Field label={t("Email", "ইমেইল")} error={idError}>
            {(a) => (
              <input
                {...a}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                className={field}
                autoFocus
              />
            )}
          </Field>
        )}

        {useCode ? (
          codeSent && (
            <div>
              <p className="mb-2 text-sm font-medium">{t("Code", "কোড")}</p>
              <OtpBoxes value={code} onChange={setCode} />
            </div>
          )
        ) : (
          <Field
            label={t("Password", "পাসওয়ার্ড")}
            aside={
              <Link href="/forgot-password" className="text-sm font-medium text-forest underline-offset-4 hover:underline">
                {t("Forgot password?", "পাসওয়ার্ড ভুলে গেছেন?")}
              </Link>
            }
          >
            {(a) => (
              <PasswordInput {...a} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
          </Field>
        )}

        <button
          type="button"
          onClick={() => {
            setUseCode(!useCode);
            setCodeSent(false);
            setCode("");
          }}
          className="self-start rounded-md text-sm font-medium text-forest underline-offset-4 hover:underline"
        >
          {useCode ? t("Use password instead", "পাসওয়ার্ড দিয়ে ঢুকুন") : t("Sign in with a code", "কোড দিয়ে সাইন ইন")}
        </button>

        {error && (
          <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-4 pt-4">
          <Button type="submit" size="lg" className="w-full" disabled={!canSubmit} loading={busy}>
            {busy ? t("Signing in…", "সাইন ইন হচ্ছে…") : useCode && !codeSent ? t("Send code", "কোড পাঠান") : t("Sign in", "সাইন ইন")}
          </Button>
          <p className="text-center text-sm text-ink-soft">
            {t("New here?", "নতুন?")}{" "}
            <Link href="/join" className="font-semibold text-forest underline-offset-4 hover:underline">
              {t("Join", "যোগ দিন")}
            </Link>
          </p>
        </div>
      </form>
    </AuthShell>
  );
}
