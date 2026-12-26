"use client";

// Writing: a new group with its first thread, a group's details, a thread or a channel post (D-083).

import { ChartColumn, Megaphone, MessagesSquare, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { DaysField, OptionFields } from "@/components/polls/poll-fields";
import { useShelves } from "@/components/library/shelves-store";
import { meApi, newId } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { useLibrary } from "@/components/library-store";
import { useToast } from "@/components/toast";
import { Accordion, Button, Counter, Field, IconButton, Switch, cn, field, textareaField } from "@/components/ui";
import { VideoField, useVideoLink } from "@/components/video/video-field";
import type { Thread } from "@/lib/groups";
import { GROUP_ABOUT_MAX, GROUP_NAME_MAX, GROUP_NAME_MIN, THREAD_BODY_MAX, THREAD_TITLE_MAX, fits } from "@/lib/limits";
import { type NewPoll, pollReady } from "@/lib/polls";
import { getBook } from "@/lib/mock-data";
import { BooksField } from "./book-field";
import { groupHref } from "./parts";

type Words = { title: string; body: string; spoiler: boolean; bookIds: string[] };
const EMPTY: Words = { title: "", body: "", spoiler: false, bookIds: [] };

function ThreadFields({ value, onChange }: { value: Words; onChange: (w: Words) => void }) {
  const t = useT();
  const set = (x: Partial<Words>) => onChange({ ...value, ...x });
  return (
    <div className="flex flex-col gap-4">
      <Field label={t("Title", "শিরোনাম")} aside={<Counter value={value.title} max={THREAD_TITLE_MAX} />}>
        {(a) => <input {...a} value={value.title} onChange={(e) => set({ title: e.target.value })} maxLength={THREAD_TITLE_MAX} autoComplete="off" className={field} />}
      </Field>
      <Field label={t("Text (optional)", "লেখা (ঐচ্ছিক)")} aside={<Counter value={value.body} max={THREAD_BODY_MAX} />}>
        {(a) => <textarea {...a} value={value.body} onChange={(e) => set({ body: e.target.value })} maxLength={THREAD_BODY_MAX} rows={4} className={textareaField} />}
      </Field>
      <BooksField value={value.bookIds} onChange={(bookIds) => set({ bookIds })} />
      <Switch checked={value.spoiler} onChange={(spoiler) => set({ spoiler })} label={t("Has spoilers", "স্পয়লার আছে")} />
    </div>
  );
}

/** Start a thread (or channel post), or change my own. */
export function ThreadSheet({ group, edit, open, onClose, onDone }: { group: { id: string; channel: boolean }; edit?: Thread; open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const t = useT();
  const title = edit ? t("Edit", "সম্পাদনা") : group.channel ? t("New post", "নতুন পোস্ট") : t("New thread", "নতুন আলোচনা");
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && <ThreadForm group={group} edit={edit} onDone={onDone} />}
    </Sheet>
  );
}

function ThreadForm({ group, edit, onDone }: { group: { id: string; channel: boolean }; edit?: Thread; onDone: (id: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [w, setW] = useState<Words>(edit ? { title: edit.title, body: edit.body ?? "", spoiler: edit.spoiler, bookIds: edit.books.map((b) => b.id) } : EMPTY);
  const [id] = useState(() => edit?.id ?? newId());
  const [share, setShare] = useState<{ shelfId?: string; logId?: string }>({});
  const video = useVideoLink();
  const [poll, setPoll] = useState<NewPoll | null>(null);
  const [busy, setBusy] = useState(false);
  const book = getBook(w.bookIds[0] ?? "");
  const send = async () => {
    setBusy(true);
    const r = await meApi(edit ? "PATCH" : "PUT", `/api/me/threads/${id}`, { ...w, groupId: group.id, ...share, videoId: video.id, poll: poll ?? undefined });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    onDone(id);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <ThreadFields value={w} onChange={setW} />
      {!edit && (
        <div className="mt-2">
          {group.channel && <SharePicker value={share} onChange={setShare} />}
          <VideoField video={video} book={book} />
          <PollField value={poll} onChange={setPoll} />
        </div>
      )}
      <Button type="submit" className="mt-5 w-full" loading={busy} disabled={!w.title.trim() || video.bad || (poll !== null && !pollReady(poll.options))}>
        {edit ? t("Save", "সেভ") : t("Post", "পোস্ট করুন")}
      </Button>
    </form>
  );
}

/** The thread's title is the question; these are its answers. Fixed once posted. */
function PollField({ value, onChange }: { value: NewPoll | null; onChange: (p: NewPoll | null) => void }) {
  const t = useT();
  if (!value)
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ options: ["", ""], days: 7 })}>
        <ChartColumn size={16} aria-hidden /> {t("Add a poll", "পোল যোগ করুন")}
      </Button>
    );
  return (
    <fieldset className="mt-2 rounded-2xl border border-line p-3">
      <legend className="sr-only">{t("Poll", "পোল")}</legend>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-medium">{t("Poll: the title is the question", "পোল: শিরোনামই প্রশ্ন")}</span>
        <IconButton label={t("Remove poll", "পোল সরান")} onClick={() => onChange(null)}>
          <X size={18} aria-hidden />
        </IconButton>
      </div>
      <OptionFields value={value.options} onChange={(options) => onChange({ ...value, options })} />
      <div className="mt-3">
        <DaysField value={value.days} onChange={(days) => onChange({ ...value, days })} />
      </div>
    </fieldset>
  );
}

/** A channel post can carry one of my public shelves or reviews. */
function SharePicker({ value, onChange }: { value: { shelfId?: string; logId?: string }; onChange: (v: { shelfId?: string; logId?: string }) => void }) {
  const t = useT();
  const { shelves } = useShelves();
  const { logs } = useLibrary();
  const mine = shelves.filter((s) => s.isPublic && s.bookIds.length);
  const reviews = logs.filter((l) => l.review).sort((a, b) => b.created - a.created).slice(0, 20);
  if (!mine.length && !reviews.length) return null;
  const select = `${field} appearance-auto`;
  return (
    <Accordion title={t("Share my shelf or review", "আমার শেলফ বা রিভিউ শেয়ার")}>
      <div className="flex flex-col gap-3 text-ink">
        {mine.length > 0 && (
          <Field label={t("Shelves", "শেলফ")}>
            {(a) => (
              <select {...a} value={value.shelfId ?? ""} onChange={(e) => onChange({ shelfId: e.target.value || undefined })} className={select}>
                <option value="">{t("None", "কোনোটি নয়")}</option>
                {mine.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {reviews.length > 0 && (
          <Field label={t("Review", "রিভিউ")}>
            {(a) => (
              <select {...a} value={value.logId ?? ""} onChange={(e) => onChange({ logId: e.target.value || undefined })} className={select}>
                <option value="">{t("None", "কোনোটি নয়")}</option>
                {reviews.map((l) => (
                  <option key={l.id} value={l.id}>
                    {`${getBook(l.bookId)?.title ?? ""}: ${l.review!.slice(0, 40)}`}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>
    </Accordion>
  );
}

type Details = { name: string; about: string; private: boolean };
function DetailFields({ value, onChange, channel }: { value: Details; onChange: (d: Details) => void; channel: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <Field label={t("Name", "নাম")} aside={<Counter value={value.name} max={GROUP_NAME_MAX} />}>
        {(a) => <input {...a} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={GROUP_NAME_MAX} autoComplete="off" className={field} />}
      </Field>
      <Field label={t("About", "পরিচিতি")} aside={<Counter value={value.about} max={GROUP_ABOUT_MAX} />}>
        {(a) => <input {...a} value={value.about} onChange={(e) => onChange({ ...value, about: e.target.value })} maxLength={GROUP_ABOUT_MAX} autoComplete="off" className={field} />}
      </Field>
      {!channel && (
        <Switch
          checked={value.private}
          onChange={(v) => onChange({ ...value, private: v })}
          label={value.private ? t("Private: you approve members", "প্রাইভেট: আপনি সদস্য অনুমোদন করবেন") : t("Public: anyone can join", "পাবলিক: যে কেউ যোগ দিতে পারে")}
        />
      )}
    </div>
  );
}
const nameOk = (d: Details) => fits(d.name, GROUP_NAME_MAX, GROUP_NAME_MIN);

export function EditGroup({ g, onDone }: { g: { id: string; name: string; about?: string; private: boolean; channel: boolean }; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [d, setD] = useState<Details>({ name: g.name, about: g.about ?? "", private: g.private });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await meApi("PUT", `/api/me/groups/${g.id}`, d);
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    toast(t("Saved", "সেভ হয়েছে"), "success");
    onDone();
  };
  return (
    <>
      <DetailFields value={d} onChange={setD} channel={g.channel} />
      <Button className="mt-4 w-full" loading={busy} disabled={!nameOk(d)} onClick={save}>
        {t("Save", "সেভ")}
      </Button>
    </>
  );
}

/** Two steps: the group, then its first thread, so nobody arrives at an empty room. */
export function NewGroupSheet({ open, onClose, canGroup, canChannel }: { open: boolean; onClose: () => void; canGroup: boolean; canChannel: boolean }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [ids] = useState(() => ({ group: newId(), thread: newId() }));
  const [channel, setChannel] = useState(!canGroup);
  const [d, setD] = useState<Details>({ name: "", about: "", private: false });
  const [w, setW] = useState<Words>(EMPTY);
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const kinds = [
    { on: false, icon: MessagesSquare, name: t("Everyone", "সবাই"), sub: t("Discussion group", "আলোচনার গ্রুপ"), ok: canGroup },
    { on: true, icon: Megaphone, name: t("Only me and moderators", "শুধু আমি ও মডারেটর"), sub: t("Channel", "চ্যানেল"), ok: canChannel },
  ].filter((k) => k.ok);
  const start = async () => {
    setBusy(true);
    const r = await meApi("PUT", `/api/me/groups/${ids.group}`, { ...d, channel, first: { id: ids.thread, ...w } });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    router.push(groupHref(ids.group));
  };
  return (
    <Sheet open={open} onClose={onClose} title={step === 1 ? t("New group", "নতুন গ্রুপ") : channel ? t("First post", "প্রথম পোস্ট") : t("First thread", "প্রথম আলোচনা")}>
      {step === 1 ? (
        <>
          {kinds.length > 1 && (
            <fieldset className="mb-4">
              <legend className="mb-1.5 text-sm font-medium">{t("Who can post", "কে পোস্ট দিতে পারবে")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {kinds.map(({ on, icon: Icon, name, sub }) => (
                  <button
                    key={sub}
                    type="button"
                    aria-pressed={channel === on}
                    onClick={() => setChannel(on)}
                    className={cn("flex flex-col gap-1 rounded-2xl border p-3 text-left", channel === on ? "border-forest bg-forest-soft" : "border-line hover:border-line-strong")}
                  >
                    <Icon size={18} className="text-forest" aria-hidden />
                    <span className="text-sm font-medium leading-tight">{name}</span>
                    <span className="text-xs text-ink-soft">{sub}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <DetailFields value={d} onChange={setD} channel={channel} />
          <Button className="mt-5 w-full" disabled={!nameOk(d)} onClick={() => setStep(2)}>
            {t("Next", "এরপর")}
          </Button>
        </>
      ) : (
        <>
          <ThreadFields value={w} onChange={setW} />
          <div className="mt-5 flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              {t("Back", "পেছনে")}
            </Button>
            <Button className="flex-1" loading={busy} disabled={!w.title.trim()} onClick={start}>
              {channel ? t("Start channel", "চ্যানেল শুরু করুন") : t("Start group", "গ্রুপ শুরু করুন")}
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
