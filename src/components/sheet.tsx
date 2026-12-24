"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/i18n";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Bottom sheet on mobile, centred dialog on desktop. Traps focus while open. */
export function Sheet({
  open,
  onClose,
  title,
  action,
  children,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Beside the title: always in reach, however long the sheet is. */
  action?: React.ReactNode;
  children: React.ReactNode;
  dismissible?: boolean;
}) {
  const titleId = useId();
  const tr = useT();
  const panel = useRef<HTMLDivElement>(null);
  // Stay mounted briefly after `open` turns false so the exit animation can play.
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setMounted(false);
      setLeaving(false);
    }, 180);
    return () => clearTimeout(t);
  }, [open, mounted]);

  // Callers often clear their content as they close; keep showing the last
  // open content while the exit animation runs.
  const last = useRef({ title, action, children });
  if (open) last.current = { title, action, children };
  const shown = open ? { title, action, children } : last.current;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissible) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const scrollY = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = panel.current?.querySelector<HTMLElement>(
      "input, button:not([data-close]), select, textarea, a[href]"
    );
    (first ?? panel.current)?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = scrollY;
      prev?.focus({ preventScroll: true });
    };
  }, [open, dismissible]);

  if ((!open && !mounted) || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:p-6">
      <div
        className={`${leaving ? "backdrop-exit" : "backdrop-enter"} absolute inset-0 bg-black/50 backdrop-blur-[2px]`}
        onClick={dismissible ? onClose : undefined}
        aria-hidden
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${leaving ? "sheet-exit" : "sheet-enter"} relative max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-surface px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl outline-none lg:rounded-3xl lg:px-6 lg:pb-6 lg:pt-5`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong/40 lg:hidden" aria-hidden />
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">
            {shown.title}
          </h2>
          {shown.action && <div className="ml-auto min-w-0">{shown.action}</div>}
          {dismissible && (
            <button
              type="button"
              data-close
              onClick={onClose}
              aria-label={tr("Close", "বন্ধ করুন")}
              className="-mr-2 grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              <X size={18} />
            </button>
          )}
        </div>
        {shown.children}
      </div>
    </div>,
    document.body
  );
}
