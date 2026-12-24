import { publicRead } from "@/server/reader/public";
import { threadsAcross } from "@/server/reader/threads";

/** Across groups: discussions that are lively now. */
export const GET = () => publicRead((viewer) => threadsAcross(viewer));
