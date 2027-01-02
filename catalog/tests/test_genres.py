import unittest
from collections import Counter

from boio_catalog.genres import MARK, author_genres, fix_rows, history_side, lc_genres, signals, strays, title_genres

PARENTS = {"novel": None, "poetry": None, "rhymes": "poetry", "thriller-mystery": None, "horror": "thriller-mystery", "religion": None,
           "islamic": "religion", "politics-society": None, "philosophy": None, "romance": None, "classics": None, "history": None, "history-bengal": "history", "history-world": "history",
           "drama": None, "liberation-war": None, "short-stories": None, "science": None}


def work(title="", known=(), **kw):
    return {"id": kw.get("id", "w"), "title": title, "rom": None, "aids": kw.get("aids", []), "lc": set(kw.get("lc", ())), "known": set(known),
            "no": set(kw.get("no", ())), "stray": set(kw.get("stray", ()))}


class GenresTest(unittest.TestCase):
    def test_title_names_the_form(self):
        assert title_genres("নির্বাচিত কবিতা") == {"poetry"}
        assert title_genres("গল্প-সংগ্রহ") == {"short-stories"}
        assert title_genres("ছোটদের রাজনীতি ও অর্থনীতি") == {"children", "politics-society", "business-economics"}
        assert "islamic" in title_genres("কুরআনের দুআর সম্ভার")
        assert "religion" in title_genres("শ্রীমদ্ভগবদ\u200c্গীতা")       # zero-width joiners in the title

    def test_title_about_the_form_is_not_it(self):
        assert title_genres("শেষের কবিতা") == set()                       # a novel
        assert "novel" not in title_genres("বাংলা উপন্যাসে নারী")
        assert "poetry" not in title_genres("কবিতার কথা")
        assert "politics-society" not in title_genres("রাজনৈতিক গল্প")

    def test_textbooks_get_no_subject(self):
        assert title_genres("রসায়ন প্রথম পত্র") == set()

    def test_class_numbers(self):
        assert lc_genres(["BP173.7 .A1 1999"]) == {"religion", "islamic"}
        assert lc_genres(["BP605"]) == set()                              # theosophy, not Islam
        assert lc_genres(["PK1718.B29"]) == set()                         # an author's number does not say the form
        assert lc_genres(["MLCSA 2008/00123", "Microfiche 85/60"]) == set()

    def test_which_history(self):
        for title, subjects, lang, want in (
                ("বাংলার ইতিহাসের দুশো বছর", {"History"}, "bn", "history-bengal"), ("ঢাকার ইতিহাস", set(), None, "history-bengal"),
                ("India's Struggle and Bangladesh", {"India"}, "en", "history-bengal"), ("ভারতবর্ষের ইতিহাস", {"History"}, "bn", "history-world"),
                ("রক্তাক্ত দিন", {"Boi-O topic: pakistan-era"}, "bn", "history-bengal"), ("আমাদের গ্রাম", {"History: About Bangladesh"}, None, "history-bengal"),
                ("The Plantagenets", {"History"}, "en", "history-world"), ("সমাজ ভাবনা", {"Article about Society, Civilization and Culture"}, "bn", None),
                ("মহিলা মুক্তিযোদ্ধা", {"History"}, "bn", "history-bengal"), ("ভোলগা থেকে গঙ্গা", {"West Bengal Books: Novel", "History of Ancient India"}, "bn", "history-world"),
                ("মানুষের কাহিনী", {"West Bengal Books: Story"}, "bn", None), ("স্মৃতির পাতা", {"History"}, "bn", None), ("ইতিহাস কী", {"History"}, None, None)):
            self.assertEqual(history_side(title, None, subjects, lang), want, title)

    def test_history_book_gets_its_half_once(self):
        w = work("ঢাকার ইতিহাস", known={"history"})
        self.assertEqual([(g, b) for _, g, b in signals([w], PARENTS)], [("history-bengal", "which history")])
        self.assertEqual(signals([work("ঢাকার ইতিহাস", known={"history", "history-world"})], PARENTS), [])

    def test_author(self):
        assert author_genres(Counter(poetry=10, essays=9), 10) == {"poetry"}   # never essays
        assert not author_genres(Counter(poetry=9), 10)                       # a poet who also writes prose
        assert not author_genres(Counter(poetry=10), 10, "গদ্যসমগ্র ১")
        assert author_genres(Counter(islamic=9), 10) == {"islamic"}
        assert author_genres(Counter(poetry=4), 4) == set()                   # too few books

    def test_strays(self):
        v = Counter(novel=60, classics=55, philosophy=1)
        assert strays({"novel", "classics", "philosophy", "politics-society"}, v, 60, PARENTS) == {"philosophy", "politics-society"}
        assert strays({"poetry", "classics"}, Counter(poetry=13, classics=1), 13, PARENTS) == set()        # a quality, not a shelf
        assert strays({"novel", "philosophy"}, Counter(novel=3, philosophy=1), 4, PARENTS) == set()        # too few votes
        assert strays({"thriller-mystery", "novel"}, Counter({"thriller-mystery": 8, "novel": 1}), 8, PARENTS) == set()
        assert strays({"horror", "thriller-mystery", "drama"}, Counter(drama=9, horror=1), 9, PARENTS) == set()   # horror keeps its parent
        assert strays({"novel", "history"}, Counter(essays=9), 9, PARENTS) == set()                        # never leaves a book with nothing

    def test_signals(self):
        def got(w):
            return {(g, b) for _, g, b in signals([w], PARENTS)}
        assert got(work("মুক্তিযুদ্ধের ইতিহাস", lc=["DS395.5"])) == {("history-bengal", "which history"), ("liberation-war", "title")}
        assert got(work("আলোর পাখি", ["novel"], lc=["BL1200"])) == set()            # a class number only fills a book with no genre
        assert got(work("বৃষ্টির কাব্য", ["novel"])) == set()                         # a novel's title
        assert got(work("রাজনীতি", ["short-stories"])) == set()                     # a subject word on made-up writing
        assert got(work("নির্বাচিত ছড়া", no=["rhymes"])) == set()                    # someone took it off
        assert got(work("ভূতের বাড়ি")) == {("horror", "title")}

    def test_fix_keeps_the_other_genre_of_a_dropped_category(self):
        m = {"genres": PARENTS, "subjects": {"Novel: Romance": ["novel", "romance"], "Poem- Bangla": ["poetry"]}}
        rows = fix_rows([{"work": "w", "drop": ["novel"], "add": ["short-stories"]}], {"w": {"Novel: Romance", "Poem- Bangla"}}, m, "ai:t")
        assert {(r[1], r[2]) for r in rows} == {("add", MARK + "short-stories"), ("add", MARK + "romance"), ("drop", "Novel: Romance"),
                                                ("drop", MARK + "novel")}


if __name__ == "__main__":
    unittest.main()
