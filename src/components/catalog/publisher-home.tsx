"use client";

// What a publisher put on its page (D-089): its cover and logo, and its rows of books.

import { CalendarClock } from "lucide-react";
import { WorkTile } from "@/components/catalog/parts";
import { RailHead } from "@/components/home/parts";
import { useFmt, useT } from "@/components/i18n";
import { Badge, Rail } from "@/components/ui";
import { PatternFill } from "@/components/kantha/pattern";
import type { Colours, PublisherLook, ShownSection } from "@/lib/publisher-page";

/** The banner: the cover photo. Without one the coloured header stands alone. */
export function PublisherCover({ look }: { look: PublisherLook }) {
  if (!look.cover) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- cropped to size on upload, served by our own route
    <img
      src={look.cover}
      alt=""
      width={1500}
      height={500}
      fetchPriority="high"
      className={`-mx-4 block aspect-[3/1] w-[calc(100%+2rem)] max-w-none object-cover lg:mx-0 lg:w-full ${look.colours ? "lg:rounded-t-2xl" : "mb-4 lg:rounded-2xl"}`}
    />
  );
}

/** Behind the name: the pattern, fading out before it reaches the text, and an edge in the second colour. */
export function PublisherBand({ colours }: { colours: Colours }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ color: "var(--pub-second)" }}>
      {colours.pattern && <PatternFill pattern={colours.pattern} className="absolute inset-0 opacity-60 [mask-image:linear-gradient(to_right,transparent_55%,black)]" />}
      <span className="absolute inset-x-0 bottom-0 h-1 bg-current" />
    </span>
  );
}

/** The pattern again, very faint, over the top of a page that has its own background. */
export function PublisherTexture({ colours }: { colours: Colours }) {
  if (!colours.pattern) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[36rem] overflow-hidden" style={{ color: "var(--pub-second)" }}>
      <PatternFill pattern={colours.pattern} className="absolute inset-0 opacity-[0.09] [mask-image:linear-gradient(200deg,black,transparent_75%)]" />
    </span>
  );
}

export function PublisherLogo({ look, name }: { look: PublisherLook; name: string }) {
  return look.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- cropped to size on upload, served by our own route
    <img src={look.logo} alt="" width={80} height={80} className="size-20 shrink-0 rounded-2xl border border-line bg-surface object-cover shadow-md" />
  ) : (
    <span
      aria-hidden
      className="grid size-20 shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-3xl text-forest"
      style={look.colours ? { background: "var(--pub-second)", color: "var(--pub-second-ink)" } : undefined}
    >
      {[...name][0]}
    </span>
  );
}

export function PublisherSections({ sections, path, colours }: { sections: ShownSection[]; path: string; colours?: Colours }) {
  const t = useT();
  const fmt = useFmt();
  return (
    <div className="mt-5 flex flex-col gap-7">
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`s-${s.id}`} className={`${colours ? "pub-accent" : ""} ${s.ended ? "opacity-60" : ""}`}>
          <RailHead id={`s-${s.id}`} title={s.title} href={s.kind === "books" ? undefined : `${path}?tab=books&sort=${s.kind === "new" ? "newest" : "popular"}#books`} />
          {(s.note || s.until) && (
            <p className="-mt-2 mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              {s.note && <span className="min-w-0 break-words">{s.note}</span>}
              {s.until && (
                <Badge tone={s.ended ? "neutral" : "forest"} className={colours && !s.ended ? "bg-(--pub-second) text-(--pub-second-ink)" : ""}>
                  <CalendarClock size={12} aria-hidden /> {s.ended ? t("Ended: only your team sees it", "শেষ: শুধু আপনার দল দেখছে") : t(`Until ${fmt.day(s.until)}`, `${fmt.day(s.until)} পর্যন্ত`)}
                </Badge>
              )}
            </p>
          )}
          <Rail className="gap-4 pb-2 pt-1" label={s.title}>
            {s.hits.map((h) => (
              <li key={h.work_id} className="w-28 shrink-0">
                <WorkTile h={h} />
              </li>
            ))}
          </Rail>
        </section>
      ))}
      {colours?.pattern && (
        <div aria-hidden className="h-8 text-forest opacity-35">
          <PatternFill pattern={colours.pattern} />
        </div>
      )}
    </div>
  );
}
