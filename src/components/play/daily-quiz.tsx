"use client";

// Daily quiz (D-027, owner revision): one quiz a day, one attempt, a countdown to the next
// and a quiz streak. Past quizzes stay hidden until Pro launches. Mirrors play.quiz
// (daily_on UNIQUE) and play.quiz_attempt UNIQUE(user_id, quiz_id) in the draft schema.

import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { type Quiz, quizzes } from "@/lib/mock/fandom";

const KEY = "boio-quiz-v1";
type Attempt = { score: number; total: number; at: number };
type Store = Record<string, Attempt>; // local date YYYY-MM-DD → attempt

const dayKey = (d = new Date()) => d.toLocaleDateString("en-CA");
const dayNumber = (key: string) => Math.floor(Date.parse(`${key}T00:00:00Z`) / 86_400_000);

/** Today's quiz: the demo pool rotates one set per day. */
export function quizFor(key: string): Quiz {
  const pool = quizzes.filter((q) => q.id !== "which-character");
  const base = pool[dayNumber(key) % pool.length];
  return { ...base, id: "daily", title: "Today's quiz", titleBn: "আজকের কুইজ" };
}

/** Consecutive days with an attempt, ending today (or yesterday if today isn't played yet). */
function streakOf(store: Store, today: string) {
  let n = 0;
  const d = new Date(`${today}T12:00:00`);
  if (!store[today]) d.setDate(d.getDate() - 1);
  while (store[dayKey(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function useDailyQuiz() {
  const [store, setStore] = useState<Store>({});
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setStore(JSON.parse(raw));
      // Demo: a 3-day streak before today on first visit.
      else {
        const seed: Store = {};
        for (let i = 1; i <= 3; i++) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          seed[dayKey(d)] = { score: 4, total: 5, at: d.getTime() };
        }
        localStorage.setItem(KEY, JSON.stringify(seed));
        setStore(seed);
      }
    } catch {}
    setReady(true);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const today = dayKey(new Date(now));
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);

  const record = (score: number, total: number) => {
    setStore((cur) => {
      if (cur[today]) return cur; // one attempt a day
      const next = { ...cur, [today]: { score, total, at: Date.now() } };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  return {
    ready,
    quiz: quizFor(today),
    attempt: store[today] as Attempt | undefined,
    streak: streakOf(store, today),
    msToNext: midnight.getTime() - now,
    record,
  };
}

/** "5h 12m" / "১২ মি ৩ সে" style countdown parts. */
export function splitMs(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** hh:mm:ss to the next quiz (local midnight). */
export function Countdown({ ms }: { ms: number }) {
  const t = useT();
  const n = useNum();
  const { h, m, s } = splitMs(ms);
  const pad = (x: number) => n(String(x).padStart(2, "0"));
  return (
    <span className="tabular-nums" aria-label={t(`${h} hours ${m} minutes`, `${n(h)} ঘণ্টা ${n(m)} মিনিট`)}>
      {pad(h)}:{pad(m)}:{pad(s)}
    </span>
  );
}

