"""The title and the names a page shows (D-118, RULES.md "Shown titles"): after a build's other steps, before the serving refresh.

    python -m boio_catalog.titles plan OUT.tsv     what would change, nothing written
    python -m boio_catalog.titles apply            catalog.title_shown, catalog.person_script
    python -m boio_catalog.titles said FILE --tag T   titles read and written down: work id, title | second, text

A Bangla original shows its Bangla title; a book first written in another language the usual English one, when a source gives it.
catalog.work.title is not touched: books are matched by it. serving.book_search takes the shown title from catalog.title_shown.
"""
from __future__ import annotations

import argparse
import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from .text import is_bangla, title_phon_keys, title_rom_close

BANGLA_HERE = {"ar", "ur", "fa", "sa"}     # known to readers here by their Bangla titles, and their writers by Bangla names
LONG = 70                                  # a title page of 1726 is not a usual title
WORD = re.compile(r"[a-z']+")


def key(s: str) -> str:
    return re.sub(r"^(the|a|an) ", "", re.sub(r"\W+", " ", s.lower()).strip()).replace(" ", "")


def main_part(s: str) -> str:
    """The title without its subtitle, when what is left can stand alone."""
    m = re.split(r"\s*[:;]\s+|\s+[-–—]\s+", s.strip(), maxsplit=1)[0].strip(" .,/")
    return m if len(m) >= 4 else s.strip(" .,/")


def sounds_like(bangla: str, latin: str) -> bool:
    """The Latin title is the Bangla one in other letters (Amar Bondhu Rashed), not its translation (Rashed, My Friend)."""
    return title_rom_close(bangla, latin)


SMALL = {"a", "an", "the", "and", "or", "but", "nor", "of", "in", "on", "to", "for", "with", "from", "by", "at", "as", "into", "vs"}


def tidy(s: str) -> str:
    s = re.sub(r"\b([A-Za-z]{3,}) [sS]\b", r"\1's", re.sub(r"\s+", " ", s).strip(" .,/"))      # a shop's "Sultana S Dream"
    return " ".join(w if i and w in SMALL or not w.islower() else w[0].upper() + w[1:] for i, w in enumerate(s.split(" ")))


def latin(s: str | None) -> bool:
    return bool(s) and not is_bangla(s) and re.search("[A-Za-z]", s) is not None


def english(s: str, words: set[str]) -> bool:
    """Every word stands in the titles of books first written in English: "Dopamine Detox", not "Boro Jodi Hote Chan"."""
    if re.search("[ĀāĪīŪūṛṃṇṭḍśṣẏṅñ]", s):      # a library's spelling of a Bangla title
        return False
    got = WORD.findall(s.lower().replace("’", "'"))
    return bool(got) and all(w in words or w.removesuffix("'s") in words for w in got)


def usual_english(orig_lang: str, title: str, rom: str | None, orig: str | None, label: str | None, editions: Counter, words: set[str]) -> tuple[str, str] | None:
    """(title, where it is from), or None when nothing says it."""
    label = re.sub(r"[;,] or,? .*", "", label) if latin(label) else None      # Frankenstein; or, The Modern Prometheus
    if label and english(label, words):
        return tidy(label), "wikidata"
    said = main_part(orig) if orig_lang == "en" and latin(orig) else None
    if said and len(said) <= LONG:
        return tidy(rom if rom and key(rom) == key(said) else said), "original"
    eds = Counter({main_part(t): n for t, n in editions.items() if latin(t) and len(main_part(t)) <= LONG})
    for t in sorted(eds, key=lambda x: (-eds[x], len(x))):
        if english(t, words):
            return tidy(t), "english edition"
    if rom and latin(rom) and len(rom) <= LONG and english(rom, words) and spelt(title, rom):    # not "The Game Of Thrones Is The Last Part"
        return tidy(rom), "english title held"
    return (tidy(label), "wikidata") if label else None


def part_lost(bangla: str, latin: str) -> bool:
    """A part number (খণ্ড ২) the English title does not say; years may go (১৯৪৭-১৯৬৭)."""
    nums = lambda s: {int(x) for x in re.findall(r"\d+", s) if len(x) < 4}
    return bool(nums(bangla) - nums(latin))


def spelt(bangla: str, latin: str) -> bool:
    """sounds_like, or the same sounds with other vowels (ইন দ্য কোয়েস্ট = In the Quest)."""
    if sounds_like(bangla, latin):
        return True
    a, b = title_phon_keys(bangla, 3), title_phon_keys(latin, 3)
    return any(SequenceMatcher(None, x, y).ratio() >= 0.75 for x in a for y in b)


def load(conn) -> list[dict]:
    """Every work with the title the build gave it, and what the sources call it."""
    conn.execute("SET max_parallel_workers_per_gather = 0")
    eds, own = defaultdict(Counter), defaultdict(Counter)
    for w, t, lang in conn.execute("""SELECT e.work_id::text, e.title, e.lang FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id
            WHERE w.orig_lang IS NOT NULL AND e.title IS NOT NULL"""):
        if is_bangla(t):
            own[w][t] += 1
        elif lang in (None, "en"):
            eds[w][t] += 1
    label = dict(conn.execute("""SELECT i.entity_id::text, r.data->'labels'->>'en' FROM catalog.identifier i
        JOIN raw.record r ON r.source = 'wikidata_work' AND r.source_id = i.value WHERE i.entity_type = 'work' AND i.scheme = 'wikidata' AND r.data->'labels' ? 'en'"""))
    said = {(w, what): t for w, what, t in conn.execute("SELECT work_id::text, what, text FROM clean.work_title_shown WHERE revoked_at IS NULL")}
    alias = defaultdict(list)
    for w, t in conn.execute("SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'work'"):
        alias[w].append(t)
    out = []
    for w, t, r, o, l, pop in conn.execute("""SELECT w.id::text, w.title, w.title_rom, w.orig_title, w.orig_lang, coalesce(b.popularity, 0)
            FROM catalog.work w LEFT JOIN ref.book b ON b.work_id = w.id WHERE w.visibility <> 'hidden'"""):
        out.append({"id": w, "title": t, "rom": r, "orig": o, "lang": l, "pop": pop, "eds": eds[w], "own": own[w], "label": label.get(w), "said": said.get((w, "title")), "second": said.get((w, "second")), "alias": alias[w]})
    return out


def shown(b: dict, words: set[str]) -> tuple[str, str | None, str, str | None]:
    """(title, second line, where the title is from, what the second line is) of one book."""
    t, r, lang = b["title"], b["rom"], b["lang"]
    if lang is None or lang in BANGLA_HERE:
        return t, r, "built", None
    if lang == "bn":
        if b["second"]:
            r = b["second"]
        if not is_bangla(t):
            if b["own"] and "প্রযোজ্য" not in b["own"].most_common(1)[0][0]:      # "not applicable", in a registry's title field
                return b["own"].most_common(1)[0][0], t, "bangla edition", "spelling"
            return t, r, "no bangla title", None
        if b["second"] or not r or spelt(t, r):
            return t, r, "said" if b["second"] else "built", "spelling" if r else None
        near = [a for a in b["alias"] if not is_bangla(a) and spelt(t, a)]
        return (t, near[0], "built", "spelling") if near else (
            t, r, "built", "translation" if len(t.split()) > 1 or english(r, words) else "spelling")      # বউ, Bou: too short to compare
    if not is_bangla(t):
        bn = b["own"].most_common(1)
        return t, bn[0][0] if bn else r, "built", "bangla" if bn else None
    if b["said"]:       # read and written down by a person or a reader (clean.work_title_shown)
        return b["said"], t, "said", "bangla"
    got = usual_english(lang, t, r, b["orig"], b["label"], b["eds"], words)
    if not got or part_lost(t, got[0]):      # part 2 must not look like the whole book
        return t, r, "no english title", None
    return got[0], t, got[1], "bangla"


# Bengali family names: Siddhartha Mukherjee, Amitav Ghosh and Jhumpa Lahiri are ours too, in whatever language they write
BENGALI = re.compile(r"\b(mukh?erj(ee|i)|mukhopadhyay|banerj(ee|i)|bandyopadhyay|chatterj(ee|i)|chattopadhyay|gangul[iy]|gangopadhyay|bhattachar(ya|yya|jee|jya)"
                     r"|chakra[bv]or?ty|chakravart[iy]|ghosh|ghose|bose|basu|sengupta|dasgupta|mitra|dutta|majumd[ae]r|mazumd[ae]r|sarkar|sarker|chowdhury|choudhury|chaudhuri|lahiri|sanyal|biswas|md)\b"
                     r"|\b(roy|ray|das|sen|saha|barua|deb|haldar|halder|mondal)$", re.I)


def non_bangla(conn) -> set[str]:
    """Writers shown in English letters in both languages: every original of theirs is in another language, and nothing
    makes them Bengali or Bangladeshi: citizenship, a family name, or an English book of theirs first published in Bangladesh. Not the writers of Arabic, Urdu, Persian and Sanskrit books; nobody whose books' language is unknown."""
    here = {p for (p,) in conn.execute("""SELECT i.entity_id::text FROM catalog.identifier i JOIN raw.record r ON r.source = 'wikidata_author' AND r.source_id = i.value
        WHERE i.entity_type = 'person' AND i.scheme = 'wikidata' AND r.data->'citizenship' ? 'Q902'""")}
    here |= {p for p, n in conn.execute("SELECT id::text, name_rom FROM catalog.person WHERE name_rom IS NOT NULL") if BENGALI.search(n)}
    # a classic reprinted in Dhaka is not from here: those writers have a citizenship at Wikidata, or are held from abroad too
    here |= {p for (p,) in conn.execute("""SELECT c.person_id::text FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
            JOIN catalog.publisher pb ON pb.id = e.publisher_id JOIN catalog.work w ON w.id = e.work_id JOIN catalog.person p ON p.id = c.person_id
        WHERE c.role = 'author' AND w.orig_lang = 'en' AND w.title !~ '[ঀ-৿]' AND p.wikidata_qid IS NULL
        GROUP BY 1 HAVING count(*) FILTER (WHERE pb.country = 'BD') * 2 > count(*)""")}
    # one book labelled wrongly does not make Lenin or Gandhi a writer of Bangla
    known = {p for (p,) in conn.execute("SELECT id::text FROM catalog.person WHERE wikidata_qid IS NOT NULL")}
    return {p for p, bn, kept, other in conn.execute("""SELECT c.person_id::text, count(*) FILTER (WHERE w.orig_lang = 'bn'),
            count(*) FILTER (WHERE w.orig_lang = ANY(%s)), count(*) FILTER (WHERE w.orig_lang <> 'bn' AND w.orig_lang <> ALL(%s))
        FROM (SELECT DISTINCT c.person_id, e.work_id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.role = 'author') c
        JOIN catalog.work w ON w.id = c.work_id GROUP BY 1""", (list(BANGLA_HERE), list(BANGLA_HERE))) if other and p not in here
        and (not bn + kept or (p in known and kept <= 1 and (bn + kept) * 4 <= other))}


def english_words(books: list[dict]) -> set[str]:
    """Words that stand in three or more titles of books first written in English, as the build shows them in Latin letters."""
    n = Counter(w for b in books if b["lang"] == "en" and not is_bangla(b["title"]) for w in set(WORD.findall(b["title"].lower().replace("’", "'"))))
    return {w for w, k in n.items() if k >= 3}


def ensure(conn) -> None:
    conn.execute((Path(__file__).parent.parent / "sql" / "025_shown_titles.sql").read_text(encoding="utf-8"))


def apply(conn) -> dict:
    books = load(conn)
    words = english_words(books)
    rows = [(b["id"], b["title"], *shown(b, words)) for b in books]
    rows = [r for r, b in zip(rows, books) if (r[2], r[3]) != (b["title"], b["rom"]) or r[5] == "translation"]
    people = sorted(non_bangla(conn))
    with conn.cursor() as cur:      # DELETE, not TRUNCATE: the app reads on
        cur.execute("DELETE FROM catalog.title_shown")
        with cur.copy("COPY catalog.title_shown (work_id, built, title, title_rom, why, kind) FROM STDIN") as c:
            for r in rows:
                c.write_row(r)
        cur.execute("DELETE FROM catalog.person_script")
        with cur.copy("COPY catalog.person_script (person_id) FROM STDIN") as c:
            for p in people:
                c.write_row((p,))
        cur.execute("ANALYZE catalog.title_shown")
        cur.execute("ANALYZE catalog.person_script")
    conn.commit()
    return {"titles": sum(r[1] != r[2] for r in rows), "second lines": len(rows), "writers in English letters": len(people)}


def said(conn, path, tag: str) -> int:
    rows = [ln.rstrip("\n").split("\t") for ln in open(path, encoding="utf-8") if ln.strip()]
    for w, what, text in rows:
        conn.execute("""INSERT INTO clean.work_title_shown (work_id, what, text, tag) VALUES (%s, %s, %s, %s)
                        ON CONFLICT (work_id, what) DO UPDATE SET text = excluded.text, tag = excluded.tag, created_at = now(), revoked_at = NULL""", (w, what, text, tag))
    conn.commit()
    return len(rows)


def plan(out) -> None:
    from .db import connect
    conn = connect()
    ensure(conn)
    conn.commit()
    n = Counter()
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        books = load(conn)
        words = english_words(books)
        for b in sorted(books, key=lambda b: -b["pop"]):
            t, r, why, kind = shown(b, words)
            n[("bn" if b["lang"] == "bn" else "en" if b["lang"] == "en" else "none" if b["lang"] is None else "kept" if b["lang"] in BANGLA_HERE else "other", why, kind)] += 1
            if t != b["title"] or r != b["rom"] or why.startswith("no "):
                f.write("\t".join(map(str, (b["pop"], b["id"], b["lang"], why, kind, b["title"], b["rom"], t, r, b["orig"]))) + "\n")
    for k, v in sorted(n.items(), key=lambda x: -x[1]):
        print(f"{v:8,}  {k}")
    print("writers in English letters:", len(non_bangla(conn)))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("plan", "apply", "said"))
    ap.add_argument("out", nargs="?")
    ap.add_argument("--tag")
    a = ap.parse_args()
    if a.cmd == "plan":
        plan(a.out or ap.error("plan needs a file"))
    else:
        from .db import connect
        conn = connect()
        ensure(conn)
        print(apply(conn) if a.cmd == "apply" else said(conn, a.out or ap.error("said needs a file"), a.tag or ap.error("said needs --tag")))


if __name__ == "__main__":
    main()
