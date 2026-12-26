import type { CharacterId } from "@/lib/characters";
import { cn } from "@/components/ui";

/**
 * Our own drawing for each character: a thing they are known by, never a face. No actor's likeness and nothing
 * after Satyajit Ray's illustrations, which are in copyright. A file of about a kilobyte (public/characters),
 * so a page loads only the ones on screen and the browser keeps them. Decorative: the name stands beside it.
 */
export function Emblem({ id, className = "", now = false }: { id: CharacterId; className?: string; /** The page's main picture: don't wait for scrolling. */ now?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small drawing; there is nothing to resize
  return <img src={`/characters/${id}.svg`} alt="" width={100} height={100} loading={now ? "eager" : "lazy"} decoding="async" className={cn("block", className)} />;
}
