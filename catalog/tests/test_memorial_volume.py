import unittest
from collections import Counter

from boio_catalog.records import Cand, memorial_volume


def run(title, authors, editors=()):
    c = Cand("rokomari", "1", title=title, authors=list(authors), editors=list(editors), translators=[])
    memorial_volume(c, Counter())
    return c.authors, c.editors


class MemorialVolume(unittest.TestCase):
    def test_the_named_person_is_the_editor(self):
        self.assertEqual(run("শামসুর রহমান স্মারকগ্রন্থ", ["সৈয়দ শামসুল হক"]), ([], ["সৈয়দ শামসুল হক"]))
        self.assertEqual(run("ফয়েজ আহমদ স্মারকগ্রন্থ", ["সম্পা. সিরাজুল ইসলাম চৌধুরী"]), ([], ["সিরাজুল ইসলাম চৌধুরী"]))
        self.assertEqual(run("বদরুদ্দীন উমর সম্মাননা গ্রন্থ", ["Editor C R Abrar"]), ([], ["C R Abrar"]))

    def test_the_subject_is_no_author(self):
        self.assertEqual(run("আমিনুল ইসলাম বাদশা স্মারকগ্রন্থ", ["আমিনুল ইসলাম বাদশা"]), ([], []))
        self.assertEqual(run("সৈয়দ শামসুল হক স্মরণগ্রন্থ", ["সৈয়দ শামসুল হক"], ["পিয়াস মজিদ"]), ([], ["পিয়াস মজিদ"]))

    def test_left_alone(self):
        for t in ("স্মারকগ্রন্থ", "গাউছিয়া নীতি (স্মারক গ্রন্থ)", "রবীন্দ্র-স্মারক গ্রন্থমালা", "স্মৃতির শহর"):
            self.assertEqual(run(t, ["কবীর চৌধুরী"]), (["কবীর চৌধুরী"], []), t)


if __name__ == "__main__":
    unittest.main()
