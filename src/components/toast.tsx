"use client";

import { justBlocked } from "@/components/guest-gate";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { useT } from "@/components/i18n";

export type ToastKind = "info" | "success" | "error";
/** Optional one-tap action, e.g. Undo. Keeps the toast up longer. `about`: a newer toast about the same thing takes this one's place. */
export type ToastAction = { label: string; onClick: () => void; about?: string };
type Toast = { id: number; text: string; kind: ToastKind; action?: ToastAction; leaving?: boolean };
type Show = (text: string, kind?: ToastKind, action?: ToastAction) => void;

const ToastCtx = createContext<Show>(() => {});

const icons = { info: Info, success: CircleCheck, error: CircleAlert };
const tones = { info: "text-bg/80", success: "text-forest-soft", error: "text-[#f0a597]" };

/**
 * App-wide toasts. `toast("Saved")` is info; pass "success" or "error" for a
 * coloured icon. Errors stay longer and are announced assertively.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const tr = useT();

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 160);
  }, []);

  const show = useCallback<Show>(
    (text, kind = "info", action) => {
      // A write held by "Sign in to save" did not happen: drop its success toast (errors still show).
      if (kind !== "error" && justBlocked()) return;
      const id = ++next.current;
      // Keep at most 3 on screen; drop the oldest.
      setToasts((t) => [...t.filter((x) => !action?.about || x.action?.about !== action.about).slice(-2), { id, text, kind, action }]);
      setTimeout(() => dismiss(id), action ? 8000 : kind === "error" ? 5000 : 2800);
    },
    [dismiss]
  );

  return (
    <ToastCtx.Provider value={show}>
      {children}
      {/* At the top while a sheet is open: over its buttons, a toast invites a wrong tap. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-8 [body:has([role=dialog])_&]:bottom-auto [body:has([role=dialog])_&]:top-[calc(0.75rem+env(safe-area-inset-top))]">
        {toasts.map((t) => {
          const Icon = icons[t.kind];
          return (
            <div
              key={t.id}
              role={t.kind === "error" ? "alert" : "status"}
              aria-live={t.kind === "error" ? "assertive" : "polite"}
              className={`${t.leaving ? "toast-exit" : "toast-enter"} pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl bg-ink py-2.5 pl-4 pr-2 text-sm font-medium text-bg shadow-xl`}
            >
              <Icon size={18} aria-hidden className={`shrink-0 ${tones[t.kind]}`} />
              <span className="min-w-0 flex-1">{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                  className="h-8 shrink-0 rounded-full border border-bg/40 px-3 font-semibold text-bg hover:bg-bg/10"
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label={tr("Dismiss", "সরান")}
                className="grid size-7 shrink-0 place-items-center rounded-full text-bg/70 hover:bg-bg/10 hover:text-bg"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
