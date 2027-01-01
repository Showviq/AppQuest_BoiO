import unittest

from boio_catalog.together import signs

UNKNOWN = [(None, None)] * 2


class Together(unittest.TestCase):
    def test_volumes_of_several_writers_are_read(self):
        self.assertIn("several titles", signs("সী উলফ, কালো তীর, প্রাইড অ্যান্ড প্রেজুডিস", ["জ্যাক লন্ডন", "রবার্ট লুইস স্টিভেনসন", "জেন অস্টেন"], [(1876, 1916), (1850, 1894), (1775, 1817)]))
        self.assertEqual(signs("Animal Farm Metamorphosis", ["Orwell", "Austen"], [(1903, 1950), (1775, 1817)]), ["never met"])

    def test_a_book_written_together_is_left_alone(self):
        self.assertEqual(signs("Good Omens", ["Terry Pratchett", "Neil Gaiman"], [(1948, 2015), (1960, None)]), [])

    def test_one_series_and_other_numbers_of_writers_are_not_asked(self):
        self.assertEqual(signs("তিন গোয়েন্দা ভলিউম ৫৯", ["রকিব হাসান", "শামসুদ্দীন নওয়াব"], UNKNOWN, "collection"), [])
        self.assertEqual(signs("গল্প সংকলন", ["একজন"], [(None, None)]), [])


if __name__ == "__main__":
    unittest.main()
