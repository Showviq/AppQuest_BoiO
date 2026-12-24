import "server-only";
import type { MyState } from "@/lib/reader-data";
import { ensureHandle, type User } from "@/server/store/users";
import { myGraph } from "./follows";
import { myLibrary } from "./library";
import { myLogs } from "./logs";
import { myHighlightHearts, myHighlights } from "./highlights";
import { myShelves } from "./shelves";
import { myHearts, mySavedShelves, unreadCount } from "./talk";

export async function myState(user: User): Promise<MyState> {
  const [handle, library, logs, graph, shelves, hearts, savedShelves, unread, highlights, highlightHearts] = await Promise.all([
    ensureHandle(user),
    myLibrary(user.id),
    myLogs(user.id),
    myGraph(user.id),
    myShelves(user.id),
    myHearts(user.id),
    mySavedShelves(user.id),
    unreadCount(user.id),
    myHighlights(user.id),
    myHighlightHearts(user.id),
  ]);
  return { handle, isPrivate: user.isPrivate, accountDays: Math.floor((Date.now() - Date.parse(user.createdAt)) / 86_400_000), library, logs, ...graph, shelves, hearts, savedShelves, unread, highlights, highlightHearts };
}
