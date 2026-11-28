"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpBoxes } from "@/components/auth/otp-boxes";
import { useToast } from "@/components/toast";
import { Button, Field, PasswordInput, field } from "@/components/ui";

type Method = "phone" | "email";

const phoneOk = (v: string) => /^(?:\+?88)?01\d{9}$/.test(v.replace(/[\s-]/g, ""));
const emailOk = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

export default function Login() {
  const router = useRouter();
  const toast = useToast();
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
  const idError = touched && id && !idValid ? (method === "phone" ? "Enter an 11-digit mobile number" : "Enter a valid email") : "";
  const canSubmit = useCode ? idValid && (!codeSent || code.length === 6) : idValid && Boolean(password);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !canSubmit) return;
    // Email and code sign-in are UI mockups only; the phone + password path is real.
    if (method === "email") return toast("Email sign-in is coming soon");
    if (useCode) {
      if (!codeSent) {
        setCodeSent(true);
        return toast("Code sent (demo)", "success");
      }
      return toast("Code sign-in is coming soon");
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
        setError(d.error ?? "Something went wrong. Please try again.");
        return;
      }
      toast("Welcome back", "success");
      router.push("/");
    } catch {
      setError(navigator.onLine ? "Couldn’t reach Boi-O. Please try again." : "You’re offline. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell onBack={() => router.back()}>
      <form onSubmit={submit} noValidate className="mt-8 flex flex-1 flex-col gap-5">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>

        <div role="group" aria-label="Sign in with" className="grid grid-cols-2 rounded-full bg-surface-2 p-1">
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
              {m}
            </button>
          ))}
        </div>

        {method === "phone" ? (
          <Field label="Mobile number" error={idError}>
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
          <Field label="Email" error={idError}>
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
              <p className="mb-2 text-sm font-medium">Code</p>
              <OtpBoxes value={code} onChange={setCode} />
            </div>
          )
        ) : (
          <Field
            label="Password"
            aside={
              <Link href="/forgot-password" className="text-sm font-medium text-forest underline-offset-4 hover:underline">
                Forgot password?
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
          {useCode ? "Use password instead" : "Sign in with a code"}
        </button>

        {error && (
          <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-4 pt-4">
          <Button type="submit" size="lg" className="w-full" disabled={!canSubmit} loading={busy}>
            {busy ? "Signing in…" : useCode && !codeSent ? "Send code" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-ink-soft">
            New here?{" "}
            <Link href="/join" className="font-semibold text-forest underline-offset-4 hover:underline">
              Join
            </Link>
          </p>
        </div>
      </form>
    </AuthShell>
  );
}
