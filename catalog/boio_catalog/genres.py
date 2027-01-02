"""Genres a book gets beyond its store and library categories, and wrong categories taken off it (docs/catalog/types.md "Genres").

    python -m boio_catalog genres plan --out DIR            dry run: counts, agreement with known genres, samples to read
    python -m boio_catalog genres apply --tag rule:genres-1 write the rules' rows (replaces the last rules run)
    python -m boio_catalog genres fix FILE --tag ai:genres-1   hand-checked rows, JSONL:
                                                            {"work": id, "add": ["novel"], "drop": ["poetry"], "why": "…"}
    python -m boio_catalog genres revoke --tag TAG          revoke a run (rows kept, revoked_at set)
    python -m boio_catalog genres stats

The app maps categories to genres by rules (src/lib/genres.ts; asked through scripts/catalog/genre-map.mjs, so there is
one set of rules). This adds, per work, rows of catalog.work_genre: action 'add' with the subject "Boi-O genre: <slug>",
or 'drop' with the raw category that is wrong for this book. serving.book_search applies both.

A famous book has dozens of editions, each filed by its shop: one edition on a wrong shelf gave the whole book that genre
(পথের পাঁচালী in Politics). So first the editions vote, and a genre only a stray edition gives is taken off (`strays`).

Then three signals add genres, precision over recall; a book none of them speaks for keeps no genre:
  * lc      a book with no genre: the library class number (Library of Congress) of its Open Library edition
  * title   a word in the title that names the form or subject (কবিতাসমগ্র, মুক্তিযুদ্ধ)
  * author  a book with no genre, by one author with 5+ books of known genre, 90% of them in one genre
Every history book also gets its half, Bangladesh and Bengal or the world, where something says which (`history_side`).
Hand-checked rows win: a genre someone dropped from a book is not added back by a rule.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect, writing

MARK = "Boi-O genre: "
ROOT = Path(__file__).resolve().parents[2]
RULES = "rule:"           # tags of rule runs; anything else is a hand-checked run

# ───────────── titles ─────────────

B, E = "(?<![\u0980-\u09ff])", "(?![\u0980-\u09ff])"     # Bangla word start / end


def nukta(s: str) -> str:
    """One spelling for ড় ঢ় য় (precomposed or with a nukta sign), no zero-width characters."""
    return re.sub("[\u200b-\u200d]", "", s).replace("\u09a1\u09bc", "\u09dc").replace("\u09a2\u09bc", "\u09dd").replace("\u09af\u09bc", "\u09df")


# A title with one of these is about poems / novels / plays, not one of them.
ABOUT = (r"সমালোচনা|বিচার|আলোচনা|ইতিহাস|ইতিবৃত্ত|বিশ্লেষণ|ভাবনা|প্রসঙ্গ|ছন্দ|আবৃত্তি|শিল্প|কবিতার কথা|পাঠ|তত্ত্ব|বিষয়|সমীক্ষা|পর্যালোচনা"
         r"|মূল্যায়ন|জীবন ও|ধারা|সমাজ|চর্চা|চেতনা|পরিচয়|প্রবন্ধ|নন্দন|নির্মাণ|কলাকৌশল|লোকসংস্কৃতি|ভূমিকায়|মানস|দর্শন|রচনা কৌশল|লেখা শেখা|শেখা"
         r"|নিয়ে|কবি ও|বিবর্তন|উৎস|প্রভাব|নারী|ঐতিহ্য|জিজ্ঞাসা|স্বরূপ|সন্ধান|অনুষঙ্গ|(উপন্যাস|কবিতা|গল্প|নাটক)(ে|য়|েও|েরা)" + E +
         r"|বাংলাদেশের (উপন্যাস|কবিতা|ছোটগল্প|নাটক)|বাংলা (উপন্যাস|কবিতা|ছোটগল্প|নাটক)|\bon (some )?poems\b|criticism|history of|introduction")
# A subject word inside a made-up title ("রাজনৈতিক কবিতা", "মহাকাশে টুনটুনি" the story) is not that subject.
MADE_UP = (r"গল্প|উপন্যাস|কবিতা|কাব্য|ছড়া|নাটক|নাট্য|রহস্য|কাহিনি|কাহিনী|কিশোর|ভূত|গোয়েন্দা|থ্রিলার|ফিকশন|কল্প|রূপকথা|রম্য|কৌতুক|কমিক"
           r"|\bnovel|\bstories\b|\bpoems\b|\btales?\b")
# Textbooks and exam guides are not reading genres (as TEXTBOOK in lib/genres.ts).
TEXTBOOK = re.compile(r"প্রথম পত্র|দ্বিতীয় পত্র|১ম পত্র|২য় পত্র|ভাইভা|বিসিএস|নিয়োগ|ভর্তি|গাইড বই|শ্রেণি|শ্রেণী|অনার্স|মাস্টার্স|ডিগ্রি|সাজেশন|টেস্ট পেপার|এমসিকিউ|ব্যবহারিক"
                      r"|এইচ ?এস ?সি|এস ?এস ?সি|আলিম|দাখিল|\bMCQ\b|\bHSC\b|\bSSC\b|\bBCS\b".replace("\u09af\u09bc", "\u09df"), re.I)

# "রবীন্দ্রনাথের উপন্যাস" by someone else is a study, and by the writer's own name it is on the cover twice; "প্রেমের উপন্যাস" is not.
OF_A_WRITER = r"|(রবীন্দ্রনাথ|নজরুল|বঙ্কিমচন্দ্র|শরৎচন্দ্র|তারাশঙ্কর|বিভূতিভূষণ|মানিক|হুমায়ূন আহমেদ|দাশ|দাস|রায়|বন্দ্যোপাধ্যায়|মুখোপাধ্যায়|চট্টোপাধ্যায়|গঙ্গোপাধ্যায়)ের (উপন্যাস|নাটক)$"

_TITLE: dict[str, tuple[str, str]] = {   # genre → (words, unless)
    "poetry": (rf"{B}(শ্রেষ্ঠ |নির্বাচিত |প্রেমের )?কবিতা(র বই|সমগ্র| সমগ্র|সংগ্রহ| সংগ্রহ|গুচ্ছ| গুচ্ছ|সংকলন| সংকলন|মালা)?{E}|{B}কাব্য ?(গ্রন্থ|সমগ্র|সংগ্রহ|সংকলন|মালা|গাথা|গুচ্ছ)?{E}"
               r"|কবিতাবলী|কবিতাবলি|কাব্যসমগ্র|\bpoems\b", ABOUT + r"|শেষের কবিতা|লেখার|কথার গর্বে"),
    "rhymes": (rf"{B}ছড়া(র বই|সমগ্র| সমগ্র|গুচ্ছ|মালা|গ্রন্থ|র আসর)?{E}|{B}ছড়ায়{E}", ABOUT),
    "short-stories": (rf"গল্প[ -]?(সমগ্র|গুচ্ছ|সংগ্রহ|সংকলন|মালা)|{B}ছোট ?গল্প{E}|(শ্রেষ্ঠ|নির্বাচিত|সেরা|বাছাই|একগুচ্ছ|ভূতের|প্রেমের|হাসির|রূপকথার|কিশোর|গোয়েন্দা) গল্প{E}"
                      rf"|[০-৯0-9]+ ?টি গল্প{E}|গল্প ও অন্যান্য|\bshort stories\b", ABOUT),
    "novel": (rf"{B}উপন্যাস(সমগ্র|ত্রয়ী|সংগ্রহ| সমগ্র| সংগ্রহ| সংকলন)?{E}|\ba novel\b", ABOUT + OF_A_WRITER + r"|রিভিউ|^রবীন্দ্র উপন্যাস"),
    "drama": (rf"{B}(নাটক|নাটিকা|একাঙ্কিকা)( ?সমগ্র| ?সমূহ| ?সংগ্রহ)?{E}|নাট্য ?(সমগ্র|সংগ্রহ)|একাঙ্ক নাটক|শ্রুতি ?নাটক", ABOUT + OF_A_WRITER + r"|গল্প ?,|কবিতা ?,|নাটক নয়|নাটক খোর|নাটক ও তাঁর|নাটক মানিক"),
    "essays": (rf"{B}প্রবন্ধ ?(সমগ্র|সংগ্রহ|সংকলন|সমূহ|মালা|াবলী|াবলি)?{E}|{B}নিবন্ধ{E}|সাহিত্য ?সমালোচনা|সাহিত্যের ইতিহাস", r"প্রতিযোগিতা"),
    "biography": (rf"{B}(আত্ম)?জীবনী{E}|আত্মকথা|আত্মচরিত|স্মৃতিকথা|জীবনচরিত|রোজনামচা|স্মৃতিচারণ|{B}জীবন ও (কর্ম|সাহিত্য|কীর্তি|সংগ্রাম|সাধনা)|{B}স্মারক ?গ্রন্থ"
                  r"|\bautobiography\b|\bbiography\b", MADE_UP + r"|সম্মেলন|উৎসব|নিয়ে|জয়ন্তী|autobiography of a\b"),
    "liberation-war": (rf"মুক্তিযুদ্ধ|মুক্তিযোদ্ধা|{B}একাত্তর(ের|ে)?{E}|{B}[’‘']?৭১[- ]?এর{E}|(?<![০-৯-])১৯৭১(?!-)|\bliberation war\b", r"১৯৪৭|১৯৫|১৯৬|পঁচাত্তর"),
    "travel": (rf"{B}ভ্রমণ( ?কাহিনি| ?কাহিনী| ?সমগ্র| ?গাইড|-কাহিনী)?{E}|{B}ভ্রমণের{E}|\btravel guide\b", r"গল্প|উপন্যাস|ভ্রমে|সাহিত্য|সময় ভ্রমণ|সময়ভ্রমণ|আধ্যাত্মিক|আনন্দ ভ্রমণ|ভ্রমণের গান|পুতুল|নেপচুন|মঙ্গল|মহাকাশ|চাঁদ|(আ\.)|নবী|মিরাজ|মেরাজ"),
    "horror": (rf"{B}ভৌতিক|{B}ভূতের{E}|{B}ভুতের{E}|{B}ভূতুড়ে|{B}ভুতুড়ে|পিশাচ|{B}হরর{E}", r"ভূতের বেগার|মুক্তিযুদ্ধ|একাত্তর|চলচ্চিত্র|ভবিষ্যৎ|পুঁজিবাদ"),
    "thriller-mystery": (rf"{B}গোয়েন্দা|{B}থ্রিলার|{B}রহস্য ?(উপন্যাস|গল্প|সমগ্র|কাহিনি|কাহিনী|রোমাঞ্চ)|\bthriller\b|{B}ডিটেকটিভ|শার্লক ?হোমস|তিন গোয়েন্দা",
                         ABOUT + r"|গোয়েন্দা সংস্থা|সামরিক|লাভ থ্রিলার|গোয়েন্দা সাহিত্য"),
    "sf-fantasy": (r"(সায়েন্স|সাইন্স|সায়ান্স) ?ফিকশন|কল্প ?বিজ্ঞান|\bscience fiction\b", r"সাহিত্যের|লেখক"),
    "history": (rf"{B}(ইতিহাস|ইতিহাসে|ইতিহাসের|ইতিবৃত্ত){E}|প্রত্নতত্ত্ব|{B}পুরাকীর্তি|\bhistory of\b", MADE_UP + r"|সাহিত্য|বিজ্ঞান|বিশ্ববিদ্যালয়|দর্শনের|সংগীত|সঙ্গীত|ভাষা|সংবাদপত্র|চিকিৎসা|history of mr|কন্ঠস্বর|কণ্ঠস্বর"),
    "islamic": (rf"কুরআন|কোরআন|{B}(হাদিস|হাদীস|হাদিসে|হাদীসে|হাদিসের|হাদীসের|নামায|নামাজ|নামাযের|নামাজের|সালাত|সালাতের|রমজান|রমযান|রমাযান|রামাদান|সিয়াম|যাকাত|উমরাহ|ওমরাহ"
                rf"|সাহাবি|সাহাবী|সাহাবীদের|সাহাবিদের|সীরাত|সিরাত|সীরাতে|সীরাতুন|সিরাতুন|তাফসীর|তাফসির|তাফসীরে|তাফসীরুল|ফিকহ|ফিকহী|ফিকহুস|আল্লাহ|আল্লাহর|আল্লাহকে|রাসূল|রাসুল|রাসূলুল্লাহ|রাসুলুল্লাহ|নবীজি|নবীজির"
                rf"|জান্নাত|জান্নাতের|জাহান্নাম|জাহান্নামের|সুন্নাহ|সুন্নাত|তাওহীদ|তাওহিদ|মাসায়েল|মাসআলা|আকীদা|আকিদা|ঈমান|ঈমানের|মুমিন|মুমিনের|মুনাজাত|ফাতাওয়া|ফতোয়া|আওলিয়া|দুআ|তাওবা|তওবা|ইসলামী|ইসলামি|ইসলামে|ইসলামের){E}"
                rf"|{B}ইসলাম (ও|এবং|কী|কি){E}|সহী?হ (বুখারী|বোখারী|মুসলিম)|\bquran\b|\bhadith\b", MADE_UP + r"|নজরুল|ইসলামের কবি|রাজাকার"),
    "religion": (rf"শ্রীমদ্ ?ভগবদ্ ?গীতা|{B}উপনিষদ|{B}ত্রিপিটক|{B}বাইবেল|{B}বৌদ্ধ ?ধর্ম|{B}হিন্দু ?ধর্ম|খ্রিস্টধর্ম|শ্রীশ্রীচণ্ডী|{B}সুফিবাদ|চৈতন্যচরিতামৃত|{B}ধর্মতত্ত্ব", MADE_UP + r"|(বিজিত|শয়তান)ের বাইবেল"),
    "health-food": (rf"{B}রান্না{E}|{B}রান্নার{E}|রেসিপি|{B}স্বাস্থ্য|হোমিওপ্যাথি|{B}চিকিৎসা|যোগ ?ব্যায়াম|ডায়াবেটিস|{B}পুষ্টি{E}|{B}রান্নাঘর|\brecipes?\b|\bcooking\b|\bcookbook\b",
                    MADE_UP + r"|মুক্তিযুদ্ধ|ঈমান|রুকইয়া|কুফরি|আত্মার|যাদু|জাদু|অন্তরের|পরিবেশ পরিচিতি"),
    "philosophy": (rf"{B}দর্শনের{E}|{B}(পাশ্চাত্য|ভারতীয়|প্রাচ্য|মুসলিম|মার্কসীয়|আধুনিক|গ্রিক|গ্রীক|রাষ্ট্র|বাঙালির|বাংলাদেশ) ?দর্শন|দর্শন ও|নীতিবিদ্যা|নীতিশাস্ত্র|{B}যুক্তিবিদ্যা|\bphilosophy\b",
                   MADE_UP + r"|রবীন্দ্র|সাহিত্য|ধর্ম ও|ইসলাম|জীবন|আত্মদর্শন|বঙ্গবন্ধু|হোমিওপ্যাথি|সিনেমা"),
    "business-economics": (rf"{B}অর্থনীতি(র|তে)?{E}|{B}অর্থনৈতিক{E}|{B}ব্যবসা(র|য়|য়ের)?{E}|ব্যাংকিং|{B}উদ্যোক্তা|মার্কেটিং|শেয়ার ?বাজার|হিসাববিজ্ঞান|ফ্রিল্যান্সিং|আউটসোর্সিং|\beconomics\b|\bmarketing\b",
                           MADE_UP + r"|প্রাণিবিজ্ঞান|রবীন্দ্র|ভূগোল|বন্যপ্রা"),
    "politics-society": (rf"{B}রাজনীতি(র|তে|ক)?{E}|{B}রাজনৈতিক{E}|গণতন্ত্র|সমাজতন্ত্র|{B}সংবিধান|নারীবাদ|{B}সাংবাদিকতা|মানবাধিকার|সমাজবিজ্ঞান|রাষ্ট্রবিজ্ঞান|গণ-?অভ্যুত্থান|{B}আদিবাসী|মার্কসবাদ|{B}(দণ্ডবিধি|ফৌজদারি|দেওয়ানি|শ্রম আইন)"
                         r"|\bpolitics\b|\bpolitical\b", MADE_UP + r"|ভাস্কর্য|রবীন্দ্র|নজরুল"),
    "arts-music": (rf"{B}(সংগীত|সঙ্গীত|সংগীতের|সঙ্গীতের|লোকসংগীত|লোকসঙ্গীত){E}|{B}চলচ্চিত্র|{B}চিত্রকলা|{B}স্বরলিপি|আলোকচিত্র|{B}গিটার|{B}স্থাপত্য|{B}চারুকলা|ফটোগ্রাফি|{B}সিনেমা(র)?{E}|\bcinema\b", MADE_UP),
    "science": (rf"{B}(বিজ্ঞান|বিজ্ঞানের|মহাকাশ|মহাকাশের|মহাবিশ্ব|মহাবিশ্বের|পদার্থবিজ্ঞান|পদার্থবিদ্যা|জীববিজ্ঞান|জ্যোতির্বিজ্ঞান|গণিত|গণিতের|রসায়ন|কৃষি|পরিবেশ|জলবায়ু|উদ্ভিদ|পাখি পরিচিতি){E}|আপেক্ষিকতা|কোয়ান্টাম|\bphysics\b|\bmathematics\b",
                MADE_UP + r"|রবীন্দ্র|ধর্ম|কুরআন|কোরআন|ইসলাম|রাষ্ট্র|সমাজ|আইন|ধনী|হওয়ার|আচার|বাজেট|ভাষা ?বিজ্ঞান|(ভাবনার|মনের|সম্পর্কের|প্রেমের|ভালোবাসার|জীবনের) (রসায়ন|গণিত)"),
    "children": (rf"{B}ছোটদের{E}|{B}শিশুতোষ|{B}সোনামণি|ছোট্টমণি|{B}ঈশপ|{B}ঠাকুরমার ঝুলি|{B}ঠাকুমার ঝুলি|{B}রূপকথার গল্প", r"চিকিৎসা|রোগ|পালন|যত্ন|স্বাস্থ্য|নামের"),
    "teen": (rf"{B}কিশোর ?(উপন্যাস|গল্প|কবিতা|সমগ্র|থ্রিলার|অ্যাডভেঞ্চার|গোয়েন্দা|সাহিত্য|ক্লাসিক|রহস্য)|{B}কিশোরদের", r"কুমার|শিশু-কিশোর সংগঠন"),
    "humour": (rf"{B}রম্য ?(রচনা|গল্প|কথা|সমগ্র)?{E}|{B}কৌতুক{E}|{B}হাসির (গল্প|উপন্যাস|কবিতা|ছড়া|কৌতুক)|{B}জোকস", r"গণিত"),
    "romance": (rf"{B}প্রেমের (কবিতা|গল্প|উপন্যাস|পদ্য)|\blove stories\b", ABOUT),
    "self-help": (r"আত্ম ?উন্নয়ন|আত্মোন্নয়ন|মোটিভেশন|টাইম ম্যানেজমেন্ট", MADE_UP),
}
TITLE = {g: (re.compile(nukta(a), re.I), re.compile(nukta(b), re.I) if b else None) for g, (a, b) in _TITLE.items()}
# A genre named by a title that is a subject, not a form: not given to a book known to be made-up writing.
SUBJECT = {"history", "biography", "islamic", "religion", "health-food", "philosophy", "business-economics", "politics-society",
           "arts-music", "science", "self-help", "travel"}
MADE_UP_GENRES = {"novel", "short-stories", "poetry", "rhymes", "drama", "thriller-mystery", "horror", "sf-fantasy", "comics", "romance", "humour"}


def title_genres(title: str | None, rom: str | None = None) -> set[str]:
    t = nukta(" ".join(x for x in (title, rom) if x))
    out = {g for g, (a, b) in TITLE.items() if a.search(t) and not (b and b.search(t))}
    return out - SUBJECT if TEXTBOOK.search(t) else out


# ───────────── library class numbers ─────────────

_LC = re.compile(r"^([A-Z]{1,3}) ?(\d+)")
# (class letters, first, last number, genres). Left out: B (in Bangla libraries as often the life of a saint), HB 848 on (population).
LC: list[tuple[str, int, int, tuple[str, ...]]] = [
    ("BC", 1, 999, ("philosophy",)), ("BD", 1, 999, ("philosophy",)), ("BH", 1, 999, ("philosophy",)), ("BJ", 1, 9999, ("philosophy",)),
    ("BL", 1, 9999, ("religion",)), ("BQ", 1, 9999, ("religion",)), ("BR", 1, 9999, ("religion",)), ("BS", 1, 9999, ("religion",)),
    ("BT", 1, 9999, ("religion",)), ("BV", 1, 9999, ("religion",)), ("BX", 1, 9999, ("religion",)), ("BP", 1, 253, ("religion", "islamic")),
    ("CT", 1, 9999, ("biography",)),
    ("D", 1, 9999, ("history",)), ("DA", 1, 999, ("history",)), ("DK", 1, 999, ("history",)), ("DR", 1, 9999, ("history",)), ("DS", 1, 999, ("history",)), ("DT", 1, 9999, ("history",)),
    ("E", 1, 999, ("history",)),
    ("GN", 1, 999, ("politics-society",)), ("GR", 1, 999, ("politics-society",)), ("GT", 1, 9999, ("politics-society",)),
    ("HB", 1, 846, ("business-economics",)), ("HC", 1, 9999, ("business-economics",)), ("HF", 1, 9999, ("business-economics",)),
    ("HG", 1, 9999, ("business-economics",)), ("HJ", 1, 9999, ("business-economics",)),
    ("HM", 1, 9999, ("politics-society",)), ("HN", 1, 9999, ("politics-society",)), ("HQ", 1, 9999, ("politics-society",)), ("HT", 1, 9999, ("politics-society",)),
    ("HV", 1, 9999, ("politics-society",)), ("HX", 1, 9999, ("politics-society",)),
    ("JC", 1, 999, ("politics-society",)), ("JQ", 1, 9999, ("politics-society",)), ("JS", 1, 9999, ("politics-society",)), ("JZ", 1, 9999, ("politics-society",)),
    ("KNG", 1, 9999, ("politics-society",)), ("KNS", 1, 9999, ("politics-society",)),
    ("LA", 1, 9999, ("politics-society",)), ("LB", 1, 9999, ("politics-society",)), ("LC", 1, 9999, ("politics-society",)),
    ("ML", 1, 9999, ("arts-music",)), ("MT", 1, 999, ("arts-music",)), ("N", 1, 9999, ("arts-music",)), ("NA", 1, 9999, ("arts-music",)), ("NB", 1, 9999, ("arts-music",)),
    ("NC", 1, 9999, ("arts-music",)), ("ND", 1, 9999, ("arts-music",)), ("NK", 1, 9999, ("arts-music",)), ("NX", 1, 9999, ("arts-music",)), ("TR", 1, 9999, ("arts-music",)),
    ("PN", 1992, 1998, ("arts-music",)), ("PN", 2000, 3299, ("arts-music",)), ("PN", 4699, 5650, ("politics-society",)),
    ("PK", 1700, 1712, ("essays",)), ("PK", 1726, 1727, ("essays",)),
    ("PZ", 1, 999, ("children",)),
    ("Q", 1, 999, ("science",)), ("QA", 1, 9999, ("science",)), ("QB", 1, 9999, ("science",)), ("QC", 1, 9999, ("science",)), ("QD", 1, 9999, ("science",)), ("QE", 1, 9999, ("science",)),
    ("QH", 1, 9999, ("science",)), ("QK", 1, 9999, ("science",)), ("QL", 1, 9999, ("science",)), ("GE", 1, 9999, ("science",)), ("GB", 1, 9999, ("science",)),
    ("S", 1, 9999, ("science",)), ("SB", 1, 9999, ("science",)), ("SF", 1, 9999, ("science",)), ("SH", 1, 9999, ("science",)),
    ("R", 1, 9999, ("health-food",)), ("RA", 1, 9999, ("health-food",)), ("RC", 1, 9999, ("health-food",)), ("RG", 1, 9999, ("health-food",)), ("RJ", 1, 9999, ("health-food",)),
    ("RM", 1, 9999, ("health-food",)), ("RS", 1, 9999, ("health-food",)), ("RX", 1, 9999, ("health-food",)), ("TX", 1, 9999, ("health-food",)),
]
_LC_BY = defaultdict(list)
for _c, _a, _b, _g in LC:
    _LC_BY[_c].append((_a, _b, _g))
# DS395.7 is 1971 onwards, politics as much as the war, so no Liberation War from a class number.


DIRECTORY = re.compile(nukta(r"প্রোফাইল|নির্দেশিকা|তথ্যপঞ্জি|তথ্যপঞ্জী|গ্রন্থপঞ্জি|গ্রন্থপঞ্জী|-সঙ্গী"))      # filed under a district, not its history


def lc_genres(classes) -> set[str]:
    out: set[str] = set()
    for c in classes:
        m = _LC.match(c.strip())
        for a, b, g in _LC_BY.get(m[1], ()) if m else ():
            if a <= int(m[2]) <= b:
                out.update(g)
    return out


# ───────────── the author's other books ─────────────

AUTHOR_MIN, AUTHOR_SHARE = 5, 0.9
# not essays, history, biography, politics, science …: such an author's next book is as often something else
AUTHOR_GENRES = {"poetry", "novel", "thriller-mystery", "religion", "islamic", "drama", "children", "business-economics", "travel"}      # self-help and comics: namesakes and picture books
OTHER_FORM = re.compile(nukta(r"কলাম|প্রবন্ধ|আমার জীবন|আত্ম|স্মৃতি|রচনা|নিরাময়|চিকিৎসা|ভাষণ|সাক্ষাৎকার|চিঠি|ইতিহাস|\bmemoir|\bessays\b"), re.I)   # an author's odd book out


# A poet, novelist or playwright also translates and writes prose: nearly all of their books, and no word of another form in the title.
FORMS, FORM_MIN, FORM_SHARE = {"poetry", "novel", "drama"}, 8, 0.97
OTHER_THAN_FORM = re.compile(nukta(r"গল্প|গদ্য|অভিধান|নোটবুক|রঙ্গমঞ্চ|মিথ|পথে পথে|ম্যানেজমেন্ট|সৃষ্টি|ফিনান|chronicles|management"), re.I)


def author_genres(known: Counter, n: int, title: str | None = None) -> set[str]:
    out = {g for g in AUTHOR_GENRES if n >= AUTHOR_MIN and known[g] >= AUTHOR_SHARE * n}
    return {g for g in out if g not in FORMS or (n >= FORM_MIN and known[g] >= FORM_SHARE * n and not OTHER_THAN_FORM.search(nukta(title or "")))}


# ───────────── which history ─────────────

TOPIC = "Boi-O topic: "
# Topics that say where a history book is set (lib/topics.ts). Kolkata and the Naxalites are Bengal; the Mughals and ancient India are not only ours.
BENGAL_TOPICS = {"language-movement", "partition", "genocide-1971", "mass-uprising-1969", "august-1975", "july-2024", "famine-1943", "naxalite", "peasant-revolts",
                 "ancient-bengal", "sultans-nawabs", "british-rule", "bengal-renaissance", "pakistan-era", "dhaka", "kolkata", "chittagong", "hill-tracts", "sylhet",
                 "north-bengal", "south-bengal", "mymensingh", "cumilla-noakhali", "sundarbans", "rivers"}
WORLD_TOPICS = {"world-war-1", "world-war-2", "russian-revolution", "crusades", "karbala", "mughal", "ancient-india", "ancient-egypt", "greece-rome", "caliphs-golden-age",
                "ottomans", "himalaya", "kashmir", "afghanistan", "iran", "palestine", "rohingya", "china", "japan", "russia", "latin-america", "africa", "poles"}
BENGAL = re.compile(nukta(rf"বাংলাদেশ|{B}বাংলা{E}|{B}বাং?লার{E}|{B}বাঙ্গা?লার{E}|{B}বাংলায়{E}|বঙ্গ|বাঙালি|বাঙালী|বাঙ্গালী|গৌড়|পলাশী|পলাশি|মুক্তিযু|মুক্তিযো|একাত্তর|১৯৭১|ভাষা ?আন্দোলন|পূর্ব ?পাকিস্তান|ঢাকা|চট্টগ্রাম"
                          r"|সিলেট|রাজশাহী|খুলনা|বরিশাল|যশোর|কুমিল্লা|নোয়াখালী|ময়মনসিংহ|রংপুর|দিনাজপুর|বগুড়া|ফরিদপুর|কুষ্টিয়া|পাবনা|কলকাতা|মুর্শিদাবাদ|সোনারগাঁ|নারায়ণগঞ্জ|নরসিংদী|মুন্সীগঞ্জ|বিক্রমপুর|মানিকগঞ্জ|গাজীপুর|টাঙ্গাইল|কিশোরগঞ্জ|নেত্রকোণা|জামালপুর|শেরপুর"
                          r"|গোপালগঞ্জ|মাদারীপুর|রাজবাড়ী|নওগাঁ|নাটোর|চাঁপাইনবাবগঞ্জ|জয়পুরহাট|সিরাজগঞ্জ|ঠাকুরগাঁ|পঞ্চগড়|নীলফামারী|লালমনিরহাট|গাইবান্ধা|কুড়িগ্রাম|ঝিনাইদহ|মাগুরা|নড়াইল"
                          r"|সাতক্ষীরা|বাগেরহাট|চুয়াডাঙ্গা|মেহেরপুর|পটুয়াখালী|ভোলা জেলা|ঝালকাঠি|পিরোজপুর|বরগুনা|ফেনী|চাঁদপুর|লক্ষ্মীপুর|ব্রাহ্মণবাড়িয়া|কক্সবাজার|রাঙ্গামাটি|বান্দরবান"
                          r"|খাগড়াছড়ি|হবিগঞ্জ|সুনামগঞ্জ|মৌলভীবাজার|পাণ্ডুয়া|আওয়ামী লীগ"
                          r"|\bbangla(desh)?\b|\bbengali?s?\b|dhaka|dacca|language movement|district & area|liberation war"), re.I)
WORLD = re.compile(nukta(rf"বিশ্ব ?(ইতিহাস|সভ্যতা|যুদ্ধ)|(বিশ্বের|পৃথিবীর|মানব ?(জাতির|সভ্যতার)|সভ্যতার|ইউরোপের|আমেরিকার|ভারতের|ভারতবর্ষের|চীনের|রাশিয়ার|মুসলিম জাতির) ইতিহাস|{B}ভারতবর্ষ|{B}ভারতের{E}|{B}ভারতীয়|এশিয়া|ইউরোপ|আমেরিকা|ত্রিপুরা"
                         r"|world history|(ancient|chinese|hindu|islamic|western) civilization|history of (asia|europe|america)|history of indian subcontinent|\b(india|europe|great britain|england|france|germany|united states|china|russia|soviet union|japan"
                         r"|rome|greece|egypt|turkey|iran|africa|middle east|ancient history|byzantine empire|holy roman empire|islamic empire|mogul empire|vikings)\b"), re.I)
# A shop shelf for where a book is printed or its language, not what it is about.
SOLD_AS = re.compile(r"west bengal books?:?|(bangla|bengali) (books?|translat\w*)", re.I)


def history_side(title: str | None, rom: str | None, subjects: set[str], lang: str | None) -> str | None:
    """Bangladesh and Bengal, whatever the age, or the rest of the world; None: nothing says. The title comes first, then the topics, then the
    shelves. A book first written abroad that never names Bengal is about the world."""
    name, topics = nukta(f"{title or ''} {rom or ''}"), {s[len(TOPIC):] for s in subjects if s.startswith(TOPIC)}
    shelves = " | ".join(SOLD_AS.sub("", s) for s in subjects if not s.startswith("Boi-O"))
    for bengal, world in ((BENGAL.search(name), WORLD.search(name)), (topics & BENGAL_TOPICS, topics & WORLD_TOPICS), (BENGAL.search(shelves), WORLD.search(shelves))):
        if bengal or world:
            return "history-bengal" if bengal else "history-world"
    return "history-world" if lang and lang != "bn" else None


# ───────────── the editions' votes ─────────────

VOTE_MIN = 5              # categorised editions a book needs before a lone one is a stray
# Qualities a single shop may notice, not a different shelf: Tagore's poems are classics though one edition of 13 says so.
QUALITY = {"classics", "romance", "historical-fiction", "horror", "sf-fantasy", "humour", "translated"}


def strays(known: set[str], votes: Counter, n: int, parents: dict) -> set[str]:
    """Genres of a book that at most one edition, or a tenth of them, gives. n: its editions with a genre of any kind."""
    if n < VOTE_MIN:
        return set()
    out = {g for g in known - QUALITY if votes[g] <= max(1, n // 10)}
    kept = known - out
    out -= {parents.get(g) for g in kept}          # Horror kept keeps Thriller & mystery
    if kept & {"thriller-mystery", "sf-fantasy", "romance"} and not kept & {"drama", "poetry"}:
        out.discard("novel")                       # a thriller is a novel, whichever shelf the others chose
    return out if known - out - QUALITY else set()


# ───────────── plan ─────────────

# Title, writers and "backed" as search shows them (002_serving.sql), read from the pages themselves: search is refreshed after
# the genres, and a new book would otherwise get its genre one session late.
BOOKS = """
WITH au AS MATERIALIZED (SELECT wa.work_id, array_agg(p.id::text ORDER BY wa.rank) AS ids,
         string_agg(CASE WHEN ps.person_id IS NULL THEN coalesce(p.name_bn, p.name_rom) ELSE coalesce(p.name_rom, p.name_bn) END, ', ' ORDER BY wa.rank) AS names
       FROM serving.work_author wa JOIN catalog.person p ON p.id = wa.person_id LEFT JOIN catalog.person_script ps ON ps.person_id = p.id WHERE wa.main GROUP BY 1),
     bk AS MATERIALIZED (SELECT work_id FROM serving.work_backed),
     su AS MATERIALIZED (SELECT work_id, array_agg(DISTINCT subject) AS subjects FROM catalog.subject GROUP BY 1)
SELECT w.id::text, coalesce(ts.title, w.title), CASE WHEN ts.work_id IS NULL THEN w.title_rom ELSE ts.title_rom END, au.names, au.ids, w.kind_hint,
       bk.work_id IS NOT NULL, su.subjects, w.orig_lang
FROM catalog.work w LEFT JOIN catalog.title_shown ts ON ts.work_id = w.id AND ts.built = w.title
LEFT JOIN au ON au.work_id = w.id LEFT JOIN bk ON bk.work_id = w.id LEFT JOIN su ON su.work_id = w.id
WHERE w.visibility = 'listed' AND EXISTS (SELECT 1 FROM catalog.edition e WHERE e.work_id = w.id)"""


def genre_map(subjects: list[str]) -> dict:
    r = subprocess.run(["node", str(ROOT / "scripts" / "catalog" / "genre-map.mjs")], input=json.dumps(subjects), capture_output=True,
                       encoding="utf-8", check=True)
    return json.loads(r.stdout)


def load(conn) -> tuple[list[dict], dict]:
    """Listed works with their categories (hand-checked rows applied, rule rows not), class numbers and known genres."""
    works = {}
    for r in conn.execute(BOOKS):
        works[r[0]] = {"id": r[0], "title": r[1], "rom": r[2], "authors": r[3], "aids": r[4] or [], "kind": r[5], "backed": r[6], "lang": r[8],
                       "subjects": set(r[7] or []), "lc": set(), "no": set(), "checked": set(), "records": []}
    for wid, c in conn.execute("""
        SELECT DISTINCT e.work_id::text, x.c FROM catalog.identifier i JOIN catalog.edition e ON e.id = i.entity_id
        JOIN raw.record r ON r.source = 'ol_edition' AND r.source_id = i.value
        CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(r.data->'lc_classifications', '[]')) x(c)
        WHERE i.entity_type = 'edition' AND i.scheme = 'ol_edition'"""):
        if wid in works:
            works[wid]["lc"].add(c)
    for sql in ("""SELECT e.work_id::text, jsonb_build_array(trim(r.data->>'category')) FROM catalog.identifier i JOIN catalog.edition e ON e.id = i.entity_id
                   JOIN raw.record r ON r.source = 'rokomari' AND r.source_id = i.value
                   WHERE i.entity_type = 'edition' AND i.scheme = 'rokomari_id' AND r.data->>'category' <> ''""",
                """SELECT e.work_id::text, r.data->'subjects' FROM catalog.identifier i JOIN catalog.edition e ON e.id = i.entity_id
                   JOIN raw.record r ON r.source = 'ol_edition' AND r.source_id = i.value
                   WHERE i.entity_type = 'edition' AND i.scheme = 'ol_edition' AND jsonb_array_length(coalesce(r.data->'subjects', '[]')) > 0"""):
        for wid, subjects in conn.execute(sql):
            if wid in works:
                works[wid]["records"].append(set(subjects))
    for wid, action, subject in conn.execute("""SELECT coalesce(r.new_id, g.work_id)::text, g.action, g.subject FROM catalog.work_genre g
                                                LEFT JOIN catalog.redirect r ON r.old_id = g.work_id
                                                WHERE g.revoked_at IS NULL AND g.tag NOT LIKE 'rule:%'"""):
        w = works.get(wid)
        if not w:
            continue
        if action == "add":
            w["subjects"].add(subject)
            w["checked"].add(subject[len(MARK):])
        elif subject.startswith(MARK):
            w["no"].add(subject[len(MARK):])
        else:
            w["subjects"].discard(subject)
    m = genre_map(sorted({s for w in works.values() for r in (w["subjects"], *w["records"]) for s in r}))
    gs, parents = m["subjects"], m["genres"]
    for w in works.values():
        w["known"] = {g for s in w["subjects"] for g in gs[s]} - {"translated"}
        votes, n = Counter(), 0
        for r in w["records"]:
            g = {x for s in r for x in gs[s]} - {"translated"}
            n += bool(g)
            votes.update(g)
        w["votes"] = votes
        w["stray"] = strays(w["known"], votes, n, parents) - w["checked"] - title_genres(w["title"], w["rom"])
        w["known"] -= w["stray"]
        gone = {s for s in w["subjects"] if set(gs[s]) & w["stray"]}
        w["gone"] = gone
        # a dropped category may also carry a genre the book keeps ("Novel: Romance")
        w["again"] = w["known"] - {g for s in w["subjects"] - gone for g in gs[s]}
    return list(works.values()), parents


def signals(works: list[dict], parents: dict) -> list[tuple[dict, str, str]]:
    """(work, genre, basis) the rules add. A genre the book already has, or that someone took off it, is not added."""
    n, by = Counter(), defaultdict(Counter)
    for w in works:
        if w["known"] and len(w["aids"]) == 1:
            n[w["aids"][0]] += 1
            by[w["aids"][0]].update(w["known"])
    out = []
    for w in works:
        got: dict[str, str] = {}
        if not w["known"]:
            for g in lc_genres(w["lc"]) - ({"history"} if DIRECTORY.search(nukta(w["title"] or "")) else set()):
                got.setdefault(g, "lc")
        t = title_genres(w["title"], w["rom"])
        if w["known"] & {"novel", "short-stories", "drama"}:
            t.discard("poetry")              # a novel called "… কবিতা" or "… কাব্য"
        made_up = bool(((w["known"] | t) & MADE_UP_GENRES))
        for g in t:
            if not (g in SUBJECT and made_up):
                got.setdefault(g, "title")
        if not w["known"] and not got and len(w["aids"]) == 1 and not OTHER_FORM.search(nukta(w["title"] or "")):
            for g in author_genres(by[w["aids"][0]], n[w["aids"][0]], w["title"]):
                got.setdefault(g, "author")
        for g in list(got):
            if parents.get(g) in got:
                del got[parents[g]]          # the sub-genre's marker counts for its parent
        new = [(w, g, b) for g, b in got.items() if g not in w["known"] and g not in w["no"] and g not in w["stray"]]
        if "history" in w["known"] | {g for _, g, _ in new} and not w["known"] & {"history-bengal", "history-world"}:
            side = history_side(w["title"], w["rom"], w.get("subjects", set()), w.get("lang"))
            if side and side not in w["no"]:
                new = [x for x in new if x[1] != "history"] + [(w, side, "which history")]
        out += new
    return out


def _agreement(works, parents) -> dict:
    """How often each signal names a genre the categories also give, on works with known genres."""
    ok, n = Counter(), Counter()
    for w in works:
        if not w["known"]:
            continue
        for basis, gs in (("lc", lc_genres(w["lc"])), ("title", title_genres(w["title"], w["rom"]))):
            for g in gs:
                n[basis, g] += 1
                ok[basis, g] += g in w["known"]
    return {k: (ok[k], n[k]) for k in n}


def plan(conn, out: Path | None = None) -> tuple[list[dict], list[tuple[dict, str, str]]]:
    works, parents = load(conn)
    rows = signals(works, parents)
    listed = [w for w in works if w["backed"] and w["kind"] != "reference"]
    none = {w["id"] for w in listed if not w["known"]}
    filled = {w["id"] for w, _, _ in rows} & none
    print(f"listed {len(listed)} · no genre {len(none)} · of them filled {len(filled)} · rows {len(rows)} on {len({w['id'] for w, _, _ in rows})} works")
    st = [w for w in listed if w["stray"]]
    print(f"strays taken off: {sum(len(w['stray']) for w in st)} on {len(st)} works · {dict(Counter(g for w in st for g in w['stray']).most_common())}")
    agree, cnt = _agreement(works, parents), Counter((b, g) for _, g, b in rows)
    for b, g in sorted(cnt):
        ok, n = agree.get((b, g), (0, 0))
        print(f"  {b:7}{g:20}{cnt[b, g]:6}" + (f"   agrees with categories {ok}/{n}" if n else ""))
    if out:
        out.mkdir(parents=True, exist_ok=True)
        rnd, by = random.Random(7), defaultdict(list)
        for w, g, b in rows:
            by[b, g].append(w)
        with open(out / "sample.txt", "w", encoding="utf-8") as f:
            for (b, g), ws in sorted(by.items()):
                f.write(f"\n## {b} → {g} ({len(ws)})\n")
                for w in rnd.sample(ws, min(25, len(ws))):
                    f.write(f"{w['title']} · {w['authors'] or '-'} · {','.join(sorted(w['known'])) or '-'}\n")
            f.write("\n## strays taken off\n")
            for w in rnd.sample(st, min(80, len(st))):
                f.write(f"{w['title']} · {w['authors'] or '-'} · keeps {','.join(sorted(w['known']))} · off {','.join(sorted(w['stray']))}\n")
    return works, rows


# ───────────── write ─────────────

def rewrite_rules(conn, rows: list[tuple]) -> dict:
    """The rules' rows become `rows`; one that stands already is not touched."""
    conn.execute("CREATE TEMP TABLE rule_row (i int, work_id uuid, action text, subject text, basis text, tag text, note text) ON COMMIT DROP")
    with conn.cursor().copy("COPY rule_row FROM STDIN") as cp:
        for i, r in enumerate(rows):
            cp.write_row((i, *r))
    conn.execute("CREATE INDEX ON rule_row (work_id, subject)")
    conn.execute("ANALYZE rule_row")
    key = "n.work_id = g.work_id AND n.action = g.action AND n.subject = g.subject AND n.tag = g.tag"
    off = conn.execute(f"""UPDATE catalog.work_genre g SET revoked_at = now() WHERE g.revoked_at IS NULL AND g.tag LIKE 'rule:%'
                           AND NOT EXISTS (SELECT 1 FROM rule_row n WHERE {key})""").rowcount
    on = conn.execute("""INSERT INTO catalog.work_genre AS g (work_id, action, subject, basis, tag, note)
                         SELECT DISTINCT ON (work_id, action, subject, tag) work_id, action, subject, basis, tag, note FROM rule_row ORDER BY work_id, action, subject, tag, i DESC
                         ON CONFLICT (work_id, action, subject, tag) DO UPDATE SET revoked_at = NULL, basis = EXCLUDED.basis, note = EXCLUDED.note
                         WHERE g.revoked_at IS NOT NULL OR (g.basis, g.note) IS DISTINCT FROM (EXCLUDED.basis, EXCLUDED.note)""").rowcount
    return {"rows": len(rows), "new or changed": on, "taken off": off}


def _insert(conn, rows) -> int:
    with conn.cursor() as cur:
        cur.executemany("""INSERT INTO catalog.work_genre (work_id, action, subject, basis, tag, note) VALUES (%s, %s, %s, %s, %s, %s)
                           ON CONFLICT (work_id, action, subject, tag) DO UPDATE SET revoked_at = NULL, basis = EXCLUDED.basis, note = EXCLUDED.note""", rows)
    return len(rows)


def apply(conn, tag: str) -> None:
    if not tag.startswith(RULES):
        raise SystemExit(f"a rules run is tagged {RULES}<name>")
    works, rows = plan(conn)
    print("written", rewrite_rules(conn, [(w["id"], "add", MARK + g, b, tag, None) for w, g, b in rows]
                             + [(w["id"], "drop", s, "votes", tag, None) for w in works for s in w["gone"]]
                             + [(w["id"], "add", MARK + g, "votes", tag, None) for w in works for g in w["again"]]))
    conn.commit()


def fix_rows(items: list[dict], subjects: dict[str, set[str]], gmap: dict, tag: str) -> list[tuple]:
    """Rows of a hand-checked file. Dropping a genre takes off every category that puts the book in it, and keeps the rules
    from adding it; a category that also carries a genre the book keeps ("Novel: Romance") keeps it through an add."""
    parents, m, rows = gmap["genres"], gmap["subjects"], []
    for it in items:
        add, drop = list(it.get("add", [])), set(it.get("drop", []))
        bad = [g for g in [*add, *drop] if g not in parents]
        if bad:
            raise SystemExit(f"unknown genre {bad} for {it['work']}")
        have = subjects.get(it["work"], set())
        gone = {s for s in have if set(m.get(s, ())) & drop}
        lost = {g for s in gone for g in m[s]} - {g for s in have - gone for g in m.get(s, ())} - drop - {"translated"}
        note = it.get("why")
        rows += [(it["work"], "add", MARK + g, "checked", tag, note) for g in dict.fromkeys([*add, *sorted(lost)])]
        rows += [(it["work"], "drop", s, "checked", tag, note) for s in sorted(gone)]
        rows += [(it["work"], "drop", MARK + g, "checked", tag, note) for g in sorted(drop)]
    return rows


def fix(conn, path: str, tag: str) -> None:
    if tag.startswith(RULES):
        raise SystemExit("rule: tags are for the rules' own rows")
    items = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
    ids = [i["work"] for i in items]
    known = {r[0] for r in conn.execute("SELECT id::text FROM catalog.work WHERE id = ANY(%s::uuid[])", (ids,))}
    if set(ids) - known:
        raise SystemExit(f"no such work: {sorted(set(ids) - known)[:5]}")
    subjects = defaultdict(set)
    for w, s in conn.execute("SELECT work_id::text, subject FROM catalog.subject WHERE work_id = ANY(%s::uuid[])", (ids,)):
        subjects[w].add(s)
    rows = fix_rows(items, subjects, genre_map(sorted({s for v in subjects.values() for s in v})), tag)
    print("written", _insert(conn, rows), "rows on", len(set(ids)), "works")
    conn.commit()


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="genres", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("plan"); s.add_argument("--out")
    s = sub.add_parser("apply"); s.add_argument("--tag", required=True)
    s = sub.add_parser("fix"); s.add_argument("file"); s.add_argument("--tag", required=True)
    s = sub.add_parser("revoke"); s.add_argument("--tag", required=True)
    sub.add_parser("stats")
    a = ap.parse_args(argv)
    with connect() as conn:
        if a.cmd == "plan":
            plan(conn, Path(a.out) if a.out else None)
        elif a.cmd == "apply":
            writing(conn, "genres")
            apply(conn, a.tag)
        elif a.cmd == "fix":
            writing(conn, "genres")
            fix(conn, a.file, a.tag)
        elif a.cmd == "revoke":
            writing(conn, "genres")
            print("revoked", conn.execute("UPDATE catalog.work_genre SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL", (a.tag,)).rowcount)
            conn.commit()
        else:
            for r in conn.execute("""SELECT tag, basis, action, count(*), count(DISTINCT work_id) FROM catalog.work_genre
                                     WHERE revoked_at IS NULL GROUP BY 1, 2, 3 ORDER BY 1, 2, 3"""):
                print(*r)
    if a.cmd in ("apply", "fix", "revoke"):
        print("shown after `session close`")
