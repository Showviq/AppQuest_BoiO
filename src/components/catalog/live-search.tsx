"use client";

import { Search as SearchIcon, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Spinner } from "@/components/ui";

/**
 * A page's own search box: the list below follows as I type. `q` is what the list shows (from the URL),
 * `onSearch` asks for another.
 */
export function LiveSearch({
  q,
  onSearch,
  busy = false,
  placeholder,
  label,
  className = "",
}: {
  q: string;
  onSearch: (q: string) => void;
  busy?: boolean;
  placeholder: string;
  label: string;
  className?: string;
}) {
  const t = useT();
  const [term, setTerm] = useState(q);
  // Follow the URL when it changes from outside (Back), not when it catches up with typing.
  const sent = useRef(q);
  useEffect(() => {
    if (q !== sent.current) setTerm(q);
    sent.current = q;
  }, [q]);
  const search = (v: string) => {
    if (v === sent.current) return;
    sent.current = v;
    onSearch(v);
  };
  useEffect(() => {
    const v = term.trim();
    if (v === q) return;
    const timer = setTimeout(() => search(v), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);
  return (
    <form
      role="search"
      className={`relative ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        search(term.trim());
      }}
    >
      <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
      <input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        enterKeyHint="search"
        maxLength={80}
        placeholder={placeholder}
        aria-label={label}
        className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 shadow-xs outline-none placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
      />
      <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
        {busy && <Spinner size={16} className="mr-1 text-ink-soft" />}
        {term && (
          <button type="button" onClick={() => setTerm("")} aria-label={t("Clear search", "মুছুন")} className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink">
            <X size={16} aria-hidden />
          </button>
        )}
      </span>
    </form>
  );
}
