"use client";

import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  Inbox,
  Loader2,
  RotateCw,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { buttonClass, cn, type ButtonSize, type ButtonVariant } from "@/components/button-class";
import { crumbsFor } from "@/components/routes";
import { useNum, useT } from "@/components/i18n";
import { coverSrc, coverSrcSet } from "@/lib/cover-src";
import { countChars, countWords } from "@/lib/limits";
import { groupNum } from "@/lib/dates";

export function Accordion({
  title,
  children,
  defaultOpen = false,
  meta,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  meta?: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-line last:border-b-0">
      <summary className="flex min-h-14 items-center justify-between gap-3 py-3">
        <span className={meta ? "shrink-0 font-medium" : "font-medium"}>{title}</span>
        <span className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
          {meta}
          <ChevronDown size={18} className="chev shrink-0 transition-transform" aria-hidden />
        </span>
      </summary>
      <div className="pb-4 text-body leading-relaxed text-ink-soft">{children}</div>
    </details>
  );
}

/* ── Buttons ──────────────────────────────────────────────────────────── */

export { buttonClass, cn, type ButtonSize, type ButtonVariant } from "@/components/button-class";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading && <Spinner size={16} />}
      {children}
    </button>
  );
}

/** Round icon-only button. `label` is required: it is the accessible name. */
export function IconButton({
  label,
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cn("grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-surface-2 disabled:opacity-40", className)}
    >
      {children}
    </button>
  );
}

export function Spinner({ size = 18, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`spin shrink-0 ${className}`} aria-hidden />;
}

export function PageTitle({
  children,
  action,
  subtitle,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-3 pt-2">
      <div className="min-w-0">
        <h1 className="font-serif text-3xl leading-tight tracking-tight lg:text-4xl">{children}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** Surface container. `interactive` adds hover lift for clickable cards. */
export function Card({
  children,
  className = "",
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div className={cn("rounded-2xl border border-line bg-surface shadow-xs", interactive && "card-hover", className)}>
      {children}
    </div>
  );
}

/* ── Status & feedback ────────────────────────────────────────────────── */

const badgeTones = {
  neutral: "bg-surface-2 text-ink-soft",
  forest: "bg-forest-soft text-forest",
  gold: "bg-gold-soft text-gold",
  danger: "bg-danger-soft text-danger",
  solid: "bg-forest text-on-forest",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: keyof typeof badgeTones;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold", badgeTones[tone], className)}>
      {children}
    </span>
  );
}

/** Shimmering placeholder block. Size it with className. */
/**
 * The one Demo label (D-036): a page or control that is only a UI (sample data, nothing saved to the
 * account) says so with this, never with "coming soon". Whole pages are marked in components/routes.ts.
 */
export function DemoBadge({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span title={t("Sample data. Nothing here is saved or charged.", "নমুনা তথ্য। এখানে কিছু সংরক্ষণ বা চার্জ হয় না।")} className={className}>
      <Badge tone="gold">{t("Demo", "ডেমো")}</Badge>
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`skeleton block rounded-xl ${className}`} />;
}

/** Placeholder for a list of rows (avatar + two lines). */
export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <ul aria-hidden className="flex flex-col gap-5">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-start gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Row of book-cover placeholders. */
export function SkeletonCovers({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden className="grid grid-cols-3 gap-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="aspect-[2/3] w-full rounded-lg" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ))}
    </div>
  );
}

/** Friendly "nothing here yet" block with one clear next step. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  body,
  action,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center rounded-2xl border border-dashed border-line text-center ${
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-10"
      }`}
    >
      <span className={`grid place-items-center rounded-full bg-forest-soft text-forest ${compact ? "size-11" : "size-14"}`}>
        <Icon size={compact ? 20 : 26} strokeWidth={1.75} aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {body && <p className="max-w-xs text-sm text-ink-soft">{body}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/** Something went wrong, with a way out. */
export function ErrorState({
  title,
  body,
  onRetry,
  action,
}: {
  title?: string;
  body?: React.ReactNode;
  onRetry?: () => void;
  action?: React.ReactNode;
}) {
  const t = useT();
  title ??= t("Something went wrong", "কিছু একটা সমস্যা হয়েছে");
  if (body === undefined) body = t("Please try again.", "আবার চেষ্টা করুন।");
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-danger-soft text-danger">
        <TriangleAlert size={26} strokeWidth={1.75} aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {body && <p className="max-w-xs text-sm text-ink-soft">{body}</p>}
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {onRetry && (
          <Button size="sm" onClick={onRetry}>
            <RotateCw size={16} aria-hidden /> {t("Try again", "আবার চেষ্টা করুন")}
          </Button>
        )}
        {action}
      </div>
    </div>
  );
}

/* ── Forms ────────────────────────────────────────────────────────────── */

/** Label + control + hint/error, wired up with ids for screen readers. */
export function Field({
  label,
  hint,
  error,
  aside,
  children,
  className = "",
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  children: (a: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  const msg = error || hint;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        {aside}
      </div>
      {children({ id, "aria-describedby": msg ? msgId : undefined, "aria-invalid": error ? true : undefined })}
      {msg && (
        <p id={msgId} className={`mt-1.5 flex items-center gap-1.5 text-xs ${error ? "text-danger" : "text-ink-soft"}`}>
          {error && <CircleAlert size={14} aria-hidden className="shrink-0" />}
          {msg}
        </p>
      )}
    </div>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordInput({ className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const t = useT();
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`${field} pr-12 ${className}`} />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? t("Hide password", "পাসওয়ার্ড লুকান") : t("Show password", "পাসওয়ার্ড দেখান")}
        aria-pressed={show}
        className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
      >
        {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm font-medium text-forest underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}

export function SectionHead({ title, href }: { title: string; href?: string }) {
  const t = useT();
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {href && (
        <Link
          href={href}
          className="inline-flex items-center gap-0.5 rounded-full text-sm font-medium text-forest underline-offset-4 hover:underline"
        >
          {t("See all", "সব দেখুন")} <ChevronRight size={16} aria-hidden />
        </Link>
      )}
    </div>
  );
}

/* ── Shared mockup primitives ─────────────────────────────────────────── */

/**
 * Back arrow (always) plus a breadcrumb trail on wider screens, derived from
 * the route map in components/routes.ts so every page agrees.
 */
export function BackButton({ href }: { href?: string }) {
  const path = usePathname();
  const t = useT();
  const crumbs = crumbsFor(path);
  const cls = "-ml-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2";
  // Link when a target is known (works on first load); otherwise history back,
  // falling back to the parent section when there is no history (deep link).
  const fallback = crumbs.at(-1)?.href ?? "/";
  const back = href ? (
    <Link href={href} aria-label={t("Back", "ফিরে যান")} className={cls}>
      <ArrowLeft size={22} />
    </Link>
  ) : (
    <button
      onClick={() => (history.length > 1 ? history.back() : (location.href = fallback))}
      aria-label={t("Back", "ফিরে যান")}
      className={cls}
    >
      <ArrowLeft size={22} />
    </button>
  );
  return (
    <div className="mb-1 flex min-h-11 items-center gap-2">
      {back}
      {crumbs.length > 0 && <Breadcrumbs crumbs={crumbs} />}
    </div>
  );
}

export function Breadcrumbs({ crumbs }: { crumbs: { href: string; label: string; bn?: string }[] }) {
  const t = useT();
  return (
    <nav aria-label={t("Breadcrumb", "অবস্থান")} className="hidden min-w-0 sm:block">
      <ol className="flex items-center gap-1 text-sm text-ink-soft">
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight size={14} aria-hidden className="shrink-0 opacity-60" />}
            <Link href={c.href} className="truncate rounded-md px-1 hover:text-ink hover:underline underline-offset-4">
              {t(c.label, c.bn ?? c.label)}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Underline tabs. Controlled. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly { id: T; label: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const ids = tabs.map((t) => t.id).join();
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);

  // Sliding underline: measure the active tab, keep it in view.
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el) return;
    const measure = () => setBar({ x: el.offsetLeft, w: el.offsetWidth });
    measure();
    // Scroll the tab strip only (scrollIntoView would also scroll the page on load).
    const strip = list.current!;
    const left = el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2;
    if (el.offsetLeft < strip.scrollLeft || el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollTo({ left, behavior: motionOK() ? "smooth" : "auto" });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(strip); // its side padding changes with the width of the screen
    return () => ro.disconnect();
    // A tab added before this one moves it.
  }, [value, ids]);

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      className="no-scrollbar relative -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-line px-4 lg:-mx-8 lg:px-8"
    >
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            // Arrow keys move between tabs (WAI-ARIA tabs pattern).
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
            if (to < 0) return;
            e.preventDefault();
            onChange(tabs[to].id);
            list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
          }}
          className={`h-11 shrink-0 rounded-t-lg px-3 text-sm transition-colors hover:text-ink ${
            value === t.id ? "font-semibold text-forest" : "text-ink-soft"
          }`}
        >
          {t.label}
        </button>
      ))}
      {bar && (
        <span
          aria-hidden
          className="tab-bar pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-forest"
          style={{ width: bar.w, transform: `translateX(${bar.x}px)` }}
        />
      )}
    </div>
  );
}

/** True unless the OS or the in-app setting asks for reduced motion. */
export function motionOK() {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.motion === "reduce") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Horizontal scroller. Touch: native swipe. Mouse: drag, or the arrow buttons
 * that appear on hover. Edges fade only where there is more to see.
 * `step="card"` (D-028): discrete, one card at a time: mandatory snap that can't skip cards,
 * arrows that move exactly one card, and ←/→ keys while focus is inside; the arrows can be
 * reached with Tab too.
 */
export function Rail({
  children,
  className = "",
  as: Tag = "ul",
  label,
  role,
  bleed = true,
  step = "page",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "ul" | "div";
  label?: string;
  role?: string;
  bleed?: boolean;
  step?: "page" | "card";
}) {
  const t = useT();
  const ref = useRef<HTMLElement | null>(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true });
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const go = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const behavior = motionOK() ? "smooth" : "auto";
    if (step === "page") return el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior });
    // One card: the next (or previous) child's snap position, in scroll coordinates.
    const pad = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    const box = el.getBoundingClientRect().left;
    const stops = [...el.children].map((c) => c.getBoundingClientRect().left - box + el.scrollLeft - pad);
    const at = el.scrollLeft;
    const to = dir === 1 ? stops.find((x) => x > at + 4) : stops.filter((x) => x < at - 4).at(-1);
    if (to !== undefined) el.scrollTo({ left: Math.max(0, to), behavior });
  };
  const card = step === "card";

  const fade = 28;
  const mask = `linear-gradient(to right, ${edge.l ? "transparent" : "#000"} 0, #000 ${fade}px, #000 calc(100% - ${fade}px), ${
    edge.r ? "transparent" : "#000"
  } 100%)`;
  const arrow =
    "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink shadow-md opacity-0 transition-opacity group-hover/rail:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:grid";

  return (
    <div className={`group/rail relative ${bleed ? "-mx-4 lg:-mx-8" : ""}`}>
      <Tag
        ref={ref as React.Ref<never>}
        aria-label={label}
        role={role}
        className={`no-scrollbar flex snap-x overflow-x-auto overscroll-x-contain [&>*]:snap-start ${
          card ? "snap-mandatory [&>*]:snap-always" : "snap-proximity"
        } ${
          bleed ? "scroll-px-4 px-4 lg:scroll-px-8 lg:px-8" : ""
        } ${className}`}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        onPointerDown={(e: React.PointerEvent<HTMLElement>) => {
          if (e.pointerType !== "mouse" || e.button !== 0 || !ref.current) return;
          drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false };
        }}
        onPointerMove={(e: React.PointerEvent<HTMLElement>) => {
          const d = drag.current;
          const el = ref.current;
          if (!d || !el) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) > 5) {
            d.moved = true;
            el.style.scrollSnapType = "none";
            el.style.cursor = "grabbing";
          }
          if (d.moved) el.scrollLeft = d.left - dx;
        }}
        onPointerUp={() => {
          const el = ref.current;
          if (el) {
            el.style.scrollSnapType = "";
            el.style.cursor = "";
          }
          // keep `moved` until the click that follows, so the drag doesn't open a link
          setTimeout(() => (drag.current = null), 0);
        }}
        onPointerLeave={() => {
          if (drag.current && ref.current) {
            ref.current.style.scrollSnapType = "";
            ref.current.style.cursor = "";
          }
          drag.current = null;
        }}
        onClickCapture={(e: React.MouseEvent) => {
          if (drag.current?.moved) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDragStart={(e: React.DragEvent) => e.preventDefault()}
        onKeyDown={
          card
            ? (e: React.KeyboardEvent) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                if ((e.target as HTMLElement).closest("input, textarea, select, [role=slider]")) return;
                e.preventDefault();
                go(e.key === "ArrowRight" ? 1 : -1);
              }
            : undefined
        }
      >
        {children}
      </Tag>
      {edge.l && (
        <button type="button" tabIndex={card ? 0 : -1} aria-label={card ? t("Previous", "আগেরটি") : t("Scroll left", "বাঁয়ে সরান")} onClick={() => go(-1)} className={`${arrow} left-2 ${card ? "focus-visible:grid" : ""}`}>
          <ChevronLeft size={18} />
        </button>
      )}
      {edge.r && (
        <button type="button" tabIndex={card ? 0 : -1} aria-label={card ? t("Next", "পরেরটি") : t("Scroll right", "ডানে সরান")} onClick={() => go(1)} className={`${arrow} right-2 ${card ? "focus-visible:grid" : ""}`}>
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

/**
 * Cover banner + avatar/logo + actions. The avatar overlaps the banner;
 * actions sit below the banner so nothing collides.
 */
export function Hero({
  background,
  banner,
  avatar,
  actions,
}: {
  background: string;
  banner?: React.ReactNode;
  avatar: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div>
      <div className="relative -mx-4 h-32 overflow-hidden lg:mx-0 lg:rounded-2xl" style={{ background }} aria-hidden>
        <span className="hero-sheen absolute inset-0" />
        {banner}
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="relative z-10 -mt-10 shrink-0">{avatar}</div>
        {actions && <div className="mt-3 flex flex-wrap justify-end gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Pill toggle (filters, tags). */
export function Chip({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      type="button"
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors ${
        active
          ? "border-forest bg-forest font-medium text-on-forest shadow-sm"
          : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

const avatarSizes = { xs: "size-5 text-[0.6rem]", sm: "size-9 text-sm", md: "size-12 text-lg", lg: "size-20 text-3xl" };
const avatarTints = ["#1f3d2b", "#8c2b25", "#2c5866", "#b08d3c", "#3b2a4a", "#56713f"];

const avatarPx = { xs: 20, sm: 36, md: 48, lg: 80 };

/** Portraits are taller than the circle: show their top (the head), cut only where the photo itself is. */
export const portraitClass = "shrink-0 rounded-full bg-surface-2 object-cover object-top";

/** The large portrait of an author's own page: a rounded rectangle, 4:5. */
export const portraitFrame = "aspect-[4/5] w-28 shrink-0 rounded-2xl sm:w-36";

const tintOf = (name: string) => avatarTints[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % avatarTints.length];

/** The author page's portrait without a photo: the initial in the same frame. */
export function PortraitLetter({ name }: { name: string }) {
  return (
    <span aria-hidden className={`grid place-items-center font-serif text-5xl text-[#f3eedd] ${portraitFrame}`} style={{ background: tintOf(name) }}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}

/**
 * Initial-letter avatar with a stable tint per name; the picture instead when `src` is given, or `photo`
 * (an author photo's stored copy, D-061).
 */
export function Avatar({
  name,
  size = "md",
  src,
  photo,
}: {
  name: string;
  size?: keyof typeof avatarSizes;
  src?: string | null;
  photo?: string | null;
}) {
  const tint = tintOf(name);
  if (photo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small, already resized, served with cache headers
      <img
        src={coverSrc(photo, 128)}
        srcSet={coverSrcSet(photo)}
        sizes={`${avatarPx[size]}px`}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        className={cn(portraitClass, avatarSizes[size])}
      />
    );
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small, already resized, served with cache headers
      <img src={src} alt="" aria-hidden className={`shrink-0 rounded-full bg-surface-2 object-cover ${avatarSizes[size]}`} />
    );
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-serif text-[#f3eedd] ${avatarSizes[size]}`}
      style={{ background: tint }}
    >
      {[...name][0]?.toUpperCase()}
    </span>
  );
}

/** On/off switch with its label. */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? "bg-forest" : "bg-line-strong/60"}`}
      >
        <span
          className={`absolute top-1 size-5 rounded-full bg-surface shadow-sm transition-all ${checked ? "left-6" : "left-1"}`}
        />
      </button>
    </label>
  );
}

export function Progress({ value, className = "" }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-1.5 overflow-hidden rounded-full bg-surface-2 ${className}`}
    >
      <div className="grow-x h-full rounded-full bg-forest transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Counts up from 0 once when it first scrolls into view. Static if motion is reduced. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  const n = useNum();

  useEffect(() => {
    const el = ref.current;
    if (!el || done.current || !motionOK() || value < 2) {
      setShown(value);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      done.current = true;
      const t0 = performance.now();
      const dur = Math.min(900, 300 + value * 8);
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      setShown(0);
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);

  return (
    <span ref={ref} className="tabular-nums">
      {n(groupNum(shown))}
    </span>
  );
}

/** Big number + small label, used in stat rows. */
export function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="text-center">
      <p className="text-2xl font-semibold">{typeof value === "number" ? <CountUp value={value} /> : value}</p>
      <p className="text-2xs text-ink-soft">{label}</p>
    </div>
  );
}

/** Shared text-input style. */
export const field =
  "h-12 w-full rounded-xl border border-line-strong/50 bg-surface px-4 text-ink placeholder:text-ink-soft/70 outline-none transition-[border-color,box-shadow] hover:border-line-strong aria-invalid:border-danger disabled:opacity-60";

/** Multi-line variant of `field`. */
export const textareaField = field.replace("h-12", "min-h-28 py-3 leading-relaxed");

/** Pill search input; pair with an absolutely positioned icon at left-4. */
export const searchField = field.replace("rounded-xl", "rounded-full").replace("px-4", "pl-11 pr-4");

/**
 * Character (and optional word) counter for a field, from src/lib/limits.ts. Put it in
 * Field's `aside`. Turns red past the limit; pair it with a disabled submit.
 */
export function Counter({ value, max, maxWords }: { value: string; max: number; maxWords?: number }) {
  const num = useNum();
  const t = useT();
  const chars = countChars(value);
  const words = countWords(value);
  const over = chars > max || (maxWords !== undefined && words > maxWords);
  const near = chars > max * 0.8 || (maxWords !== undefined && words > maxWords * 0.8);
  return (
    <span
      aria-live={over ? "polite" : "off"}
      className={`shrink-0 text-xs tabular-nums ${over ? "font-semibold text-danger" : near ? "text-ink" : "text-ink-soft"}`}
    >
      {maxWords !== undefined && (
        <>
          {num(words)}/{num(maxWords)} {t("words", "শব্দ")} ·{" "}
        </>
      )}
      {num(chars)}/{num(max)}
    </span>
  );
}
