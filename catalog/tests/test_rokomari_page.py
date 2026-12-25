"""Rokomari book pages (boio_catalog/sources/rokomari_page.py): what is read, and when a run stops. No network."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx  # noqa: E402

from boio_catalog.sources import rokomari_page as R  # noqa: E402


def page(summary: dict, more: str = "") -> str:
    data = '1:["$",{"reviews":[{"text":"পাঠকের মতামত"}],"productSummery":' + json.dumps(summary, ensure_ascii=False) + "}]\n" + more
    parts = [data[:40], data[40:]]
    return "".join(f"<script>self.__next_f.push([1,{json.dumps(p)}])</script>" for p in parts)


class Parse(unittest.TestCase):
    def test_the_description_without_tags_or_reviews(self):
        got = R.parse(page({"id": 1, "detailBangla": "<b>ফ্ল্যাপ</b><br>একটি উপন্যাস&nbsp;।"}))
        self.assertEqual(got["description"], "ফ্ল্যাপ\nএকটি উপন্যাস ।")

    def test_a_long_text_stored_apart(self):
        long = "দীর্ঘ বর্ণনা " * 20
        got = R.parse(page({"id": 1, "detailBangla": "$8b"}, f"8b:T{len(long.encode()):x},{long}8c:[]"))
        self.assertEqual(got["description"], long.strip())

    def test_none_when_the_shop_has_none(self):
        self.assertIsNone(R.parse(page({"id": 1, "detailBangla": None}))["description"])
        self.assertIsNone(R.parse("<html></html>")["description"])


class Run(unittest.TestCase):
    def go(self, answers: list):
        todo = [{"id": f"w{i}", "url": f"https://www.rokomari.com/book/{i}/x"} for i in range(8)]
        kept: list = []
        with mock.patch.object(R, "fetch", side_effect=answers) as f, mock.patch.object(R.time, "sleep") as nap, \
                mock.patch("builtins.print"):
            n = R.run(todo, kept.extend, every=0)
        return n, f.call_count, [c.args[0] for c in nap.call_args_list], kept

    def test_the_first_refusal_ends_it_and_what_was_read_is_kept(self):
        n, calls, _, kept = self.go([{"description": "ক"}, R.Refused(429)])
        self.assertEqual((n["fetched"], calls), (1, 2))
        self.assertIn("429", n["stopped"])
        self.assertEqual(kept, [("0", {"work": "w0", "url": "https://www.rokomari.com/book/0/x", "description": "ক"})])

    def test_a_page_that_is_gone_is_kept_as_gone(self):
        n, _, _, kept = self.go([{"gone": 404}] * 8)
        self.assertEqual((n["gone"], n["failed"], len(kept)), (8, 0, 8))

    def test_five_failures_end_it(self):
        n, calls, _, _ = self.go([httpx.ConnectError("x")] * 8)
        self.assertEqual((n["failed"], calls), (5, 5))

    def test_never_faster_than_five_seconds(self):
        _, _, naps, _ = self.go([{"description": None}] * 8)
        self.assertTrue(all(s > 4.5 for s in naps))


if __name__ == "__main__":
    unittest.main()
