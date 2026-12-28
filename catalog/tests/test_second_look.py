import unittest

from boio_catalog.second_look import lines_of

C = {"n": 1, "id": "w1", "title": "মেঘ বুষ্টির ছড়া", "people": ["সুভাষ দাস"], "said": ["T"], "pid": "p", "who": "সুভাষ দাস"}
REC = [("p", "author", "nanl", "9", "সুভাষ দাস", "সুভাষ দাস")]
DATA = {("nanl", "9"): {"title": "মেঘ বুষ্টির ছড়া", "authors": ["সুভাষ দাস"]}}


def acts(ans, c=C, cards=None):
    got, park = lines_of(c, ans, cards or {1: c}, REC, DATA)
    return [{k: v for k, v in x.items() if k not in ("reason", "confidence", "pattern")} for x in got], park


class SecondLook(unittest.TestCase):
    def test_a_title_is_set_on_the_record_that_has_the_slip(self):
        self.assertEqual(acts([["T", "মেঘ বৃষ্টির ছড়া"]])[0], [{"action": "patch", "source": "nanl", "source_id": "9", "op": "set", "field": "title", "value": "মেঘ বৃষ্টির ছড়া"}])

    def test_no_and_park_change_nothing(self):
        self.assertEqual(acts([["NO"]]), ([], []))
        self.assertEqual(acts([["P", "whose?"]]), ([], ["whose?"]))

    def test_a_role_moves_the_name(self):
        got, _ = acts([["ROLE", "সুভাষ দাস", "author", "translator"]])
        self.assertEqual([(x["op"], x["field"], x["value"]) for x in got], [("drop", "authors", "সুভাষ দাস"), ("set", "translators", ["সুভাষ দাস"])])

    def test_the_wrong_author_gives_way_to_the_right_one(self):
        got, _ = acts([["DROP", "সুভাষ দাস"], ["ADD", "সুকুমার রায়", "author"]])
        self.assertEqual([(x["op"], x["value"]) for x in got], [("drop", "সুভাষ দাস"), ("set", ["সুকুমার রায়"])])

    def test_two_added_names_both_stay(self):
        got, _ = acts([["ADD", "ক", "author"], ["ADD", "খ", "author"]])
        self.assertEqual(got[-1]["value"], ["সুভাষ দাস", "ক", "খ"])

    def test_volumes_are_never_joined(self):
        a, b = {**C, "title": "রচনাবলী ১ম খণ্ড"}, {**C, "n": 2, "id": "w2", "title": "রচনাবলী ২য় খণ্ড"}
        self.assertEqual(acts([["D", "2"]], a, {1: a, 2: b}), ([], ["doubles with different volumes"]))

    def test_a_book_of_a_series_keeps_its_number(self):
        c = {**C, "title": "Famous Five: 13: Five Go To Mystery Moor"}
        got, park = acts([["T", "Five Go to Mystery Moor"]], c)
        self.assertEqual((got, len(park)), ([], 1))

    def test_selections_are_never_joined(self):
        a, b = {**C, "title": "শ্রেষ্ঠ কবিতা"}, {**C, "n": 2, "id": "w2", "title": "সুভাষ দাসের শ্রেষ্ঠ কবিতা"}
        self.assertEqual(acts([["D", "2"]], a, {1: a, 2: b}), ([], ["doubles that are selections"]))

    def test_the_bangla_title_is_kept(self):
        a, b = {**C, "title": "Jarmera cokha"}, {**C, "n": 2, "id": "w2", "title": "জর্মের চোখ"}
        self.assertEqual(acts([["D", "2"]], a, {1: a, 2: b})[0], [{"action": "merge_work", "from": "w1", "into": "w2"}])

    def test_a_name_no_record_credits_is_parked(self):
        self.assertEqual(acts([["DROP", "কেউ"]]), ([], ["no record credits কেউ"]))


if __name__ == "__main__":
    unittest.main()
