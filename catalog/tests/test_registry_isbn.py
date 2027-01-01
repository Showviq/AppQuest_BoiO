"""Registry edition match (build step 2, `registry_isbn_fix`; docs/catalog/matching.md "Registry ISBN correction"):
records split off an ISBN, or without one, join the registry (NANL) edition of their book.
In-memory fixtures, plain asserts, no database:

    .venv/Scripts/python tests/test_registry_isbn.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.build import Cand, RegistrantBlocks, isbn_close, publisher_aliases, registry_isbn_fix  # noqa: E402

norm = lambda s: s.lower().strip() if s else None   # noqa: E731  (stand-ins for catalog.norm / title_key)
tkey = lambda s: "".join(s.lower().split()) if s else None   # noqa: E731

PUB, PUB_EN = "সময় প্রকাশন", "Somoy Prokashon"
AUTH, AUTH_EN = "হুমায়ূন আহমেদ", "Humayun Ahmed"


def nanl(isbn, title, author=AUTH_EN, pub=PUB_EN, year=2022):
    return Cand("nanl", isbn, isbns=[isbn], title=title, authors=[author], publisher=pub, year=year)


def roko(sid, title, claimed=(), author=AUTH, pub=PUB, year=2022, isbns=()):
    return Cand("rokomari", sid, isbns=list(isbns), claimed_isbns=list(claimed), title=title, authors=[author],
                publisher=pub, year=year, offer_url=f"https://www.rokomari.com/book/{sid}/x")


# a registry block 978-984-90-xxxx of Somoy (3 ISBNs) and one of another house
BLOCK = [nanl(f"97898490000{k}{k}", f"অন্য বই {k}") for k in range(3)]
OTHER_BLOCK = [nanl(f"97898477000{k}{k}", f"আরেক বই {k}", author="Someone Else", pub="Anya Prokash") for k in range(3)]


def run(registry: list[Cand], loose: list[list[Cand]], extra_with: list[list[Cand]] = ()):
    """registry: NANL records (one edition each); loose: groups without an ISBN. Returns
    ({loose group index: registry edition index}, stats)."""
    cands, with_isbn, without = [], [], []
    for g in [[c] for c in registry + BLOCK + OTHER_BLOCK] + list(extra_with):
        with_isbn.append(list(range(len(cands), len(cands) + len(g))))
        cands += g
    for g in loose:
        without.append(list(range(len(cands), len(cands) + len(g))))
        cands += g
    st = Counter()
    return registry_isbn_fix(cands, with_isbn, without, norm, tkey, st), st


class IsbnClose(unittest.TestCase):
    def test_typos(self):
        assert isbn_close("9789849599821", "9789849599838") == "digit"     # check digit ignored
        assert isbn_close("9789849637349", "9789849637439") == "swap"
        assert isbn_close("9789849008569", "9789849721178") is None


class Blocks(unittest.TestCase):
    def test_owner(self):
        b = RegistrantBlocks(BLOCK + OTHER_BLOCK, norm)
        assert b.owner("9789849000099") == PUB_EN   # same 5-digit registrant 978-984-90000
        assert b.owner("9789849000999") is None       # 978-984-90009: another registrant
        assert b.owner("9789847700555") == "Anya Prokash"
        assert b.owner("9789841234567") is None        # nobody registered there


class Aliases(unittest.TestCase):
    def test_two_agreeing_isbns(self):
        cands = [nanl("9789847700001", "ক"), roko("1", "ক", pub="ঐতিহ্য"),
                 nanl("9789847700002", "খ"), roko("2", "খ", pub="ঐতিহ্য")]
        a = publisher_aliases(cands, [[0, 1], [2, 3]], norm)
        assert (norm(PUB_EN), "ঐতিহ্য") in a
        assert not publisher_aliases(cands[:2], [[0, 1]], norm)   # one ISBN is not enough


class Moves(unittest.TestCase):
    def test_claimed_registered_to_another_book(self):
        # the registry gives the claimed ISBN to another book: the record is the registry's edition
        moves, st = run([nanl("9789849111116", "মেঘের পরে মেঘ")],
                        [[roko("10", "মেঘের পরে মেঘ", claimed=["9789849000000"])]])
        assert moves == {0: 0}, moves
        assert st["claimed ISBN: offers moved"] == 1

    def test_needs_author_publisher_and_title(self):
        reg = [nanl("9789849111116", "মেঘের পরে মেঘ")]
        assert not run(reg, [[roko("11", "মেঘের পরে মেঘ", claimed=["9789849000000"], pub="অন্যপ্রকাশ")]])[0]
        assert not run(reg, [[roko("12", "মেঘের পরে মেঘ", claimed=["9789849000000"], author="সেলিনা হোসেন")]])[0]
        assert not run(reg, [[roko("13", "মেঘের পরে বৃষ্টি", claimed=["9789849000000"])]])[0]

    def test_whole_group_must_fit(self):
        # two store records grouped together, one of them another book: nothing moves
        assert not run([nanl("9789849111116", "মশা")],
                       [[roko("14", "মশা", claimed=["9789849000000"]), roko("15", "রিকসা", claimed=["9789849000000"])]])[0]

    def test_unregistered_claim(self):
        reg = [nanl("9789849111116", "নীল পদ্ম")]
        # in another publisher's block: a copied ISBN (no year needed)
        assert run(reg, [[roko("20", "নীল পদ্ম", claimed=["9789847700999"], year=None)]])[0] == {0: 0}
        # in its own publisher's block: may be another printing's own ISBN
        assert not run(reg, [[roko("21", "নীল পদ্ম", claimed=["9789849000099"])]])[0]
        # block unknown: the year decides
        assert run(reg, [[roko("22", "নীল পদ্ম", claimed=["9789841234567"], year=2023)]])[0] == {0: 0}
        assert not run(reg, [[roko("23", "নীল পদ্ম", claimed=["9789841234567"], year=2026)]])[0]

    def test_earlier_edition_kept_apart(self):
        assert not run([nanl("9789849111116", "নীল পদ্ম", year=2025)],
                       [[roko("24", "নীল পদ্ম", claimed=["9789849000000"], year=2021)]])[0]

    def test_store_disagrees_on_target(self):
        # the store lists the registry's ISBN as another book (part 2): not a safe target
        target = [nanl("9789849111116", "সাধুসঙ্গ"), roko("30", "সাধুসঙ্গ - দ্বিতীয় পর্ব", isbns=["9789849111116"])]
        assert not run([], [[roko("31", "সাধুসঙ্গ", claimed=["9789849000000"])]], extra_with=[target])[0]

    def test_several_registry_editions(self):
        reg = [nanl("9789849555556", "পানি"), nanl("9789849222226", "পানি")]
        # one is a typo of the claimed ISBN: that one
        assert run(reg, [[roko("40", "পানি", claimed=["9789849222240"])]])[0] == {0: 1}
        # neither: left alone
        st = run(reg, [[roko("41", "পানি", claimed=["9789849000000"])]])[1]
        assert st["claimed ISBN: several registry editions"] == 1

    def test_isbnless_record(self):
        reg = [nanl("9789849111116", "ঘোড়া হাসে")]
        assert run(reg, [[roko("50", "ঘোড়া হাসে", year=2022)]])[0] == {0: 0}
        assert not run(reg, [[roko("51", "ঘোড়া হাসে", year=2019)]])[0]          # 3 years apart
        assert not run(reg, [[roko("52", "ঘোড়া হাসে", year=None)]])[0]          # no year: no proof


class IsbnlessAttach(unittest.TestCase):
    def test_needs_person_or_year(self):
        from boio_catalog.build import Cand, isbnless_attach_ok
        norm = lambda s: (s or "").lower().strip() or None
        def c(title, authors=(), year=None, src="rokomari"):
            return Cand(src, "x", title=title, authors=list(authors), publisher="P", year=year)
        # a publisher's genre title by two different writers, years apart: kept apart
        assert not isbnless_attach_ok([c("শ্রেষ্ঠ গল্প", ["বিভূতিভূষণ বন্দ্যোপাধ্যায়"], 2020)],
                                      [c("শ্রেষ্ঠ গল্প", ["Shawkat Ali"], 2025, "nanl")], norm).startswith("ok")
        assert not isbnless_attach_ok([c("নির্বাচিত গল্প", ["হুমায়ূন আহমেদ"], 2024)],
                                      [c("নির্বাচিত গল্প", ["Mazharul Islam"], 2024, "nanl")], norm).startswith("ok")
        # a law title by two writers one year apart: kept apart
        assert not isbnless_attach_ok([c("দণ্ডবিধি", ["জহিরুল হক"], 2020)],
                                      [c("দণ্ডবিধি", ["Basudab Gongoly"], 2021, "nanl")], norm).startswith("ok")
        # one translator, two writers (ইসমত চুগতাই, অমৃতা প্রীতম): kept apart; the same writer joins
        def tr(author):
            x = c("নির্বাচিত গল্প", [author], 2023); x.translators = ["সফিকুন্নবী সামাদী"]; return x
        assert not isbnless_attach_ok([tr("ইসমত চুগতাই")], [tr("অমৃতা প্রীতম")], norm).startswith("ok")
        assert isbnless_attach_ok([tr("অমৃতা প্রীতম")], [tr("অমৃতা প্রীতম")], norm).startswith("ok")
        # same person spelled the same: joins
        assert isbnless_attach_ok([c("অরণ্য দস্যু", ["Channaka Baroi"], 2026)],
                                  [c("অরণ্য দস্যু", ["channaka baroi"], 2025, "nanl")], norm).startswith("ok")
        # translator credited as author, same year: joins
        assert isbnless_attach_ok([c("দি এক্সিকিউশনার", ["ক্রিস কার্টার"], 2022)],
                                  [c("দি এক্সিকিউশনার", ["Duke John"], 2022, "nanl")], norm).startswith("ok")
        # nobody credited on one side, unknown year: kept apart
        assert not isbnless_attach_ok([c("সাক্ষ্য আইন", [], None)],
                                      [c("সাক্ষ্য আইন", ["Denash"], 2022, "nanl")], norm).startswith("ok")


if __name__ == "__main__":
    unittest.main()
