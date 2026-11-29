"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { OtpBoxes } from "@/components/auth/otp-boxes";
import { useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Button, Field, PasswordInput, buttonClass, field } from "@/components/ui";

// UI mockup: no API calls yet. Steps: account → code → new password → done.
type Step = "account" | "code" | "password" | "done";
const order: Step[] = ["account", "code", "password", "done"];

export default function ForgotPassword() {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const n = useNum();
  const [step, setStep] = useState<Step>("account");
  const [id, setId] = useState("");
  const [touched, setTouched] = useState(false);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");

  const isPhone = /^\+?\d[\d\s-]{6,}$/.test(id.trim());
  const idValid = isPhone || /^\S+@\S+\.\S+$/.test(id.trim());
  const masked = isPhone ? `•••• ${id.trim().slice(-3)}` : id.replace(/^(.).*(@.*)$/, "$1•••$2");
  const back = () => (step === "account" || step === "done" ? router.back() : setStep(order[order.indexOf(step) - 1]));

  return (
    <AuthShell onBack={back} progress={step !== "done" ? { step: order.indexOf(step) + 1, of: 3 } : undefined}>
      <form
        noValidate
        className="mt-8 flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (step === "account" && idValid) {
            setStep("code");
            toast(t("Code sent", "কোড পাঠানো হয়েছে"), "success");
          } else if (step === "code" && code.length === 6) setStep("password");
          else if (step === "password" && pw.length >= 8 && pw === pw2) setStep("done");
        }}
      >
        {step === "account" && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{t("Reset password", "পাসওয়ার্ড রিসেট")}</h1>
            <Field
              label={t("Mobile number or email", "মোবাইল নম্বর বা ইমেইল")}
              error={touched && id && !idValid ? t("Enter a mobile number or email", "মোবাইল নম্বর বা ইমেইল দিন") : ""}
            >
              {(a) => (
                <input
                  {...a}
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  onBlur={() => setTouched(true)}
                  autoComplete="username"
                  autoCapitalize="none"
                  placeholder="019XXXXXXXX"
                  className={field}
                  autoFocus
                />
              )}
            </Field>
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={!idValid}>
              {t("Send code", "কোড পাঠান")}
            </Button>
          </>
        )}

        {step === "code" && (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{t("Enter code", "কোড লিখুন")}</h1>
              <p className="mt-1 text-sm text-ink-soft">{t(`Sent to ${masked}`, `${n(masked)}-এ পাঠানো হয়েছে`)}</p>
            </div>
            <OtpBoxes value={code} onChange={setCode} />
            <button
              type="button"
              onClick={() => toast(t("Code resent", "আবার কোড পাঠানো হয়েছে"), "success")}
              className="self-start rounded-md text-sm font-medium text-forest underline-offset-4 hover:underline"
            >
              {t("Resend code", "আবার কোড পাঠান")}
            </button>
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={code.length !== 6}>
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
            <Button type="submit" size="lg" className="mt-auto w-full" disabled={pw.length < 8 || pw !== pw2}>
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
            <Link href="/login" className={buttonClass("primary", "lg", "mt-2 px-8")}>
              {t("Sign in", "সাইন ইন")}
            </Link>
          </div>
        )}
      </form>
    </AuthShell>
  );
}
