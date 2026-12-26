import unittest

from boio_catalog.verify import fold, outcome, skeleton


def ans(whose="this", verdict="ok", *props):
    return {"whose": whose, "verdict": verdict, "issues": [{"prop": p} for p in props]}


class Verify(unittest.TestCase):
    def test_fold_joins_spellings(self):
        self.assertEqual(fold("গ্যাংটকে গণ্ডগোল"), fold("গ্যাংটকে গন্ডগোল"))
        self.assertEqual(fold("Pather Pāñcālī"), "pather pancali")
        self.assertNotEqual(fold("চাঁদের পাহাড়"), fold("পাহাড়ের চাঁদ"))

    def test_skeleton_joins_scripts(self):
        self.assertEqual(skeleton("ঝরা পালক"), skeleton("Jharā pālaka"))
        self.assertEqual(skeleton("পাতালে হাসপাতালে"), skeleton("Patalay hashpatalay."))
        self.assertEqual(skeleton("অরণ্যের কাছে"), skeleton("Araṇyera kāche"))
        self.assertNotEqual(skeleton("আরণ্যক"), skeleton("Aparajito"))

    def test_two_ok_verify_only_what_two_groups_state(self):
        self.assertEqual(outcome(ans(), ans(), True), "verified")
        self.assertEqual(outcome(ans(), ans(), False), "checked_one_source")

    def test_proof_both_readers_opened_counts_as_a_group(self):
        a, b = {**ans(), "proof": ["wikimedia"]}, {**ans(), "proof": ["wikimedia", "reference"]}
        self.assertEqual(outcome(a, b, False, ["library"]), "verified")
        self.assertEqual(outcome(a, b, False, ["wikimedia"]), "checked_one_source")     # the same group twice proves nothing new
        self.assertEqual(outcome(a, ans(), False, ["library"]), "checked_one_source")   # one reader's word is not enough
        scan = {**ans(), "proof": ["scan"]}
        self.assertEqual(outcome(scan, scan, False), "verified")

    def test_disagreement_never_passes(self):
        self.assertEqual(outcome(ans(), ans("this", "wrong", "title"), True), "look_closer")
        self.assertEqual(outcome(ans(), ans("this", "unknown"), True), "unclear")
        self.assertEqual(outcome(ans("other"), ans(), True), "look_closer")

    def test_agreement_on_a_fault(self):
        self.assertEqual(outcome(ans("this", "wrong", "title"), ans("this", "wrong", "title", "author"), True), "fix")
        self.assertEqual(outcome(ans("this", "wrong", "title"), ans("this", "wrong", "author"), True), "look_closer")
        self.assertEqual(outcome(ans("other"), ans("other", "wrong", "author"), True), "not_this_author")


if __name__ == "__main__":
    unittest.main()
