import { readerMatches } from "@/server/reader/match";
import { publicRead } from "@/server/reader/public";

/** Community > Readers: people to meet, and why. Signed out: popular reviewers only. */
export const GET = () => publicRead(readerMatches);
