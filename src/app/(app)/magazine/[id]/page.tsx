"use client";

import { Bookmark, Share2, Type } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { BackButton, IconButton } from "@/components/ui";
import { articles, getArticle } from "@/lib/mock/magazine";

const sizes = ["text-base", "text-lg", "text-xl"];

export default function Article() {
  const { id } = useParams<{ id: string }>();
  const a = getArticle(id);
  const toast = useToast();
  const [size, setSize] = useState(1);
  const [saved, setSaved] = useState(false);
  if (!a) notFound();

  const more = articles.filter((x) => x.id !== a.id).slice(0, 2);
  const mid = Math.ceil(a.body.length / 2);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <BackButton href="/magazine" />
        <div className="flex shrink-0 gap-1">
          <IconButton onClick={() => setSize((size + 1) % sizes.length)} label={`Text size ${size + 1} of ${sizes.length}`}>
            <Type size={20} aria-hidden />
          </IconButton>
          <IconButton
            onClick={() => {
              setSaved(!saved);
              toast(saved ? "Removed" : "Saved", saved ? "info" : "success");
            }}
            aria-pressed={saved}
            label="Save"
            className={saved ? "text-forest" : ""}
          >
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} aria-hidden />
          </IconButton>
          <IconButton onClick={() => toast("Link copied", "success")} label="Share">
            <Share2 size={20} aria-hidden />
          </IconButton>
        </div>
      </div>

      <article className="mx-auto max-w-prose">
        <p className="text-xs font-medium uppercase tracking-widest text-ink-soft">
          {a.section}
        </p>
        <h1 className="mt-2 break-words font-serif text-4xl leading-tight">{a.title}</h1>
        <p className="mt-2 text-lg text-ink-soft">{a.dek}</p>
        <p className="mt-4 border-y border-line py-3 text-sm text-ink-soft">
          By <span className="font-medium text-ink">{a.author}</span> · {a.minutes} min read
        </p>

        <div className={`mt-6 flex flex-col gap-5 font-serif leading-relaxed ${sizes[size]}`}>
          {a.body.slice(0, mid).map((p, n) => (
            <p
              key={n}
              className={n === 0 ? "first-letter:float-left first-letter:mr-2 first-letter:font-serif first-letter:text-6xl first-letter:leading-[.85] first-letter:text-forest" : ""}
            >
              {p}
            </p>
          ))}
          {a.pull && (
            <blockquote className="my-2 border-l-4 border-gold pl-4 text-2xl italic leading-snug text-forest">{a.pull}</blockquote>
          )}
          {a.body.slice(mid).map((p, n) => (
            <p key={n}>{p}</p>
          ))}
        </div>
      </article>

      <section className="mt-10 border-t border-line pt-6">
        <h2 className="mb-2 text-lg font-semibold tracking-tight">More to read</h2>
        <ul className="divide-y divide-line">
          {more.map((m) => (
            <li key={m.id}>
              <Link href={`/magazine/${m.id}`} className="group -mx-2 block rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                <p className="font-serif text-lg group-hover:text-forest">{m.title}</p>
                <p className="text-sm text-ink-soft">{m.minutes} min</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
