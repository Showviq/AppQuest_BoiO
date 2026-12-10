"use client";

import { useT } from "@/components/i18n";
import { ClassicCard, classics } from "@/components/play/classics";
import { BackButton, PageTitle } from "@/components/ui";

export default function Classics() {
  const t = useT();
  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Illustrated Classics", "চিত্রকথা")}</PageTitle>
      <ul className="grid gap-4 sm:grid-cols-2">
        {classics.map(([id, c]) => (
          <li key={id}>
            <ClassicCard id={id} c={c} />
          </li>
        ))}
      </ul>
    </>
  );
}
