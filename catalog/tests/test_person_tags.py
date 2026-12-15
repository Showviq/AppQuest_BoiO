"""Two people under one name (clean.patch `tag`, curate split_person): a tagged credit gets its own name
node and is kept apart from the same spelling elsewhere."""
import unittest
from collections import Counter

from boio_catalog import build
from boio_catalog.build import DSU, Cand, pkey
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


if __name__ == "__main__":
    unittest.main()


class ShownNameTest(unittest.TestCase):
    def test_trailing_bracket(self):
        from boio_catalog.build import shown_name
        assert shown_name("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)") == "সুনীল গঙ্গোপাধ্যায়"
        assert shown_name("আরিফুর রহমান (সাংবাদিক)") == "আরিফুর রহমান"
        assert shown_name("Sirajul Islam (novelist)") == "Sirajul Islam"
        assert shown_name("মাওলানা মুহাম্মাদ আবদুর রহীম (রহ)") == "মাওলানা মুহাম্মাদ আবদুর রহীম"
        assert shown_name("হুমায়ূন আহমেদ") == "হুমায়ূন আহমেদ"
        assert shown_name("(নীললোহিত)") == "(নীললোহিত)"
