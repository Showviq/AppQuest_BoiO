"use client";

import { Clock, Newspaper } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackButton, Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { articles } from "@/lib/mock/magazine";

const sections = ["Essays", "Interviews", "Lists", "Fair diary"] as const;

export default function Magazine() {
  const [sec, setSec] = useState<string | null>(null);
  const [cover, ...rest] = articles;
  const list = rest.filter((a) => !sec || a.section === sec);

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>Magazine</PageTitle>

      <Link href={`/magazine/${cover.id}`} className="card-hover block overflow-hidden rounded-3xl shadow-sm" style={{ background: cover.tint }}>
        <div className="px-5 pb-6 pt-16 text-[#f3eedd]">
          <p className="text-xs font-medium uppercase tracking-widest">Cover story · {cover.section}</p>
          <h2 className="mt-2 break-words font-serif text-3xl leading-tight">{cover.title}</h2>
          <p className="mt-2">{cover.dek}</p>
          <p className="mt-4 flex items-center gap-1 text-sm">
            <Clock size={14} aria-hidden /> {cover.minutes} min
          </p>
        </div>
      </Link>

      <Rail as="div" className="mt-8 gap-2" role="group" label="Sections">
        {sections.map((s) => (
          <Chip key={s} active={sec === s} onClick={() => setSec(sec === s ? null : s)}>
            {s}
          </Chip>
        ))}
      </Rail>

      <ul className="mt-3 divide-y divide-line">
        {list.map((a) => (
          <li key={a.id}>
            <Link href={`/magazine/${a.id}`} className="group -mx-2 flex gap-4 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
              <span className="w-1.5 shrink-0 rounded-full" style={{ background: a.tint }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-ink-soft">{a.section}</p>
                <p className="break-words font-serif text-xl leading-snug group-hover:text-forest">{a.title}</p>
                <p className="text-sm text-ink-soft">
                  {a.author} · {a.minutes} min
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <EmptyState
          compact
          icon={Newspaper}
          title="Nothing here yet"
          action={
            <Button size="sm" variant="outline" onClick={() => setSec(null)}>
              All sections
            </Button>
          }
        />
      )}
    </>
  );
}
