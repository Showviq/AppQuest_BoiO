import type { Metadata } from "next";
import { ThreadView } from "@/components/groups/thread-page";
import { threadPage } from "@/server/reader/threads";

type Props = { params: Promise<{ id: string }> };

/** A shared link shows the title and opening, never a spoiler's words. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const th = await threadPage(null, (await params).id).catch(() => null);
  if (!th) return { title: "Boi-O", robots: { index: false } };
  const title = `${th.title} · ${th.group.name}`;
  const description = th.spoiler ? undefined : th.body?.slice(0, 200);
  return { title, description, openGraph: { title, description, siteName: "Boi-O", type: "article" } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <ThreadView key={id} id={id} />;
}
