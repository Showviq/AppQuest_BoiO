import { ReaderError } from "@/server/reader/library";
import { getPost } from "@/server/reader/posts";
import { publicRead } from "@/server/reader/public";

/** One post, whole. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicRead(async (viewer) => {
    const post = await getPost(viewer, id);
    if (!post) throw new ReaderError(404, "Post not found.");
    return post;
  });
}
