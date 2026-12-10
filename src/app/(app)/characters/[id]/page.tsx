"use client";

import { Link2, Quote, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useTerm } from "@/lib/i18n-terms";
import { Accordion, BackButton, Badge, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getCharacter } from "@/lib/mock/fandom";
import { bookHref } from "@/lib/links";

export default function CharacterPage() {
  const { id } = useParams<{ id: string }>();
  const c = getCharacter(id);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  if (!c) notFound();

  return (
    <>
      <BackButton href="/characters" />

      <div className="overflow-hidden rounded-3xl" style={{ background: c.tint }}>
        <div className="px-5 pb-6 pt-10 text-[#f3eedd]">
          <p className="text-xs font-medium uppercase tracking-wide">{term(c.universe)}</p>
          <h1 className="break-words font-serif text-5xl leading-tight">{c.name}</h1>
          <p className="text-lg">{c.nameAlt}</p>
          <p className="mt-2">{t(c.tagline, c.taglineBn ?? c.tagline)}</p>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2" aria-label={t("Traits", "বৈশিষ্ট্য")}>
        {c.traits.map((tr, i) => (
          <li key={tr}>
            <Badge tone="forest" className="h-8 px-3 text-sm font-medium">
              {t(tr, c.traitsBn?.[i] ?? tr)}
            </Badge>
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Background", "পরিচয়")} defaultOpen>
          {t(c.background, c.backgroundBn ?? c.background)}
        </Accordion>
        <Accordion title={t("Relationships", "সম্পর্ক")} meta={n(c.relations.length)}>
          <ul className="flex flex-col gap-2">
            {c.relations.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/characters/${r.id}`}
                  className="flex min-h-10 items-center gap-2 text-ink underline-offset-4 hover:text-forest hover:underline"
                >
                  <Link2 size={16} className="shrink-0 text-ink-soft" aria-hidden /> {t(r.label, r.bn ?? r.label)}
                </Link>
              </li>
            ))}
          </ul>
        </Accordion>
        <Accordion title={t("Quotes", "উক্তি")} meta={<Quote size={14} aria-hidden />}>
          <ul className="flex flex-col gap-3">
            {c.quotes.map((q, i) => (
              <li key={q} className="border-l-2 border-gold pl-3 font-serif text-ink">
                “{t(q, c.quotesBn?.[i] ?? q)}”
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs">{t("Demo quotes", "ডেমো উক্তি")}</p>
        </Accordion>
        <Accordion title={t("Universe", "জগৎ")}>
          <ul className="list-disc pl-5">
            {c.connections.map((x, i) => (
              <li key={x}>{t(x, c.connectionsBn?.[i] ?? x)}</li>
            ))}
          </ul>
        </Accordion>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold tracking-tight">{t("Appears in", "যে বইয়ে আছে")}</h2>
        <ul className="flex flex-wrap gap-3">
          {c.books.map((bid) => {
            const b = getBook(bid);
            return (
              b && (
                <li key={bid}>
                  <Link href={bookHref(bid)} aria-label={b.title} className="block rounded-lg transition-opacity hover:opacity-85">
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
        <Sparkles size={18} aria-hidden /> {t("Which character are you?", "আপনি কোন চরিত্র?")}
      </Link>
    </>
  );
}
