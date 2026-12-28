"use client";

// Manage → Page (D-089): the publisher's look (admins) and its rows of books (the whole team).
// Every change is saved at once; the page behind it is drawn again.

import { By } from "@/components/names";
import { ArrowDown, ArrowUp, Ban, Camera, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useLookPreview } from "@/components/catalog/look-preview";
import { PublisherBand, PublisherLogo } from "@/components/catalog/publisher-home";
import { useFmt, useNum, useT } from "@/components/i18n";
import { ImageCropper, pickImage } from "@/components/image-cropper";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Chip, ErrorState, Field, IconButton, SkeletonList, field, searchField } from "@/components/ui";
import { dayKey } from "@/lib/dates";
import { COLOUR_SETS, type Colours, type PageDraft, PATTERNS, PUBLISHER_COVER, PUBLISHER_LOGO, PUBLISHER_PAGE, type PublisherPicture, type SectionKind, backgroundsFor, themeVars } from "@/lib/publisher-page";
import type { WorkHit } from "@/server/catalog/db";

type Section = PageDraft["sections"][number];
const KINDS: [SectionKind, string, string][] = [
  ["books", "I choose the books", "বই আমি বাছব"],
  ["new", "Newest, by itself", "নতুন বই, আপনাআপনি"],
  ["popular", "Popular, by itself", "জনপ্রিয়, আপনাআপনি"],
];
const TITLES: Record<SectionKind, [string, string][]> = {
  books: [["Staff picks", "আমাদের বাছাই"], ["25% off", "২৫% ছাড়"], ["Book fair", "বইমেলা"], ["Award winners", "পুরস্কারপ্রাপ্ত"]],
  new: [["New books", "নতুন বই"], ["Just out", "সদ্য প্রকাশিত"]],
  popular: [["Most read", "সবচেয়ে পঠিত"], ["Readers' favourites", "পাঠকের প্রিয়"]],
};

export function PageEditor({ id, name, samples }: { id: string; name: string; samples: WorkHit[] }) {
  const t = useT();
  const n = useNum();
  const fmt = useFmt();
  const toast = useToast();
  const router = useRouter();
  const url = `/api/me/publishers/${id}/page`;
  const [draft, setDraft] = useState<PageDraft | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Section | "new" | null>(null);
  const [removing, setRemoving] = useState<Section | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setFailed(true);
    setDraft((await r.json()) as PageDraft);
  }, [url]);
  useEffect(() => void load(), [load]);

  if (failed) return <ErrorState onRetry={() => void load()} />;
  if (!draft) return <SkeletonList rows={3} />;

  const save = async (change: { sections?: Section[]; colours?: Colours | null }) => {
    setBusy(true);
    const r = await meApi("PUT", url, {
      version: draft.version,
      ...change,
      ...(change.sections && { sections: change.sections.map((s) => ({ id: s.id, kind: s.kind, title: s.title, note: s.note, until: s.until, books: s.books })) }),
    });
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      return false;
    }
    setDraft(r.data as unknown as PageDraft);
    router.refresh();
    return true;
  };
  const move = (i: number, by: number) => {
    const next = [...draft.sections];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    void save({ sections: next });
  };
  const today = dayKey();

  return (
    <div className="flex flex-col gap-7">
      {draft.admin && (
        <section aria-labelledby="page-look">
          <h3 id="page-look" className="mb-3 font-serif text-lg font-semibold">
            {t("Look", "চেহারা")}
          </h3>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Picture id={id} which="cover" src={draft.look.cover} onChange={load} />
            <Picture id={id} which="logo" src={draft.look.logo} onChange={load} />
          </div>
          {/* A new key after each save: the pickers start from what is stored. */}
          <ColourPicker key={draft.version} look={draft.look} name={name} samples={samples} busy={busy} onSave={(colours) => void save({ colours })} />
        </section>
      )}

      <section aria-labelledby="page-sections">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 id="page-sections" className="font-serif text-lg font-semibold">
            {t("Sections on Home", "হোমের অংশগুলো")}
          </h3>
          <span className="text-sm tabular-nums text-ink-soft">
            {n(draft.sections.length)}/{n(PUBLISHER_PAGE.sections)}
          </span>
        </div>
        {draft.sections.length > 0 && (
          <ul className="mb-3 divide-y divide-line rounded-2xl border border-line bg-surface">
            {draft.sections.map((s, i) => (
              <li key={s.id} className="flex items-center gap-1 py-2 pl-4 pr-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.title}</p>
                  <p className="truncate text-xs text-ink-soft">
                    {s.kind === "books" ? t(`${s.books.length} books`, `${n(s.books.length)}টি বই`) : s.kind === "new" ? t("Newest", "নতুন") : t("Popular", "জনপ্রিয়")}
                    {s.until && ` · ${s.until < today ? t("ended", "শেষ") : t(`until ${fmt.day(s.until)}`, `${fmt.day(s.until)} পর্যন্ত`)}`}
                  </p>
                </div>
                <IconButton label={t(`Move ${s.title} up`, `${s.title} উপরে নিন`)} className="size-9" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={16} aria-hidden />
                </IconButton>
                <IconButton label={t(`Move ${s.title} down`, `${s.title} নিচে নিন`)} className="size-9" disabled={busy || i === draft.sections.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown size={16} aria-hidden />
                </IconButton>
                <IconButton label={t(`Edit ${s.title}`, `${s.title} সম্পাদনা`)} className="size-9" onClick={() => setEditing(s)}>
                  <Pencil size={16} aria-hidden />
                </IconButton>
                <IconButton label={t(`Remove ${s.title}`, `${s.title} সরান`)} className="size-9" disabled={busy} onClick={() => setRemoving(s)}>
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {draft.sections.length < PUBLISHER_PAGE.sections && (
          <Button variant="outline" onClick={() => setEditing("new")}>
            <Plus size={16} aria-hidden /> {t("Add a section", "অংশ যোগ করুন")}
          </Button>
        )}
      </section>

      <Sheet open={editing !== null} onClose={() => !busy && setEditing(null)} title={editing === "new" ? t("New section", "নতুন অংশ") : t("Edit section", "অংশ সম্পাদনা")}>
        {editing && (
          <SectionForm
            publisher={id}
            section={editing === "new" ? null : editing}
            busy={busy}
            onSave={async (s) => {
              const sections = editing === "new" ? [...draft.sections, s] : draft.sections.map((x) => (x.id === s.id ? s : x));
              if (await save({ sections })) setEditing(null);
            }}
          />
        )}
      </Sheet>
      <Sheet open={removing !== null} onClose={() => setRemoving(null)} title={t("Remove this section?", "এই অংশটি সরাবেন?")}>
        <p className="text-ink-soft">{removing?.title}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setRemoving(null)}>
            {t("Keep", "রাখুন")}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (removing && (await save({ sections: draft.sections.filter((x) => x.id !== removing.id) }))) setRemoving(null);
            }}
          >
            {t("Remove", "সরান")}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function Picture({ id, which, src, onChange }: { id: string; which: PublisherPicture; src?: string; onChange: () => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/me/publishers/${id}/picture/${which}`;
  const cover = which === "cover";
  const size = cover ? PUBLISHER_COVER : PUBLISHER_LOGO;
  const name = cover ? t("Cover", "কভার ছবি") : t("Profile picture", "প্রোফাইল ছবি");
  const done = async () => {
    await onChange();
    router.refresh();
  };
  return (
    <div className={cover ? "min-w-0" : "sm:w-28"}>
      <p className="mb-1.5 text-sm font-medium">{name}</p>
      <div className={`overflow-hidden rounded-2xl border border-line bg-surface-2 ${cover ? "aspect-[3/1]" : "size-28"}`}>
        {src && (
          // eslint-disable-next-line @next/next/no-img-element -- cropped to size on upload, served by our own route
          <img src={src} alt={name} className="size-full object-cover" />
        )}
      </div>
      <div className="mt-2 flex items-center gap-1">
        <Button size="sm" variant="outline" loading={busy} onClick={async () => setFile(await pickImage())}>
          <Camera size={15} aria-hidden /> {src ? t("Change", "বদলান") : t("Add", "দিন")}
        </Button>
        {src && (
          <IconButton
            label={cover ? t("Remove cover", "কভার ছবি সরান") : t("Remove profile picture", "প্রোফাইল ছবি সরান")}
            className="size-9"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await meApi("DELETE", url);
              setBusy(false);
              if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
              void done();
            }}
          >
            <Trash2 size={16} aria-hidden />
          </IconButton>
        )}
      </div>
      <ImageCropper
        file={file}
        round={false}
        size={size.w}
        ratio={size.w / size.h}
        busy={busy}
        title={name}
        onCancel={() => !busy && setFile(null)}
        onDone={async (r) => {
          if (r.blob.size > size.maxBytes) return toast(t("The picture is too large. Try another.", "ছবিটি বেশি বড়। অন্যটি দিন।"), "error");
          setBusy(true);
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": r.type }, body: r.blob }).catch(() => null);
          setBusy(false);
          if (!res?.ok) return toast(t("Not saved", "সংরক্ষিত হয়নি"), "error");
          setFile(null);
          void done();
        }}
      />
    </div>
  );
}

const BACKGROUND_NAMES: [string, string][] = [["Tint of the main colour", "মূল রঙের হালকা আভা"], ["Tint of the second colour", "দ্বিতীয় রঙের হালকা আভা"], ["Deep shade", "গাঢ় রং"]];

/** Every tap shows on the page at once, and in the small header here, since the real one may be out of sight. */
function ColourPicker({ look, name, samples, busy, onSave }: { look: PageDraft["look"]; name: string; samples: WorkHit[]; busy: boolean; onSave: (c: Colours | null) => void }) {
  const t = useT();
  const preview = useLookPreview();
  const value = look.colours;
  const [tried, setTried] = useState<Colours | null>();
  const c = tried === undefined ? value : (tried ?? undefined);
  const same = (a?: Colours, b?: Colours) => a?.main === b?.main && a?.second === b?.second && a?.pattern === b?.pattern && a?.background === b?.background;
  const changed = !same(c, value);
  const show = (x: Colours | null | undefined) => {
    setTried(x);
    preview(x);
  };
  // Leaving without saving puts the page back.
  useEffect(() => () => preview(undefined), [preview]);
  const base = c ?? COLOUR_SETS[0].colours;
  const backgrounds = backgroundsFor(base);
  // Another pair: a suggested background becomes the same suggestion of the new pair.
  const pair = (x: Colours): Colours => {
    const at = c?.background ? backgrounds.indexOf(c.background) : -1;
    return { ...x, pattern: c?.pattern, background: at < 0 ? c?.background : backgroundsFor(x)[at] };
  };
  const picker = (k: "main" | "second", label: string) => (
    <label className="flex min-h-11 items-center gap-2.5 text-sm">
      <input type="color" value={base[k]} onChange={(e) => show(pair({ ...base, [k]: e.target.value.toLowerCase() }))} className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" />
      {label}
    </label>
  );
  const swatch = "size-11 rounded-full border border-line outline-offset-2 aria-pressed:outline-2 aria-pressed:outline-ink";
  return (
    <div className="mt-5">
      <p className="mb-2 text-sm font-medium">{t("Colours", "রং")}</p>
      <div className="flex flex-wrap gap-2.5" role="group" aria-label={t("Ready pairs", "তৈরি জোড়া")}>
        <button type="button" title={t("Boi-O's own", "Boi-O-র নিজের")} aria-label={t("Boi-O's own", "Boi-O-র নিজের")} aria-pressed={!c} onClick={() => show(null)} className={`${swatch} grid place-items-center text-ink-soft`}>
          <Ban size={18} aria-hidden />
        </button>
        {COLOUR_SETS.map((s) => (
          <button
            key={s.name[0]}
            type="button"
            title={t(...s.name)}
            aria-label={t(...s.name)}
            aria-pressed={c?.main === s.colours.main && c.second === s.colours.second}
            onClick={() => show(pair(s.colours))}
            className={swatch}
            style={{ background: `linear-gradient(135deg, ${s.colours.main} 60%, ${s.colours.second} 60%)` }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5">
        {picker("main", t("Main", "মূল"))}
        {picker("second", t("Second", "দ্বিতীয়"))}
      </div>
      {c && (
        <>
          <p className="mb-2 mt-3 text-sm font-medium">{t("Background", "পটভূমি")}</p>
          <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label={t("Background", "পটভূমি")}>
            <button type="button" title={t("No background", "পটভূমি নেই")} aria-label={t("No background", "পটভূমি নেই")} aria-pressed={!c.background} onClick={() => show({ ...c, background: undefined })} className={`${swatch} grid place-items-center text-ink-soft`}>
              <Ban size={18} aria-hidden />
            </button>
            {backgrounds.map((b, i) => (
              <button
                key={i}
                type="button"
                aria-label={t(...BACKGROUND_NAMES[i])}
                title={t(...BACKGROUND_NAMES[i])}
                aria-pressed={c.background === b}
                onClick={() => show({ ...c, background: b })}
                className={swatch}
                style={{ background: b }}
              />
            ))}
            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="color" value={c.background ?? backgrounds[0]} onChange={(e) => show({ ...c, background: e.target.value.toLowerCase() })} className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" />
              {t("Other", "অন্য")}
            </label>
          </div>
          <p className="mb-2 mt-3 text-sm font-medium">{t("Pattern", "নকশা")}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("Pattern", "নকশা")}>
            <Chip active={!c.pattern} onClick={() => show({ ...c, pattern: undefined })}>
              {t("None", "নেই")}
            </Chip>
            {PATTERNS.map((p) => (
              <Chip key={p.id} active={c.pattern === p.id} onClick={() => show({ ...c, pattern: p.id })}>
                {t(...p.name)}
              </Chip>
            ))}
          </div>
          <div aria-hidden className={`pub-theme mt-4 overflow-hidden rounded-xl border border-line ${c.background ? "pub-ground" : ""}`} style={themeVars(c) as React.CSSProperties}>
          <div className="pub-band relative flex h-20 items-center gap-3 overflow-hidden px-4">
            <PublisherBand colours={c} />
            <span className="relative scale-75">
              <PublisherLogo look={{ ...look, colours: c }} name={name} />
            </span>
            <span className="relative truncate font-serif text-xl">{name}</span>
          </div>
          {samples.length > 0 && (
            <ul className="grid grid-cols-4 gap-3 p-4">
              {samples.map((h) => (
                <li key={h.work_id} className="min-w-0">
                  <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} fill />
                  <span className="mt-1.5 block truncate font-serif text-xs">{h.title}</span>
                  <span className="block truncate text-2xs text-ink-soft"><By b={h} /></span>
                </li>
              ))}
            </ul>
          )}
          </div>
        </>
      )}
      {changed && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => onSave(c ?? null)}>
            {t("Save colours", "রং সংরক্ষণ")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => show(undefined)}>
            {t("Undo", "ফিরিয়ে নিন")}
          </Button>
        </div>
      )}
    </div>
  );
}

function SectionForm({ publisher, section, busy, onSave }: { publisher: string; section: Section | null; busy: boolean; onSave: (s: Section) => void }) {
  const t = useT();
  const [kind, setKind] = useState<SectionKind>(section?.kind ?? "books");
  const [title, setTitle] = useState(section?.title ?? "");
  const [note, setNote] = useState(section?.note ?? "");
  const [until, setUntil] = useState(section?.until ?? "");
  const [books, setBooks] = useState<{ id: string; title: string }[]>(section?.books.map((b) => ({ id: b, title: section.titles[b] ?? b })) ?? []);
  const ready = title.trim() && (kind !== "books" || books.length > 0);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSave({
          id: section?.id ?? "",
          kind,
          title: title.trim(),
          note: note.trim() || undefined,
          until: until || undefined,
          books: kind === "books" ? books.map((b) => b.id) : [],
          titles: {},
        });
      }}
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Which books", "কোন বই")}>
        {KINDS.map(([k, en, bn]) => (
          <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
            {t(en, bn)}
          </Chip>
        ))}
      </div>
      <div>
        <Field label={t("Title", "শিরোনাম")}>{(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={PUBLISHER_PAGE.title} required autoComplete="off" className={field} />}</Field>
        {!title && (
          <div className="mt-2 flex flex-wrap gap-2">
            {TITLES[kind].map(([en, bn]) => (
              <Chip key={en} onClick={() => setTitle(t(en, bn))}>
                {t(en, bn)}
              </Chip>
            ))}
          </div>
        )}
      </div>
      {kind === "books" && <BookChooser publisher={publisher} value={books} onChange={setBooks} />}
      <Field label={t("Note (optional)", "নোট (ঐচ্ছিক)")}>
        {(a) => <input {...a} value={note} onChange={(e) => setNote(e.target.value)} maxLength={PUBLISHER_PAGE.note} autoComplete="off" className={field} />}
      </Field>
      <Field label={t("Last day (optional)", "শেষ দিন (ঐচ্ছিক)")} hint={t("After it, readers no longer see the section.", "এর পর পাঠক অংশটি আর দেখবেন না।")}>
        {(a) => <input {...a} type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={field} />}
      </Field>
      <Button type="submit" loading={busy} disabled={!ready}>
        {t("Save", "সংরক্ষণ")}
      </Button>
    </form>
  );
}

/** Search among the publisher's own books; the chosen ones in the order they will show. */
function BookChooser({ publisher, value, onChange }: { publisher: string; value: { id: string; title: string }[]; onChange: (v: { id: string; title: string }[]) => void }) {
  const t = useT();
  const n = useNum();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<WorkHit[] | null>(null);
  const full = value.length >= PUBLISHER_PAGE.books;
  useEffect(() => {
    const stop = new AbortController();
    const id = setTimeout(
      () =>
        fetch(`/api/studio/works?entity=${publisher}&q=${encodeURIComponent(q.trim())}`, { signal: stop.signal })
          .then((r) => (r.ok ? r.json() : { hits: [] }))
          .then((d: { hits: WorkHit[] }) => setHits(d.hits))
          .catch(() => {}),
      q ? 250 : 0,
    );
    return () => {
      clearTimeout(id);
      stop.abort();
    };
  }, [publisher, q]);
  const move = (i: number, by: number) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
        {t("Books", "বই")}
        <span className="font-normal tabular-nums text-ink-soft">
          {n(value.length)}/{n(PUBLISHER_PAGE.books)}
        </span>
      </p>
      {value.length > 0 && (
        <ol className="mb-3 divide-y divide-line rounded-xl border border-line">
          {value.map((b, i) => (
            <li key={b.id} className="flex items-center pl-3 pr-1">
              <span className="min-w-0 flex-1 truncate text-sm">{b.title}</span>
              <IconButton label={t(`Move ${b.title} up`, `${b.title} উপরে নিন`)} className="size-9" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={15} aria-hidden />
              </IconButton>
              <IconButton label={t(`Move ${b.title} down`, `${b.title} নিচে নিন`)} className="size-9" disabled={i === value.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={15} aria-hidden />
              </IconButton>
              <IconButton label={t(`Take out ${b.title}`, `${b.title} বাদ দিন`)} className="size-9" onClick={() => onChange(value.filter((x) => x.id !== b.id))}>
                <X size={15} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ol>
      )}
      <div className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          aria-label={t("Search your books", "আপনাদের বই খুঁজুন")}
          placeholder={t("Search your books", "আপনাদের বই খুঁজুন")}
          className={searchField}
        />
      </div>
      <ul className="mt-2 max-h-56 overflow-y-auto">
        {hits?.map((h) => {
          const on = value.some((x) => x.id === h.work_id);
          return (
            <li key={h.work_id}>
              <label className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && full}
                  onChange={() => onChange(on ? value.filter((x) => x.id !== h.work_id) : [...value, { id: h.work_id, title: h.title }])}
                  className="size-5 shrink-0 accent-forest"
                />
                <span className="min-w-0 truncate">
                  {h.title}
                  {h.authors && <span className="text-ink-soft"> · <By b={h} /></span>}
                </span>
              </label>
            </li>
          );
        })}
        {hits?.length === 0 && <li className="px-2 py-3 text-sm text-ink-soft">{t("No books found", "কোনো বই পাওয়া যায়নি")}</li>}
      </ul>
    </div>
  );
}
