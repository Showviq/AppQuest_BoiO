import { classicPieces } from "@/server/reader/posts";
import { publicRead } from "@/server/reader/public";

/** Today's famous public-domain pieces, for Pieces and Home. */
export const GET = () => publicRead(async () => ({ pieces: await classicPieces() }));
