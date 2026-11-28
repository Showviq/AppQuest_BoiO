"use client";

import { Link2, Quote, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { BookCover } from "@/components/book-cover";
import { Accordion, BackButton, Badge, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getCharacter } from "@/lib/mock/fandom";

export default function CharacterPage() {
  const { id } = useParams<{ id: string }>();
  const c = getCharacter(id);
  if (!c) notFound();

  return (
    <>
      <BackButton href="/characters" />

      <div className="overflow-hidden rounded-3xl" style={{ background: c.tint }}>
        <div className="px-5 pb-6 pt-10 text-[#f3eedd]">
          <p className="text-xs font-medium uppercase tracking-wide">{c.universe}</p>
          <h1 className="break-words font-serif text-5xl leading-tight">{c.name}</h1>
          <p className="text-lg">{c.nameAlt}</p>
          <p className="mt-2">{c.tagline}</p>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2" aria-label="Traits">
        {c.traits.map((t) => (
          <li key={t}>
            <Badge tone="forest" className="h-8 px-3 text-sm font-medium">
              {t}
            </Badge>
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title="Background" defaultOpen>
          {c.background}
        </Accordion>
        <Accordion title="Relationships" meta={c.relations.length}>
          <ul className="flex flex-col gap-2">
            {c.relations.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/characters/${r.id}`}
                  className="flex min-h-10 items-center gap-2 text-ink underline-offset-4 hover:text-forest hover:underline"
                >
                  <Link2 size={16} className="shrink-0 text-ink-soft" aria-hidden /> {r.label}
                </Link>
              </li>
            ))}
          </ul>
        </Accordion>
        <Accordion title="Quotes" meta={<Quote size={14} aria-hidden />}>
          <ul className="flex flex-col gap-3">
            {c.quotes.map((q) => (
              <li key={q} className="border-l-2 border-gold pl-3 font-serif text-ink">
                “{q}”
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs">Demo quotes</p>
        </Accordion>
        <Accordion title="Universe">
          <ul className="list-disc pl-5">
            {c.connections.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Accordion>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Appears in</h2>
        <ul className="flex flex-wrap gap-3">
          {c.books.map((bid) => {
            const b = getBook(bid);
            return (
              b && (
                <li key={bid}>
                  <Link href={`/book/${bid}`} aria-label={b.title} className="block rounded-lg transition-opacity hover:opacity-85">
                    <BookCover book={b} />
                  </Link>
                </li>
              )
            );
          })}
        </ul>
      </section>

      <Link
        href="/quiz/which-character"
        className={buttonClass("primary", "lg", "mt-8 w-full")}
      >
        <Sparkles size={18} aria-hidden /> Which character are you?
      </Link>
    </>
  );
}
