"""Pieces from the contents of an author's books (RULES.md "Pieces", "From book contents").

    python -m boio_catalog piece-lists fetch --author Q334818           Wikidata + Bangla Wikipedia / Wikisource → raw
    python -m boio_catalog piece-lists plan --author Q334818 --out F    dry run: every check, what would be written, report
    python -m boio_catalog piece-lists apply --author Q334818 --tag wp:lists-1
    python -m boio_catalog piece-lists revoke --tag wp:lists-1

Wikidata has few items for the poems of writers whose work is still in copyright (কাজী নজরুল ইসলাম:
3 poems), so `pieces` finds almost none of them. Their books are better covered: a Bangla Wikipedia
article often lists a book's poems or stories, and Bangla Wikisource transcribes some first editions
with their printed table of contents. This module turns those lists into pieces with an "Appears in"
link, under two kinds of checks (precision over recall: anything unclear is held and reported).

The book (all required):
  * its Wikidata item names the author as its ONLY author (P50) and is not an edition (no P629);
  * its Wikipedia infobox, when it names an author, names this author; a novel, play or song book
    (infobox genre) gives no pieces;
  * the "Appears in" link needs exactly one visible catalog work of that title (title_key of the
    article title, the Wikidata label or the edition's label) whose only main author is the author.
    No such work: the pieces are still the author's (the book is), with no link.
The piece (all required):
  * it is an item of a contents list: a Wikipedia list under a contents heading (কবিতার তালিকা,
    কবিতাসমূহ, গল্পের তালিকা …, items directly under it), or an entry of a Wikisource edition's
    table of contents (a link to its own text page, as printed in the book);
  * its title passes the title checks (Bangla letters only, at most 8 words / 60 characters, no
    note or heading word, no broken letter sequence);
  * when the book has both lists, both name it (title_key, phonetic key or a close spelling):
    a title in only one of them is held for review, not written;
  * it is not already a catalog work (pieces.py rule) and not already one of the author's pieces
    (same title_key: that piece is reused and gets the link).
Kind: the heading (গল্প → story, প্রবন্ধ → essay), else the book's genre, else a poem list. A book
whose kind cannot be told (a Wikisource table of contents with no article) is held.

Ids are stable (uuid5 of author QID + title_key); rows carry the run tag; `revoke` undoes a run.
Persistent like `pieces` (build never touches catalog.piece / piece_in).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
import uuid
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from urllib.parse import unquote

from .db import connect, upsert_raw
from .pieces import NS, _slugs, phon_keys
from .text import title_phon_keys

SRC = "wiki_book_contents"   # raw.record: one per book item (source_id = the work QID)
SPARQL = "https://query.wikidata.org/sparql"
WD_API = "https://www.wikidata.org/w/api.php"
BNWIKI = "https://bn.wikipedia.org/w/api.php"
BNWS = "https://bn.wikisource.org/w/api.php"

BOOK_QUERY = """SELECT DISTINCT ?item WHERE {{ ?item wdt:P50 wd:{a} . }}"""

# Contents headings (refs stripped): "কবিতার তালিকা", "কবিতাসমূহ", "কবিতা তালিকা", "গল্পের তালিকা",
# "প্রথম সংস্করণের কবিতা" … Never "কবিতার কথা" (a poem's own text) or "গানের কথা" (lyrics).
HEADING = re.compile(r"^(?:প্রথম সংস্করণের\s+)?(কবিতা|গল্প|প্রবন্ধ)(?:র|ের)?\s*(?:তালিকা|সমূহ|সমগ্র|গুলি|গুলো)?$")
NOT_PIECES = re.compile(r"উপন্যাস|নাটক|নাটিকা|গীতিনাট্য|গান|সঙ্গীত|সংগীত|স্বরলিপি|পত্র|চিঠি")
SUBJECT_KIND = [(r"\bstor(y|ies)\b", "story"), (r"\bpo(em|etry)", "poem"), (r"\bessays?\b", "essay")]
KIND_OF = {"কবিতা": "poem", "গল্প": "story", "প্রবন্ধ": "essay"}
GENRE_KIND = [(re.compile(r"কাব্য|কবিতা"), "poem"), (re.compile(r"গল্প"), "story"), (re.compile(r"প্রবন্ধ"), "essay")]
HEAD_WORDS = {"ভূমিকা", "উৎসর্গ", "নিবেদন", "সূচী", "সূচি", "সূচিপত্র", "সূচীপত্র", "বিজ্ঞাপন", "প্রকাশকের নিবেদন",
              "প্রচ্ছদ", "পরিশিষ্ট", "টীকা", "কবিতা", "বিষয়", "পৃষ্ঠা"}
VOWEL_SIGNS = set("ািীুূৃৄেৈোৌৗ")
MAX_WORDS, MAX_CHARS = 8, 60
# Spellings fixed by hand (a Wikipedia typo matched to the printed title by sound): (author, list title) → title
TITLE_FIX = {("Q334818", "আগমণী"): "আগমনী"}
# Titles of translated poems (Nazrul translated Hafiz and Omar Khayyam): held, not the author's own pieces.
TRANSLATED = re.compile(r"হাফিজ|হাফেজ|খৈয়াম|খৈয়ম|রুবাই|গজল")


def piece_id(author_qid: str, k: str) -> str:
    """Stable id of a list piece: the author's QID + the title_key of its title."""
    return str(uuid.uuid5(NS, f"list-piece:{author_qid}:{k}"))


# ───────────────────────── fetch ─────────────────────────


def _v(snak: dict):
    dv = snak.get("mainsnak", {}).get("datavalue", {}).get("value")
    if isinstance(dv, dict):
        return dv.get("id") or dv.get("time") or dv.get("text")
    return dv


def fetch(conn, author: str, verbose: bool = True) -> dict:
    """The author's book items (Wikidata P50) → their Bangla Wikipedia article text and, for edition items
    with a Wikisource index (P1957), the index and its table-of-contents page. Batched: ≈ 6 requests."""
    from .sources.wikipedia import Client
    c = Client()
    j = c.get(SPARQL, {"query": BOOK_QUERY.format(a=author)})
    qids = sorted({b["item"]["value"].rsplit("/", 1)[1] for b in j["results"]["bindings"]})
    ents: dict[str, dict] = {}
    for i in range(0, len(qids), 50):
        r = c.get(WD_API, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]), "props": "sitelinks|claims|labels",
                           "languages": "bn|en", "sitefilter": "bnwiki|bnwikisource"})
        ents.update(r["entities"])
    # Bangla Wikipedia articles of the items
    art = {q: e["sitelinks"]["bnwiki"]["title"] for q, e in ents.items() if "bnwiki" in e.get("sitelinks", {})}
    pages = _pages(c, BNWIKI, sorted(set(art.values())))
    # Wikisource: edition items' index pages (P1957), then the table-of-contents page each index names
    idx = {}
    for q, e in ents.items():
        for s in e.get("claims", {}).get("P1957", []):
            u = _v(s) or ""
            if "bn.wikisource.org/wiki/" in u:
                idx[q] = unquote(u.split("/wiki/", 1)[1]).replace("_", " ")
    ipages = _pages(c, BNWS, sorted(set(idx.values())))
    toc_title = {t: _toc_page(t, p["text"]) for t, p in ipages.items()}
    tpages = _pages(c, BNWS, sorted({x for x in toc_title.values() if x}))

    rows: dict[str, dict] = {}
    for q, e in ents.items():
        cl = e.get("claims", {})
        d = {"qid": q, "label_bn": e.get("labels", {}).get("bn", {}).get("value"),
             "authors": [_v(s) for s in cl.get("P50", [])], "p31": [_v(s) for s in cl.get("P31", [])],
             "edition_of": [_v(s) for s in cl.get("P629", [])],
             "genre": [_v(s) for s in cl.get("P136", [])] + [_v(s) for s in cl.get("P7937", [])],
             "year": next((str(_v(s))[1:5] for s in cl.get("P577", []) if _v(s)), None)}
        if q in art and art[q] in pages:
            d["bnwiki"] = {"title": art[q], **pages[art[q]]}
        if q in idx and idx[q] in ipages:
            t = toc_title.get(idx[q])
            d["wikisource"] = {"index": idx[q], **ipages[idx[q]], "toc_page": t,
                               "toc": tpages.get(t) if t else None}
        rows[q] = d
    seen, changed = upsert_raw(conn, SRC, sorted(rows.items()))
    out = {"items": seen, "changed": changed, "articles": len(art), "wikisource indexes": len(idx), "requests": c.requests}
    if verbose:
        print(out)
    return out


def _pages(c, api: str, titles: list[str]) -> dict[str, dict]:
    out = {}
    for i in range(0, len(titles), 50):
        r = c.get(api, {"action": "query", "prop": "revisions", "rvprop": "content|ids|timestamp", "rvslots": "main",
                        "titles": "|".join(titles[i:i + 50]), "redirects": "1"}, post=True)   # 50 Bangla titles are too long for a URL
        back = {x["to"]: x["from"] for x in r["query"].get("redirects", [])}
        for p in r["query"]["pages"]:
            if "revisions" in p:
                rv = p["revisions"][0]
                out[back.get(p["title"], p["title"])] = {"revid": rv["revid"], "ts": rv.get("timestamp"),
                                                          "text": rv["slots"]["main"]["content"]}
    return out


_BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def _toc_page(index_title: str, text: str) -> str | None:
    """The page of a Wikisource index that holds the printed table of contents: the page the index's
    Remarks transclude, else the page its page list labels সূচী / সূচিপত্র. None when the TOC is
    inline in the index (Remarks) or unknown."""
    f = index_title.split(":", 1)[1]
    m = re.search(r"\{\{পাতা:[^}|]+/([০-৯0-9]+)\}\}", text)
    if m:
        return f"পাতা:{f}/{m.group(1).translate(_BN_DIGITS)}"
    m = re.search(r"(\d+)\s*=\s*\"?সূ[চচ][ীি]", text)
    return f"পাতা:{f}/{m.group(1).translate(_BN_DIGITS)}" if m else None


# ───────────────────────── parse ─────────────────────────


def _strip(s: str) -> str:
    s = re.sub(r"<ref[^>/]*/>|<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    return s


def clean_title(raw: str) -> str | None:
    """A list item → a title, or None (an external link, a reference). Editors' notes in brackets go
    ("(এই কবিতাটি সন্ধ্যা কাব্যেও আছে)"); other brackets are part of the title ("(আবির্ভাব)")."""
    s = re.sub(r"^[*#:;]+\s*", "", _strip(raw))
    if re.search(r"\[https?:", s):
        return None
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", s)
    s = re.sub(r"'{2,}", "", s)
    s = re.sub(r"\s*[(（][^)）]*(?:কাব্য|আছে|কবিতাটি|দেখুন|প্রকাশিত|সংকলিত)[^)）]*[)）]", "", s)
    s = re.sub(r"^[\s০-৯0-9]+[.।)]\s*", "", s)          # "১। প্রলয়োল্লাস"
    s = unicodedata.normalize("NFC", s).replace(" ", " ")
    s = re.sub(r"\s+", " ", s).strip(" \"“”‘’'–—-:;,.।")
    return s or None


def title_problem(t: str) -> str | None:
    """Why a cleaned title is not trusted (None: fine)."""
    if re.search(r"[A-Za-z]", t):
        return "latin letters"
    if not re.search(r"[অ-হ]", t):
        return "no bangla letters"
    if len(t) > MAX_CHARS or len(t.split()) > MAX_WORDS:
        return "too long"
    if t in HEAD_WORDS:
        return "heading word"
    if re.search(r"[০-৯0-9]+\s*টি\b|[০-৯0-9]+টি", t):
        return "a count, not a title"          # "‘দীওয়ান-ই-হাফিজ’: ৮টি গজল"
    if TRANSLATED.search(t):
        return "maybe a translation"           # Hafiz, Khayyam: the author's translations, not his poems
    for w in t.split():
        if w[0] in VOWEL_SIGNS:
            return "broken letters"
        if any(a in VOWEL_SIGNS and b in VOWEL_SIGNS for a, b in zip(w, w[1:])):
            return "broken letters"
        if w.count("ৈ") >= 2:
            return "broken letters"
    return None


def wiki_lists(text: str) -> list[tuple[str, list[str]]]:
    """[(kind word, [raw items])] for each contents section of an article: the list items directly under a
    contents heading (before the next heading of any level)."""
    out = []
    parts = re.split(r"^(=+)\s*(.*?)\s*\1\s*$", text, flags=re.M)
    # parts: [lead, eq, heading, body, eq, heading, body, …]
    for i in range(1, len(parts) - 2, 3):
        h = re.sub(r"\s+", " ", _strip(parts[i + 1])).strip()
        m = HEADING.match(h)
        if not m:
            continue
        # top-level items only: "##" / "**" items are parts of the item above (8 ghazals of a Hafiz set)
        items = [ln for ln in parts[i + 2].splitlines() if re.match(r"^[*#](?![*#:])\s*\S", ln)]
        if items:
            out.append((m.group(1), items))
    return out


def infobox(text: str) -> dict[str, str]:
    m = re.search(r"\{\{\s*(?:তথ্যছক|Infobox)[^|]*\|(.*?)\n\}\}", text, flags=re.S | re.I)
    if not m:
        return {}
    out = {}
    for ln in re.split(r"\n\s*\|", "\n|" + m.group(1)):
        if "=" in ln:
            k, v = ln.split("=", 1)
            out[k.strip().lower()] = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", _strip(v)).strip()
    return out


def wikisource_toc(ws: dict) -> list[str]:
    """Entries of a Wikisource edition's printed table of contents: links to the book's own text pages,
    from the TOC page or (inline) the index's Remarks."""
    texts = [(ws.get("toc") or {}).get("text") or "", ws.get("text") or ""]
    for t in texts:
        links = re.findall(r"\[\[([^\]|]+/[^\]|]+)\|([^\]]+)\]\]", t)
        if links:
            return [unicodedata.normalize("NFC", lab).strip() for _, lab in links]
    return []


# ───────────────────────── plan ─────────────────────────


def _keys(t: str) -> set[str]:
    return set(title_phon_keys(t, min_len=3))


def same_title(a: str, b: str, ka: str, kb: str) -> bool:
    """Two spellings of one title: title_key equal, a shared phonetic key, or close letters
    (আগমণী / আগমনী, কোরবাণী / কোরবানি)."""
    if ka == kb:
        return True
    if _keys(a) & _keys(b):
        return True
    return len(ka) >= 3 and SequenceMatcher(None, ka, kb).ratio() >= 0.8


def plan(conn, author: str) -> dict:
    stats: Counter = Counter()
    held: list[dict] = []
    person = conn.execute(
        """SELECT p.id::text, coalesce(p.name_bn, p.name_rom), p.name_bn FROM catalog.person p
           WHERE p.wikidata_qid = %s AND EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.person_id = p.id AND c.role = 'author')""",
        (author,)).fetchall()
    if len(person) != 1:
        raise SystemExit(f"{author}: {len(person)} catalog authors hold this QID (need exactly one)")
    pid, pname, pname_bn = person[0]
    tk = lambda s: conn.execute("SELECT catalog.title_key(%s)", (s,)).fetchone()[0]  # noqa: E731
    recs = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC,))
            if author in (d.get("authors") or [])}
    # editions attach to their work item (P629)
    eds = defaultdict(list)
    for q, d in recs.items():
        for w in d.get("edition_of") or []:
            eds[w].append(d)

    books = []
    for q, d in sorted(recs.items()):
        if d.get("edition_of"):
            continue
        if d.get("authors") != [author]:
            stats["book skipped: several authors"] += 1
            continue
        art = d.get("bnwiki")
        box = infobox(art["text"]) if art else {}
        names = {pname, pname_bn} - {None}
        if box.get("author") and not any(n in box["author"] for n in names):
            stats["book skipped: infobox names another author"] += 1
            held.append({"book": d.get("label_bn"), "qid": q, "why": f"infobox author: {box['author'][:60]}"})
            continue
        genre = " ".join(filter(None, [box.get("genre"), box.get("ধরন")]))
        if NOT_PIECES.search(genre or ""):
            stats["book skipped: novel / play / songs"] += 1
            continue
        wp = []
        if art:
            for word, items in wiki_lists(art["text"]):
                kind = KIND_OF[word]
                for pos, raw in enumerate(items, 1):
                    wp.append({"title": clean_title(raw), "raw": raw.strip(), "kind": kind, "pos": pos})
        ws_items, ws_src = [], None
        for e in eds.get(q, []) + ([d] if d.get("wikisource") else []):
            ws = e.get("wikisource")
            if ws:
                ws_items = [{"title": unicodedata.normalize("NFC", t).replace("\u200d", ""), "pos": i} for i, t in enumerate(wikisource_toc(ws), 1)]
                if ws_items:
                    ws_src = {"index": ws["index"], "year": e.get("year"), "label": e.get("label_bn")}
                    break
        if not wp and not ws_items:
            continue
        gkind = next((k for rx, k in GENRE_KIND if rx.search(genre or "")), None)
        title_of_book = re.sub(r"\s*\(.*?\)\s*$", "", art["title"]) if art else d.get("label_bn")
        books.append({"qid": q, "title": title_of_book, "labels": list({title_of_book, d.get("label_bn"),
                      (ws_src or {}).get("label")} - {None}), "wp": wp, "ws": ws_items, "ws_src": ws_src,
                      "genre_kind": gkind, "article": art and {"title": art["title"], "revid": art["revid"]}})
    # One book can have two Wikidata items (the article's অগ্নিবীণা Q15375372, the Wikisource edition's
    # অগ্নি-বীণা Q123992923): the author's items of the same title_key are one book, so the article's list
    # and the printed contents meet.
    merged: dict[str, dict] = {}
    for b in books:
        k = tk(b["title"])
        m = merged.get(k)
        if not m:
            merged[k] = {**b, "qids": [b["qid"]]}
            continue
        stats["book items merged (same title)"] += 1
        m["qids"].append(b["qid"])
        m["labels"] = sorted(set(m["labels"]) | set(b["labels"]))
        for f in ("wp", "ws", "ws_src", "genre_kind", "article"):
            if not m.get(f) and b.get(f):
                m[f] = b[f]
        if b.get("article") and b["wp"]:   # the article's title names the book
            m["title"] = b["title"]
    books = list(merged.values())
    stats["books with a contents list"] = len(books)

    # catalog work for each book: exactly one visible work of that title, the author its ONLY main author
    for b in books:
        keys = {tk(x) for x in b["labels"]}
        rows = conn.execute(
            """SELECT b.work_id::text, b.built_title, w.kind, coalesce(b.subjects, '{}') FROM serving.book_search b
               JOIN catalog.work w ON w.id = b.work_id
               WHERE b.title_key = ANY(%s) AND b.author_ids = ARRAY[%s::uuid] AND b.visibility <> 'hidden'
                 AND w.kind <> 'periodical'""", (list(keys), pid)).fetchall()
        b["work"] = {"id": rows[0][0], "title": rows[0][1]} if len(rows) == 1 else None
        if b["work"] and not b["genre_kind"]:
            # no genre on Wikipedia / Wikidata: the catalog book's subjects, when they name exactly one kind
            # and no novel or play (রিক্তের বেদন: "Classic Story")
            subj = " ".join(rows[0][3]).lower()
            kinds = {k for rx, k in SUBJECT_KIND if re.search(rx, subj)}
            if len(kinds) == 1 and not re.search(r"novel|drama|play|song", subj):
                b["genre_kind"] = kinds.pop()
                stats["book kind from catalog subjects"] += 1
        stats["book linked to one catalog work" if b["work"] else f"book with {len(rows)} catalog works: no link"] += 1
        if not b["work"]:
            held.append({"book": b["title"], "qid": b["qid"], "why": f"{len(rows)} catalog works of this title by the author: pieces kept, no Appears in",
                         "works": [r[1] for r in rows]})

    # items: checks, cross-check, kinds
    cand: dict[str, dict] = {}   # title_key → piece
    for b in books:
        for it in b["wp"]:
            it["problem"] = "not a title" if not it["title"] else title_problem(it["title"])
            it["k"] = tk(it["title"]) if it["title"] else None
        for it in b["ws"]:
            it["problem"] = title_problem(it["title"])
            it["k"] = tk(it["title"])
        accepted = []   # (title, kind, evidence, pos)
        if b["ws"] and b["wp"]:
            used = set()
            for it in b["wp"]:
                if it["problem"]:
                    stats[f"item held: {it['problem']}"] += 1
                    held.append({"book": b["title"], "title": re.sub(r"^[*#:;]+\s*", "", it["raw"]), "why": it["problem"]})
                    continue
                m = next((w for j, w in enumerate(b["ws"]) if j not in used and not w["problem"]
                          and same_title(it["title"], w["title"], it["k"], w["k"])), None)
                if m is None:
                    stats["item held: not in the printed contents (Wikisource)"] += 1
                    held.append({"book": b["title"], "title": it["title"], "why": "on Wikipedia, not in the first edition's printed contents"})
                    continue
                used.add(b["ws"].index(m))
                accepted.append((it["title"], it["kind"], "wikipedia+wikisource", m["pos"], m["title"], it["raw"]))
            for j, w in enumerate(b["ws"]):
                if j not in used:
                    stats["item held: only in the printed contents"] += 1
                    held.append({"book": b["title"], "title": w["title"], "why": "in the printed contents, not on Wikipedia"})
        elif b["wp"]:
            for it in b["wp"]:
                if it["problem"]:
                    stats[f"item held: {it['problem']}"] += 1
                    held.append({"book": b["title"], "title": re.sub(r"^[*#:;]+\s*", "", it["raw"]), "why": it["problem"]})
                    continue
                accepted.append((it["title"], it["kind"], "wikipedia", it["pos"], None, it["raw"]))
        else:   # Wikisource only: its kind must be known
            kind = b["genre_kind"]
            for w in b["ws"]:
                if w["problem"]:
                    stats[f"item held: {w['problem']}"] += 1
                    held.append({"book": b["title"], "title": w["title"], "why": w["problem"]})
                elif not kind:
                    stats["item held: book kind unknown (Wikisource only)"] += 1
                    held.append({"book": b["title"], "title": w["title"], "why": "printed contents, but the book's kind (poems / stories) is not stated"})
                else:
                    accepted.append((w["title"], kind, "wikisource", w["pos"], w["title"], None))
        seen_here: set[str] = set()
        for title, kind, ev, pos, printed, raw in accepted:
            # Wikipedia's modern spelling is shown (ইন্দু-প্রয়াণ, not the print's ইন্দু-প্রয়ান) unless the two
            # matched only as close letters: then they read differently and the printed title is right
            # (জাগর তূর্য, not Wikipedia's জাগর সূর্য)
            title = TITLE_FIX.get((author, title), title)
            shown = title if not printed or tk(printed) == tk(title) or _keys(printed) & _keys(title) else printed
            k = tk(shown)
            if k in seen_here:
                stats["piece held: same title twice in one book"] += 1
                held.append({"book": b["title"], "title": shown, "why": "two items of this title in one book"})
                cand.setdefault(k, {"k": k, "title_bn": shown, "kind": kind, "books": [], "alts": set()})["dup_in_book"] = True
                continue
            seen_here.add(k)
            c = cand.setdefault(k, {"k": k, "title_bn": shown, "kind": kind, "books": [], "alts": set()})
            if title != shown:
                c["alts"].add(title)
            if c["kind"] != kind:
                c["kind_conflict"] = True
            c["books"].append({"qid": b["qid"], "book": b["title"], "work": b["work"], "evidence": ev, "pos": pos,
                               "raw": raw or ""})

    # already a catalog work / already a piece of the author
    pieces, links, skipped, reused = [], [], [], []
    existing = {tk(t): i for i, t in conn.execute(
        "SELECT id::text, title_bn FROM catalog.piece_live WHERE person_id = %s", (pid,))}
    for k, c in sorted(cand.items()):
        if c.get("dup_in_book"):
            continue
        names = {x["book"] for x in c["books"]}
        if len(names) > 1:
            # One poem in two books only when a list says so ("এই কবিতাটি সন্ধ্যা কাব্যেও আছে") or the title is
            # long enough to be one poem; a short title (চিঠি, আশা) in two books may be two poems.
            noted = any(other in x["raw"] for x in c["books"] for other in names if other != x["book"])
            if not noted and len(c["title_bn"].split()) < 3:
                stats["piece held: short title in two books"] += 1
                held.append({"title": c["title_bn"], "books": sorted(names),
                             "why": "a short title in two books, no list says it is one poem"})
                continue
        if c.get("kind_conflict"):
            stats["piece held: listed as two kinds"] += 1
            held.append({"title": c["title_bn"], "why": "listed as a poem in one book and a story in another"})
            continue
        own = conn.execute(
            """SELECT b.work_id::text, b.built_title FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
               WHERE b.title_key = %s AND b.author_ids = ARRAY[%s::uuid] AND b.visibility <> 'hidden'
                 AND w.kind NOT IN ('collection', 'periodical')""", (k, pid)).fetchall()
        if own:
            stats[f"skipped: already a work ({c['kind']})"] += 1
            skipped.append({"title": c["title_bn"], "work": own[0][1], "books": [x["book"] for x in c["books"]]})
            continue
        pid_ = existing.get(k)
        if pid_:
            stats["reused: already a piece of the author"] += 1
            reused.append({"title": c["title_bn"], "books": [x["book"] for x in c["books"]]})
        else:
            pid_ = piece_id(author, k)
            pieces.append({"id": pid_, "title_bn": c["title_bn"], "title_en": None, "kind": c["kind"],
                           "person_id": pid, "author": pname, "alts": sorted(c["alts"]),
                           "evidence": sorted({x["evidence"] for x in c["books"]}),
                           "books": [x["book"] for x in c["books"]]})
            stats[f"piece: {c['kind']}"] += 1
        for x in c["books"]:
            stats[f"piece evidence: {x['evidence']}"] += 1
            if x["work"]:
                links.append({"piece_id": pid_, "work_id": x["work"]["id"], "title": c["title_bn"], "book": x["work"]["title"],
                              "evidence": x["evidence"]})
    stats["appears-in links"] = len({(x["piece_id"], x["work_id"]) for x in links})
    conn.rollback()
    return {"author": author, "person_id": pid, "books": [{k: v for k, v in b.items() if k not in ("wp", "ws")} |
            {"wp": len(b["wp"]), "ws": len(b["ws"])} for b in books],
            "pieces": pieces, "links": links, "held": held, "skipped": skipped, "reused": reused, "stats": dict(sorted(stats.items()))}


# ───────────────────────── apply / revoke ─────────────────────────


def list_only(p: dict) -> dict:
    """The rest: pieces from a Wikipedia list alone, kept only when linked to a catalog book (user 2026-12-12:
    "as long as the contents map to actual / verified catalog book")."""
    keep = [c for c in p["pieces"] if not any("wikisource" in e for e in c["evidence"])]
    links = [x for x in p["links"] if x["evidence"] == "wikipedia"]
    linked = {x["piece_id"] for x in links}
    return {**p, "pieces": [c for c in keep if c["id"] in linked], "links": links}


def printed_only(p: dict) -> dict:
    """Keep the pieces checked against a printed table of contents (Wikisource), and their links."""
    keep = [c for c in p["pieces"] if any("wikisource" in e for e in c["evidence"])]
    ids = {c["id"] for c in keep} | {x["piece_id"] for x in p["links"] if "wikisource" in x["evidence"]}
    return {**p, "pieces": keep, "links": [x for x in p["links"] if x["piece_id"] in ids and "wikisource" in x["evidence"]]}


def apply(conn, p: dict, tag: str) -> dict:
    """Write a plan. Idempotent: ids are stable; this run's links that a re-plan no longer makes are revoked."""
    with conn.transaction():
        for c in p["pieces"]:
            conn.execute(
                """INSERT INTO catalog.piece (id, title_bn, title_en, kind, person_id, public_domain, source, phon)
                   VALUES (%s, %s, NULL, %s, %s, false, %s, %s)
                   ON CONFLICT (id) DO UPDATE SET title_bn = EXCLUDED.title_bn, kind = EXCLUDED.kind,
                     person_id = EXCLUDED.person_id, source = EXCLUDED.source, phon = EXCLUDED.phon,
                     revoked_at = NULL, revoked_by = NULL
                   WHERE catalog.piece.source <> 'librarian'""",
                (c["id"], c["title_bn"], c["kind"], c["person_id"], tag,
                 list(dict.fromkeys(k for t in [c["title_bn"], *c.get("alts", [])] for k in phon_keys(t, None)))))
        conn.execute("UPDATE catalog.piece_in SET revoked_at = now() WHERE source = %s AND revoked_at IS NULL", (tag,))
        for x in {(x["piece_id"], x["work_id"]): x for x in p["links"]}.values():
            conn.execute(
                """INSERT INTO catalog.piece_in (piece_id, work_id, evidence, detail, source) VALUES (%s, %s, 'contents', NULL, %s)
                   ON CONFLICT (piece_id, work_id) DO UPDATE SET source = EXCLUDED.source, revoked_at = NULL
                   WHERE catalog.piece_in.source NOT LIKE 'wd:%%' OR catalog.piece_in.revoked_at IS NOT NULL""",
                (x["piece_id"], x["work_id"], tag))
        slugs = _slugs(conn, [{**c, "qid": c["id"]} for c in p["pieces"]], pid_of=lambda c: c["id"])
        for i, s in slugs:
            conn.execute("UPDATE catalog.piece SET slug = %s WHERE id = %s AND slug IS NULL", (s, i))
    conn.commit()
    return {"pieces": len(p["pieces"]), "links": len(p["links"]), "new_slugs": len(slugs)}


def revoke(conn, tag: str, by: str = "revoke") -> dict:
    with conn.transaction():
        n = conn.execute("UPDATE catalog.piece SET revoked_at = now(), revoked_by = %s WHERE source = %s AND revoked_at IS NULL",
                         (by, tag)).rowcount
        m = conn.execute("UPDATE catalog.piece_in SET revoked_at = now() WHERE source = %s AND revoked_at IS NULL", (tag,)).rowcount
    conn.commit()
    return {"pieces": n, "links": m}


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog piece-lists")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("fetch", "plan", "apply"):
        s = sub.add_parser(name)
        s.add_argument("--author", required=True, help="the author's Wikidata QID (e.g. Q334818)")
        if name == "plan":
            s.add_argument("--out", required=True)
        if name == "apply":
            s.add_argument("--tag", required=True)
            g = s.add_mutually_exclusive_group()
            g.add_argument("--printed-only", action="store_true",
                           help="only pieces checked against a printed table of contents (Wikisource)")
            g.add_argument("--list-only", action="store_true",
                           help="only pieces from a Wikipedia list alone that link to a catalog book")
    s = sub.add_parser("revoke")
    s.add_argument("--tag", required=True)
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "fetch":
        fetch(conn, a.author)
    elif a.cmd == "plan":
        p = plan(conn, a.author)
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(p, f, ensure_ascii=False, indent=1)
        print(json.dumps(p["stats"], ensure_ascii=False, indent=1))
    elif a.cmd == "apply":
        p = plan(conn, a.author)
        print(apply(conn, printed_only(p) if a.printed_only else list_only(p) if a.list_only else p, a.tag))
    elif a.cmd == "revoke":
        print(revoke(conn, a.tag))
