import type { Metadata } from "next";
import { CharacterQuiz } from "@/components/characters/character-quiz";
import { IN_QUIZ } from "@/lib/characters";
import { getSessionUserId } from "@/server/auth/session";
import { characterLink } from "@/server/characters/link";
import { myCard } from "@/server/characters/which";

/** ?is= who a friend turned out to be: their shared link. ?again: straight to the questions. */
type Props = { searchParams: Promise<{ is?: string | string[]; again?: string | string[] }> };
const friendOf = async (p: Props["searchParams"]) => {
  const { is } = await p;
  return IN_QUIZ.find((c) => c.id === is);
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const c = await friendOf(searchParams);
  if (!c) return { title: "Which character are you?", description: "আপনি কোন চরিত্র?" };
  return characterLink(c, `/quiz/which-character?is=${c.id}`, `আমি ${c.bn}। আপনি কোন চরিত্র?`, `I am ${c.en}. Which character are you?`);
}

export default async function WhichCharacter({ searchParams }: Props) {
  const friend = (await friendOf(searchParams))?.id;
  // A friend's link is an invitation to play, not to look at my last card.
  const fresh = !!friend || (await searchParams).again !== undefined;
  const me = fresh ? null : await getSessionUserId();
  return <CharacterQuiz friend={friend} saved={me ? await myCard(me) : null} />;
}
