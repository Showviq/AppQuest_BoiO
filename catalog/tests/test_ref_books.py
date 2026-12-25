import unittest

from boio_catalog.ref_books import authors_disputed, fact_status, grade, group_of, same_title, seen_hash


class RefBooks(unittest.TestCase):
    def test_group_is_who_wrote_it(self):
        self.assertEqual(group_of("purok", "site:ittadi:1"), "publisher")
        self.assertEqual(group_of("purok", "dli:x"), "library")
        self.assertEqual(group_of("nanl", "978"), group_of("ol_edition", "/books/OL1M"))
        self.assertIsNone(group_of("purok", "gap:1"))          # our own addition vouches for nothing

    def test_same_title(self):
        self.assertTrue(same_title("পথের পাঁচালী", "Pather Panchali"))
        self.assertFalse(same_title("গল্পগুচ্ছ ১", "গল্পগুচ্ছ ২"))
        self.assertFalse(same_title("পথের পাঁচালী", None))

    def test_status_needs_two_groups(self):
        self.assertEqual(fact_status(set()), "unsourced")
        self.assertEqual(fact_status({"library"}), "single")
        self.assertEqual(fact_status({"library", "trade"}), "confirmed")
        self.assertEqual(fact_status({"library", "trade"}, disputed=True), "disputed")

    def test_authors(self):
        self.assertTrue(authors_disputed({"trade": {"a"}, "library": {"b"}}))
        self.assertFalse(authors_disputed({"trade": {"a", "b"}, "library": {"b"}}))
        self.assertFalse(authors_disputed({"trade": {"a"}, "library": set()}))

    def test_grade(self):
        self.assertEqual(grade("confirmed", ["confirmed"]), "confirmed")
        self.assertEqual(grade("confirmed", ["confirmed", "single"]), "partial")
        self.assertEqual(grade("confirmed", []), "partial")
        self.assertEqual(grade("confirmed", ["disputed"]), "disputed")

    def test_seen_changes_with_what_is_shown(self):
        a = [("title_bn", "ক"), ("author", {"name": "খ"})]
        self.assertEqual(seen_hash(a), seen_hash(a[::-1]))
        self.assertEqual(seen_hash(a), seen_hash(a + [("genre", "novel")]))
        self.assertNotEqual(seen_hash(a), seen_hash(a + [("translator", {"name": "গ"})]))


if __name__ == "__main__":
    unittest.main()
