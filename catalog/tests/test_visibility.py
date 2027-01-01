"""Subtitle tags (": A Novel", "(উপন্যাস)") and work visibility (docs/catalog/types.md). Plain asserts:

    .venv/Scripts/python tests/test_visibility.py      (or: python -m unittest discover -s tests)

The SQL title_key cases run only when the catalog database is reachable.
"""
from __future__ import annotations

import os
import sys
import unicodedata
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.text import (is_academic, strip_subtitle_tag, title_phon_keys, title_rom,  # noqa: E402
                               title_rom_close, title_script, title_words, visibility, work_is_academic)

TAGGED = [   # (title, without its novel tag)
    ("The Vegetarian - A Novel", "The Vegetarian"),
    ("Eve: A Novel", "Eve"),
    ("Chai for Beginners...A Novel", "Chai for Beginners"),
    ("You're the One That I Want- a Novel", "You're the One That I Want"),
    ("Gilead (A Novel)", "Gilead"),
    ("Gilead (novel)", "Gilead"),
    ("ক্ষণিকের অতিথি (উপন্যাস)", "ক্ষণিকের অতিথি"),
    ("সে ও সখা: উপন্যাস", "সে ও সখা"),
    ("যে সুর হারিয়ে গেছে - উপন্যাস", "যে সুর হারিয়ে গেছে"),
]
KEPT = [     # a title, not a tag
    "How to Write a Novel", "Shadows of Self: A Mistborn Novel", "Left To Die (An Alvarez and Pescoli Novel)",
    "The Alchemist: A Graphic Novel", "দশটি উপন্যাস", "কিশোর উপন্যাস", "হাসান আজিজুল হকের গল্প-উপন্যাস",
    "অন্য মানবী - অতি প্রাকৃত উপন্যাস", "কিশোর রচনা সমগ্র: উপন্যাস", "বঙ্কিম রচনাবলী-১ম খণ্ড (উপন্যাস)",
]

ACADEMIC = [
    "ভূগোল পরিচয় (দশম শ্রেণি)", "পদার্থবিজ্ঞান ২য় পত্র (একাদশ-দ্বাদশ শ্রেণির জন্য)", "এসএসসি টেস্ট পেপার ২০২৬",
    "ওরাকল ৪৯তম বিসিএস প্রিলিমিনারি", "বিশ্ববিদ্যালয় ভর্তি গাইড", "প্রাথমিক প্রধান শিক্ষক নিয়োগ গাইড",
    "Class Companion - Class 10 Physics", "HSC Model Test", "Question Bank for Medical Admission",
    "হেডওয়ে কমিউনিকেটিভ ইংলিশ গ্রামার - ক্লাস-সেভেন",
]
NOT_ACADEMIC = [
    "মলয় এবার ক্লাস নাইনে", "ক্লাস ক্যাপটেন", "বাংলাদেশের শাসক শ্রেণীর সংকট", "প্রথম শ্রেণির নাগরিক",
    "History and Class Consciousness", "হজ ও ওমরাহ গাইড", "বাংলাদেশ ভ্রমণ গাইড", "পথের পাঁচালী",
    "Report on Post Enumeration Check (PEC)",
]


def vis(title, **kw):
    base = dict(verified=False, popular=False, ol_only=False, has_984=False, has_bangla=True, academic=False)
    base.update(kw)
    return visibility(title, **base)


class SubtitleTagTest(unittest.TestCase):
    def test_tags(self):
        for t, base in TAGGED:
            assert strip_subtitle_tag(t) == base, (t, strip_subtitle_tag(t))
        for t in KEPT:
            assert strip_subtitle_tag(t) == t, (t, strip_subtitle_tag(t))

    def test_keys_ignore_tag(self):
        assert title_words("The Vegetarian - A Novel") == title_words("The Vegetarian")
        assert title_phon_keys("The Old Man and the Sea: A Novel") == title_phon_keys("The Old Man and the Sea")

    def test_romanized(self):
        assert title_rom("ময়ূরাক্ষী") == title_rom("Mayurakshi.") == title_rom("Moyurakkhi")
        assert title_rom("কুহক") == title_rom("Kuhak")
        assert title_rom("নন্দিত নরকে") != title_rom("Nandita narake")   # the written inherent vowel
        assert title_rom_close("নন্দিত নরকে", "Nandita narake")
        assert title_rom("দেবী") != title_rom("ময়ূরাক্ষী")


class VisibilityTest(unittest.TestCase):
    def test_script(self):
        assert title_script("দেবী") == "bn" and title_script("The Alchemist") == "latin"
        assert title_script("Bibhūtibhūshaṇa") == "latin"
        assert title_script("كتاب التوحيد") == "arabic" and title_script("نوائے فقير") == "arabic"
        for t in ("세월의흔적", "戦争する国", "विवेक-लहरी", "Площадь Безумия", "מאה אגדות"):
            assert title_script(t) == "other", t
        assert title_script("123") == "none"

    def test_academic(self):
        for t in ACADEMIC:
            assert is_academic(t), t
        for t in NOT_ACADEMIC:
            assert not is_academic(t), t
        assert is_academic("আমার বই", ["Class- 3"]) and is_academic("X", ["HSC 1st Year: Physics Text Books"])
        assert not is_academic("ক্লাস সেভেন", ["Novel: Children and Teens"])
        # a fiction category vetoes a title marker
        assert not is_academic("জেএসসি ১৯৭৮", ["Contemporary Novel"])
        # "History" is not "story": an HSC history textbook with a title marker stays academic
        assert is_academic("ইতিহাস ২য় পত্র", ["History of Bangladesh"])

    def test_work_academic(self):
        # one syllabus listing among many editions does not make a classic academic (run 12)
        padma = [("পদ্মানদীর মাঝি", [])] * 60 + [("পদ্মা নদীর মাঝি", ["HSC 1st Year: Compulsory Subject"]),
                                                  ("পদ্মা নদীর মাঝি", ["Classic Novel"])]
        assert not work_is_academic("পদ্মানদীর মাঝি", padma)
        assert not work_is_academic("মেঘনাদবধ কাব্য", [("মেঘনাদবধ কাব্য", ["Bangla Department: Honors 1st Year"]),
                                                     ("মেঘনাদবধ কাব্য", ["Poem- Bangla"])])
        # a guide merged into a novel's work does not make it academic
        assert not work_is_academic("লালসালু", [("লালসালু", [])] * 3 + [("লালসালু (এইচএসসি গাইড)", [])])
        # half or more of the editions academic on their own: academic
        assert work_is_academic("হিসাববিজ্ঞান", [("হিসাববিজ্ঞান", ["HSC 2nd Year: Accounting Text Books"]),
                                               ("হিসাববিজ্ঞান", [])])
        assert not work_is_academic("উচ্চতর গণিত", [("উচ্চতর গণিত", ["HSC 2nd Year: Mathematics Text Books"]),
                                                  ("উচ্চতর গণিত", []), ("উচ্চতর গণিত", [])])
        # the work's own title marker is enough, unless a seller files it as fiction
        assert work_is_academic("পদার্থবিজ্ঞান ২য় পত্র (একাদশ-দ্বাদশ শ্রেণি)", [("x", []), ("y", []), ("z", [])])
        assert not work_is_academic("ক্লাস সেভেন ১৯৭৮", [("ক্লাস সেভেন ১৯৭৮", ["Contemporary Novel"])])
        assert work_is_academic("ইতিহাস ২য় পত্র", [("ইতিহাস ২য় পত্র", ["HSC 2nd Year: History Text Books"])])
        assert not work_is_academic("Romanthana", [("Romanthana", ["Academic life", "Fiction"])])

    def test_visibility(self):
        assert vis("পথের পাঁচালী") == "listed"
        assert vis("The Alchemist", has_bangla=False) == "listed"
        assert vis("채식주의자", has_bangla=False) == "hidden"
        assert vis("채식주의자", verified=True, popular=True) == "listed"
        assert vis("كتاب التوحيد") == "unlisted"
        assert vis("ভূগোল (দশম শ্রেণি)", academic=True) == "unlisted"
        assert vis("Urban Governance", ol_only=True, has_bangla=False) == "unlisted"
        assert vis("Urban Governance", ol_only=True, has_bangla=False, has_984=True) == "listed"
        assert vis("Pather panchali", ol_only=True, has_bangla=True) == "listed"


class BoxSetTest(unittest.TestCase):
    def test_box_sets(self):
        from boio_catalog.text import is_box_set
        for t in ("Jane Austen Boxset 1", "World's Greatest Classics - Boxed Set", "Box Set Jane Austen", "The Lord of The Rings (4 Books)",
                  "Greatest Works of Jane Austen - (Set of 5 Books)", "Twilight Saga - 6 Book Set", "Heroes of Olympus Complete Collection (5 Book Slipcase)",
                  "The Robin Sharma Pack (10 Vol Set)", "রোয়াল্ড ডাল (বক্স সেট)", "ভয়সমগ্র (বক্সসেট)", "আমি চাই গ্রন্থমালা - ৭টি বইয়ের সেট", "শেখ হাসিনার একসেট বই"):
            assert is_box_set(t), t
            assert vis(t) == "unlisted", t
        for t in ("The Art of Computer Programming, Volumes 1-4 (Box Set)", "কার্নিভাল অব অ্যানাইহিলেশন (২ খন্ড, বক্স সেট)", "যশোহর খুলনার ইতিহাস (১ম ও ২য় খণ্ড সেট)",
                  "The Second World War (6 Volume Set)", "Jane Austen : Seven Novels", "রিলিজিয়াস মাইন্ডসেট", "দ্য সেট", "দি সানসেট ক্লাব", "The Box", "Set in Stone",
                  "50 Books That Changed The World", "The Mysteries Collection Vol. 3 (3 Books in 1)", "প্যাকেজ নায়িকা", "কম্বোডিয়া", "সেট দ্য কম্পাস", None):
            assert not is_box_set(t), t


class SqlTitleKeyTagTest(unittest.TestCase):
    def test_sql(self):
        try:
            from boio_catalog.db import connect
            conn = connect()
        except Exception:
            print("  (database not reachable: SQL title_key cases skipped)")
            return
        k = lambda t: conn.execute("SELECT catalog.title_key(%s)", (t,)).fetchone()[0]  # noqa: E731
        for t, base in TAGGED:
            assert k(t) == k(base), (t, k(t), k(base))
        for t, shorter in (("How to Write a Novel", "How to Write"), ("দশটি উপন্যাস", "দশটি"),
                           ("কিশোর রচনা সমগ্র: উপন্যাস", "কিশোর রচনা সমগ্র"),
                           ("The Alchemist: A Graphic Novel", "The Alchemist"),
                           ("Shadows of Self: A Mistborn Novel", "Shadows of Self")):
            assert k(t) != k(shorter), t
        assert k("দ্যা ভেজিটেরিয়্যান") == k("দ্য ভেজিটেরিয়ান")
        assert k("Gilead: A Novel - 2nd Edition") == k("Gilead") == k("Gilead (A Novel) (নতুন সংস্করণ)")

    def test_pages_show_no_tag(self):
        """ "Klara and the Sun: A novel" is shown as "Klara and the Sun", unless a person set the title."""
        try:
            from boio_catalog.db import connect
            conn = connect()
        except Exception:
            print("  (database not reachable: shown titles skipped)")
            return
        rows = conn.execute("""SELECT x.title FROM (SELECT id, title FROM catalog.work UNION ALL SELECT id, title FROM catalog.edition) x
            WHERE x.title ~* '(novel|উপন্যাস)' AND NOT EXISTS (SELECT 1 FROM core.fixed_value f WHERE f.thing_id = x.id AND f.field = 'title')""").fetchall()
        left = [t for (t,) in rows if strip_subtitle_tag(t) != unicodedata.normalize("NFC", t).strip()]
        assert not left, left[:5]


if __name__ == "__main__":
    for cls in (SubtitleTagTest, VisibilityTest, BoxSetTest, SqlTitleKeyTagTest):
        t = cls()
        for name in dir(t):
            if name.startswith("test_"):
                getattr(t, name)()
    print("ok")
