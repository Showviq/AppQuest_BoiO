"""Which house a block of ISBNs belongs to, by the registry (NANL).
In-memory fixtures, plain asserts, no database:

    .venv/Scripts/python tests/test_registry_isbn.py      (or: python -m unittest discover -s tests)
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.formulas import RegistrantBlocks  # noqa: E402
from boio_catalog.records import Cand  # noqa: E402

norm = lambda s: s.lower().strip() if s else None   # noqa: E731  (stand-ins for catalog.norm / title_key)

PUB, PUB_EN = "সময় প্রকাশন", "Somoy Prokashon"
AUTH, AUTH_EN = "হুমায়ূন আহমেদ", "Humayun Ahmed"


def nanl(isbn, title, author=AUTH_EN, pub=PUB_EN, year=2022):
    return Cand("nanl", isbn, isbns=[isbn], title=title, authors=[author], publisher=pub, year=year)


# a registry block 978-984-90-xxxx of Somoy (3 ISBNs) and one of another house
BLOCK = [nanl(f"97898490000{k}{k}", f"অন্য বই {k}") for k in range(3)]
OTHER_BLOCK = [nanl(f"97898477000{k}{k}", f"আরেক বই {k}", author="Someone Else", pub="Anya Prokash") for k in range(3)]


class Blocks(unittest.TestCase):
    def test_owner(self):
        b = RegistrantBlocks(BLOCK + OTHER_BLOCK, norm)
        assert b.owner("9789849000099") == PUB_EN   # same 5-digit registrant 978-984-90000
        assert b.owner("9789849000999") is None       # 978-984-90009: another registrant
        assert b.owner("9789847700555") == "Anya Prokash"
        assert b.owner("9789841234567") is None        # nobody registered there


if __name__ == "__main__":
    unittest.main()
