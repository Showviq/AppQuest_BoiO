"""One person given as author and as translator in an ISBN registry record (docs/catalog/people.md "Linking people")."""
import unittest
from collections import Counter

from boio_catalog.records import Cand, one_person_two_roles


def after(authors, translators, source="nanl"):
    c = Cand(source, "1", title="ক", authors=authors, translators=translators)
    one_person_two_roles(c, Counter())
    return c.authors, c.translators


class TwoRoles(unittest.TestCase):
    def test_author_repeated_in_other_script(self):
        self.assertEqual(after(["Pinaki Bhattacharya"], ["পিনাকী ভট্টাচার্য"]), (["Pinaki Bhattacharya"], []))

    def test_credit_says_translated(self):
        self.assertEqual(after(["Jules Verne Translated by Kamrul Huda"], ["Kamrul Huda"]), (["Jules Verne"], ["Kamrul Huda"]))
        self.assertEqual(after(["Translated by Muhommad Imdad"], ["মুহম্মদ ইমদাদ"]), ([], ["মুহম্মদ ইমদাদ"]))
        self.assertEqual(after(["Asif Mahtab Pavel (translator)"], ["আসিফ মাহতাব পাভেল"]), ([], ["আসিফ মাহতাব পাভেল"]))

    def test_left_alone(self):
        self.assertEqual(after(["Reaz Hafiz", "Md. Anamul Haque"], ["Md. Anamul Haque"]), (["Reaz Hafiz", "Md. Anamul Haque"], ["Md. Anamul Haque"]))
        self.assertEqual(after(["Paulo Coelho"], ["মাকসুদুজ্জামান খান"]), (["Paulo Coelho"], ["মাকসুদুজ্জামান খান"]))
        self.assertEqual(after(["Kali Baral"], ["কলি বড়াল"], "rokomari"), (["Kali Baral"], ["কলি বড়াল"]))


if __name__ == "__main__":
    unittest.main()
