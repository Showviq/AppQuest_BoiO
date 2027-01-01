# Checking a random 40 before a load (docs/catalog/imports.md)

The file you are given holds 40 lines drawn at random from foreign books about to be added to a Bangla book catalog (tab separated:
number, title, writer(s), first year, language first written in, original title, Open Library page).

For each line: is it a real, separate book (not a box set, omnibus, later selection, study guide, course book, single short story, colouring
book, magazine; an original novel set in a film's or game's world is fine)? Is it by the writer(s) shown, with no cover-credited co-writer
missing (illustrators, translators, editors do not count; a pen name or house name as printed on the cover is right)? Is the title its usual
English title? Is the first language right? Is the year (when given) the year of first publication (one year off is fine; no year is no
fault)? Use your own knowledge first, WebSearch for anything you are not certain of (never put anything about this project in a search).
Open Library is the source being checked, so it proves nothing.

Also check for every line whether we already hold it, read only:

    docker exec -i boio-catalog-db psql -U boio -d boio_catalog -At -c "select w.title, w.orig_title, s.authors from catalog.work w join serving.book_search s on s.work_id=w.id where w.title ilike '%title words%' or w.orig_title ilike '%title words%' or s.authors ilike '%surname%' limit 40"

Names and titles may be in Bangla letters, translated by meaning, or under a pen name; another book of the same title by somebody else is
no match. Write nothing to the database and change no files.

Report a line for every WRONG entry (number, title, what is wrong, how you know), a line for every doubtful one, then "right: N of 40". Be
strict and do not soften.
