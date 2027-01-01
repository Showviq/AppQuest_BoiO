#!/bin/bash
# The end of a session of corrections (desk.py) or new records (core_import.py): `python -m boio_catalog session close` (boio_catalog/session.py).
# Only what changed is done again, and a run that stopped goes on where it failed. --again: every step.
# Our own books (ref.book), before `verify export`: `python -m boio_catalog session books`.
cd "$(dirname "$0")" || exit 1
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")      # a worktree uses the main checkout's Python
for p in "$PY" .venv/Scripts/python .venv/bin/python "$main/catalog/.venv/Scripts/python" "$main/catalog/.venv/bin/python"; do [ -n "$p" ] && command -v "$p" >/dev/null && PY=$p && break; done
export PYTHONIOENCODING=utf-8
exec "$PY" -m boio_catalog session close "$@"
