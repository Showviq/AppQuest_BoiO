import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { CharacterView } from "@/components/characters/character-view";
import { characterHref, getCharacter } from "@/lib/characters";
import { getSessionUserId } from "@/server/auth/session";
import { CAST } from "@/server/characters/cast";
import { characterPage, characterSocial } from "@/server/characters";
import { characterLink } from "@/server/characters/link";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = getCharacter((await params).id);
  return c ? characterLink(c, characterHref(c.id), `${c.bn} · ${c.en}`, CAST[c.id].line[1]) : {};
}

export default async function CharacterPage({ params }: Props) {
  const { id } = await params;
  const c = getCharacter(id);
  if (!c) notFound();
  const viewer = await getSessionUserId();
  const got = await Promise.all([characterPage(c.id), characterSocial(viewer, c.id)]).catch((e: Error) => console.error("[characters]", e.message));
  if (!got) return <CatalogBusy />;
  return <CharacterView key={c.id} id={c.id} {...got[0]} social={got[1]} />;
}
