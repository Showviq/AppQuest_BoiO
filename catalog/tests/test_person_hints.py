import unittest

from boio_catalog.build import DSU, link_person_hints


class PersonHints(unittest.TestCase):
    def setUp(self):
        self.d = DSU()
        for n in ("n:golam azam", "n:গোলাম আযম", "n:গোলাম আজম"):
            self.d.find(n)

    def test_own_spelling_joins_the_checked_person(self):
        st = link_person_hints(self.d, {"wl:1": ["n:golam azam"], "wl:2": ["n:golam azam"]},
                               [("wl:1", "n:গোলাম আযম"), ("wl:2", "n:গোলাম আযম")], set())
        self.assertEqual(st["joined"], 1)
        self.assertEqual(self.d.find("n:golam azam"), self.d.find("n:গোলাম আযম"))
        self.assertNotEqual(self.d.find("n:golam azam"), self.d.find("n:গোলাম আজম"))

    def test_another_sources_spelling_is_left(self):
        link_person_hints(self.d, {"wl:1": ["n:golam azam"]}, [("wl:1", "n:গোলাম আযম")], {"n:গোলাম আযম"})
        self.assertNotEqual(self.d.find("n:golam azam"), self.d.find("n:গোলাম আযম"))

    def test_lines_must_agree(self):
        link_person_hints(self.d, {"wl:1": ["n:golam azam"], "wl:2": ["n:গোলাম আজম"]},
                          [("wl:1", "n:গোলাম আযম"), ("wl:2", "n:গোলাম আযম")], set())
        self.assertNotEqual(self.d.find("n:golam azam"), self.d.find("n:গোলাম আযম"))
        link_person_hints(self.d, {"wl:1": ["n:golam azam"]}, [("wl:1", "n:গোলাম আযম"), ("wl:3", "n:গোলাম আযম")], set())
        self.assertEqual(self.d.find("n:golam azam"), self.d.find("n:গোলাম আযম"))

    def test_a_decision_wins(self):
        self.d.forbid("x", ["n:golam azam"], ["n:গোলাম আযম"])
        st = link_person_hints(self.d, {"wl:1": ["n:golam azam"]}, [("wl:1", "n:গোলাম আযম")], set())
        self.assertEqual(st["refused by a decision"], 1)


if __name__ == "__main__":
    unittest.main()
