import io
import unittest
import zipfile

from boio_catalog import ol_covers, purok


class Covers(unittest.TestCase):
    def test_ids_and_index(self):
        self.assertEqual(ol_covers.cover_id("https://covers.openlibrary.org/b/id/12734213-L.jpg"), 12734213)
        self.assertIsNone(ol_covers.cover_id("https://rokomari.com/a.jpg"))
        self.assertEqual(ol_covers.parse_index("0000460001-M.jpg\t512\t9000\n0000462016-M.jpg 10240 13294\nx.jpg 1 2\n"),
                         {460001: (512, 9000), 462016: (10240, 13294)})

    def test_one_picture_out_of_a_zip(self):
        f = io.BytesIO()
        with zipfile.ZipFile(f, "w") as z:
            z.writestr(zipfile.ZipInfo("0012730001-M.jpg"), b"first" * 50, zipfile.ZIP_STORED)
            z.writestr(zipfile.ZipInfo("0012734213-M.jpg"), b"second" * 90, zipfile.ZIP_DEFLATED)
        raw = f.getvalue()
        b = ol_covers.Bulk("test")
        b.bytes = lambda url, at, n: raw[at:at + n]
        z = zipfile.ZipFile(io.BufferedReader(ol_covers._Remote(b.bytes, "u", len(raw))))
        at = {str(int(i.filename[:10])): [i.header_offset, i.compress_size, i.compress_type] for i in z.infolist()}
        self.assertEqual(b.picture({"url": "u", "kind": "zip", "at": at}, 12734213), b"second" * 90)
        self.assertEqual(b.picture({"url": "u", "kind": "zip", "at": at}, 12730001), b"first" * 50)
        self.assertIsNone(b.picture({"url": "u", "kind": "zip", "at": at}, 5))

    def test_our_line_carries_one(self):
        d = {"kind": "work", "basis": "source", "url": "https://openlibrary.org/works/OL1W", "title": "One", "authors": ["A B"], "cover_ol": 77}
        self.assertEqual(purok.problems(d), [])
        self.assertEqual(purok.cand("ol:OL1W", d).cover, "https://covers.openlibrary.org/b/id/77-L.jpg")


if __name__ == "__main__":
    unittest.main()
