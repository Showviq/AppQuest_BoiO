"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button, Field, PasswordInput, field } from "@/components/ui";

type Plan = { amount: string; frequency: string; free: boolean };
type Step = "phone" | "otp" | "profile";

async function post(url: string, body: unknown) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(navigator.onLine ? "Couldn’t reach Boi-O. Please try again." : "You’re offline. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

const RESEND_AFTER = 30;

export function JoinFlow({ plan, mock }: { plan: Plan; mock: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<Step>("phone");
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
  const price = plan.free ? "Free" : `৳${plan.amount} / ${plan.frequency}`;

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await post("/api/auth/otp/request", { phone, consent: true });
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
      const d = await post("/api/auth/otp/verify", { otp });
      if (d.user.profileComplete) {
        toast("Welcome back", "success");
        router.push("/");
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
      await post("/api/auth/profile", { name, password });
      toast("Welcome to Boi-O", "success");
      router.push("/");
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
          <h1 className="text-2xl font-semibold tracking-tight">Your mobile number</h1>
          <label htmlFor="phone" className="sr-only">
            Mobile number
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
            {error || "Banglalink (014 / 019)"}
          </p>
          <Button type="submit" size="lg" className="mt-auto w-full" disabled={!phoneValid}>
            Continue
          </Button>
          <p className="mt-4 text-center text-sm text-ink-soft">
            Have an account?{" "}
            <Link href="/login" className="font-semibold text-forest underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}

      {step === "otp" && (
        <form className="mt-8 flex flex-1 flex-col" onSubmit={verify}>
          <h1 className="text-2xl font-semibold tracking-tight">Enter the code</h1>
          <p className="mt-1 text-ink-soft">Sent to •••••••••{last3}</p>
          <label htmlFor="otp" className="sr-only">
            Verification code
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
          {mock && <p className="mt-2 text-xs text-ink-soft">Test mode · code 123456</p>}
          <button
            type="button"
            disabled={cooldown > 0 || busy}
            onClick={sendCode}
            className="mt-4 self-start rounded-md text-sm font-medium text-forest underline-offset-4 hover:underline disabled:text-ink-soft disabled:no-underline"
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
          <Button type="submit" size="lg" className="mt-auto w-full" disabled={otp.length < 4} loading={busy}>
            {busy ? "Verifying…" : "Verify"}
          </Button>
        </form>
      )}

      {step === "profile" && (
        <form className="mt-8 flex flex-1 flex-col gap-4" onSubmit={saveProfile}>
          <h1 className="text-2xl font-semibold tracking-tight">Set up your profile</h1>
          <Field label="Name">
            {(a) => (
              <input {...a} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus />
            )}
          </Field>
          <Field
            label="Password"
            hint="At least 8 characters"
            error={password && password.length < 8 ? `${8 - password.length} more to go` : ""}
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
            Start reading
          </Button>
        </form>
      )}

      <Sheet open={consentOpen} onClose={() => setConsentOpen(false)} title="Join Boi-O">
        <ul className="flex flex-col gap-3 text-body">
          <li className="flex justify-between gap-4 border-b border-line pb-3">
            <span className="text-ink-soft">Number</span>
            <span className="font-medium">{phone}</span>
          </li>
          <li className="flex justify-between gap-4 border-b border-line pb-3">
            <span className="text-ink-soft">Charge</span>
            <span className="font-medium">{price}</span>
          </li>
          <li className="flex items-center gap-2 text-ink-soft">
            <Check size={16} className="text-forest" /> Cancel anytime
          </li>
        </ul>
        <Button size="lg" className="mt-6 w-full" onClick={sendCode} loading={busy}>
          {busy ? "Sending…" : "Agree & send code"}
        </Button>
      </Sheet>
    </AuthShell>
  );
}
