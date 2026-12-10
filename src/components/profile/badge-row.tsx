"use client";

// Earned badges on the profile (D-027): a compact row, "See all" opens Achievements.

import { BookOpen, Brain, ChevronRight, Feather, Flame, Languages, MapPin, Moon, PenLine, UsersRound } from "lucide-react";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { badges } from "@/lib/mock/play";

const icons = { BookOpen, Flame, Languages, PenLine, Brain, MapPin, Feather, UsersRound, Moon };

export function BadgeRow() {
  const t = useT();
  const earned = badges.filter((b) => b.earned);
  if (!earned.length) return null;
  return (
    <Link
      href="/achievements"
      className="mt-3 flex items-center gap-2 rounded-2xl bg-surface px-3 py-2 shadow-xs transition-colors hover:bg-surface-2"
      aria-label={t(`${earned.length} badges, see all`, `${earned.length}টি ব্যাজ, সব দেখুন`)}
    >
      <ul className="flex min-w-0 flex-1 gap-1.5 overflow-hidden" aria-hidden>
        {earned.map((b) => {
          const Icon = icons[b.icon];
          return (
            <li key={b.id} title={t(b.name, b.nameBn ?? b.name)} className="grid size-9 shrink-0 place-items-center rounded-full bg-gold-soft text-gold">
              <Icon size={17} />
            </li>
          );
        })}
      </ul>
      <span className="flex shrink-0 items-center text-sm font-medium text-forest">
        {t("Badges", "ব্যাজ")} <ChevronRight size={16} aria-hidden />
      </span>
    </Link>
  );
}
