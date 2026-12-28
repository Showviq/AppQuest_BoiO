"""close_session.sh goes on where it stopped, for the last change it began with and no other."""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
GIT_BASH = Path("C:/Program Files/Git/bin/bash.exe")      # on Windows a bare `bash` may be WSL's
BASH = str(GIT_BASH) if GIT_BASH.exists() else shutil.which("bash")

# stands in for python: names the last change, notes each step it is asked for, fails at the one named in ./fail
FAKE = """#!/bin/bash
case "$*" in *desk.change_set*) cat live; exit;; esac
echo "$*" >> calls
if [ -s fail ] && [[ "$*" == *"$(cat fail)"* ]]; then echo broken; exit 1; fi
echo ok
"""


@unittest.skipUnless(BASH, "no bash")
class CloseSession(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        (self.dir / "py").write_text(FAKE, encoding="utf-8", newline="\n")
        (self.dir / "close_session.sh").write_bytes((HERE / "close_session.sh").read_bytes().replace(b"\r\n", b"\n"))
        os.chmod(self.dir / "py", 0o755)
        self.put("live", "1")

    def put(self, name, text):
        (self.dir / name).write_text(text + "\n" if text else "", encoding="utf-8", newline="\n")

    def go(self, *args):
        self.put("calls", "")
        r = subprocess.run([BASH, "close_session.sh", *args], cwd=self.dir, env={**os.environ, "PY": "./py", "AFTER_LOGS": "logs"},
                           capture_output=True, text=True, encoding="utf-8")
        return r.returncode, (self.dir / "calls").read_text(encoding="utf-8").splitlines()

    def test_goes_on_where_it_stopped(self):
        code, every = self.go()
        self.assertEqual((code, len(every)), (0, 9))
        self.put("fail", "pieces apply")
        code, first = self.go()
        self.assertEqual((code, first), (1, every[:3]))
        self.put("fail", "")
        self.assertEqual(self.go(), (0, every[2:]))
        self.assertEqual(self.go(), (0, every))                 # finished: from the top again

    def test_another_change_or_asked_for_starts_again(self):
        self.put("fail", "refresh_serving")
        code, calls = self.go()
        self.assertEqual((code, len(calls)), (1, 8))           # no `ref books` on an old search view
        self.assertEqual(len(self.go("--again")[1]), 8)
        self.put("live", "2")
        self.assertEqual(len(self.go()[1]), 8)


if __name__ == "__main__":
    unittest.main()
