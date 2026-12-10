// Demo literary events, fairs and Boi Mela data (illustrative, not the real fair layout).

/**
 * Events (D-027): book fairs run all year (Ekushey in February, district and campus boi
 * melas, publisher fairs) alongside launches, meetups, workshops, signings and club meetings.
 * Shapes follow content.fair / content.event in db/schema/app-v0-draft.sql. Dates are relative
 * to today so the demo always has something on.
 */

import { addDays, dateParts, dayKey } from "@/lib/dates";

export const eventTypes = ["Fair", "Book launch", "Meetup", "Workshop", "Signing", "Book club"] as const;
export type EventType = (typeof eventTypes)[number];

export type FairKind = "ekushey" | "district" | "campus" | "publisher" | "other";
export type Fair = {
  id: string;
  kind: FairKind;
  name: string;
  nameBn: string;
  district: string;
  venue: string;
  /** ISO dates, inclusive. */
  startsOn: string;
  endsOn: string;
  /** Ekushey: featured (top of Events, Home card) while it runs. */
  featured?: boolean;
  /** Where the fair has its own page. */
  href?: string;
  stalls?: number;
};

export type LitEvent = {
  id: string;
  title: string;
  type: EventType;
  date: string; // ISO date
  time: string;
  venue: string;
  area: string;
  district: string;
  host: string;
  seats: number;
  going: number;
  price: number; // 0 = free
  /** Part of a fair (content.event.fair_id). */
  fairId?: string;
  pin?: { x: number; y: number }; // % position on the stylised Dhaka map; none = elsewhere/online
  about: string;
  aboutBn?: string;
};

const DAY = 86_400_000;
/** YYYY-MM-DD (Bangladesh time), `n` days from today. */
export const dayFromToday = (n: number) => addDays(dayKey(), n);
export const todayIso = () => dayFromToday(0);

/** Ekushey Boi Mela: all of February (this year's if not over yet, else next year's). */
function ekushey(): Pick<Fair, "startsOn" | "endsOn"> {
  const p = dateParts(Date.now());
  const y = p.m >= 2 ? p.y + 1 : p.y;
  return { startsOn: `${y}-02-01`, endsOn: `${y}-02-28` };
}

export const fairs: Fair[] = [
  { id: "ekushey", kind: "ekushey", name: "Amar Ekushey Boi Mela", nameBn: "অমর একুশে বইমেলা", district: "Dhaka", venue: "Bangla Academy & Suhrawardy Udyan", ...ekushey(), featured: true, href: "/boimela", stalls: 600 },
  { id: "ctg-mela", kind: "district", name: "Chattogram Boi Mela", nameBn: "চট্টগ্রাম বইমেলা", district: "Chattogram", venue: "CRB Shiriz Tola", startsOn: dayFromToday(-3), endsOn: dayFromToday(7), stalls: 120 },
  { id: "ru-mela", kind: "campus", name: "Rajshahi University Boi Mela", nameBn: "রাজশাহী বিশ্ববিদ্যালয় বইমেলা", district: "Rajshahi", venue: "Central Library field, RU", startsOn: dayFromToday(10), endsOn: dayFromToday(14), stalls: 45 },
  { id: "sylhet-mela", kind: "district", name: "Sylhet Boi Utshob", nameBn: "সিলেট বই উৎসব", district: "Sylhet", venue: "Kendriyo Shahid Minar", startsOn: dayFromToday(24), endsOn: dayFromToday(33), stalls: 80 },
  { id: "batighor-fair", kind: "publisher", name: "Batighor winter fair", nameBn: "বাতিঘর শীতের মেলা", district: "Dhaka", venue: "Batighor, Banglamotor", startsOn: dayFromToday(5), endsOn: dayFromToday(8), stalls: 1 },
  { id: "khulna-mela", kind: "district", name: "Khulna Boi Mela", nameBn: "খুলনা বইমেলা", district: "Khulna", venue: "Shiv Bari", startsOn: dayFromToday(-40), endsOn: dayFromToday(-31), stalls: 60 },
];

export const getFair = (id: string) => fairs.find((f) => f.id === id);
/** Running today. */
export const fairIsOn = (f: Fair, today = todayIso()) => f.startsOn <= today && today <= f.endsOn;
/** Days until it starts (0 if running, negative if over). */
export const daysUntil = (iso: string, today = todayIso()) => Math.round((Date.parse(iso) - Date.parse(today)) / DAY);

/**
 * Fairs to show now: running, or starting within `withinDays`; running first, then nearest
 * start. `district` (the reader's) floats its fairs to the top. Home uses withinDays = 14.
 */
export function fairsNow(withinDays = 365, district?: string) {
  const today = todayIso();
  return fairs
    .filter((f) => f.endsOn >= today && daysUntil(f.startsOn, today) <= withinDays)
    .sort(
      (a, b) =>
        Number(fairIsOn(b, today)) - Number(fairIsOn(a, today)) ||
        Number(b.district === district) - Number(a.district === district) ||
        a.startsOn.localeCompare(b.startsOn),
    );
}

const d = dayFromToday;
export const events: LitEvent[] = [
  { id: "e1", title: "“নীল খাম” প্রকাশনা উৎসব", type: "Book launch", date: d(1), time: "17:00", venue: "Bengal Boi", area: "Lalmatia", district: "Dhaka", host: "অন্যপ্রকাশ", seats: 80, going: 54, price: 0, pin: { x: 34, y: 50 }, about: "Reading, signing, tea.", aboutBn: "পাঠ, অটোগ্রাফ, চা।" },
  { id: "e2", title: "Feluda fan meetup", type: "Meetup", date: d(2), time: "16:00", venue: "Dhanmondi Lake", area: "Dhanmondi", district: "Dhaka", host: "Thriller & Rohossho", seats: 40, going: 31, price: 0, pin: { x: 40, y: 62 }, about: "Quiz, swap, adda.", aboutBn: "কুইজ, বই বদল, আড্ডা।" },
  { id: "e3", title: "Writing short fiction", type: "Workshop", date: d(3), time: "10:00", venue: "Bishwo Shahitto Kendro", area: "Banglamotor", district: "Dhaka", host: "Boi-O", seats: 25, going: 25, price: 300, pin: { x: 54, y: 52 }, about: "3-hour hands-on workshop.", aboutBn: "৩ ঘণ্টার হাতে-কলমে কর্মশালা।" },
  { id: "e4", title: "পথের পাঁচালী পাঠচক্র", type: "Book club", date: d(4), time: "19:00", venue: "Online", area: "Online", district: "Online", host: "Classics, slowly", seats: 100, going: 47, price: 0, about: "Chapters 1–10.", aboutBn: "অধ্যায় ১–১০।" },
  { id: "e5", title: "Translators’ adda", type: "Meetup", date: d(6), time: "18:00", venue: "Batighor", area: "Banglamotor", district: "Dhaka", host: "বাতিঘর", seats: 30, going: 12, price: 0, fairId: "batighor-fair", pin: { x: 58, y: 47 }, about: "Bangla ↔ English translation talk.", aboutBn: "বাংলা ↔ ইংরেজি অনুবাদ নিয়ে আলাপ।" },
  { id: "e6", title: "Poetry night", type: "Meetup", date: d(6), time: "18:30", venue: "Chhayanaut", area: "Dhanmondi", district: "Dhaka", host: "কবিতার আড্ডা", seats: 60, going: 38, price: 0, pin: { x: 37, y: 70 }, about: "Open mic.", aboutBn: "খোলা মঞ্চ।" },
  { id: "e7", title: "Zine making", type: "Workshop", date: d(7), time: "11:00", venue: "Kolaboti", area: "Gulshan", district: "Dhaka", host: "DU Readers’ Club", seats: 20, going: 9, price: 200, pin: { x: 70, y: 24 }, about: "Bring scissors.", aboutBn: "কাঁচি সঙ্গে আনুন।" },
  { id: "e8", title: "“শহরের শেষ ট্রেন” লঞ্চ", type: "Book launch", date: d(9), time: "17:30", venue: "Pathak Shamabesh", area: "Shahbag", district: "Dhaka", host: "প্রথমা প্রকাশন", seats: 120, going: 63, price: 0, pin: { x: 56, y: 62 }, about: "Debut novel launch.", aboutBn: "প্রথম উপন্যাসের প্রকাশ।" },
  { id: "e9", title: "Chattogram Boi Mela", type: "Fair", date: d(0), time: "14:00", venue: "CRB Shiriz Tola", area: "Chattogram", district: "Chattogram", host: "Chattogram Book Publishers", seats: 5000, going: 1830, price: 0, fairId: "ctg-mela", about: "120 stalls, readings every evening.", aboutBn: "১২০টি স্টল, প্রতি সন্ধ্যায় পাঠ।" },
  { id: "e10", title: "Signing: সমুদ্রের গল্প", type: "Signing", date: d(2), time: "16:00", venue: "Pavilion 4, Boi Mela", area: "Chattogram", district: "Chattogram", host: "অন্যপ্রকাশ", seats: 150, going: 71, price: 0, fairId: "ctg-mela", about: "Meet the author, get your copy signed.", aboutBn: "লেখকের সঙ্গে দেখা, বইয়ে স্বাক্ষর।" },
  { id: "e11", title: "Campus readers’ quiz", type: "Meetup", date: d(11), time: "15:00", venue: "TSC, RU", area: "Rajshahi", district: "Rajshahi", host: "RU Debating & Readers", seats: 80, going: 22, price: 0, fairId: "ru-mela", about: "Team quiz on Bangla classics.", aboutBn: "বাংলা ক্লাসিক নিয়ে দলগত কুইজ।" },
  { id: "e12", title: "Sylhet Boi Utshob opening", type: "Fair", date: d(24), time: "11:00", venue: "Kendriyo Shahid Minar", area: "Sylhet", district: "Sylhet", host: "Sylhet Shahitto Parishad", seats: 3000, going: 410, price: 0, fairId: "sylhet-mela", about: "Opening day with children’s corner.", aboutBn: "উদ্বোধনী দিন, শিশু কর্নারসহ।" },
];

export const districtsWithEvents = [...new Set(events.map((e) => e.district))];

/* ── Boi Mela ─────────────────────────────────────────────────────────────── */

export type Zone = "Bangla Academy" | "Suhrawardy Udyan";

/** Stalls placed on a 100×100 venue grid for the SVG map. */
export type MelaStall = { id: string; publisher: string; publisherId?: string; stall: string; zone: Zone; x: number; y: number };
export const melaStalls: MelaStall[] = [
  { id: "s1", publisher: "অন্যপ্রকাশ", publisherId: "onnoprokash", stall: "Pavilion 12", zone: "Suhrawardy Udyan", x: 60, y: 22 },
  { id: "s2", publisher: "প্রথমা প্রকাশন", publisherId: "prothoma", stall: "Pavilion 3", zone: "Suhrawardy Udyan", x: 80, y: 18 },
  { id: "s3", publisher: "সময় প্রকাশন", stall: "Stall 214", zone: "Suhrawardy Udyan", x: 68, y: 42 },
  { id: "s4", publisher: "আগামী প্রকাশনী", stall: "Stall 88", zone: "Bangla Academy", x: 18, y: 68 },
  { id: "s5", publisher: "মাওলা ব্রাদার্স", stall: "Stall 41", zone: "Bangla Academy", x: 32, y: 80 },
  { id: "s6", publisher: "বাতিঘর", publisherId: "batighor", stall: "Pavilion 7", zone: "Suhrawardy Udyan", x: 86, y: 36 },
  { id: "s7", publisher: "কাকলী প্রকাশনী", stall: "Stall 156", zone: "Suhrawardy Udyan", x: 56, y: 50 },
  { id: "s8", publisher: "ঐতিহ্য", stall: "Stall 19", zone: "Bangla Academy", x: 12, y: 86 },
];

export type Crowd = "Low" | "Medium" | "High";
export const crowd: { zone: Zone; level: Crowd; updated: string; updatedBn?: string }[] = [
  { zone: "Bangla Academy", level: "Medium", updated: "5 min ago", updatedBn: "৫ মিনিট আগে" },
  { zone: "Suhrawardy Udyan", level: "High", updated: "2 min ago", updatedBn: "২ মিনিট আগে" },
];
export const crowdByHour: { hour: string; hourBn?: string; level: Crowd }[] = [
  { hour: "3pm", hourBn: "৩টা", level: "Low" },
  { hour: "4pm", hourBn: "৪টা", level: "Medium" },
  { hour: "5pm", hourBn: "৫টা", level: "High" },
  { hour: "6pm", hourBn: "৬টা", level: "High" },
  { hour: "7pm", hourBn: "৭টা", level: "Medium" },
  { hour: "8pm", hourBn: "৮টা", level: "Low" },
];

export const signings: { time: string; author: string; book: string; stall: string }[] = [
  { time: "15:00", author: "মুহম্মদ জাফর ইকবাল", book: "নতুন কিশোর উপন্যাস", stall: "Pavilion 3" },
  { time: "16:30", author: "আনিসুল হক", book: "মা", stall: "Pavilion 3" },
  { time: "17:00", author: "সাদাত হোসাইন", book: "নির্বাসন", stall: "Pavilion 12" },
  { time: "18:30", author: "Shahaduz Zaman", book: "একজন কমলালেবু", stall: "Pavilion 7" },
];
