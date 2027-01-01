"""Search by sound (serving.search_phon, docs/catalog/types.md "Search"): a Latin query word and its Bangla
and other Latin spellings share one phonetic key, which the app computes the same way (phon.ts)."""
import unittest

from boio_catalog.text import title_phon_keys


def key(w: str) -> str:
    return title_phon_keys(w, 3)[0]


class SoundKeys(unittest.TestCase):
    def test_same_name_across_scripts(self):
        for group in (["jafar", "zafar", "jafor", "জাফর"], ["ikbal", "iqbal", "ekbal", "ইকবাল"],
                      ["humayun", "হুমায়ূন"], ["bangladesher", "বাংলাদেশের"], ["itihas", "ইতিহাস"]):
            self.assertEqual(len({key(w) for w in group}), 1, group)

    def test_different_names_differ(self):
        self.assertNotEqual(key("misir"), key("nasir"))
        self.assertNotEqual(key("iqbal"), key("akbar"))

    def test_short_words_have_no_key(self):
        self.assertEqual(title_phon_keys("ali", 3), [])   # too short to trust by sound alone


if __name__ == "__main__":
    unittest.main()
