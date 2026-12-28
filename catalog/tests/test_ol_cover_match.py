import unittest

from boio_catalog.ol_cover_match import pick

E = {"title": "Mort", "langs": ["eng"], "isbn": ["1"], "cover": 5, "format": "Paperback"}


class Pick(unittest.TestCase):
    def test_the_cover_of_the_works_page_wins(self):
        self.assertEqual(pick("Mort", [E, {**E, "cover": 9}, {**E, "cover": 7}], 7), 7)

    def test_without_it_not_the_newest_upload(self):
        self.assertEqual(pick("Mort", [{**E, "cover": 9}, E]), 5)

    def test_other_languages_titles_and_ebooks_do_not_count(self):
        self.assertIsNone(pick("Mort", [{**E, "langs": ["ger"]}, {**E, "title": "Sourcery"}, {**E, "format": "ebook"}], 5))


if __name__ == "__main__":
    unittest.main()
