"""Contents lists typed by library cataloguers (contents.py; no database)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from boio_catalog.contents import fix_slips, read_list  # noqa: E402


class Contents(unittest.TestCase):
    def titles(self, *lines):
        return [t for t, _ in read_list([{"title": x} for x in lines])[0]]

    def test_library_romanization(self):
        self.assertEqual(self.titles("Aśru-bhejā patha calate", "Asvasti", "Jarimānā --"), ["অশ্রু-ভেজা পথ চলতে", "অস্বস্তি", "জরিমানা"])

    def test_a_plain_title_among_marked_ones(self):
        self.assertEqual(self.titles("1. Meherajānera mā.", "2. Kanaka", "3. Śakuni."), ["মেহেরজানের মা", "কনক", "শকুনি"])

    def test_bangla_lines(self):
        self.assertEqual(self.titles('১. "কাঠুরে ও দাঁড়কাক" (১৯৯২)', '২. "এই সময়" (১৯৯৩)', "৩. \"কাঁটা\" (১৯৯৫)"),
                         ["কাঠুরে ও দাঁড়কাক", "এই সময়", "কাঁটা"])

    def test_whole_or_not_at_all(self):
        for lines in (("Śoka", "Bau"),                                              # too few
                      ("1. Śoka", "3. Mukhośa", "4. Bishādayoga"),                  # 2 is missing
                      ("v. 1. Prema", "v. 2. Prema o Prakr̥ti", "v. 3. Uddīpanā"),   # volumes
                      ("Śoka", "Mukhośa", "Selected poems"),                        # one does not convert
                      ("আমার শরীরে আজ প্রভাতের,", "আমার অন্তরে অনুভূতি।", "আমার হৃদয় কেঁপেছে,"),   # a poem's lines
                      ("Procession", "Bhoma", "Stale news.")):
            self.assertEqual(self.titles(*lines), [], lines)

    def test_slips(self):
        self.assertEqual(fix_slips("ও রাধা ও কৃষ্ঞ"), "ও রাধা ও কৃষ্ণ")
        self.assertEqual(fix_slips("বিচার চাই সম্রাত"), "বিচার চাই সম্রাট")


if __name__ == "__main__":
    unittest.main()
