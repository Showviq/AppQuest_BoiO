"""Pure parts of pieces.py (docs/catalog/pieces.md "Pieces")."""
import re
import unittest

from boio_catalog.piece_text import FREE_LICENCE, page_of, sanitize
from boio_catalog.pieces import _kind, piece_id

TAG_OK = re.compile(r'^<(?:/?(?:p|h3|em|strong|span)|p class="[vcr]"|span class="i[1-8]"|br)>$')   # as piece-text.tsx

POEM = """<div class="mw-parser-output"><style>.x{}</style>
<div class="wikisource-header-template"><div id="headertemplate"><a href="/wiki/A">রবীন্দ্রনাথ ঠাকুর</a> ◄ আগের</div></div>
<span><span class="pagenum ws-pagenum" id="১৩২">&#8203;</span></span>
<div class="wst-center"><p><span style="font-size:144%;">\ufeffএকাকী।</span></p></div>
<div class="poem"><p><span class="mw-poem-indented" style="display: inline-block; margin-inline-start: 2em;">চন্দ্রমা আকাশতলে,</span><br />
আপন <a href="/wiki/X">নিঃশব্দগানে</a><sup class="reference"><a href="#n1">[১]</a></sup> ঢাকি’।<br />
</p><p>দ্বিতীয় স্তবক<br />শেষ</p></div>
<img src="x.jpg"><script>alert(1)</script>
<div class="wst-block-right" style="text-align:right"><p>১৮ আশ্বিন</p></div>
<ol class="references"><li>টীকা</li></ol></div>"""


class PiecesTest(unittest.TestCase):
    def test_kind(self):
        self.assertEqual(_kind(["poem"]), "poem")
        self.assertEqual(_kind(["story", "novella"]), "novella")   # a novella also typed short story
        self.assertIsNone(_kind(["poem", "story"]))                # other mixes are skipped
        self.assertIsNone(_kind([]))

    def test_id_is_stable(self):
        self.assertEqual(piece_id("Q3349436"), piece_id("Q3349436"))
        self.assertNotEqual(piece_id("Q3349436"), piece_id("Q4904228"))

    def test_sanitize_poem(self):
        frag, info = sanitize(POEM, "একাকী")
        self.assertNotIn("একাকী।", frag)                          # the repeated title is dropped
        for junk in ("রবীন্দ্রনাথ", "আগের", "১৩২", "[১]", "টীকা", "alert", "img", "href", "style"):
            self.assertNotIn(junk, frag)
        self.assertIn('<p class="v"><span class="i2">চন্দ্রমা আকাশতলে,</span><br>আপন নিঃশব্দগানে ঢাকি’।</p>', frag)
        self.assertIn('<p class="v">দ্বিতীয় স্তবক<br>শেষ</p>', frag)   # a stanza is its own paragraph
        self.assertIn('<p class="r">১৮ আশ্বিন</p>', frag)
        self.assertEqual(info["verse"], 2)
        for tag in re.findall(r"<[^>]*>", frag):                       # only the closed vocabulary
            self.assertRegex(tag, TAG_OK)

    def test_sanitize_escapes_and_skips(self):
        frag, _ = sanitize("<p>" + "ক" * 50 + " &lt;script&gt; a &amp; b</p>")
        self.assertIn("&lt;script&gt; a &amp; b", frag)
        self.assertIsNone(sanitize("<p>ছোট</p>")[0])                # too short to be a text
        toc = "".join(f'<p><a href="/wiki/{i}">অধ্যায় {i} এর নাম</a></p>' for i in range(12))
        self.assertEqual(sanitize(toc)[1]["skip"], "list of links")

    def test_page_and_licence(self):
        self.assertEqual(page_of("https://bn.wikisource.org/wiki/%E0%A6%95_(%E0%A6%96)/%E0%A7%A7"), "ক_(খ)/১")
        self.assertIsNone(page_of("https://en.wikisource.org/wiki/X"))
        for ok in ("Public domain", "PD-old", "CC0", "CC BY-SA 4.0", "CC BY 3.0", "CC-BY-SA-3.0"):
            self.assertTrue(FREE_LICENCE.match(ok), ok)
        for no in ("Fair use", "CC BY-NC 4.0", "CC BY-ND 2.0", ""):
            self.assertFalse(FREE_LICENCE.match(no), no)


if __name__ == "__main__":
    unittest.main()
