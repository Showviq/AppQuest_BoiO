"use client";

import { Pencil, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { allSessions, useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Badge, Button, Card, Field, IconButton, PageTitle, Progress, field } from "@/components/ui";

type Goals = { yearBooks: number; monthBooks: number; yearPages: number; dailyMinutes: number };
const KEY = "boio-goals";
const defaults: Goals = { yearBooks: 24, monthBooks: 2, yearPages: 6000, dailyMinutes: 20 };
// Demo history so the dashboard isn't empty: books finished earlier this year.
const DEMO_BOOKS_THIS_YEAR = 17;
const DEMO_PAGES_THIS_YEAR = 4120;
const DEMO_BOOKS_THIS_MONTH = 1;

function Ring({ value, size = 160 }: { value: number; size?: number }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, value);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={12} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--forest)"
        strokeWidth={12}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
      />
    </svg>
  );
}

export default function GoalsPage() {
  const { library } = useLibrary();
  const toast = useToast();
  const [goals, setGoals] = useState<Goals>(defaults);
  const [draft, setDraft] = useState<Goals>(defaults);
  const [open, setOpen] = useState(false);
  const t = useT();
  const n = useNum();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setGoals({ ...defaults, ...JSON.parse(raw) });
    } catch {}
  }, []);

  const read = Object.values(library).filter((e) => e.shelf === "read").length;
  const booksYear = DEMO_BOOKS_THIS_YEAR + read;
  const booksMonth = DEMO_BOOKS_THIS_MONTH + read;
  const pagesYear = DEMO_PAGES_THIS_YEAR + Object.values(library).reduce((sum, e) => sum + e.page, 0);
  const DAY = 86_400_000;
  const todayMin = allSessions(library)
    .filter((s) => Math.floor(s.date / DAY) === Math.floor(Date.now() / DAY))
    .reduce((sum, s) => sum + s.minutes, 0);

  const now = new Date();
  const dayOfYear = Math.floor((+now - +new Date(now.getFullYear(), 0, 1)) / DAY) + 1;
  const expected = Math.round((goals.yearBooks * dayOfYear) / 365);
  const diff = booksYear - expected;

  const rows = [
    { key: "month", label: t("This month", "এই মাসে"), value: booksMonth, goal: goals.monthBooks, unit: t("books", "বই") },
    { key: "pages", label: t("Pages this year", "এ বছরের পৃষ্ঠা"), value: pagesYear, goal: goals.yearPages, unit: t("pages", "পৃষ্ঠা") },
    { key: "today", label: t("Today", "আজ"), value: todayMin, goal: goals.dailyMinutes, unit: t("min", "মিনিট") },
  ];

  return (
    <>
      <BackButton href="/profile" />
      <PageTitle
        action={
          <IconButton
            onClick={() => {
              setDraft(goals);
              setOpen(true);
            }}
            label={t("Edit goals", "লক্ষ্য এডিট করুন")}
          >
            <Pencil size={20} aria-hidden />
          </IconButton>
        }
      >
        {t("Goals", "লক্ষ্য")}
      </PageTitle>

      <Card className="flex flex-col items-center p-6">
        <div className="relative">
          <Ring value={booksYear / goals.yearBooks} />
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="text-4xl font-semibold tabular-nums">{n(booksYear)}</p>
              <p className="text-sm text-ink-soft">{t(`of ${goals.yearBooks}`, `${n(goals.yearBooks)}-এর মধ্যে`)}</p>
            </div>
          </div>
        </div>
        <p className="mt-3 font-medium">{t(`${now.getFullYear()} reading challenge`, `${n(now.getFullYear())} পড়ার চ্যালেঞ্জ`)}</p>
        <Badge tone={diff >= 0 ? "forest" : "danger"} className="mt-2">
          {diff >= 0 ? <TrendingUp size={14} aria-hidden /> : <TrendingDown size={14} aria-hidden />}
          {diff >= 0 ? t(`${diff} ahead of schedule`, `সময়ের চেয়ে ${n(diff)}টি এগিয়ে`) : t(`${-diff} behind schedule`, `সময়ের চেয়ে ${n(-diff)}টি পিছিয়ে`)}
        </Badge>
      </Card>

      <ul className="mt-6 flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.key}>
            <Card className="p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{r.label}</span>
                <span className="text-sm tabular-nums text-ink-soft">
                  <b className="text-ink">{n(r.value.toLocaleString("en"))}</b> / {n(r.goal.toLocaleString("en"))} {r.unit}
                </span>
              </div>
              <Progress value={(r.value / r.goal) * 100} />
            </Card>
          </li>
        ))}
      </ul>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("Edit goals", "লক্ষ্য এডিট করুন")}>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["yearBooks", t("Books / year", "বই / বছর")],
              ["monthBooks", t("Books / month", "বই / মাস")],
              ["yearPages", t("Pages / year", "পৃষ্ঠা / বছর")],
              ["dailyMinutes", t("Minutes / day", "মিনিট / দিন")],
            ] as [keyof Goals, string][]
          ).map(([k, label]) => (
            <Field key={k} label={label}>
              {(a) => (
                <input
                  {...a}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={draft[k]}
                  onChange={(e) => setDraft({ ...draft, [k]: Math.max(1, Number(e.target.value) || 1) })}
                  className={field}
                />
              )}
            </Field>
          ))}
        </div>
        <Button
          className="mt-5 w-full"
          onClick={() => {
            setGoals(draft);
            try {
              localStorage.setItem(KEY, JSON.stringify(draft));
            } catch {}
            toast(t("Goals updated", "লক্ষ্য আপডেট হয়েছে"), "success");
            setOpen(false);
          }}
        >
          {t("Save", "সেভ করুন")}
        </Button>
      </Sheet>
    </>
  );
}
