import type { Metadata } from "next";
import { cache } from "react";
import { PostPage } from "@/components/pieces/post-page";
import { getSessionUserId } from "@/server/auth/session";
import { getPost, getStory } from "@/server/reader/posts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };
const load = cache(async (id: string) => getPost(await getSessionUserId(), id));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await load((await params).id);
  if (!post) return {};
  const title = `${post.title ?? post.body.slice(0, 60)} · ${post.author.name}`;
  const description = post.body.slice(0, 160);
  return { title, description, openGraph: { title, description, type: "article" } };
}

/** A piece an author posted (D-059), like a famous piece's page (/piece/<slug>). */
export default async function PostedPiecePage({ params }: Props) {
  const post = await load((await params).id);
  return <PostPage post={post} story={post?.story && (await getStory(await getSessionUserId(), post.story.id))} />;
}
