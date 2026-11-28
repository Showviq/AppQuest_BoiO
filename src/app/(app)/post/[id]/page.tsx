"use client";

import { notFound, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Comments } from "@/components/social/comments";
import { useMyPosts } from "@/components/social/my-posts";
import { PostCard } from "@/components/social/post-card";
import { BackButton, SkeletonList } from "@/components/ui";
import { comments, defaultComments, posts } from "@/lib/mock/social";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const { posts: mine } = useMyPosts();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const post = posts.find((p) => p.id === id) ?? mine.find((p) => p.id === id);

  if (!post) {
    // Your own posts live in this browser; wait for it before 404-ing.
    if (id.startsWith("my-") && !mounted)
      return (
        <div role="status" aria-label="Loading" className="mt-14">
          <SkeletonList rows={1} />
        </div>
      );
    notFound();
  }

  return (
    <>
      <BackButton />
      <h1 className="sr-only">Post by {post.user}</h1>
      <div className="border-b border-line">
        <PostCard post={post} detail />
      </div>
      <h2 className="mb-4 mt-6 text-lg font-semibold tracking-tight">Comments</h2>
      <Comments initial={post.mine ? [] : (comments[post.id] ?? defaultComments)} />
    </>
  );
}
