import type { Metadata } from "next";
import { headers } from "next/headers";
import { PublicShelfView } from "@/components/shelf/public-shelf";
import { shelfPage } from "@/server/reader/shelves";

type Props = { params: Promise<{ id: string }> };

/** What a shared link shows in chat and social apps: the shelf's name, whose it is, its cover. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  // As a signed-out visitor, so a private shelf gives nothing away.
  const page = await shelfPage(null, id).catch(() => null);
  if (!page) return { title: "Boi-O", robots: { index: false } };
  const { shelf, owner } = page;
  const h = await headers();
  const host = h.get("host") ?? "localhost";
  const origin = `${h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https")}://${host}`;
  const title = `${shelf.name} · ${owner.name}`;
  const description = shelf.description ?? `${shelf.bookIds.length} books on Boi-O`;
  const image = { url: `${origin}/api/shelves/${id}/preview`, width: 1200, height: 630, alt: shelf.name };
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Boi-O", url: `${origin}/shelf/${id}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ShelfPage({ params }: Props) {
  return <PublicShelfView id={(await params).id} />;
}
