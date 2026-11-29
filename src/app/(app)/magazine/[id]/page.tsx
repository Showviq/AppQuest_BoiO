"use client";

import { Bookmark, Share2, Type } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useTerm } from "@/lib/i18n-terms";
import { BackButton, IconButton } from "@/components/ui";
import { articles, getArticle } from "@/lib/mock/magazine";

const sizes = ["text-base", "text-lg", "text-xl"];

export default function Article() {
  const { id } = useParams<{ id: string }>();
  const a = getArticle(id);
  const toast = useToast();
  const [size, setSize] = useState(1);
  const [saved, setSaved] = useState(false);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const { lang } = useLang();
  if (!a) notFound();

  const more = articles.filter((x) => x.id !== a.id).slice(0, 2);
  const body = lang === "bn" && a.bodyBn ? a.bodyBn : a.body;
  const mid = Math.ceil(body.length / 2);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <BackButton href="/magazine" />
        <div className="flex shrink-0 gap-1">
          <IconButton onClick={() => setSize((size + 1) % sizes.length)} label={t(`Text size ${size + 1} of ${sizes.length}`, `লেখার আকার ${n(size + 1)}/${n(sizes.length)}`)}>
            <Type size={20} aria-hidden />
          </IconButton>
          <IconButton
            onClick={() => {
              setSaved(!saved);
              toast(saved ? t("Removed", "সরানো হয়েছে") : t("Saved", "সংরক্ষিত"), saved ? "info" : "success");
            }}
            aria-pressed={saved}
            label={t("Save", "সংরক্ষণ")}
            className={saved ? "text-forest" : ""}
          >
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} aria-hidden />
          </IconButton>
          <IconButton onClick={() => toast(t("Link copied", "লিংক কপি হয়েছে"), "success")} label={t("Share", "শেয়ার")}>
            <Share2 size={20} aria-hidden />
          </IconButton>
        </div>
      </div>

      <article className="mx-auto max-w-prose">
        <p className="text-xs font-medium uppercase tracking-widest text-ink-soft">
          {term(a.section)}
        </p>
        <h1 className="mt-2 break-words font-serif text-4xl leading-tight">{t(a.title, a.titleBn ?? a.title)}</h1>
        <p className="mt-2 text-lg text-ink-soft">{t(a.dek, a.dekBn ?? a.dek)}</p>
        <p className="mt-4 border-y border-line py-3 text-sm text-ink-soft">
          {t("By", "লিখেছেন")} <span className="font-medium text-ink">{t(a.author, a.authorBn ?? a.author)}</span> ·{" "}
          {t(`${a.minutes} min read`, `${n(a.minutes)} মিনিটের পড়া`)}
        </p>

        <div className={`mt-6 flex flex-col gap-5 font-serif leading-relaxed ${sizes[size]}`}>
          {body.slice(0, mid).map((p, k) => (
            <p
              key={k}
              className={k === 0 ? "first-letter:float-left first-letter:mr-2 first-letter:font-serif first-letter:text-6xl first-letter:leading-[.85] first-letter:text-forest" : ""}
            >
              {p}
            </p>
          ))}
          {a.pull && (
            <blockquote className="my-2 border-l-4 border-gold pl-4 text-2xl italic leading-snug text-forest">{t(a.pull, a.pullBn ?? a.pull)}</blockquote>
          )}
          {body.slice(mid).map((p, k) => (
            <p key={k}>{p}</p>
          ))}
        </div>
      </article>

      <section className="mt-10 border-t border-line pt-6">
        <h2 className="mb-2 text-lg font-semibold tracking-tight">{t("More to read", "আরও পড়ুন")}</h2>
        <ul className="divide-y divide-line">
          {more.map((m) => (
            <li key={m.id}>
              <Link href={`/magazine/${m.id}`} className="group -mx-2 block rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                <p className="font-serif text-lg group-hover:text-forest">{t(m.title, m.titleBn ?? m.title)}</p>
                <p className="text-sm text-ink-soft">{t(`${m.minutes} min`, `${n(m.minutes)} মিনিট`)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
