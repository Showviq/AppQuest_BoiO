import { readerRead } from "@/server/reader/route";
import { myState } from "@/server/reader/state";

/** Everything that is mine, once after sign-in: library, logs, follows, shelves. */
export const GET = () => readerRead(myState);
