"""A build stopped at the gate can be put live later, but only while nothing it read has changed."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from boio_catalog import build as B  # noqa: E402


class Answer:
    def __init__(self, row):
        self.row = row

    def fetchone(self):
        return self.row


class Conn:
    def __init__(self, state, newer=(), table=True, live=("then", 7)):
        self.state, self.newer, self.table, self.live = state, newer, table, live

    def execute(self, sql, *_):
        if "to_regclass" in sql:
            return Answer(("build_stage.kept" if self.table else None,))
        if "FROM build_stage.kept" in sql:
            return Answer((self.state,) if self.state else None)
        if "crawl_state" in sql:
            return Answer((self.live[0],))
        if sql.endswith("FROM catalog.override"):
            return Answer((self.live[1],))
        return Answer((1 if any(f"FROM {t} " in sql for t in self.newer) else 0,))


class Resume(unittest.TestCase):
    def setUp(self):
        self.state = json.loads(json.dumps({"read_at": "2026-12-28T00:00:00+00:00", "code": B._code(), "live": [["then"], [7]]}))

    def refused(self, conn, word):
        with self.assertRaisesRegex(RuntimeError, word):
            B.kept_stage(conn)

    def test_unchanged_goes_on(self):
        self.assertEqual(B.kept_stage(Conn(self.state)), self.state)

    def test_refused(self):
        self.refused(Conn(self.state, table=False), "no build is waiting")
        self.refused(Conn(None), "was lost")                                    # unlogged tables are empty after a crash
        self.refused(Conn({**self.state, "code": "other"}), "code has changed")
        self.refused(Conn(self.state, live=("later", 7)), "another build went live")
        self.refused(Conn(self.state, live=("then", 6)), "taken away")
        for t in B.STAGE_READS:
            self.refused(Conn(self.state, newer=(t,)), t)


if __name__ == "__main__":
    unittest.main()
