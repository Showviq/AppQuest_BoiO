"use client";

// Saving needs an account, or this device (D-060). Signed out, every store asks guestMay() before it
// writes:
// - "mine" (my books, progress, shelves, highlights, logs): Sign in, Join, or Save on this device. That
//   choice is remembered on the device; the held write then goes ahead and lives in this browser only.
// - "social" (follows, hearts, comments, groups and clubs, posts): reach other readers, so they need an
//   account. Only Sign in or Join.
// Sign in and Join come back to the same page. Browsing never asks. The + sheet asks when it opens.

import { HardDrive, LogIn, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/button-class";
import { DEVICE } from "@/components/device-copy";
import { useT } from "@/components/i18n";
import { currentMe } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";

export type SaveKind = "mine" | "social";

const ON_DEVICE = DEVICE.chosen;
const EVENT = "boio:sign-in-to-save";
let held: (() => void) | null = null;
let blockedAt = 0;

/** The reader chose to keep their own books on this device. */
export const savesOnDevice = () => {
  try {
    return localStorage.getItem(ON_DEVICE) === "1";
  } catch {
    return false;
  }
};

/**
 * True when a write may go ahead: signed in, not known yet (the store decides), or "mine" on a device
 * the reader chose. Otherwise opens the prompt, holds `then` for Save on this device, returns false.
 */
export function guestMay(kind: SaveKind, then?: () => void): boolean {
  if (typeof window === "undefined") return true;
  if (currentMe() !== null) return true;
  if (kind === "mine" && savesOnDevice()) return true;
  held = kind === "mine" ? (then ?? null) : null;
  blockedAt = Date.now();
  window.dispatchEvent(new CustomEvent<SaveKind>(EVENT, { detail: kind }));
  return false;
}

/** A held write's own "Saved" / "Following" toast would be wrong: toasts right after a block are dropped. */
export const justBlocked = () => Date.now() - blockedAt < 400;

/** "Next" for /login and /join: an in-app path only (never another site). */
export function safeNext(v: string | null | undefined) {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/";
}

/** Where /login and /join go after success: this page's ?next=, if safe. */
export const nextPath = () => safeNext(new URLSearchParams(location.search).get("next"));

/** "?next=…" to carry between /login and /join (empty before mount or without one). */
export function useNextQuery() {
  const [q, setQ] = useState("");
  useEffect(() => {
    const n = new URLSearchParams(location.search).get("next");
    if (n && safeNext(n) === n) setQ(`?next=${encodeURIComponent(n)}`);
  }, []);
  return q;
}

/** Mounted once in the app layout. */
export function SignInToSave() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<SaveKind>("mine");
  const [here, setHere] = useState("/");

  useEffect(() => {
    const on = (e: Event) => {
      setKind((e as CustomEvent<SaveKind>).detail ?? "mine");
      setHere(location.pathname + location.search);
      setOpen(true);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  const close = () => {
    held = null;
    setOpen(false);
  };
  const next = encodeURIComponent(here);
  const mine = kind === "mine";

  return (
    <Sheet open={open} onClose={close} title={mine ? t("Save your reading", "আপনার পড়া সংরক্ষণ করুন") : t("Sign in to continue", "চালিয়ে যেতে সাইন ইন করুন")}>
      <p className="mb-5 text-sm text-ink-soft">
        {mine
          ? t("Keep it in your account, on every device.", "অ্যাকাউন্টে রাখুন, সব ডিভাইসে পাবেন।")
          : t("Follows, hearts and comments need an account.", "ফলো, ভালোবাসা ও মন্তব্যের জন্য অ্যাকাউন্ট লাগে।")}
      </p>
      <div className="flex flex-col gap-2">
        <Link href={`/login?next=${next}`} onClick={close} className={buttonClass("primary", "md", "w-full")}>
          <LogIn size={18} aria-hidden /> {t("Sign in", "সাইন ইন")}
        </Link>
        <Link href={`/join?next=${next}`} onClick={close} className={buttonClass("secondary", "md", "w-full")}>
          <UserPlus size={18} aria-hidden /> {t("Join", "যোগ দিন")}
        </Link>
        {mine && (
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => {
              try {
                localStorage.setItem(ON_DEVICE, "1");
              } catch {}
              const run = held;
              close();
              run?.();
            }}
          >
            <HardDrive size={18} aria-hidden /> {t("Save on this device", "এই ডিভাইসে রাখুন")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
