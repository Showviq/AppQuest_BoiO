"use client";

import { ChevronRight, Search, SearchX, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackButton, Button, EmptyState, PageTitle, field } from "@/components/ui";
import { characters, universes } from "@/lib/mock/fandom";

export default function Characters() {
  const [q, setQ] = useState("");
  const nq = q.trim().toLowerCase();
  const list = characters.filter(
    (c) => !nq || c.name.includes(q.trim()) || c.nameAlt.toLowerCase().includes(nq) || c.universe.toLowerCase().includes(nq)
  );

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>Characters</PageTitle>

      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="হিমু, Feluda…"
          aria-label="Search characters"
          className={`${field} rounded-full pl-11`}
        />
      </div>

      <Link
        href="/quiz/which-character"
        className="card-hover mt-4 flex min-h-14 items-center gap-3 rounded-2xl bg-forest px-4 py-3 text-on-forest shadow-sm"
      >
        <Sparkles size={20} aria-hidden />
        <span className="min-w-0 flex-1 font-medium">Which character are you?</span>
        <ChevronRight size={18} aria-hidden />
      </Link>

      {universes.map((u) => {
        const items = list.filter((c) => c.universe === u);
        if (!items.length) return null;
        return (
          <section key={u} className="mt-8">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">{u}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {items.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/characters/${c.id}`}
                    className="card-hover block h-full overflow-hidden rounded-2xl border border-line bg-surface shadow-xs"
                  >
                    <div aria-hidden className="grid h-20 place-items-center font-serif text-3xl text-[#f3eedd]" style={{ background: c.tint }}>
                      {c.name}
                    </div>
                    <div className="p-3">
                      <p className="truncate font-medium">{c.nameAlt}</p>
                      <p className="line-clamp-1 text-xs text-ink-soft">{c.tagline}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {list.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={SearchX}
            title={`No characters match “${q}”`}
            action={
              <Button size="sm" variant="outline" onClick={() => setQ("")}>
                Clear search
              </Button>
            }
          />
        </div>
      )}
    </>
  );
}
