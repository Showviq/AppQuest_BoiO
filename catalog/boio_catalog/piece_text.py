"""Read inside the site, and listen: public-domain piece texts and free recordings from Bangla
Wikisource (docs/catalog/pieces.md "Pieces": "Read here", "Listen"). Called from `pieces` (pieces.py):

    python -m boio_catalog pieces pages                      fetch each text page once → raw 'wikisource_piece_page'
    python -m boio_catalog pieces texts --tag ws:texts-1     sanitize → catalog.piece_text (--sample 30 prints a sample)
    python -m boio_catalog pieces audio --tag ws:audio-1     Commons licences → catalog.piece_audio
    python -m boio_catalog pieces revoke-media --tag <tag>   revoke a texts or audio run

Only live pieces with public_domain (author died before 1955) and a Wikisource text page. A page is
fetched once with the MediaWiki API (action=parse: rendered HTML, embedded files, revision id) and
kept in raw.record, so sanitizing again never refetches. Nothing is fetched at page-view time.

The sanitizer keeps only the text: paragraphs, poem stanzas and line breaks (with their indents),
centred / right-aligned lines, headings, emphasis. It drops the Wikisource header and footer
(navigation), page numbers, edit links, images, footnote markers and references, styles and links
(their text stays). The stored fragment uses a closed vocabulary that the app checks again at
render time (src/components/catalog/piece-text.tsx). Recordings: files embedded in the text page,
Wikidata P51 on the piece, and Commons "Spoken Wikisource - Bengali" files used on the piece's own or an
edition's Wikisource page (never matched by title); free licences only. A page that is a list of links (a table of
contents, not a text) or too short is skipped and counted.
"""
from __future__ import annotations

import html as H
import random
import re
import urllib.parse
from collections import Counter
from html.parser import HTMLParser

from .db import upsert_raw

SRC_PAGE = "wikisource_piece_page"
WS_API = "https://bn.wikisource.org/w/api.php"
WS_PREFIX = "https://bn.wikisource.org/wiki/"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
SPOKEN_CAT = "Category:Spoken Wikisource - Bengali"
MIN_CHARS = 40            # shorter than this is not a text (a stub, a list header)
AUDIO_EXT = (".ogg", ".oga", ".opus", ".mp3", ".wav", ".flac", ".webm", ".m4a")
# Public domain, CC0, CC BY, CC BY-SA (any version); never -NC / -ND
FREE_LICENCE = re.compile(r"^(public domain.*|pd([- ].*)?|cc0( [\d.]+)?|cc[ -]by(-sa)?([ -][\d.]+.*)?)$", re.I)

# Elements dropped with everything inside them.
DROP_TAGS = {"style", "script", "noscript", "img", "figure", "audio", "video", "table", "sup", "math",
             "link", "meta", "map", "object", "iframe", "svg", "button", "input", "form", "caption"}
DROP_CLASSES = {"ws-noexport", "wikisource-header-template", "pagenum", "ws-pagenum", "pagenum-inner",
                "mw-editsection", "noprint", "reference", "references", "mw-references-wrap",
                "mw-cite-backlink", "footertemplate", "headertemplate", "Z3988", "mw-empty-elt",
                "sisitem", "mw-ext-score", "thumb", "gallery", "toc", "navbox", "mw-kartographer",
                "mediaContainer", "ws-summary", "hiddenStructure"}
DROP_IDS = {"headertemplate", "subheader", "ws-data", "toc", "footer"}
BLOCK = {"p", "div", "center", "blockquote", "dl", "dd", "dt", "ul", "ol", "li", "h1", "h2", "h3", "h4",
         "h5", "h6", "section", "pre"}
VOID = {"br", "hr", "img", "link", "meta", "input", "wbr", "source", "track", "area", "col", "embed", "param"}
# zero-width space, BOM, word joiner, soft hyphen (never ZWJ / ZWNJ: Bangla spelling needs them)
ZERO_WIDTH = re.compile("[\u200b\ufeff\u2060\u00ad]")
INDENT = re.compile(r"margin-(?:inline-start|left)\s*:\s*([\d.]+)em")


def page_of(url: str) -> str | None:
    """Wikisource page title of a text URL ('মহুয়া_(রবীন্দ্রনাথ_ঠাকুর,_১৯২৯)/একাকী')."""
    if not url or not url.startswith(WS_PREFIX):
        return None
    return urllib.parse.unquote(url[len(WS_PREFIX):]).replace(" ", "_")


class _Clean(HTMLParser):
    """Rendered Wikisource HTML → the closed fragment vocabulary (see module doc)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.stack: list[tuple[str, str, bool]] = []   # (tag, emitted close, dropping)
        self.drop = 0
        self.ctx: list[str] = []      # block context: '' | 'v' (poem) | 'c' (centre) | 'r' (right)
        self.p: str | None = None     # the open paragraph's close tag, or None
        self.links = 0
        self.link_chars = 0
        self.in_link = 0

    # paragraphs open lazily, when text arrives
    def _cls(self) -> str:
        for c in reversed(self.ctx):
            if c:
                return c
        return ""

    def _open_p(self):
        if self.p is None:
            if self.heading:
                self.out.append("<h3>")
                self.p = "</h3>"
            else:
                c = self._cls()
                self.out.append(f'<p class="{c}">' if c else "<p>")
                self.p = "</p>"

    def _close_p(self):
        if self.p is not None:
            # close inline tags left open inside the paragraph
            self.out.append(self.p)
            self.p = None

    heading = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = set((a.get("class") or "").split())
        style = (a.get("style") or "").replace(" ", "").lower()
        void = tag in VOID
        dropping = bool(self.drop or tag in DROP_TAGS or cls & DROP_CLASSES or a.get("id") in DROP_IDS
                        or a.get("typeof", "").startswith("mw:File") or "display:none" in style)
        if self.drop or dropping:
            if not void:
                self.drop += 1
                self.stack.append((tag, "", True))
            return
        close = ""
        if tag in BLOCK:
            self._close_p()
            ctx = ""
            if "poem" in cls:
                ctx = "v"
            elif tag == "center" or "text-align:center" in style or cls & {"wst-center", "center"}:
                ctx = "c"
            elif "text-align:right" in style or "wst-right" in cls or "wst-block-right" in cls:
                ctx = "r"
            self.ctx.append(ctx)
            if tag[0] == "h" and tag[1:].isdigit():
                self.heading = True
            close = "\0block"
        elif tag == "br":
            if self.p is not None:
                self.out.append("<br>")
            return
        elif tag == "hr" or void:
            return
        elif tag in ("i", "em"):
            self._open_p()
            self.out.append("<em>")
            close = "</em>"
        elif tag in ("b", "strong"):
            self._open_p()
            self.out.append("<strong>")
            close = "</strong>"
        elif tag == "span" and ("mw-poem-indented" in cls or INDENT.search(style)):
            m = INDENT.search(style)
            n = max(1, min(8, round(float(m.group(1))))) if m else 2
            self._open_p()
            self.out.append(f'<span class="i{n}">')
            close = "</span>"
        elif tag == "a":
            self.in_link += 1
            self.links += 1
            close = "\0a"
        self.stack.append((tag, close, False))

    def handle_startendtag(self, tag, attrs):
        if tag == "br":
            if not self.drop and self.p is not None:
                self.out.append("<br>")
            return
        # a self-closed non-void element (<div ... />) is empty: open and close it
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        # pop to the matching tag (tolerates unclosed inline tags)
        idx = next((i for i in range(len(self.stack) - 1, -1, -1) if self.stack[i][0] == tag), None)
        if idx is None:
            return
        while len(self.stack) > idx:
            t, close, dropping = self.stack.pop()
            if dropping:
                self.drop -= 1
                continue
            if close == "\0block":
                self._close_p()
                self.ctx.pop()
                if t[0] == "h" and t[1:].isdigit():
                    self.heading = False
            elif close == "\0a":
                self.in_link -= 1
            elif close:
                if self.p is not None:
                    self.out.append(close)

    def handle_data(self, data):
        if self.drop:
            return
        text = ZERO_WIDTH.sub("", data).replace("\xa0", " ")
        if not text.strip():
            if self.p is not None and text:
                self.out.append(" ")
            return
        self._open_p()
        if self.in_link:
            self.link_chars += len(text.strip())
        self.out.append(H.escape(re.sub(r"[ \t\r\n]+", " ", text), quote=False))

    def result(self) -> str:
        self._close_p()
        s = "".join(self.out)
        s = re.sub(r" *<br> *", "<br>", s)
        for _ in range(3):   # empty inline / blocks, breaks at block edges
            s = re.sub(r"<(em|strong)>\s*</\1>", "", s)
            s = re.sub(r'<span class="i\d">\s*</span>', "", s)
            s = re.sub(r"(<p[^>]*>|<h3>)(\s|<br>)+", r"\1", s)
            s = re.sub(r"(\s|<br>)+(</p>|</h3>)", r"\2", s)
            s = re.sub(r"<p[^>]*></p>|<h3></h3>", "", s)
        s = re.sub(r"(<p[^>]*>|<h3>) +", r"\1", s)
        s = re.sub(r"(</p>|</h3>)\s*", r"\1\n", s)
        return s.strip()


TAG = re.compile(r"<[^>]+>")


def plain(fragment: str) -> str:
    return re.sub(r"\s+", " ", H.unescape(TAG.sub(" ", fragment))).strip()


def _key(s: str) -> str:
    return re.sub(r"[\s\W_]+", "", s or "")


def sanitize(raw_html: str, title: str | None = None) -> tuple[str | None, dict]:
    """(fragment, info). fragment is None when the page is not a text: info['skip'] says why."""
    c = _Clean()
    c.feed(raw_html)
    c.close()
    frag = c.result()
    # the page repeats the title as its first (centred / heading) block: the app shows it already
    # (a printed page number in brackets before it is dropped too: "(১৯৭)")
    keys = {_key(title or ""), _key((title or "").split("/")[-1]), _key(re.sub(r"\s*[\d০-৯]+$", "", title or ""))} - {""}
    for _ in range(2):
        m = re.match(r'(<h3>|<p[^>]*>)(.*?)(</h3>|</p>)\n?', frag)
        first = plain(m.group(2)) if m else ""
        if m and re.fullmatch(r"\(\s*[\d০-৯]+\s*\)", first):
            frag = frag[m.end():]
            continue
        if m and _key(first) in keys:
            frag = frag[m.end():]
        break
    text = plain(frag)
    info = {"chars": len(text), "links": c.links, "link_chars": c.link_chars,
            "verse": frag.count('<p class="v">'), "paras": frag.count("<p")}
    if len(text) < MIN_CHARS:
        info["skip"] = "too short"
        return None, info
    # a table of contents / list of editions: most of the text is links
    if c.links >= 5 and c.link_chars > 0.5 * len(text):
        info["skip"] = "list of links"
        return None, info
    return frag, info


# ───────────────────────── fetch ─────────────────────────

PIECES_SQL = """SELECT p.id::text, p.title_bn, p.wikisource_url, p.wikidata_qid FROM catalog.piece_live p
                WHERE p.public_domain AND p.work_id IS NULL AND p.wikisource_url LIKE 'https://bn.wikisource.org/wiki/%%'"""


def _trim(html: str) -> str:
    """Raw HTML worth keeping: no inline style sheets (they are most of the bytes)."""
    return re.sub(r"<style[^>]*>.*?</style>", "", html, flags=re.S)


def fetch_pages(conn, refresh: bool = False, verbose: bool = True) -> dict:
    """Each public-domain piece's text page, once (action=parse) → raw 'wikisource_piece_page' keyed
    by page title. Already fetched pages are skipped unless refresh."""
    from .sources.wikipedia import Client
    pieces = list(conn.execute(PIECES_SQL))
    have = {r[0] for r in conn.execute("SELECT source_id FROM raw.record WHERE source = %s", (SRC_PAGE,))}
    conn.rollback()
    todo = sorted({pg for _, _, u, _ in pieces if (pg := page_of(u)) and (refresh or pg not in have)})
    client = Client()
    stats: Counter = Counter(pieces=len(pieces), todo=len(todo))
    buf = []
    for i, pg in enumerate(todo, 1):
        j = client.get(WS_API, {"action": "parse", "page": pg, "prop": "text|images|revid|displaytitle",
                                "redirects": "1", "disablelimitreport": "1", "disableeditsection": "1"})
        if "parse" not in j:
            stats["missing: " + (j.get("error") or {}).get("code", "?")] += 1
            buf.append((pg, {"page": pg, "missing": (j.get("error") or {}).get("code", "?")}))
        else:
            p = j["parse"]
            buf.append((pg, {"page": pg, "title": p.get("title"), "revid": p.get("revid"),
                             "images": p.get("images", []), "html": _trim(p.get("text", ""))}))
            stats["fetched"] += 1
        if len(buf) >= 50 or i == len(todo):
            upsert_raw(conn, SRC_PAGE, buf)
            buf = []
            if verbose:
                print(f"  pages: {i}/{len(todo)}", flush=True)
    stats["requests"] = client.requests
    return dict(stats)


def _pages(conn) -> dict[str, dict]:
    out = {sid: d for sid, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_PAGE,))}
    conn.rollback()
    return out


# ───────────────────────── texts ─────────────────────────


def subpages(d: dict) -> int:
    """How many of its own subpages a page links to: 2+ is the title page / contents of a work
    whose text is in parts (ব্রজাঙ্গনা কাব্য), not a text."""
    t = (d.get("title") or d["page"]).replace(" ", "_")
    pref = 'href="/wiki/' + urllib.parse.quote(t, safe="(),:'!") + "/"
    return len(set(re.findall(re.escape(pref) + r'[^"#]+', d.get("html", ""))))


def plan_texts(conn) -> tuple[list[dict], dict]:
    pages = _pages(conn)
    rows, stats = [], Counter()
    for pid, title, url, qid in conn.execute(PIECES_SQL):
        stats["public-domain pieces with a text page"] += 1
        d = pages.get(page_of(url) or "")
        if not d:
            stats["skipped: page not fetched"] += 1
            continue
        if d.get("missing"):
            stats["skipped: page missing on Wikisource"] += 1
            continue
        if subpages(d) >= 2:
            stats["skipped: index of a work in parts (text on subpages)"] += 1
            continue
        frag, info = sanitize(d["html"], title)
        if frag is None:
            stats["skipped: " + info["skip"]] += 1
            continue
        src = WS_PREFIX + urllib.parse.quote((d.get("title") or d["page"]).replace(" ", "_"), safe="/(),:'!")
        rows.append({"piece_id": pid, "qid": qid, "title": title, "html": frag, "chars": info["chars"],
                     "source_url": src, "revid": d.get("revid"), "verse": info["verse"]})
        stats["texts"] += 1
    conn.rollback()
    return rows, dict(stats)


def apply_texts(conn, rows: list[dict], tag: str) -> int:
    with conn.transaction():
        for r in rows:
            conn.execute(
                """INSERT INTO catalog.piece_text (piece_id, html, chars, source_url, revid, source)
                   VALUES (%s, %s, %s, %s, %s, %s)
                   ON CONFLICT (piece_id) DO UPDATE SET html = EXCLUDED.html, chars = EXCLUDED.chars,
                     source_url = EXCLUDED.source_url, revid = EXCLUDED.revid, source = EXCLUDED.source,
                     fetched_at = now(), revoked_at = NULL""",
                (r["piece_id"], r["html"], r["chars"], r["source_url"], r["revid"], tag))
        # a text this run no longer keeps (now skipped) is revoked, never left behind
        conn.execute("""UPDATE catalog.piece_text SET revoked_at = now() WHERE revoked_at IS NULL
                        AND source LIKE 'ws:texts-%%' AND NOT (piece_id = ANY(%s::uuid[]))""", ([r["piece_id"] for r in rows],))
    return len(rows)


def size_report(rows: list[dict]) -> dict:
    sizes = sorted(len(r["html"].encode()) for r in rows)
    if not sizes:
        return {}
    q = lambda f: sizes[min(len(sizes) - 1, int(f * len(sizes)))]
    return {"n": len(sizes), "total_kb": round(sum(sizes) / 1024), "median_kb": round(q(0.5) / 1024, 1),
            "p90_kb": round(q(0.9) / 1024, 1), "max_kb": round(sizes[-1] / 1024, 1),
            "verse_pieces": sum(1 for r in rows if r["verse"])}


# ───────────────────────── audio ─────────────────────────

P51_QUERY = "SELECT ?item ?audio WHERE {{ VALUES ?item {{ {items} }} ?item wdt:P51 ?audio . }}"


def _strip(s: str | None) -> str | None:
    if not s:
        return None
    t = re.sub(r"\s+", " ", H.unescape(TAG.sub(" ", s))).strip()
    return t or None


def plan_audio(conn, client=None, verbose: bool = True) -> tuple[list[dict], dict]:
    """Recordings embedded in each piece's text page, plus Wikidata P51 (audio) on the piece item;
    licence, reader and duration from Commons (imageinfo extmetadata). Free licences only."""
    from .sources.wikipedia import Client
    client = client or Client()
    pages = _pages(conn)
    want: dict[str, set] = {}          # file → {(piece id, via)}
    stats: Counter = Counter()
    pieces = list(conn.execute(PIECES_SQL))
    conn.rollback()
    for pid, _, url, _ in pieces:
        d = pages.get(page_of(url) or "") or {}
        for f in d.get("images", []):
            if f.lower().endswith(AUDIO_EXT):
                want.setdefault(f.replace(" ", "_"), set()).add((pid, "wikisource"))
    by_qid = {q: pid for pid, _, _, q in pieces if q}
    qs = sorted(by_qid)
    for i in range(0, len(qs), 200):
        j = client.get("https://query.wikidata.org/sparql",
                       {"query": P51_QUERY.format(items=" ".join("wd:" + q for q in qs[i:i + 200]))})
        for b in j["results"]["bindings"]:
            f = urllib.parse.unquote(b["audio"]["value"].rsplit("/", 1)[-1]).replace(" ", "_")
            want.setdefault(f, set()).add((by_qid[b["item"]["value"].rsplit("/", 1)[-1]], "wikidata"))
    # Spoken Wikisource: a Commons recording used on a Bangla Wikisource page that is the piece's own
    # page or one of its editions' (raw 'wikidata_piece' / 'wikidata_piece_edition'): never by title.
    page_piece: dict[str, set] = {}
    for pid, _, url, q in pieces:
        if page_of(url):
            page_piece.setdefault(page_of(url), set()).add(pid)
    for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source IN ('wikidata_piece', 'wikidata_piece_edition')"):
        if q not in by_qid:
            continue
        for u in [d.get("ws")] + [e.get("ws") for e in d.get("editions", [])]:
            if u and page_of(u):
                page_piece.setdefault(page_of(u), set()).add(by_qid[q])
    conn.rollback()
    spoken, cont = [], {}
    while True:
        j = client.get(COMMONS_API, {"action": "query", "list": "categorymembers", "cmtitle": SPOKEN_CAT,
                                     "cmtype": "file", "cmlimit": "500", **cont})
        spoken += [m["title"].split(":", 1)[1] for m in j["query"]["categorymembers"]]
        if "continue" not in j:
            break
        cont = {"cmcontinue": j["continue"]["cmcontinue"]}
    stats["spoken wikisource files"] = len(spoken)
    for i in range(0, len(spoken), 15):   # Bangla titles: keep the URL short (414)
        j = client.get(COMMONS_API, {"action": "query", "titles": "|".join("File:" + f for f in spoken[i:i + 15]),
                                     "prop": "globalusage", "guprop": "namespace", "gulimit": "500",
                                     "gusite": "bnwikisource"})
        for pg in j["query"]["pages"]:
            f = pg["title"].split(":", 1)[1].replace(" ", "_")
            for u in pg.get("globalusage", []):
                for pid in page_piece.get(u["title"].replace(" ", "_"), ()):
                    want.setdefault(f, set()).add((pid, "wikisource"))
    files = sorted(want)
    stats["audio files named"] = len(files)
    info = {}
    for i in range(0, len(files), 15):
        j = client.get(WS_API, {"action": "query", "titles": "|".join("File:" + f for f in files[i:i + 15]),
                                "prop": "imageinfo", "iiprop": "url|extmetadata|mediatype|mime|size",
                                "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|Credit|UsageTerms"})
        norm = {n["to"]: n["from"] for n in j.get("query", {}).get("normalized", [])}
        for pg in j.get("query", {}).get("pages", []):
            name = norm.get(pg["title"], pg["title"]).split(":", 1)[-1].replace(" ", "_")
            ii = (pg.get("imageinfo") or [None])[0]
            if ii:
                info[name] = ii
    rows = []
    for f in files:
        ii = info.get(f)
        if not ii:
            stats["skipped: file not found"] += 1
            continue
        if ii.get("mediatype") not in ("AUDIO", "VIDEO") or not (ii.get("mime") or "").startswith(("audio/", "application/ogg", "video/webm")):
            stats["skipped: not audio"] += 1
            continue
        em = ii.get("extmetadata") or {}
        lic = _strip((em.get("LicenseShortName") or {}).get("value"))
        if not lic or not FREE_LICENCE.match(lic):
            stats[f"skipped: licence {lic!r}"] += 1
            continue
        artist = _strip((em.get("Artist") or {}).get("value"))
        for pid, via in sorted(want[f]):
            rows.append({"piece_id": pid, "file": f, "url": ii["url"].split("?", 1)[0], "mime": ii.get("mime"), "licence": lic,
                         "licence_url": _strip((em.get("LicenseUrl") or {}).get("value")), "artist": artist,
                         "duration_s": ii.get("duration"), "via": via})
    # one row per (piece, file); embedded beats P51
    uniq = {}
    for r in rows:
        uniq.setdefault((r["piece_id"], r["file"]), r)
    rows = list(uniq.values())
    stats["recordings"] = len(rows)
    stats["pieces with audio"] = len({r["piece_id"] for r in rows})
    stats["requests"] = client.requests
    return rows, dict(stats)


def apply_audio(conn, rows: list[dict], tag: str) -> int:
    with conn.transaction():
        for r in rows:
            conn.execute(
                """INSERT INTO catalog.piece_audio (piece_id, file, url, mime, licence, licence_url, artist, duration_s, via, source)
                   VALUES (%(piece_id)s, %(file)s, %(url)s, %(mime)s, %(licence)s, %(licence_url)s, %(artist)s,
                           %(duration_s)s, %(via)s, %(tag)s)
                   ON CONFLICT (piece_id, file) DO UPDATE SET url = EXCLUDED.url, mime = EXCLUDED.mime,
                     licence = EXCLUDED.licence, licence_url = EXCLUDED.licence_url, artist = EXCLUDED.artist,
                     duration_s = EXCLUDED.duration_s, via = EXCLUDED.via, source = EXCLUDED.source,
                     fetched_at = now(), revoked_at = NULL""",
                {**r, "tag": tag})
        keep = [f"{r['piece_id']}|{r['file']}" for r in rows]
        conn.execute("""UPDATE catalog.piece_audio SET revoked_at = now() WHERE revoked_at IS NULL
                        AND source LIKE 'ws:audio-%%' AND NOT (piece_id::text || '|' || file = ANY(%s))""", (keep,))
    return len(rows)


def revoke_media(conn, tag: str) -> dict:
    with conn.transaction():
        t = conn.execute("UPDATE catalog.piece_text SET revoked_at = now() WHERE source = %s AND revoked_at IS NULL", (tag,)).rowcount
        a = conn.execute("UPDATE catalog.piece_audio SET revoked_at = now() WHERE source = %s AND revoked_at IS NULL", (tag,)).rowcount
    return {"texts": t, "recordings": a}


def sample(rows: list[dict], n: int, seed: int = 7) -> list[dict]:
    return random.Random(seed).sample(rows, min(n, len(rows)))
