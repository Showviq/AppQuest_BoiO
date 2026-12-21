"use client";

import { useState } from "react";
import { EntityPicker } from "@/components/catalog/entity-picker";
import { post } from "@/components/catalog/page-actions";
import { useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Button, Chip, Field, field, textareaField } from "@/components/ui";
import { type Choice, SERIES_KIND_LABEL, SERIES_REASONS, STAFF_NOTE } from "@/lib/catalog-review";
import { SERIES_KINDS, type SeriesKind } from "@/lib/catalog-series";
import type { Series, SeriesItem } from "@/server/catalog/db";

/** What the form opens on: a grey slot gives the missing number. */
export type SuggestPreset = { reason?: string; pos?: number };

/** "Suggest an edit" on a series page: a reason, then only the fields that reason needs. */
export function SeriesSuggestForm({ series, staff, preset, onDone }: { series: Series; staff: boolean; preset: SuggestPreset; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [reason, setReason] = useState<string | null>(preset.reason ?? null);
  const [target, setTarget] = useState<Choice | null>(null);
  const [member, setMember] = useState("");
  const [pos, setPos] = useState(preset.pos != null ? String(num(preset.pos)) : "");
  const [name, setName] = useState(series.title);
  const [kind, setKind] = useState<SeriesKind>(series.kind);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const reasons = [...SERIES_REASONS, ...(staff ? [{ id: STAFF_NOTE, label: ["Note for the curator", "কিউরেটরের জন্য নোট"] as [string, string], needs: [] }] : [])];
  const needs = reasons.find((r) => r.id === reason)?.needs ?? [];
  const has = (n: (typeof needs)[number]) => needs.includes(n);
  const free = reason === "other" || reason === STAFF_NOTE;
  const ok =
    !!reason &&
    (!free || !!note.trim()) &&
    (!has("member") || !!member) &&
    (!(has("book") || has("series")) || !!target || !!note.trim()) &&
    (reason !== "wrong_number" || !!pos.trim()) &&
    (!has("name") || (!!name.trim() && name.trim() !== series.title)) &&
    (!has("kind") || kind !== series.kind);
  const label = (h: SeriesItem) => [h.position, h.title].filter(Boolean).join(" · ");

  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        const err = await post("/api/catalog/report", {
          type: "series",
          id: series.id,
          reason,
          target: has("member") ? member : target?.id,
          pos: has("pos") ? pos : undefined,
          value: has("name") ? name : has("kind") ? kind : undefined,
          note,
        });
        setBusy(false);
        if (err) return toast(err, "error");
        toast(staff ? t("Saved for review", "পর্যালোচনায় রাখা হয়েছে") : t("Thanks · a librarian will check it", "ধন্যবাদ · একজন লাইব্রেরিয়ান দেখবেন"), "success");
        onDone();
      }}
    >
      <fieldset>
        <legend className="sr-only">{t("What's wrong?", "কী ভুল?")}</legend>
        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => (
            <Chip
              key={r.id}
              active={reason === r.id}
              onClick={() => {
                setReason(r.id);
                setTarget(null);
              }}
            >
              {t(r.label[0], r.label[1])}
            </Chip>
          ))}
        </div>
      </fieldset>
      {has("member") && (
        <Field label={t("Book", "বই")}>
          {(a) => (
            <select {...a} value={member} onChange={(e) => setMember(e.target.value)} className={field}>
              <option value="">—</option>
              {[...series.books, ...series.collections].map((h) => (
                <option key={h.work_id} value={h.work_id}>
                  {label(h)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {(has("book") || has("series")) && (
        <EntityPicker
          key={reason}
          type={has("series") ? "series" : "work"}
          exclude={series.id}
          value={target}
          onChange={setTarget}
          label={has("series") ? t("Search the other series", "অন্য সিরিজটি খুঁজুন") : t("Search the book", "বইটি খুঁজুন")}
        />
      )}
      {has("pos") && (
        <Field label={t("Number in series", "সিরিজে ক্রম")} hint={reason === "wrong_number" ? undefined : t("Optional", "ঐচ্ছিক")}>
          {(a) => <input {...a} inputMode="decimal" value={pos} maxLength={6} onChange={(e) => setPos(e.target.value)} className={field} />}
        </Field>
      )}
      {has("name") && (
        <Field label={t("Series name", "সিরিজের নাম")}>{(a) => <input {...a} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className={field} />}</Field>
      )}
      {has("kind") && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Kind", "ধরন")}>
          {SERIES_KINDS.map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
              {t(...SERIES_KIND_LABEL[k])}
            </Chip>
          ))}
        </div>
      )}
      <Field
        label={t("Note", "নোট")}
        hint={free ? undefined : has("book") && !target ? t("Not in the list? Write its title", "তালিকায় নেই? বইয়ের নাম লিখুন") : t("Optional", "ঐচ্ছিক")}
      >
        {(a) => <textarea {...a} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={3} className={textareaField} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={!ok} loading={busy}>
        {t("Send", "পাঠান")}
      </Button>
    </form>
  );
}
