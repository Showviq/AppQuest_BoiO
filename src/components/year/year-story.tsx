"use client";

// Year in Books (D-028): full-screen story cards. Tap the right side (or →, Space) for the next
// card, the left side (or ←) for the previous one; swipe sideways to move, down to close; press
// and hold to pause; Esc closes. Cards advance on their own every few seconds unless motion is
// reduced (then the reader moves them). The last card shares the recap as an image.

import { BookOpen, Download, Feather, Heart, Moon, Pause, Play, RotateCcw, Share2, Sparkles, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useFmt, useLang, useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { motionOK } from "@/components/ui";
import { highlightHref } from "@/components/highlights/highlight-ui";
import { type YearReview, yearReview } from "./data";
import { type ShareFormat, makeShareImage } from "./share-image";

const DURATION = 6000;
const HOLD_MS = 220;

type Slide = { id: string; bg: string; fg: string; body: React.ReactNode };

const C = {
  night: "#12143a",
  indigo: "#2e3192",
  lime: "#c6ff3d",
  rose: "#ff7aa2",
  marigold: "#ffc24b",
  teal: "#4fd8c4",
  cream: "#f6f1df",
};

export function YearStory({ year }: { year: number }) {
  const r = yearReview(year);
  const t = useT();
  const fmt = useFmt();
  const n = useNum();
  const router = useRouter();
  const slides = useSlides(r);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [auto, setAuto] = useState(false);
  const bar = useRef<HTMLSpanElement>(null);
  const elapsed = useRef(0);
  const press = useRef<{ x: number; y: number; at: number; held: boolean; timer: number } | null>(null);
  const last = slides.length - 1;

  const close = useCallback(() => {
    if (history.length > 1) router.back();
    else router.push("/");
  }, [router]);
  const go = useCallback(
    (d: 1 | -1) => {
      elapsed.current = 0;
      setI((x) => Math.max(0, Math.min(last, x + d)));
    },
    [last],
  );

  // Auto-advance only when motion is fine (decided after mount, so the server render agrees).
  useEffect(() => setAuto(motionOK()), []);

  useEffect(() => {
    elapsed.current = 0;
  }, [i]);

  useEffect(() => {
    if (!auto || paused || i === last) {
      if (bar.current) bar.current.style.width = i === last || !auto ? "100%" : `${(elapsed.current / DURATION) * 100}%`;
      return;
    }
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      if (!document.hidden) elapsed.current += now - prev;
      prev = now;
      if (bar.current) bar.current.style.width = `${Math.min(100, (elapsed.current / DURATION) * 100)}%`;
      if (elapsed.current >= DURATION) go(1);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [auto, paused, i, last, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("button, a")) {
        if (e.key === "Escape") close();
        return;
      }
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [go, close]);

  const s = slides[i];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(`Your ${year} in books`, `আপনার ${n(year)}, বইয়ে বইয়ে`)}
      className="fixed inset-0 z-[60] flex items-stretch justify-center bg-[#0b0c26]"
    >
      <div
        className="relative flex h-full w-full max-w-md select-none flex-col overflow-hidden transition-colors duration-500 sm:my-4 sm:h-auto sm:rounded-3xl"
        style={{ background: s.bg, color: s.fg }}
      >
        {/* Progress bars */}
        <div className="relative z-20 flex gap-1 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]" aria-hidden>
          {slides.map((x, k) => (
            <span key={x.id} className="h-1 flex-1 overflow-hidden rounded-full" style={{ background: `${s.fg}33` }}>
              <span
                ref={k === i ? bar : undefined}
                className="block h-full rounded-full"
                style={{ background: s.fg, width: k < i ? "100%" : k > i ? "0%" : undefined }}
              />
            </span>
          ))}
        </div>
        <div className="relative z-20 flex items-center justify-between px-3 pt-2 text-sm">
          <span className="font-display font-extrabold tracking-tight opacity-90">Boi-O · {n(year)}</span>
          <span className="flex items-center">
            {auto && i !== last && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? t("Play", "চালান") : t("Pause", "থামান")}
                className="grid size-11 place-items-center rounded-full hover:bg-black/10"
              >
                {paused ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />}
              </button>
            )}
            <button type="button" onClick={close} aria-label={t("Close", "বন্ধ করুন")} className="grid size-11 place-items-center rounded-full hover:bg-black/10">
              <X size={22} aria-hidden />
            </button>
          </span>
        </div>

        {/* Card */}
        <div
          key={s.id}
          className="stagger relative z-10 flex flex-1 flex-col justify-center px-7 pb-10"
          aria-live="polite"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button, a")) return;
            const timer = window.setTimeout(() => {
              if (press.current) press.current.held = true;
              setPaused(true);
            }, HOLD_MS);
            press.current = { x: e.clientX, y: e.clientY, at: Date.now(), held: false, timer };
          }}
          onPointerUp={(e) => {
            const p = press.current;
            press.current = null;
            if (!p) return;
            clearTimeout(p.timer);
            if (p.held) {
              setPaused(false);
              return;
            }
            const dx = e.clientX - p.x;
            const dy = e.clientY - p.y;
            if (dy > 80 && Math.abs(dy) > Math.abs(dx)) return close();
            if (Math.abs(dx) > 50) return go(dx < 0 ? 1 : -1);
            const box = e.currentTarget.getBoundingClientRect();
            go(e.clientX - box.left < box.width / 3 ? -1 : 1);
          }}
          onPointerCancel={() => {
            if (press.current) clearTimeout(press.current.timer);
            press.current = null;
            setPaused(false);
          }}
        >
          {s.body}
        </div>

        <p className="sr-only">
          {t(`Card ${i + 1} of ${slides.length}. Use the arrow keys to move.`, `কার্ড ${fmt.num(i + 1)} / ${fmt.num(slides.length)}। তীর-চাবি দিয়ে সরান।`)}
        </p>
        <div className="relative z-20 flex justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs opacity-70">
          <button type="button" onClick={() => go(-1)} disabled={i === 0} className="h-9 rounded-full px-3 disabled:opacity-0">
            ‹ {t("Back", "আগের")}
          </button>
          <button type="button" onClick={() => go(1)} disabled={i === last} className="h-9 rounded-full px-3 disabled:opacity-0">
            {t("Next", "পরের")} ›
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Slides ───────────────────────────────────────────────────────────── */

function Big({ children }: { children: React.ReactNode }) {
  return <p className="font-display text-[5.5rem] font-extrabold leading-none tracking-tight tabular-nums">{children}</p>;
}
function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] opacity-80">{children}</p>;
}
function Line({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 max-w-xs text-lg leading-snug opacity-90">{children}</p>;
}

function useSlides(r: YearReview): Slide[] {
  const t = useT();
  const fmt = useFmt();
  const n = useNum();
  const y = n(r.year);
  const title = (b: { title: string; titleAlt: string; lang: string }) => (fmt.lang === "bn" || b.lang === "en" ? b.title : b.titleAlt);
  const monthName = (m: number) => fmt.month(`2000-${String(m + 1).padStart(2, "0")}-15`, "long");
  const max = Math.max(...r.monthly);

  return [
    {
      id: "intro",
      bg: `radial-gradient(120% 80% at 80% 0%, ${C.indigo} 0%, ${C.night} 60%)`,
      fg: C.cream,
      body: (
        <>
          <div className="mb-10 flex -space-x-6" aria-hidden>
            {r.shelf.slice(0, 5).map((b, k) => (
              <span key={b.id} className="w-20 shrink-0" style={{ transform: `rotate(${(k - 2) * 6}deg) translateY(${Math.abs(k - 2) * 6}px)` }}>
                <BookCover book={b} size="sm" fill />
              </span>
            ))}
          </div>
          <Kicker>{t("Year in Books", "বইয়ের বছর")}</Kicker>
          <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight">
            {t(`Your ${y}`, `আপনার ${y}`)}
            <br />
            <span style={{ color: C.lime }}>{t("in books", "বইয়ে বইয়ে")}</span>
          </h1>
          <Line>{t("Tap to begin. Hold to pause.", "শুরু করতে ট্যাপ করুন। থামাতে চেপে ধরুন।")}</Line>
        </>
      ),
    },
    {
      id: "books",
      bg: C.lime,
      fg: C.night,
      body: (
        <>
          <Kicker>{t("You finished", "আপনি শেষ করেছেন")}</Kicker>
          <Big>{fmt.num(r.booksRead)}</Big>
          <p className="mt-1 font-display text-3xl font-extrabold">{t("books", "টি বই")}</p>
          <div className="mt-8 grid grid-cols-5 gap-2" aria-hidden>
            {r.shelf.map((b) => (
              <BookCover key={b.id} book={b} size="sm" fill />
            ))}
          </div>
        </>
      ),
    },
    {
      id: "pages",
      bg: `linear-gradient(160deg, ${C.night} 0%, #1c1f52 100%)`,
      fg: C.cream,
      body: (
        <>
          <BookOpen size={40} style={{ color: C.marigold }} aria-hidden />
          <Kicker>
            <span className="mt-4 block">{t("Pages turned", "উল্টানো পাতা")}</span>
          </Kicker>
          <Big>
            <span style={{ color: C.marigold }}>{fmt.num(r.pages)}</span>
          </Big>
          <Line>
            {t(
              `About ${Math.round(r.pages / 365)} pages a day, every day of the year.`,
              `দিনে গড়ে প্রায় ${fmt.num(Math.round(r.pages / 365))} পাতা, বছরের প্রতিদিন।`,
            )}
          </Line>
        </>
      ),
    },
    {
      id: "genre",
      bg: C.rose,
      fg: C.night,
      body: (
        <>
          <Kicker>{t("Top genre", "প্রিয় ধরন")}</Kicker>
          <h2 className="font-display text-6xl font-extrabold leading-none tracking-tight">{t(r.topGenre.en, r.topGenre.bn)}</h2>
          <Line>
            {t(`${r.topGenre.count} of your ${r.booksRead} books.`, `আপনার ${fmt.num(r.booksRead)}টি বইয়ের ${fmt.num(r.topGenre.count)}টি।`)}
          </Line>
          <div className="mt-6 h-4 w-full overflow-hidden rounded-full bg-black/15" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${Math.round(r.topGenre.share * 100)}%`, background: C.night }} />
          </div>
        </>
      ),
    },
    {
      id: "longest",
      bg: C.marigold,
      fg: C.night,
      body: (
        <>
          <Kicker>{t("Longest book", "সবচেয়ে বড় বই")}</Kicker>
          <div className="flex items-end gap-5">
            <span className="w-32 shrink-0 -rotate-3">
              <BookCover book={r.longest} size="lg" fill />
            </span>
            <div className="min-w-0">
              <p className="font-serif text-2xl leading-tight">{title(r.longest)}</p>
              <p className="mt-1 text-sm opacity-80">{r.longest.lang === "bn" ? t(r.longest.authorAlt, r.longest.author) : t(r.longest.author, r.longest.authorAlt)}</p>
            </div>
          </div>
          <p className="mt-8 font-display text-5xl font-extrabold tabular-nums">
            {fmt.num(r.longest.pages)} <span className="text-2xl">{t("pages", "পাতা")}</span>
          </p>
        </>
      ),
    },
    {
      id: "author",
      bg: `radial-gradient(100% 70% at 20% 100%, #2c5866 0%, ${C.night} 70%)`,
      fg: C.cream,
      body: (
        <>
          <Kicker>{t("Favourite author", "প্রিয় লেখক")}</Kicker>
          <span className="mb-6 grid size-28 place-items-center rounded-full font-serif text-6xl" style={{ background: C.teal, color: C.night }} aria-hidden>
            {[...t(r.favouriteAuthor.en, r.favouriteAuthor.bn)][0]}
          </span>
          <h2 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight">{t(r.favouriteAuthor.en, r.favouriteAuthor.bn)}</h2>
          <Line>{t(`${r.favouriteAuthor.books} books by them this year.`, `এ বছর তাঁর ${fmt.num(r.favouriteAuthor.books)}টি বই।`)}</Line>
        </>
      ),
    },
    {
      id: "highlight",
      bg: C.cream,
      fg: C.night,
      body: (
        <>
          <Kicker>{t("Your most-hearted highlight", "সবচেয়ে বেশি ভালোবাসা পাওয়া হাইলাইট")}</Kicker>
          <Feather size={28} className="mb-3 opacity-60" aria-hidden />
          <blockquote className="font-serif text-3xl leading-snug">“{r.highlight.text}”</blockquote>
          <p className="mt-5 text-base font-semibold">— {title(r.highlight.book)}</p>
          <p className="mt-6 inline-flex items-center gap-2 text-lg font-semibold" style={{ color: "#b4235a" }}>
            <Heart size={22} fill="currentColor" aria-hidden /> {fmt.num(r.highlight.hearts)} {t("hearts", "হার্ট")}
          </p>
          <Link href={highlightHref(r.highlight)} className="mt-4 text-sm underline underline-offset-4 opacity-70">
            {t("Open highlight", "হাইলাইট খুলুন")}
          </Link>
        </>
      ),
    },
    {
      id: "month",
      bg: C.teal,
      fg: C.night,
      body: (
        <>
          <Kicker>{t("Busiest month", "সবচেয়ে ব্যস্ত মাস")}</Kicker>
          <h2 className="font-display text-6xl font-extrabold leading-none tracking-tight">{monthName(r.busiestMonth)}</h2>
          <Line>{t(`${max} books finished.`, `${fmt.num(max)}টি বই শেষ।`)}</Line>
          <div className="mt-8 flex h-32 items-end gap-1.5" aria-hidden>
            {r.monthly.map((v, m) => (
              <span key={m} className="flex flex-1 flex-col items-center gap-1">
                <span
                  className="w-full rounded-t-md"
                  style={{ height: `${Math.max(4, (v / max) * 100)}px`, background: m === r.busiestMonth ? C.night : "rgba(18,20,58,.3)" }}
                />
                <span className="text-[10px] font-semibold">{fmt.month(`2000-${String(m + 1).padStart(2, "0")}-15`).slice(0, fmt.lang === "bn" ? 2 : 1)}</span>
              </span>
            ))}
          </div>
        </>
      ),
    },
    {
      id: "type",
      bg: `radial-gradient(90% 60% at 50% 20%, #3b2a4a 0%, ${C.night} 75%)`,
      fg: C.cream,
      body: (
        <>
          <Moon size={44} style={{ color: C.lime }} aria-hidden />
          <Kicker>
            <span className="mt-5 block">{t("Your reader type", "আপনি কেমন পাঠক")}</span>
          </Kicker>
          <h2 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight" style={{ color: C.lime }}>
            {t(r.readerType.en, r.readerType.bn)}
          </h2>
          <Line>{t(...r.readerType.why)}</Line>
        </>
      ),
    },
    {
      id: "summary",
      bg: `linear-gradient(170deg, ${C.indigo} 0%, ${C.night} 70%)`,
      fg: C.cream,
      body: <Summary r={r} />,
    },
  ];
}

function Summary({ r }: { r: YearReview }) {
  const t = useT();
  const fmt = useFmt();
  const n = useNum();
  const toast = useToast();
  const { lang } = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const y = n(r.year);

  // Drawn in the browser so Bangla shapes correctly (see share-image.ts); follows the app language.
  const share = async (format: ShareFormat) => {
    setBusy(format);
    try {
      const blob = await makeShareImage(r, format, lang);
      const file = new File([blob], `boio-${r.year}-in-books-${format}.png`, { type: "image/png" });
      const text = t(`My ${r.year} in books on Boi-O`, `Boi-O-তে আমার ${y}, বইয়ে বইয়ে`);
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: text, text });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast(t("Image saved", "ছবি সেভ হয়েছে"), "success");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(t("Couldn't make the image", "ছবি বানানো গেল না"), "error");
    } finally {
      setBusy(null);
    }
  };

  const preview = async () => {
    // Open the tab now (inside the click) so pop-up blockers allow it, then fill it in.
    const tab = window.open("", "_blank");
    try {
      const url = URL.createObjectURL(await makeShareImage(r, "story", lang));
      if (tab) tab.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      toast(t("Couldn't make the image", "ছবি বানানো গেল না"), "error");
    }
  };

  const stats: [React.ReactNode, string][] = [
    [fmt.num(r.booksRead), t("books", "বই")],
    [fmt.num(r.pages), t("pages", "পাতা")],
    [t(r.topGenre.en, r.topGenre.bn), t("top genre", "প্রিয় ধরন")],
    [t(r.favouriteAuthor.en, r.favouriteAuthor.bn), t("favourite author", "প্রিয় লেখক")],
  ];

  return (
    <>
      <Trophy size={36} style={{ color: C.lime }} aria-hidden />
      <h2 className="mt-3 font-display text-4xl font-extrabold leading-tight tracking-tight">
        {t(`That was your ${y}`, `এই ছিল আপনার ${y}`)}
      </h2>
      <p className="mt-1 text-lg" style={{ color: C.lime }}>
        <Sparkles size={16} className="mr-1 inline" aria-hidden />
        {t(r.readerType.en, r.readerType.bn)}
      </p>
      <dl className="mt-6 grid grid-cols-2 gap-3">
        {stats.map(([v, l]) => (
          <div key={l} className="rounded-2xl bg-white/10 p-3">
            <dt className="text-xs opacity-75">{l}</dt>
            <dd className="mt-0.5 truncate font-display text-2xl font-extrabold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => share("story")}
          disabled={!!busy}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-60"
          style={{ background: C.lime, color: C.night }}
        >
          <Share2 size={18} aria-hidden /> {busy === "story" ? t("Making image…", "ছবি তৈরি হচ্ছে…") : t("Share as story", "স্টোরি হিসেবে শেয়ার")}
        </button>
        <button
          type="button"
          onClick={() => share("square")}
          disabled={!!busy}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/30 font-semibold disabled:opacity-60"
        >
          <Download size={18} aria-hidden /> {busy === "square" ? t("Making image…", "ছবি তৈরি হচ্ছে…") : t("Square post", "বর্গ পোস্ট")}
        </button>
        <button type="button" onClick={preview} disabled={!!busy} className="mt-1 text-center text-xs underline underline-offset-4 opacity-70">
          {t("Preview image", "ছবি দেখুন")}
        </button>
      </div>
      <p className="mt-4 inline-flex items-center gap-1 text-xs opacity-60">
        <RotateCcw size={12} aria-hidden /> {t("Tap the left side to look back", "আগের কার্ডে যেতে বাঁ দিকে ট্যাপ করুন")}
      </p>
    </>
  );
}
