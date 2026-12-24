import { redirect } from "next/navigation";
import { OldPostRedirect } from "@/components/pieces/old-post-redirect";
import { PostPage } from "@/components/pieces/post-page";
import { postedPieceHref } from "@/lib/links";
import { getSessionUserId } from "@/server/auth/session";
import { getPost } from "@/server/reader/posts";

export const dynamic = "force-dynamic";

/** Any author post on its own page (notifications link here; #comments scrolls to them). */
export default async function AuthorPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await getPost(await getSessionUserId(), id);
  // A part of a story reads with its neighbours, on the piece's own page.
  if (post?.story) redirect(postedPieceHref(post.id));
  return post ? <PostPage post={post} /> : <OldPostRedirect id={id} />;
}
