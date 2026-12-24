import { ownedEntities } from "@/server/catalog/review";
import { readerRead } from "@/server/reader/route";

/** The publishers I am on the team of. */
export const GET = () => readerRead(async (u) => ({ publishers: (await ownedEntities(u.id)).filter((p) => p.type === "publisher") }));
