import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { YEARS } from "@/components/year/data";
import { YearStory } from "@/components/year/year-story";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { year } = await params;
  return {
    title: `${year} in books`,
    openGraph: { images: [`/year/${year}/card?format=square`] },
  };
}

/** Year in Books (D-028): the reader's yearly recap as story cards. Demo data. */
export default async function YearPage({ params }: Props) {
  const { year } = await params;
  const y = Number(year);
  if (!YEARS.includes(y)) notFound();
  return <YearStory year={y} />;
}
