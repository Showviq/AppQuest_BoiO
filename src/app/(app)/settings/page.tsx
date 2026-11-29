"use client";

import { Download, KeyRound, LogOut, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { LangToggle, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { type A11y, type TextSize, a11yDefaults, applyA11y, loadA11y } from "@/components/settings/a11y";
import { Sheet } from "@/components/sheet";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, BackButton, Button, EmptyState, Field, PageTitle, PasswordInput, Switch } from "@/components/ui";
import { blockedDemo } from "@/lib/mock/people";

type Theme = "system" | "light" | "dark";
type Privacy = { privateHistory: boolean; showActivity: boolean };
const PRIVACY_KEY = "boio-privacy";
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
  const toast = useToast();
  const social = useSocial();
  const { library } = useLibrary();
  const [privacy, setPrivacy] = useState<Privacy>({ privateHistory: false, showActivity: true });
  const [a11y, setA11y] = useState<A11y>(a11yDefaults);
  const [theme, setTheme] = useState<Theme>("system");
  const [blocked, setBlocked] = useState(blockedDemo);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [signingOut, setSigningOut] = useState(false);
  const pwShort = pw.next.length > 0 && pw.next.length < 8;

  useEffect(() => {
    setA11y(loadA11y());
    try {
      setTheme((localStorage.getItem("boio-theme") as Theme) || "system");
      const raw = localStorage.getItem(PRIVACY_KEY);
      if (raw) setPrivacy((p) => ({ ...p, ...JSON.parse(raw) }));
    } catch {}
  }, []);

  const updatePrivacy = (patch: Partial<Privacy>) => {
    const next = { ...privacy, ...patch };
    setPrivacy(next);
    try {
      localStorage.setItem(PRIVACY_KEY, JSON.stringify(next));
    } catch {}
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
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), library, privacy, privateAccount: social.isPrivate, logs: social.logs }, null, 2)], {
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
              checked={social.isPrivate}
              onChange={(v) => {
                social.setPrivate(v);
                toast(v ? t("Account is private", "অ্যাকাউন্ট প্রাইভেট") : t("Account is public", "অ্যাকাউন্ট পাবলিক"), "success");
              }}
            />
            <div className="flex min-h-12 items-center justify-between gap-4">
              <span>{t("Language", "ভাষা")}</span>
              <LangToggle />
            </div>
          </div>
          <div className="mt-2 flex flex-col items-start">
            <Button variant="ghost" className="-ml-3" onClick={() => setPwOpen(true)}>
              <KeyRound size={18} aria-hidden /> {t("Change password", "পাসওয়ার্ড বদলান")}
            </Button>
            <Button variant="ghost" className="-ml-3 text-danger hover:bg-danger-soft" onClick={signOut} loading={signingOut}>
              {!signingOut && <LogOut size={18} aria-hidden />} {t("Sign out", "সাইন আউট")}
            </Button>
          </div>
        </Accordion>

        <Accordion title={t("Privacy", "গোপনীয়তা")}>
          <div className="text-ink">
            <Switch
              label={t("Private reading history", "পড়ার ইতিহাস গোপন রাখুন")}
              checked={privacy.privateHistory}
              onChange={(v) => updatePrivacy({ privateHistory: v })}
            />
            <Switch label={t("Show activity in feed", "ফিডে অ্যাক্টিভিটি দেখান")} checked={privacy.showActivity} onChange={(v) => updatePrivacy({ showActivity: v })} />
          </div>
        </Accordion>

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
                    onClick={() => {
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
              <Switch label={t("Reduce motion", "অ্যানিমেশন কমান")} checked={a11y.motion} onChange={(motion) => updateA11y({ motion })} />
            </div>
            <p className="mb-2 mt-2 text-sm text-ink-soft">{t("Theme", "থিম")}</p>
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

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title={t("Change password", "পাসওয়ার্ড বদলান")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pw.current || pw.next.length < 8) return;
            setPwOpen(false);
            setPw({ current: "", next: "" });
            toast(t("Password updated", "পাসওয়ার্ড আপডেট হয়েছে"), "success");
          }}
        >
          <Field label={t("Current password", "বর্তমান পাসওয়ার্ড")}>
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
          <Button type="submit" className="mt-2 w-full" disabled={!pw.current || pw.next.length < 8}>
            {t("Save", "সংরক্ষণ করুন")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
