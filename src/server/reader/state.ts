import "server-only";
import type { MyState } from "@/lib/reader-data";
import { ensureHandle, type User } from "@/server/store/users";
import { myGraph } from "./follows";
import { myLibrary } from "./library";
import { myLogs } from "./logs";
import { myShelves } from "./shelves";

export async function myState(user: User): Promise<MyState> {
  const [handle, library, logs, graph, shelves] = await Promise.all([ensureHandle(user), myLibrary(user.id), myLogs(user.id), myGraph(user.id), myShelves(user.id)]);
  return { handle, isPrivate: user.isPrivate, library, logs, ...graph, shelves };
}
