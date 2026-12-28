"""Two people under one name (clean.patch `tag`, curate split_person): a tagged credit gets its own name
node and is kept apart from the same spelling elsewhere."""
import unittest
from collections import Counter

from boio_catalog import build
from boio_catalog.build import DSU, Cand, own_tags, pkey, split_siblings
from boio_catalog.clean import apply_patches


def norm(s):
    return " ".join(s.lower().split()) or None


class TagPatch(unittest.TestCase):
    def test_tag_records_without_changing_data(self):
        tags, st = {}, Counter()
        d = apply_patches({"authors": ["Golam Mostafa", "X"]},
                          [(1, "tag", "authors", {"name": "Golam Mostafa", "tag": "librarian"})], st, tags, ("nanl", "9"))
        self.assertEqual(d["authors"], ["Golam Mostafa", "X"])
        self.assertEqual(tags, {("nanl", "9", "Golam Mostafa"): "librarian"})

    def test_tag_skipped_when_name_gone(self):
        tags, st = {}, Counter()
        apply_patches({"authors": ["Y"]}, [(1, "tag", "authors", {"name": "Golam Mostafa", "tag": "t"})], st, tags, ("nanl", "9"))
        self.assertEqual(tags, {})
        self.assertEqual(st["patch skipped: value not in field"], 1)


class NodeKey(unittest.TestCase):
    def setUp(self):
        build.PERSON_TAGS.clear()
        build.PERSON_TAGS[("nanl", "9", "Golam Mostafa")] = "librarian"

    def tearDown(self):
        build.PERSON_TAGS.clear()

    def test_tagged_record_gets_own_key(self):
        tagged, plain = Cand("nanl", "9"), Cand("nanl", "10")
        self.assertEqual(pkey(norm, "Golam Mostafa", tagged), "golam mostafa#librarian")
        self.assertEqual(pkey(norm, "Golam Mostafa", plain), "golam mostafa")
        self.assertEqual(pkey(norm, "Golam Mostafa"), "golam mostafa")   # no record: plain key

    def test_cannot_link_with_same_spelling(self):
        d = DSU()
        for n in ("n:golam mostafa", "n:golam mostafa#librarian", "n:golam mostofa"):
            d.find(n)
        d.forbid(("tag", "n:golam mostafa#librarian"), ["n:golam mostafa#librarian"], ["n:golam mostafa"])
        d.union("n:golam mostafa", "n:golam mostofa")          # a spelling variant joins the poet
        self.assertIsNone(d.union("n:golam mostofa", "n:golam mostafa#librarian"))
        self.assertNotEqual(d.find("n:golam mostafa"), d.find("n:golam mostafa#librarian"))


class ShownNameTest(unittest.TestCase):
    def test_trailing_bracket(self):
        from boio_catalog.build import shown_name
        assert shown_name("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)") == "সুনীল গঙ্গোপাধ্যায়"
        assert shown_name("আরিফুর রহমান (সাংবাদিক)") == "আরিফুর রহমান"
        assert shown_name("Sirajul Islam (novelist)") == "Sirajul Islam"
        assert shown_name("মাওলানা মুহাম্মাদ আবদুর রহীম (রহ)") == "মাওলানা মুহাম্মাদ আবদুর রহীম"
        assert shown_name("হুমায়ূন আহমেদ") == "হুমায়ূন আহমেদ"
        assert shown_name("(নীললোহিত)") == "(নীললোহিত)"


class Conn:
    """Answers each query by the first key its text contains."""
    def __init__(self, **rows):
        self.rows = rows

    def execute(self, sql, *_):
        return next(v for k, v in self.rows.items() if k in sql)


class PersonTagTest(unittest.TestCase):
    def lines(self, decisions):
        tags = {}
        own_tags(Conn(narrators=[], key_map=[("n:সুনীল", "aaaaaaaa")], decision=decisions,
                      record=[("wl:1", {"name": "সুনীল", "tag": "p-bbbbbbbb"}), ("wl:2", {"name": "সুনীল", "tag": "poet"})]), tags, str.lower)
        return tags

    def test_tag_lapses_on_a_join(self):
        self.assertEqual(set(self.lines([])), {("purok", "wl:1", "সুনীল"), ("purok", "wl:2", "সুনীল")})
        self.assertEqual(set(self.lines([("bbbbbbbb", "cccccccc")])), {("purok", "wl:1", "সুনীল"), ("purok", "wl:2", "সুনীল")})
        self.assertEqual(set(self.lines([("bbbbbbbb", "cccccccc"), ("cccccccc", "aaaaaaaa")])), {("purok", "wl:2", "সুনীল")})

    def test_split_siblings(self):
        conn = Conn(key_map=[("n:stephen m r covey", 1), ("n:stephen r covey", 1), ("n:gone", 1), ("n:sean covey", 2),
                             ("n:stephen m r covey#son", 1)])
        known = {"n:stephen m r covey", "n:stephen r covey", "n:sean covey", "n:stephen m r covey#son"}
        self.assertEqual(split_siblings(conn, ["n:stephen m r covey#son"], known),
                         {"n:stephen m r covey#son": ["n:stephen m r covey", "n:stephen r covey"]})


if __name__ == "__main__":
    unittest.main()
