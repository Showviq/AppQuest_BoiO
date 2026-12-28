#!/bin/bash
# The steps after `build`, one after another; stops at the first failure. Logs: ../.data/catalog/verify/after. About 12 minutes.
export PGOPTIONS="-c max_parallel_workers_per_gather=0"; PY="L:/LEARNING/Learning CS/blink-app-quest/catalog/.venv/Scripts/python"; export PYTHONIOENCODING=utf-8
L=../.data/catalog/verify/after; mkdir -p $L
run(){ n=$1; shift; s=$(date +%s); "$PY" -m boio_catalog "$@" > $L/$n.log 2>&1; r=$?; echo "$n exit $r $(( $(date +%s)-s ))s | $(tail -1 $L/$n.log | cut -c1-200)"; [ $r = 0 ] || exit 1; }
run slugs slugs; run series series; run enrich enrich apply; run genres genres apply --tag rule:genres-1
run pieces pieces apply --tag wd:pieces-4; run trivia trivia apply --tag wd:trivia-3
run link ref link; run booklists ref booklists --apply
"$PY" -m boio_catalog.titles apply > $L/titles.log 2>&1; r=$?; echo "titles $r $(tail -1 $L/titles.log | cut -c1-200)"; [ $r = 0 ] || exit 1
"$PY" -c "from boio_catalog.build import refresh_serving as r; from boio_catalog.db import connect; c=connect(); r(c); c.commit(); print(1)" > $L/refresh.log 2>&1; echo "refresh $? $(tail -1 $L/refresh.log)"
run books ref books --apply
