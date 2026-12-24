import type { Metadata } from "next";
import { GroupView } from "@/components/groups/group-page";
import { groupPage } from "@/server/reader/groups";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> };

/** A shared link names the group; as a signed-out visitor, so nothing inside a private one shows. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await groupPage(null, (await params).id).catch(() => null);
  if (!g) return { title: "Boi-O", robots: { index: false } };
  return { title: g.name, description: g.about, robots: g.private ? { index: false } : undefined, openGraph: { title: g.name, description: g.about, siteName: "Boi-O", type: "website" } };
}

export default async function GroupPage({ params, searchParams }: Props) {
  const { id } = await params;
  return <GroupView key={id} id={id} startTab={(await searchParams).tab} />;
}
