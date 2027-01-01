import unittest

from boio_catalog.build import node_name_key, pkey


def norm(s):
    return s.strip().lower() or None


class MdOneWordNameTest(unittest.TestCase):
    """Md. before a one-word name stays in the name-node key (docs/catalog/people.md "Linking people")."""

    def test_md_one_word_kept(self):
        self.assertEqual(node_name_key(norm, "Md. Zainuddin"), "md zainuddin")
        self.assertEqual(node_name_key(norm, "MD ALAMIN"), "md alamin")
        self.assertEqual(node_name_key(norm, "মোঃ জাকারিয়া"), "md জাকারিয়া")
        self.assertEqual(node_name_key(norm, "Dr. Md. Asaduzzaman"), "md asaduzzaman")
        self.assertNotEqual(node_name_key(norm, "Md. Zainuddin"), node_name_key(norm, "Zainuddin"))

    def test_titles_and_longer_names_unchanged(self):
        self.assertEqual(node_name_key(norm, "ড. আনিসুজ্জামান"), node_name_key(norm, "আনিসুজ্জামান"))
        self.assertEqual(node_name_key(norm, "Dr. Moniruzzaman"), "moniruzzaman")
        self.assertEqual(node_name_key(norm, "Md. Habibur Rahman"), "habibur rahman")
        self.assertEqual(node_name_key(norm, "Mdzainuddin"), "mdzainuddin")   # not an honorific

    def test_pkey_uses_rule(self):
        self.assertEqual(pkey(norm, "Md. Zainuddin"), "md zainuddin")


if __name__ == "__main__":
    unittest.main()
