"""Every test, files side by side:  python -m tests [name …] [--workers N] [--slowest N]

A file that opens the catalog's own database changes rows and rolls back, so those run one after another in one process and never wait for
each other. test_core has a database of its own. The rest need none. `python -m unittest discover -s tests` still runs the same tests in one process.
"""
from __future__ import annotations

import argparse
import io
import os
import re
import sys
import time
import unittest
from concurrent.futures import ProcessPoolExecutor, as_completed
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

HERE = Path(__file__).resolve().parent
OPENS = re.compile(r"(?<!sqlite3\.)\bconnect\(\)|\bcopy_of\(")
EACH_GB = 0.3       # what one worker takes at its largest


def free_gb() -> float:
    if sys.platform == "win32":
        import ctypes

        class Status(ctypes.Structure):
            _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(x, ctypes.c_ulonglong) for x in "abcdefg"]
        s = Status(length=ctypes.sizeof(Status))
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
        return s.b / (1 << 30)
    return os.sysconf("SC_AVPHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") / (1 << 30)


def run(names: list[str]) -> list[tuple]:
    """→ [(file, seconds, tests, skipped, what failed)]"""
    sys.path[:0] = [str(HERE), str(HERE.parent)]
    out = []
    for name in names:
        text, t = io.StringIO(), time.monotonic()
        with redirect_stdout(text), redirect_stderr(text):
            r = unittest.TextTestRunner(stream=text, verbosity=0).run(unittest.defaultTestLoader.loadTestsFromName(name))
        out.append((name, time.monotonic() - t, r.testsRun, len(r.skipped), "" if r.wasSuccessful() else text.getvalue()))
    return out


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(prog="python -m tests", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("names", nargs="*", help="test_desk or desk; none: all")
    p.add_argument("--workers", type=int, default=0, help="0: as many as the cores and the free memory allow")
    p.add_argument("--slowest", type=int, default=5)
    p.add_argument("--no-database", action="store_true", help="only the files that open none")
    a = p.parse_args()
    want = {n if n.startswith("test_") else f"test_{n}" for n in a.names}
    files = {f.stem: f.read_text(encoding="utf-8") for f in sorted(HERE.glob("test_*.py")) if not want or f.stem in want}
    if want - files.keys():
        p.error(f"no such file: {', '.join(sorted(want - files.keys()))}")
    shared = [n for n, src in files.items() if OPENS.search(src) and n != "test_core"]
    alone = sorted((n for n in files if n not in shared), key=lambda n: (n != "test_core", -len(files[n])))
    if a.no_database:
        shared, alone = [], [n for n in alone if n != "test_core"]
    jobs = ([shared] if shared else []) + [[n] for n in alone]
    workers = min(a.workers or max(1, min(os.cpu_count() or 1, int((free_gb() - 0.5) / EACH_GB))), len(jobs))
    t, rows = time.monotonic(), []
    with ProcessPoolExecutor(workers) as pool:
        for f in as_completed([pool.submit(run, j) for j in jobs]):
            for r in f.result():
                rows.append(r)
                if r[4]:
                    print(f"── {r[0]}\n{r[4]}", flush=True)
    bad = [r[0] for r in rows if r[4]]
    print("slowest:", ", ".join(f"{n} {s:.1f} s" for n, s, *_ in sorted(rows, key=lambda r: -r[1])[:a.slowest]))
    print(f"{sum(r[2] for r in rows)} tests in {len(rows)} files, {sum(r[3] for r in rows)} skipped, {workers} side by side, {time.monotonic() - t:.1f} s: "
          + (f"FAILED {', '.join(bad)}" if bad else "OK"))
    return 1 if bad else 0


