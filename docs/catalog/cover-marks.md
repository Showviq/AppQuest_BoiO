# Rokomari's watermark: how it comes off

Read this when covers from Rokomari came in, or a new kind of mark shows up. All else about covers: [covers](covers.md).
For Rokomari's covers only: Rokomari allowed showing them without its mark. Another shop's mark needs that shop's permission first.
The repository is public: measured marks and sheets are pictures of a shop's logo and stay in `.data/`.

## New covers (every import)
1. `covers mirror` fetches each cover, keeps Rokomari's own file in `covers_original`, takes the mark off and stores the 128 and 256 copies in
   `covers_recovered`. In a worktree set `COVER_DIR` to the main checkout's `.data/covers`. A 403 or 429 stops the shop for that run: do not work around it.
2. `covers treat` does the ones that were missed. `covers serve` and `covers push` leave out or stop at covers without a clean copy.
3. **Look**, every time. The flags are not enough: a mark nobody has measured gets no flag.
   - `python -m boio_catalog.cover_marks_learn sheet --flag any`: 48 random covers, before and after. Again with `--flag none` and `--flag doubt`.
   - `... sheet --flag any --rows 150:215`: the web address, larger.
   - Look for: a mark still there, a dark or light ghost of its letters, a smeared real letter, a blurred spot where the logo was.
4. All clean: done. The same leftover on several covers: a new kind of mark, below. A white band over the picture (`solid`) cannot be undone, and an outline printed solid hides the picture too: set the cover to `rejected` by hand.

## Why it works
The mark is see-through and always the same drawing at the same place: `shown = (1 - a) * picture + b`, with a (strength) and b (colour) per pixel.
Measured once over many covers, it is subtracted and the picture below comes back. Per cover:
find it (does the fine detail fit the drawing?) → fit its strength here, which varies along the mark → subtract → measure what is left and take that off too →
fill in only pixels the mark hides almost fully → **undo the step if the mark did not get weaker**.

## A new kind of mark
All commands: `python -m boio_catalog.cover_marks_learn …`. They write to `.data/cover_marks/work` and change no cover and no mark in use.
1. `find --size 185x265 --rows 153:265 --pool all --without strip,corner` groups covers that share a drawing. Keep the text line out of the rows, or it
   decides the groups. A book series or a common layout forms a group too: look at the sheet before believing one.
2. `learn NAME --size … --rows … --seeds KEY,KEY,KEY,KEY` with keys that `find` printed, on plain covers. The rows and columns must hold the whole mark.
   `--wide 41` for a band, `13` for filled letters: only edges are seen by themselves, flat parts stay behind without it.
3. Look at `learn-NAME.png`; covers it did not learn from come first.
4. `test NAME` stamps the mark on pictures without it, takes it off and compares. Right: "taken off" well under "painted over", "made worse" 0%, "found" over 90%.
   It only checks the pixels that were measured, so it does not replace step 3.
5. Copy the file to `.data/cover_marks`, name it in `cover_marks.py` (`Marks.FILES`, and where `_known` tries it), run the catalog tests, treat 50 covers
   into another folder and look. Only then the rest:
   `covers treat --again FOLDER --size 185x265 --without strip,corner` writes only covers with a mark not found before. Look, then `covers treat --swap FOLDER`, which
   keeps the old files. Names stay the same, so the CDN needs an invalidation.

## Mistakes made once
- Working on our small copies: shrinking blurs the mark and it no longer fits. Always Rokomari's own file; never delete `covers_original`.
- One strength for all covers: too much on some, too little on others.
- Painting the mark over: that was the smudged first set (`covers_clean`).
- Taking a real letter for the logo: হা was erased. A letter has far more contrast than the logo, so such a place is left alone.
- Two marks on one cover: after one comes off, look for the other.
- Trusting the flags: diagonal marks shifted by 1 or 2 pixels, and a band with dark letters, went unnoticed on several thousand 185x265 covers.
- Other shops as a source of clean covers: 9 of 200. Most show Rokomari's picture.
