#!/bin/bash
# The end of a session of corrections (desk.py) or new records (core_import.py): new addresses, categories, shown titles, then search, once for
# all of it. Stops at the first failure. Logs: ../.data/catalog/verify/after. About 10 minutes.
# Stopped halfway (a lock, a closed laptop): run it again and it goes on with the step that failed, as long as nothing was changed
# in between. `bash close_session.sh --again` does all of them.
export PGOPTIONS="-c max_parallel_workers_per_gather=0"; PY="${PY:-L:/LEARNING/Learning CS/blink-app-quest/catalog/.venv/Scripts/python}"; export PYTHONIOENCODING=utf-8
L=${AFTER_LOGS:-../.data/catalog/verify/after}; mkdir -p "$L"
build=$("$PY" -c "from boio_catalog.db import connect; print(connect().execute('SELECT coalesce(max(id), 0) FROM desk.change_set').fetchone()[0])") || { echo "the database does not answer"; exit 1; }
[ "$1" = --again ] && rm -f "$L/done"
[ "$(head -1 "$L/done" 2>/dev/null)" = "$build" ] || echo "$build" > "$L/done"      # first line: the last change these steps belong to
step(){ n=$1; shift
  if grep -qx "$n" "$L/done"; then echo "$n done before"; return; fi
  s=$(date +%s); "$PY" "$@" > "$L/$n.log" 2>&1; r=$?; echo "$n exit $r $(( $(date +%s)-s ))s | $(tail -n 1 "$L/$n.log" | cut -c1-200)"
  [ $r = 0 ] || exit 1
  echo "$n" >> "$L/done"; }
run(){ n=$1; shift; step "$n" -m boio_catalog "$@"; }
run slugs slugs; run genres genres apply --tag rule:genres-1
run pieces pieces apply --tag wd:pieces-4; run trivia trivia apply --tag wd:trivia-3
run link ref link; run booklists ref booklists --apply
step titles -m boio_catalog.titles apply
step refresh -c "from boio_catalog.build import refresh_serving as r; from boio_catalog.db import connect; c=connect(); r(c); c.commit(); print(1)"
run books ref books --apply
rm -f "$L/done"      # finished: the next run starts from the top
