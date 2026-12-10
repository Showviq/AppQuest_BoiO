"""Bangla → Latin romanizer and the phonetic name key used to join English and Bangla spellings
of one author (build step 3b). Plain asserts:

    .venv/Scripts/python tests/test_name_key.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.text import keys_close, name_key, romanize_bn  # noqa: E402

# Spellings of one person, all of which must share a key (real catalog spellings).
SAME = [
    ["বিভূতিভূষণ বন্দ্যোপাধ্যায়", "Bibhutibhushan Bandyopadhyay", "Bibhutibushan bandopadhyay",
     "BIVUTIVUSHON BONDOPADDHAY", "Bivutibhusan Bandapaddhay", "Bibhutibhushan Bandapadhay",
     "Bibhūtibhūshaṇa Bandyopādhyāẏa", "Bibhuti Bhushan Banerjee"],
    ["রবীন্দ্রনাথ ঠাকুর", "Rabindranath Tagore", "Robindronath Tagore", "Rabīndranātha Ṭhākura"],
    ["হুমায়ূন আহমেদ", "Humayun Ahmed", "Humayoon Ahmed"],
    ["কাজী নজরুল ইসলাম", "Kazi Nazrul Islam", "Kaji Najrul Islam"],
    ["শরৎচন্দ্র চট্টোপাধ্যায়", "Sarat Chandra Chattopadhyay", "Saratchandra Chatterjee",
     "Sharatchandra Chattopadhyaya"],
    ["তারাশঙ্কর বন্দ্যোপাধ্যায়", "Tarashankar Bandopadhyay"],
    ["আশুতোষ মুখোপাধ্যায়", "Mukhopādhyāẏa, Āśutosha", "Ashutosh Mukherjee"],  # library order
    ["মোঃ আব্দুর রহিম", "Md. Abdur Rahim", "Mohammad Abdur Rahim", "ড. আব্দুর রহিম"],  # honorifics
    ["এস এম আবু জাকের", "S M Abu Zaker", "S. M. Abu Jaker"],  # spelled-out initials
    ["মাহমুদুল হক", "Mahmudul Haque", "Mahmudul Hoque"],
    ["সুকান্ত ভট্টাচার্য", "Sukanta Bhattacharya"],
    ["আর্নেস্ট হেমিংওয়ে", "Ernest Hemingway", "Earnest Hemingway"],
]
# Different people: keys must differ.
DIFFERENT = [
    ("অরূপ রাহী", "Arup Roy"),
    ("তুহিন রহমান", "Tonoy Rahman"),
    ("রথীন্দ্রনাথ ঠাকুর", "Rabindranath Tagore"),
    ("অজিতকুমার ঘোষ", "Asit Kumar Ghosh"),
    ("মানিক বন্দ্যোপাধ্যায়", "Bibhutibhushan Bandyopadhyay"),
    ("সুনীল গঙ্গোপাধ্যায়", "Sunil Chattopadhyay"),
]


class NameKeyTest(unittest.TestCase):
    def test_romanize(self):
        assert romanize_bn("বিভূতিভূষণ বন্দ্যোপাধ্যায়") == "bibhutibhushan bandyopadhyay"
        assert romanize_bn("কাজী নজরুল ইসলাম") == "kaji najarul isalam"
        assert romanize_bn("রবীন্দ্রনাথ ঠাকুর") == "rabindranath thakur"
        assert romanize_bn("বিশ্বাস") == "bishwas"            # ba-phala → w
        assert romanize_bn("অম্বর") == "ambar"                # ম্ব keeps b
        assert romanize_bn("শরৎ") == "sharat"                 # khanda-ta
        assert romanize_bn("পড়া") == "para"                   # ড় (NFC: ড + nukta)

    def test_same_person(self):
        for group in SAME:
            keys = {n: name_key(n) for n in group}
            assert len(set(keys.values())) == 1 and None not in keys.values(), keys

    def test_different_people(self):
        for a, b in DIFFERENT:
            assert name_key(a) != name_key(b), (a, b, name_key(a))

    def test_edge_cases(self):
        assert name_key(None) is None and name_key("") is None
        assert name_key("Md. A.") is None                     # nothing comparable left
        assert name_key("Bibhuti Bhushan") == name_key("Bibhutibhushan")  # word breaks ignored

    def test_honorifics_and_article(self):
        from boio_catalog.text import name_keys
        k = lambda n: name_keys(n)[0]  # noqa: E731
        assert k("ইমাম ইবনে রজব আল-হাম্বলী (রাহিমাহুল্লাহ)") == k("Imam ibn Rajob Hambali rh.")
        assert k("শায়খ মুহাম্মদ হারুন আজহারি") == k("মুহাম্মদ হারুন আজহারি")   # শায়খ = shayakh
        assert k("al-Azhari, Md. Alauddin.") == k("Md. Alauddin al-Azhari")
        assert k("Abdullah-AL-Mijan") == k("Abdullah Mijan")
        assert k("ড. মোঃ আল-আমিন ভূঁইয়া").startswith("alamn")   # Al-Amin is the given name: kept
        assert k("আল মাহমুদ") == "almhmd"                       # a separate আল is part of the name
        assert k("Biśvāsa, Manorañjana") == k("Manorañjana Biśvāsa")

    def test_keys_close(self):
        assert keys_close("trsnkrbndpd", "trsnkrbndp")       # one deletion
        assert keys_close("srtcndrctpd", "srtcndrctrpd")     # one insertion
        assert not keys_close("arpr", "arpl")                # too short to trust
        assert not keys_close("srtcndrctpd", "srtcndrbndpd")  # two edits


if __name__ == "__main__":
    t = NameKeyTest()
    for name in dir(t):
        if name.startswith("test_"):
            getattr(t, name)()
    print("ok")
