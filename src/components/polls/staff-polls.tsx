"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { BoioPoll } from "@/components/polls/poll-view";
import { DaysField, OptionFields } from "@/components/polls/poll-fields";
import { useToast } from "@/components/toast";
import { Button, Field, PageTitle, field } from "@/components/ui";
import { POLL_QUESTION_MAX } from "@/lib/limits";
import { type Poll, pollReady } from "@/lib/polls";

/** Staff: ask readers something, in both languages; end or delete a poll. */
export function StaffPolls({ polls }: { polls: Poll[] }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [en, setEn] = useState("");
  const [bn, setBn] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [optionsBn, setOptionsBn] = useState(["", ""]);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const full = [...options, ...optionsBn].every((x) => x.trim());
  const ready = en.trim() && bn.trim() && full && pollReady(options) && pollReady(optionsBn);
  const run = async (method: "POST" | "DELETE", path: string, body?: object) => {
    setBusy(true);
    const r = await meApi(method, path, body);
    setBusy(false);
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    else router.refresh();
    return r.ok;
  };
  const ask = async () => {
    if (!(await run("POST", "/api/admin/polls", { question: en, questionBn: bn, options, optionsBn, days }))) return;
    setEn("");
    setBn("");
    setOptions(["", ""]);
    setOptionsBn(["", ""]);
    toast(t("Posted", "পোস্ট হয়েছে"), "success");
  };
  return (
    <>
      <PageTitle>{t("Polls", "পোল")}</PageTitle>
      <form
        className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <Field label={t("Question, English", "প্রশ্ন, ইংরেজি")}>{(a) => <input {...a} value={en} onChange={(e) => setEn(e.target.value)} maxLength={POLL_QUESTION_MAX} className={field} />}</Field>
        <Field label={t("Question, Bangla", "প্রশ্ন, বাংলা")}>{(a) => <input {...a} value={bn} onChange={(e) => setBn(e.target.value)} maxLength={POLL_QUESTION_MAX} className={field} />}</Field>
        <OptionFields value={options} onChange={setOptions} bn={optionsBn} onBn={setOptionsBn} />
        <DaysField value={days} onChange={setDays} />
        <Button type="submit" loading={busy} disabled={!ready}>
          {t("Post", "পোস্ট করুন")}
        </Button>
      </form>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {polls.map((p) => (
          <li key={p.id}>
            <BoioPoll poll={p} heading="h2" />
            <div className="mt-2 flex gap-2">
              {!p.closed && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("POST", `/api/admin/polls/${p.id}`)}>
                  {t("End now", "এখনই শেষ")}
                </Button>
              )}
              <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => (sure === p.id ? void run("DELETE", `/api/admin/polls/${p.id}`) : setSure(p.id))}>
                {sure === p.id ? t("Tap again to delete", "মুছতে আবার চাপুন") : t("Delete", "মুছুন")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
