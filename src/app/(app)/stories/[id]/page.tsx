import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { StoryView } from "@/components/pieces/story-view";
import { getSessionUserId } from "@/server/auth/session";
import { getStory } from "@/server/reader/posts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };
const load = cache(async (id: string) => getStory(await getSessionUserId(), id));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = await load((await params).id);
  if (!story) return {};
  const title = `${story.title} · ${story.author.name}`;
  return { title, openGraph: { title, type: "article" } };
}

/** A story or essay in parts (D-087); each part is a piece (/pieces/<id>). */
export default async function StoryPage({ params }: Props) {
  const story = await load((await params).id);
  if (!story) notFound();
  return <StoryView story={story} />;
}
