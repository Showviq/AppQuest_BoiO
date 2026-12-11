"""Author profiles (boio_catalog/enrich.py, sources/wikiprofile.py): award list parsing, photo
licences and thumbnails, living-person rule, the facts box. Pure (no DB, no network).

    .venv/Scripts/python tests/test_enrich.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import enrich as E  # noqa: E402
from boio_catalog.sources.wikiprofile import parse_award_page  # noqa: E402


class Awards(unittest.TestCase):
    def test_headings_lists_tables(self):
        text = """intro mentioning 1958 and [[ABP Group]]
== 1980 ==
# [[Dilwar Khan]] (poetry)
# {{ill|Humayun Kadir|bn|হুমায়ুন কাদির}} (short story)
==1985==
None
*1971 – [[Satyajit Ray]], [[Santosh Kumar Ghosh]]<ref>{{cite web|title=[[Not A Winner]]}}</ref>
*.......[[Samaresh Basu]] (memorial)
{| class="wikitable"
|-
|rowspan="2"|1950
|[[Satinath Bhaduri]]
|''[[Jagari]]'' (Novel)
|-
|[[Niharranjan Ray]]
|-
| 1955
| [[File:X.jpg|90px]]
| [[Rajsekhar Bose|Parashuram]]
|}"""
        got = parse_award_page(text)
        assert (1980, "Dilwar Khan") in got
        assert not any(t == "Humayun Kadir" for _, t in got)          # unlinked: never matched by name
        assert (1971, "Satyajit Ray") in got and (1971, "Santosh Kumar Ghosh") in got
        assert (1971, "Samaresh Basu") in got
        assert not any(t == "Not A Winner" for _, t in got)            # inside a <ref>
        assert (1950, "Satinath Bhaduri") in got and (1950, "Niharranjan Ray") in got
        assert (1955, "Rajsekhar Bose") in got
        assert not any(t.startswith("File:") for _, t in got)
        assert not any(t == "ABP Group" for _, t in got)               # before any year


class Photos(unittest.TestCase):
    def test_licences(self):
        pd = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "Public domain",
                          "free": True}]}
        by = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "CC BY-SA 4.0",
                          "free": True}]}
        nf = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "Fair use",
                          "free": False}]}
        assert E.photo_of(pd)[0] == 2
        assert E.photo_of(by)[0] == 3
        assert E.photo_of(nf) is None
        assert E.photo_of(pd)[1]["url"].endswith("/thumb/a/ab/X.jpg/330px-X.jpg")

    def test_thumb_other_types(self):
        u = "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.svg"
        assert E.thumb(u) == u


class Living(unittest.TestCase):
    def test_living(self):
        assert E.is_living({"born": {"year": 1948}})
        assert not E.is_living({"born": {"year": 1948}, "died": {"year": 2012}})
        assert not E.is_living({"born": {"year": 1861}})
        assert E.is_living({})


if __name__ == "__main__":
    unittest.main()
