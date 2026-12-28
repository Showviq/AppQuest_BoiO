// How a writer's name is shown (D-118). The server gives the name of the Bangla view: Bangla letters for a writer of
// Bangla, English letters for everyone else, and the other spelling beside it. The English view shows English letters.

const BANGLA = /[\u0980-\u09ff]/;

export function nameIn(lang: "en" | "bn", name: string | null | undefined, alt?: string | null): string {
  return (lang === "en" && name && alt && BANGLA.test(name) ? alt : name) ?? alt ?? "";
}

/** [shown, the other spelling or null] */
export function namesIn(lang: "en" | "bn", name: string | null | undefined, alt?: string | null): [string, string | null] {
  const shown = nameIn(lang, name, alt);
  const other = shown === name ? alt : name;
  return [shown, other && other !== shown ? other : null];
}

/** A person as the catalog stores them; `latin`: not a writer of Bangla. */
export const personNames = (lang: "en" | "bn", p: { name_bn?: string | null; name_rom?: string | null; latin?: boolean }): [string, string | null] =>
  p.latin && p.name_rom ? namesIn(lang, p.name_rom, p.name_bn) : namesIn(lang, p.name_bn ?? p.name_rom, p.name_rom);
