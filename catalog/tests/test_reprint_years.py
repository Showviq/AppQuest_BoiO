"""A printing is not a first publication (docs/catalog/editions.md "First published"; build.drop_reprint_years)."""
import sys
import unittest
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from boio_catalog.build import drop_reprint_years  # noqa: E402

try:
    from boio_catalog.db import connect
    _c = connect()
    _c.close()
    DB = True
except Exception:  # noqa: BLE001
    DB = False


@unittest.skipUnless(DB, "catalog database not running")
class ReprintYears(unittest.TestCase):
    def test_only_impossible_first_years_go(self):
        rows = {  # name: (orig_lang, year, editions [(lang, title, year, purok id)], author's death, stated)
            "translation": ("en", 2017, [("bn", "ক্রুকেড হাউস", 2017, None)], None, False),
            "translation, original held": ("en", 1949, [("en", "Crooked House", 1949, None), ("bn", "ক্রুকেড হাউস", 2017, None)], None, False),
            "reprint": ("bn", 2018, [("bn", "আগামীকাল", 2018, None)], 1938, False),
            "just after death": ("bn", 1941, [("bn", "শেষ লেখা", 1941, None)], 1941, False),
            "stated": ("bn", 1957, [("bn", "রূপসী বাংলা", 2009, None)], 1950, True),
            "checked list": ("bn", 1978, [("bn", "গাথাবলী", 1978, "wl:1")], 1970, False),
            "living": ("bn", 2020, [("bn", "নতুন বই", 2020, None)], None, False),
        }
        c = connect()
        try:
            c.execute("CREATE SCHEMA t_reprint")
            for t in ("work", "edition", "contribution", "person", "identifier"):
                c.execute(f"CREATE TABLE t_reprint.{t} (LIKE catalog.{t} INCLUDING DEFAULTS)")
            ids, stated = {}, []
            for name, (lang, year, eds, died, says) in rows.items():
                w, p = uuid.uuid4(), uuid.uuid4()
                ids[w] = name
                if says:
                    stated.append(w)
                c.execute("INSERT INTO t_reprint.work (id, title, first_year, orig_lang) VALUES (%s,%s,%s,%s)", (w, name, year, lang))
                c.execute("INSERT INTO t_reprint.person (id, name_bn, died) VALUES (%s,'ক',%s)", (p, died))
                for el, et, ey, purok in eds:
                    e = uuid.uuid4()
                    c.execute("INSERT INTO t_reprint.edition (id, work_id, title, lang, pub_year) VALUES (%s,%s,%s,%s,%s)", (e, w, et, el, ey))
                    c.execute("INSERT INTO t_reprint.contribution (edition_id, person_id, role) VALUES (%s,%s,'author')", (e, p))
                    if purok:
                        c.execute("INSERT INTO t_reprint.identifier (entity_type, entity_id, scheme, value) VALUES ('edition',%s,'purok',%s)", (e, purok))
            drop_reprint_years(c, stated, "t_reprint")
            gone = {ids[r[0]] for r in c.execute("SELECT id FROM t_reprint.work WHERE first_year IS NULL").fetchall()}
            self.assertEqual(gone, {"translation", "reprint"})
        finally:
            c.rollback()
            c.close()


if __name__ == "__main__":
    unittest.main()
