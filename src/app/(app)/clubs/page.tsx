"use client";

import { Check, Clock, Lock, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useToast } from "@/components/toast";
import { Button, PageTitle } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { clubs } from "@/lib/mock/clubs";

export default function Clubs() {
  const [state, setState] = useState<Record<string, "joined" | "requested">>({
    "classics-slowly": "joined",
  });
  const toast = useToast();

  const act = (id: string, name: string, privacy: string) => {
    const cur = state[id];
    const next = cur ? undefined : privacy === "Open" ? "joined" : "requested";
    setState((s) => {
      const n = { ...s };
      if (next) n[id] = next;
      else delete n[id];
      return n;
    });
    toast(
      next === "joined" ? `Joined ${name}` : next === "requested" ? "Request sent" : `Left ${name}`,
      next ? "success" : "info"
    );
  };

  return (
    <>
      <PageTitle>Book clubs</PageTitle>
      <ul className="flex flex-col gap-4">
        {clubs.map((c) => {
          const b = getBook(c.bookId);
          const s = state[c.id];
          return (
            <li
              key={c.id}
              className="card-hover relative flex items-start gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
            >
              <span className="shrink-0">{b && <BookCover book={b} size="sm" />}</span>
              <div className="min-w-0 flex-1">
                {/* Whole card opens the club; the join button sits above the stretched link. */}
                <Link
                  href={`/clubs/${c.id}`}
                  className="block break-words font-medium after:absolute after:inset-0 after:rounded-2xl hover:text-forest"
                >
                  {c.name}
                </Link>
                <p className="flex items-center gap-1 text-sm text-ink-soft">
                  {c.privacy === "Request" ? (
                    <>
                      <Lock size={12} aria-hidden />
                      <span className="sr-only">Private, </span>
                    </>
                  ) : (
                    <UsersRound size={12} aria-hidden />
                  )}
                  {c.members + (s === "joined" ? 1 : 0)} members
                </p>
                {b && (
                  <p className="mt-1 break-words text-sm">
                    Reading <span className="font-serif">{b.title}</span>
                  </p>
                )}
                <Button
                  size="sm"
                  variant={s ? "outline" : "primary"}
                  onClick={() => act(c.id, c.name, c.privacy)}
                  aria-pressed={Boolean(s)}
                  className="relative z-10 shrink-0 mt-3 px-3.5"
                >
                  {s === "joined" ? (
                    <>
                      <Check size={15} aria-hidden /> Joined
                    </>
                  ) : s === "requested" ? (
                    <>
                      <Clock size={15} aria-hidden /> Requested
                    </>
                  ) : c.privacy === "Open" ? (
                    "Join"
                  ) : (
                    "Request"
                  )}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
