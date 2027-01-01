"""`session close` does a step when something it reads changed, goes on where it stopped, and says nothing changed when nothing did."""
import os
import shutil
import subprocess
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

from boio_catalog import session
from boio_catalog.session import Step

HERE = Path(__file__).resolve().parent.parent
GIT_BASH = Path("C:/Program Files/Git/bin/bash.exe")      # on Windows a bare `bash` may be WSL's
BASH = str(GIT_BASH) if GIT_BASH.exists() else shutil.which("bash")


class Close(unittest.TestCase):
    """titles → (shown) → search → addresses, on tables that are only counters."""

    def setUp(self):
        self.written, self.state, self.ran, self.fail = Counter(book=1, shown=1, slug=1), {}, [], set()
        self.new = 1                                         # books with no shown title and no address yet
        conn = mock.Mock()
        for name, f in (("get_state", lambda c, k: dict(self.state)), ("set_state", lambda c, k, v: self.state.update(v)),
                        ("counts", lambda c, ts: {t: str(self.written[t]) for t in ts}), ("behind", lambda c, ts: set(ts))):
            p = mock.patch.object(session, name, f)
            p.start()
            self.addCleanup(p.stop)

        def step(name, *writes):
            def go(c):
                self.ran.append(name)
                if name in self.fail:
                    raise RuntimeError("the laptop closed")
                for t in writes:
                    self.written[t] += bool(self.new)
            return go
        self.steps = (Step("titles", step("titles", "shown"), ("book", "shown"), ("shown",)), Step("refresh", step("refresh"), ("book", "shown")),
                      Step("slugs", step("slugs", "slug"), ("book", "slug"), ("slug",)))
        self.close = lambda again=False: (self.ran.clear(), session.close(conn, again, self.steps, say=lambda *_: None), list(self.ran))[1:]

    def test_a_second_close_ends_at_once(self):
        self.assertEqual(self.close(), (True, ["titles", "refresh", "slugs"]))
        self.assertEqual(self.close(), (True, []))
        self.assertEqual(self.close(again=True), (True, ["titles", "refresh", "slugs"]))

    def test_goes_on_where_it_stopped(self):
        self.fail = {"refresh"}
        self.assertEqual(self.close(), (False, ["titles", "refresh"]))
        self.fail = set()
        self.assertEqual(self.close(), (True, ["refresh", "slugs"]))

    def test_what_changed_decides(self):
        self.close()
        self.new = 0
        self.written["shown"] += 1                           # a title said by hand: no address depends on it
        self.assertEqual(self.close(), (True, ["titles", "refresh"]))
        self.written["book"] += 1
        self.assertEqual(self.close(), (True, ["titles", "refresh", "slugs"]))

    def test_changed_code_counts(self):
        self.close()
        with mock.patch.object(session, "code", lambda s: "new"):
            self.assertEqual(self.close(), (True, ["titles", "refresh", "slugs"]))

    def test_the_files_named_are_there(self):
        for s in session.STEPS:
            for f in s.code:
                self.assertTrue((session.HERE / f).resolve().exists(), f)


@unittest.skipUnless(BASH, "no bash")
class Script(unittest.TestCase):
    def test_close_session_sh_is_that_command(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "py").write_text('#!/bin/bash\necho "$*"\nexit 3\n', encoding="utf-8", newline="\n")
            (Path(d) / "close_session.sh").write_bytes((HERE / "close_session.sh").read_bytes().replace(b"\r\n", b"\n"))
            os.chmod(Path(d) / "py", 0o755)
            r = subprocess.run([BASH, f"{Path(d).as_posix()}/close_session.sh", "--again"], env={**os.environ, "PY": "./py"}, capture_output=True, text=True, encoding="utf-8")
        self.assertEqual((r.returncode, r.stdout.strip()), (3, "-m boio_catalog session close --again"))


if __name__ == "__main__":
    unittest.main()
