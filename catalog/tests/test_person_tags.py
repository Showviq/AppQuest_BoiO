"""Tags that hold namesakes apart: when they lapse, and what a split credit stays apart from (build.py)."""
import unittest

from boio_catalog.build import own_tags, split_siblings


class Conn:
    """Answers each query by the first key its text contains."""
    def __init__(self, **rows):
        self.rows = rows

    def execute(self, sql, *_):
        return next(v for k, v in self.rows.items() if k in sql)


class PersonTagTest(unittest.TestCase):
    def lines(self, decisions):
        tags = {}
        own_tags(Conn(key_map=[("n:সুনীল", "aaaaaaaa")], decision=decisions,
                      record=[("wl:1", {"name": "সুনীল", "tag": "p-bbbbbbbb"}), ("wl:2", {"name": "সুনীল", "tag": "poet"})]), tags, str.lower)
        return tags

    def test_tag_lapses_on_a_join(self):
        self.assertEqual(set(self.lines([])), {("purok", "wl:1", "সুনীল"), ("purok", "wl:2", "সুনীল")})
        self.assertEqual(set(self.lines([("bbbbbbbb", "cccccccc")])), {("purok", "wl:1", "সুনীল"), ("purok", "wl:2", "সুনীল")})
        self.assertEqual(set(self.lines([("bbbbbbbb", "cccccccc"), ("cccccccc", "aaaaaaaa")])), {("purok", "wl:2", "সুনীল")})

    def test_split_siblings(self):
        conn = Conn(key_map=[("n:stephen m r covey", 1), ("n:stephen r covey", 1), ("n:gone", 1), ("n:sean covey", 2),
                             ("n:stephen m r covey#son", 1)])
        known = {"n:stephen m r covey", "n:stephen r covey", "n:sean covey", "n:stephen m r covey#son"}
        self.assertEqual(split_siblings(conn, ["n:stephen m r covey#son"], known),
                         {"n:stephen m r covey#son": ["n:stephen m r covey", "n:stephen r covey"]})


if __name__ == "__main__":
    unittest.main()
