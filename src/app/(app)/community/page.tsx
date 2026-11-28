"use client";

import { Check, Clock, Lock, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, Chip, EmptyState, PageTitle, Rail, field } from "@/components/ui";
import { rooms } from "@/lib/mock/social";

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const types = ["All", ...Array.from(new Set(rooms.map((r) => r.type)))];

export default function Community() {
  const [joined, setJoined] = useState<Set<string>>(new Set(["c1"]));
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [type, setType] = useState("All");
  const [q, setQ] = useState("");
  const toast = useToast();

  const toggle = (id: string, name: string, isPrivate?: boolean) => {
    // Side effects (toast) stay outside state updaters: React may run updaters during render.
    if (isPrivate && !joined.has(id)) {
      const cancel = pending.has(id);
      setPending((s) => {
        const next = new Set(s);
        if (cancel) next.delete(id);
        else next.add(id);
        return next;
      });
      toast(cancel ? "Request cancelled" : "Request sent", cancel ? "info" : "success");
      return;
    }
    const leaving = joined.has(id);
    setJoined((s) => {
      const next = new Set(s);
      if (leaving) next.delete(id);
      else next.add(id);
      return next;
    });
    toast(leaving ? `Left ${name}` : `Joined ${name}`, leaving ? "info" : "success");
  };

  const filtered = rooms.filter(
    (r) =>
      (type === "All" || r.type === type) &&
      `${r.name} ${r.genre} ${r.blurb}`.toLowerCase().includes(q.trim().toLowerCase())
  );
  const genres = Array.from(new Set(filtered.map((r) => r.genre)));

  return (
    <>
      <PageTitle>Community</PageTitle>

      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a community"
          aria-label="Find a community"
          enterKeyHint="search"
          className={`${field} pl-11`}
        />
      </div>

      <Rail as="div" className="mt-3 gap-2" role="group" label="Literature type">
        {types.map((t) => (
          <Chip key={t} active={type === t} onClick={() => setType(t)}>
            {t}
          </Chip>
        ))}
      </Rail>

      {genres.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={SearchX}
            title="No communities found"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQ("");
                  setType("All");
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      )}

      {genres.map((g) => (
        <section key={g} className="mt-8">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{g}</h2>
          <ul className="divide-y divide-line">
            {filtered
              .filter((r) => r.genre === g)
              .map((c) => {
                const isIn = joined.has(c.id);
                const isPending = pending.has(c.id);
                return (
                  <li key={c.id} className="flex items-center gap-3 py-3">
                    <Link
                      href={`/community/${c.id}`}
                      className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2"
                    >
                      <div aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-xl text-forest">
                        {c.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-medium">
                          <span className="truncate">{c.name}</span>
                          {c.private && (
                            <>
                              <Lock size={13} className="shrink-0 text-ink-soft" aria-hidden />
                              <span className="sr-only">Private</span>
                            </>
                          )}
                        </p>
                        <div className="truncate text-sm text-ink-soft">
                          {fmt(c.members + (isIn ? 1 : 0))} members · {c.blurb}
                        </div>
                      </div>
                    </Link>
                    <Button
                      size="sm"
                      variant={isIn || isPending ? "outline" : "primary"}
                      onClick={() => toggle(c.id, c.name, c.private)}
                      aria-pressed={isIn || isPending}
                      className="shrink-0 px-3.5"
                    >
                      {isIn ? (
                        <>
                          <Check size={15} aria-hidden /> Joined
                        </>
                      ) : isPending ? (
                        <>
                          <Clock size={15} aria-hidden /> Requested
                        </>
                      ) : c.private ? (
                        "Request"
                      ) : (
                        "Join"
                      )}
                    </Button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </>
  );
}
