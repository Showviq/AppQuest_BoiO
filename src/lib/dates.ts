// Dates and numbers for rendered output, the same on the server and in the browser.
//
// Never use toLocaleDateString / toLocaleTimeString / toLocaleString / Intl.* in rendered
// output: Node and the browser ship different locale data ("Tue 8 Dec" vs "Tue, 8 Dec"),
// which breaks hydration. These helpers use fixed EN/BN name tables instead, and read the
// calendar in Bangladesh time (UTC+6, no daylight saving), so a server in another time zone
// renders the same day as the reader's browser.
//
// Client components use the bound versions from useFmt() (src/components/i18n.tsx).

/** The calendar day of a `date` column: pg reads it as midnight on the server's clock, so UTC could be the day before. */
export function dayOf(d: Date | string): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export type DateLang = "en" | "bn";
export type DateInput = string | number | Date;

const WEEKDAY = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  bn: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"],
};
const WEEKDAY_LONG = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  bn: ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"],
};
const WEEKDAY_NARROW = {
  en: ["S", "M", "T", "W", "T", "F", "S"],
  bn: ["র", "সো", "ম", "বু", "বৃ", "শু", "শ"],
};
const MONTH = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  bn: ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"],
};
const MONTH_LONG = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  bn: ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"],
};

export const DAY_MS = 86_400_000;
/** Bangladesh Standard Time, UTC+6 all year. */
const TZ_MS = 6 * 3_600_000;

/** Western digits → Bangla digits. */
export const bnDigits = (x: number | string) => String(x).replace(/\d/g, (c) => "০১২৩৪৫৬৭৮৯"[Number(c)]);
const digits = (x: number | string, lang: DateLang) => (lang === "bn" ? bnDigits(x) : String(x));

/** 1234567 → "1,234,567" (intl) or "12,34,567" (indian); Bangla digits in Bangla. */
export function groupNum(n: number, lang: DateLang = "en", style: "intl" | "indian" = "intl") {
  const neg = n < 0;
  const [int, frac] = String(Math.abs(n)).split(".");
  let out: string;
  if (style === "indian" && int.length > 3) {
    const head = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    out = `${head},${int.slice(-3)}`;
  } else out = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return digits(`${neg ? "-" : ""}${out}${frac ? `.${frac}` : ""}`, lang);
}

type Parts = { y: number; m: number; d: number; wd: number; h: number; min: number };

/**
 * Calendar parts in Bangladesh time. A plain "YYYY-MM-DD" (or "YYYY-MM-DDTHH:mm" without a
 * zone) is read as written, so it never shifts with the machine's time zone.
 */
export function dateParts(input: DateInput): Parts {
  if (typeof input === "string") {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(input);
    if (m) {
      const [y, mo, d, h, min] = [m[1], m[2], m[3] ?? "01", m[4] ?? "0", m[5] ?? "0"].map(Number);
      return { y, m: mo - 1, d, wd: new Date(Date.UTC(y, mo - 1, d)).getUTCDay(), h, min };
    }
  }
  const ms = typeof input === "number" ? input : typeof input === "string" ? Date.parse(input) : input.getTime();
  const x = new Date(ms + TZ_MS);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), wd: x.getUTCDay(), h: x.getUTCHours(), min: x.getUTCMinutes() };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-08" in Bangladesh time: the key for "today", daily rotations and date compares. */
export const dayKey = (input: DateInput = Date.now()) => {
  const p = dateParts(input);
  return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
};
/** "2026-12-08" + 3 → "2026-12-11". */
export const addDays = (key: string, n: number) => new Date(Date.parse(`${key.slice(0, 10)}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** Whole days from `from` to `to` (both day keys). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / DAY_MS);
/** A number that goes up by one each Bangladesh day: for "one a day" rotations. */
export const dayNumber = (input: DateInput = Date.now()) => Math.floor(Date.parse(`${dayKey(input)}T00:00:00Z`) / DAY_MS);

export const weekdayName = (input: DateInput, lang: DateLang = "en", width: "short" | "long" | "narrow" = "short") =>
  (width === "long" ? WEEKDAY_LONG : width === "narrow" ? WEEKDAY_NARROW : WEEKDAY)[lang][dateParts(input).wd];
export const monthName = (input: DateInput, lang: DateLang = "en", width: "short" | "long" = "short") =>
  (width === "long" ? MONTH_LONG : MONTH)[lang][dateParts(input).m];

/** "8 Dec" / "৮ ডিসে". */
export const fmtDay = (input: DateInput, lang: DateLang = "en") => {
  const p = dateParts(input);
  return `${digits(p.d, lang)} ${MONTH[lang][p.m]}`;
};
/** "8 Dec 2026" / "৮ ডিসে ২০২৬". */
export const fmtDate = (input: DateInput, lang: DateLang = "en") => {
  const p = dateParts(input);
  return `${digits(p.d, lang)} ${MONTH[lang][p.m]} ${digits(p.y, lang)}`;
};
/** "Tue 8 Dec" / "মঙ্গল ৮ ডিসে". */
export const fmtWeekdayDay = (input: DateInput, lang: DateLang = "en") => `${weekdayName(input, lang)} ${fmtDay(input, lang)}`;
/** "December 2026" / "ডিসেম্বর ২০২৬". */
export const fmtMonthYear = (input: DateInput, lang: DateLang = "en") => {
  const p = dateParts(input);
  return `${MONTH_LONG[lang][p.m]} ${digits(p.y, lang)}`;
};
/** "4:05 pm" / "১৬:০৫". */
export const fmtTime = (input: DateInput, lang: DateLang = "en") => {
  const p = dateParts(input);
  if (lang === "bn") return bnDigits(`${pad(p.h)}:${pad(p.min)}`);
  return `${p.h % 12 || 12}:${pad(p.min)} ${p.h < 12 ? "am" : "pm"}`;
};
/** "Sat 7 Dec, 8:00 pm". */
export const fmtDateTime = (input: DateInput, lang: DateLang = "en") => `${fmtWeekdayDay(input, lang)}, ${fmtTime(input, lang)}`;

/** Short relative time: "now", "5m", "3h", "2d", "4w", then the date. Pass `now` from useNow(). */
export function fmtAgo(input: DateInput, now: number, lang: DateLang = "en") {
  const ms = typeof input === "number" ? input : typeof input === "string" ? Date.parse(input) : input.getTime();
  const s = Math.max(0, (now - ms) / 1000);
  const unit = (v: number, en: string, bn: string) => (lang === "bn" ? `${bnDigits(v)} ${bn} আগে` : `${v}${en} ago`);
  if (s < 60) return lang === "bn" ? "এইমাত্র" : "now";
  if (s < 3600) return unit(Math.floor(s / 60), "m", "মিনিট");
  if (s < 86400) return unit(Math.floor(s / 3600), "h", "ঘণ্টা");
  if (s < 7 * 86400) return unit(Math.floor(s / 86400), "d", "দিন");
  if (s < 30 * 86400) return unit(Math.floor(s / (7 * 86400)), "w", "সপ্তাহ");
  return fmtDate(ms, lang);
}

/** "now", "5m", "3h", "2d", "1w", "4mo", "2y": the short relative time screens show (useAgo translates it). */
export function shortAgo(t: number, now = Date.now()) {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  if (s < 30 * 86400) return `${Math.floor(s / (7 * 86400))}w`;
  if (s < 365 * 86400) return `${Math.floor(s / (30 * 86400))}mo`;
  return `${Math.floor(s / (365 * 86400))}y`;
}
