import type { Metadata } from "next";
import { CharacterQuiz } from "@/components/characters/character-quiz";

export const metadata: Metadata = { title: "Which character are you?", description: "আপনি কোন চরিত্র?" };

export default function WhichCharacter() {
  return <CharacterQuiz />;
}
