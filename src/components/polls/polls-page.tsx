"use client";

import { ChartColumn } from "lucide-react";
import { useT } from "@/components/i18n";
import { BoioPoll } from "@/components/polls/poll-view";
import { BackButton, EmptyState, PageTitle } from "@/components/ui";
import type { Poll } from "@/lib/polls";

export function PollsPage({ polls }: { polls: Poll[] }) {
  const t = useT();
  return (
    <>
      <BackButton href="/community" />
      <PageTitle>{t("Polls", "পোল")}</PageTitle>
      {polls.length ? (
        <ul className="flex flex-col gap-4">
          {polls.map((p) => (
            <li key={p.id}>
              <BoioPoll poll={p} heading="h2" />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={ChartColumn} title={t("No polls yet", "এখনো কোনো পোল নেই")} />
      )}
    </>
  );
}
