import unittest

from boio_catalog.trivia import INTEREST_MIN, bookish, bn_num, fact_id, facts_for


def rel(**kw):
    base = {"rel": "derivative", "q": "Q1", "classes": ["Q11424"], "bn": None, "en": None, "year": None, "sitelinks": 0,
            "directors": [], "director_bn": [], "director_en": [], "authors": [], "author_bn": None, "author_en": None}
    return {**base, **kw}


def item(**kw):
    base = {"awards": [], "events": [], "published_in": [], "setting": [], "edition_langs": [], "lang": ["Q9610"],
            "related": [], "refs": {}, "published": None, "p577_years": []}
    return {**base, **kw}



class TriviaTest(unittest.TestCase):
    def test_bookish(self):
        assert bookish(["Q8261"], [])                       # novel
        assert bookish(["Q7725634"], [])                    # literary work
        assert not bookish(["Q7725634"], ["Q5185279"])      # literary work in poem form: a book named after it is not it
        assert not bookish(["Q49084"], [])                  # short story
        assert not bookish(["Q11424"], [])                  # film
        assert not bookish(["Q5"], [])


    def test_film_adaptation_with_director_and_year(self):
        f = facts_for(item(related=[rel(q="Q10", bn="পথের পাঁচালী", en="Pather Panchali", year=1955,
                                        directors=["Q8873"], director_bn=["সত্যজিৎ রায়"], director_en=["Satyajit Ray"])]))
        assert [x["kind"] for x in f] == ["adaptation"]
        assert f[0]["text_en"] == "Adapted into the film Pather Panchali (dir. Satyajit Ray, 1955)."
        assert f[0]["text_bn"] == "এ থেকে চলচ্চিত্র হয়েছে: পথের পাঁচালী (পরিচালক সত্যজিৎ রায়, ১৯৫৫)।"
        assert f[0]["interest"] >= INTEREST_MIN


    def test_many_films_summarised(self):
        rs = [rel(q=f"Q{i}", en=f"Devdas {y}", year=y, sitelinks=sl)
              for i, (y, sl) in enumerate([(1935, 3), (2002, 20), (1955, 12), (1928, 1), (2009, 2)])]
        (f,) = facts_for(item(related=rs))
        assert f["text_en"] == "Adapted into at least 5 films, among them Devdas 1955 (1955) and Devdas 2002 (2002)."


    def test_unknown_medium_and_unlabelled_skipped(self):
        assert facts_for(item(related=[rel(classes=["Q7725634"], en="A sequel")])) == []   # a book based on it: not an adaptation
        assert facts_for(item(related=[rel()])) == []                                       # no label


    def test_award_and_routine_facts(self):
        d = item(awards=[{"award": "Q5", "year": 1959}], refs={"Q5": {"bn": "সাহিত্য অকাদেমি পুরস্কার", "en": "Sahitya Akademi Award"},
                                                              "Q7": {"en": "Kolkata", "bn": "কলকাতা"}},
                 setting=["Q7"], published={"year": 1958}, p577_years=[1958])
        f = {x["kind"]: x for x in facts_for(d)}
        assert f["award"]["text_en"] == "Won the Sahitya Akademi Award (1959)."
        assert f["award"]["text_bn"] == "সাহিত্য অকাদেমি পুরস্কার পেয়েছে (১৯৫৯)।"
        # routine metadata is stored but scores below the threshold
        assert f["setting"]["interest"] < INTEREST_MIN and f["first_published"]["interest"] < INTEREST_MIN


    def test_awards_that_are_not_the_works(self):
        refs = {"Q1": {"en": "Kate Greenaway Medal"}, "Q2": {"en": "Nobel Prize"}, "Q3": {"en": "Le Monde's 100 Books of the Century"},
                "Q4": {"en": "Bangla Academy Literary Award", "bn": "বাংলা একাডেমি সাহিত্য পুরস্কার"}}
        d = item(awards=[{"award": "Q1", "year": 1999}, {"award": "Q2", "year": None}, {"award": "Q3", "year": None},
                         {"award": "Q4", "year": 1866}], refs=refs, published={"year": 1865}, p577_years=[1865])
        f = [x for x in facts_for(d) if x["kind"] in ("award", "listed")]
        # 1999 medal: an illustrated edition's; Nobel and Bangla Academy: given to people; Le Monde: a list
        self.assertEqual([(x["kind"], x["text_en"]) for x in f], [("listed", "Included in Le Monde's 100 Books of the Century.")])

    def test_first_published_needs_one_year(self):
        assert not [x for x in facts_for(item(published={"year": 1929}, p577_years=[1929, 1930])) if x["kind"] == "first_published"]


    def test_serialised_only_in_a_periodical(self):
        refs = {"Q9": {"bn": "প্রবাসী", "en": "Prabasi", "p31": ["Q41298"]}, "Q8": {"en": "Some Book", "p31": ["Q571"]}}
        (f,) = facts_for(item(published_in=["Q9"], refs=refs))
        assert f["kind"] == "serialised" and f["text_bn"] == "প্রথমে প্রবাসী পত্রিকায় প্রকাশিত হয়েছিল।"
        assert facts_for(item(published_in=["Q8"], refs=refs)) == []


    def test_translations_only_when_many(self):
        few = item(edition_langs=["Q1860", "Q150", "Q9610"])
        assert facts_for(few) == []
        many = item(edition_langs=[f"Q{i}" for i in range(100, 112)])
        (f,) = facts_for(many)
        assert f["text_en"] == "Translated into at least 12 languages."


    def test_ids_stable_and_digits(self):
        assert fact_id("Q1", "award", "Q5") == fact_id("Q1", "award", "Q5") != fact_id("Q1", "award", "Q6")
        assert bn_num(1955) == "১৯৫৫"


if __name__ == "__main__":
    unittest.main()
