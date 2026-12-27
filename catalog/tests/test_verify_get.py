import tempfile
import unittest
from pathlib import Path

from boio_catalog.verify_get import company, get


class Company(unittest.TestCase):
    def test_one_company_many_addresses(self):
        for a, b in (("https://annesha.com/x", "https://www.annesha.com.bd/y"), ("https://books.google.com/", "https://www.googleapis.com/books"),
                     ("https://bn.wikipedia.org/wiki/x", "https://www.wikidata.org/wiki/Q1"), ("https://id.loc.gov/a", "https://www.loc.gov/b")):
            self.assertEqual(company(a), company(b), (a, b))
        self.assertNotEqual(company("https://kathaprokash.com"), company("https://prothoma.com"))
        self.assertEqual(company("https://bn.banglapedia.org/index.php"), "banglapedia")


class Refusal(unittest.TestCase):
    def test_a_refusal_closes_the_company_for_all(self):
        asked = []

        def fetch(url, agent):
            asked.append(url)
            return (406 if "annesha" in url else 200), url, "<p>কথা</p>"
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d) / "a1", Path(d) / "b1"
            a.mkdir()
            b.mkdir()
            self.assertIn("REFUSED", get(a, "https://annesha.com/1", fetch)[0])
            self.assertIn("NOT ASKED", get(b, "https://annesha.com.bd/2", fetch)[0])
            self.assertEqual(get(a, "https://prothoma.com/1", fetch)[0], "opened")
            self.assertIn("saved", get(b, "https://prothoma.com/1", fetch)[0])
            self.assertEqual(len(asked), 2)

    def test_a_picture_is_kept_as_it_came(self):
        jpg = b"\xff\xd8\xff\x00\x81"
        with tempfile.TemporaryDirectory() as d:
            page = get(Path(d) / "a1", "https://archive.org/p.jpg", lambda url, agent: (200, url, jpg))[1]
            self.assertEqual(page.read_bytes(), jpg)
            self.assertEqual(get(Path(d) / "b1", "https://archive.org/p.jpg", None), ("saved earlier in this round", page))


if __name__ == "__main__":
    unittest.main()
