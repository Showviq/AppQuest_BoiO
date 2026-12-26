import "server-only";
import type { Metadata } from "next";
import type { Character } from "@/lib/characters";
import { requestOrigin } from "@/server/origin";

/** What a link about a character shows in chat and social apps: the words given, and their drawing. */
export async function characterLink(c: Character, path: string, title: string, description: string): Promise<Metadata> {
  const origin = await requestOrigin();
  const image = { url: `${origin}/api/characters/${c.id}/preview`, width: 1200, height: 630, alt: `${c.bn} · ${c.en}` };
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Boi-O", url: `${origin}${path}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
