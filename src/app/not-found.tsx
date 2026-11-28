import { BookX } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/button-class";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-forest-soft text-forest">
        <BookX size={30} strokeWidth={1.75} aria-hidden />
      </span>
      <p className="font-serif text-5xl text-forest">404</p>
      <h1 className="text-xl font-semibold">This page isn’t on our shelves</h1>
      <p className="text-sm text-ink-soft">The link may be old, or the book was moved.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Link href="/" className={buttonClass("primary")}>
          Go home
        </Link>
        <Link href="/search" className={buttonClass("outline")}>
          Search
        </Link>
      </div>
    </main>
  );
}
