import contextlib
import io
import tempfile
import unittest
from pathlib import Path

from boio_catalog import verify
from boio_catalog.verify import fold, outcome, own_spelling, skeleton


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


class Dealing(unittest.TestCase):
    def test_main_disputes(self):
        """Batch 7: half of the open books differed on a year alone; those wait."""
        self.assertFalse(verify.in_main(ans(), ans("this", "wrong", "first_year", "orig_title")))
        self.assertTrue(verify.in_main(ans(), ans("this", "wrong", "first_year", "role")))
        self.assertTrue(verify.in_main(ans("other"), ans("unclear")))
        self.assertFalse(verify.in_main(ans("unclear"), ans()))

    def test_a_second_deal_leaves_the_first_alone(self):
        """Batch 6: with a folder number missing, new disputes landed in the folder of a reader still at work."""
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            verify.dump(out / "a1" / "w.cards.jsonl", [{"author": "w"}, {"id": "b1"}, {"id": "b2"}])
            park = [{"author": "w", "why": "readers differ", "a": {"id": b}, "b": {"id": b}} for b in ("b1", "b2")]
            verify.dump(out / "result" / "parked.jsonl", park[:1])
            verify.dump(out / "c9" / "other.open.jsonl", [{"author": "other"}])
            with contextlib.redirect_stdout(io.StringIO()):
                verify.settle(out, 1)
                verify.dump(out / "result" / "parked.jsonl", park)
                verify.settle(out, 1)
            self.assertEqual([x.get("id") for x in verify.rows(out / "c10" / "w.open.jsonl")], [None, "b1"])
            self.assertEqual([x.get("id") for x in verify.rows(out / "c11" / "w.open.jsonl")], [None, "b2"])


class PlantedName(unittest.TestCase):
    def test_a_record_spells_the_name_as_its_source_does(self):
        spelt = [("nanl", "Joy Goswami"), ("ol_edition", "Jaẏa Gosvāmī"), ("rokomari", "জয় গোস্বামী")]
        self.assertEqual(own_spelling(spelt, "nanl", False), ["Joy Goswami"])
        self.assertEqual(own_spelling(spelt, "ol_edition", False), ["Jaẏa Gosvāmī"])
        self.assertEqual(own_spelling(spelt, "nanl", True), ["জয় গোস্বামী"])
        self.assertEqual(own_spelling(spelt[1:], "nanl", False), [])     # a library's spelling would give it away


if __name__ == "__main__":
    unittest.main()
