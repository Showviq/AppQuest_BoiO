# Covers and photos

For anybody who fetches, serves, blocks or removes a picture. The method for Rokomari's mark: [cover-marks](cover-marks.md). Sending them to the live site: [release-catalog](../operations/release-catalog.md).

## Covers

We show small copies from our own storage, never a full-size file and never a store's address.

**Which wins:** the publisher's own, then Open Library's, then Rokomari's, within the best level of [editions](editions.md).

1. `covers mirror` fetches each cover once, popular books first, and keeps two WebP copies (128 and 256 wide), named by the checksum of the picture (`clean.cover_file`).
2. `covers apply` ties them to editions (`catalog.cover.file`).
3. `covers stats` counts; `covers serve` builds the folder to serve; `covers push` sends it.

For books without a cover: `rokomari-bg pages DIR --limit N` reads their Rokomari pages (5 seconds each, Bangla first, the first refusal ends it), `rokomari-bg covers` ties each picture to its edition, then steps 1 and 2.

In a worktree set `COVER_DIR` to the main checkout's `.data/covers`; the other folders are found beside it. `covers ol` copies Open Library's from the bulk files, gently, over days; beside `close_session.sh` always with `--no-apply`.

**Not a cover:** a file that does not open, a side under 80 pixels, a blank picture, a shape outside 1.1 to 2.2 (height by width), one picture on five or more books, Rokomari's blank blue book (known by its look: `covers blanks`), and a **photo of several volumes**: a box, spines or volumes side by side. A front cover that says "১-৩ খণ্ড একত্রে" is one. Nor is a **photo of a standing book**, seen from the side with its spine.

- **Wider than tall:** refused as a banner, unless its address is on the short list `covers.LANDSCAPE`, added after a look. It is framed upright, never turned or cropped. A square one from Open Library is kept the same way; a shop's square picture is a logo.
- `rejected` with a note (wrong book, tilted, a photo) drops a cover for good; back to `ok` undoes it.
- **A confirmed wrong cover:** approve the report at `/staff/review`, or answer it as the curator; then `desk intake`. Without a report, set the picture to `rejected`.

### Rokomari's covers

Rokomari allows showing its covers **without** its mark. **None is ever handed out with the mark.** For any other shop, a mark needs that shop's permission first; without it nothing is removed or cropped.

- `covers mirror` takes the mark off before the cover counts as stored. When it fails the cover waits as `error`. Under a solid white band nothing is left: `rejected`.
- `covers serve` leaves out a Rokomari cover without a clean copy and names it; `covers push` stops; `covers treat` makes the missing ones.
- The check does not see whether the mark is really gone. **Look at a sample every time.**

### Folders never to delete

| Folder in `.data/` | Why |
|---|---|
| `covers_original` | Rokomari's own files: a better method needs them, and our small copies cannot give them back |
| `cover_marks` | the measured marks |
| `covers_recovered` | the clean copies; `_to_check.csv` in it lists doubtful ones |
| `covers` | our copies of everything |

`covers_serve…` is made by `covers serve` and can be made again. Measured marks and sheets are pictures of a shop's logo: they stay out of the repository.

### Rights and removal

- **A rights holder asks:** staff confirm who asks, then every stored cover of the editions that show it is blocked (`cover_block`), whatever its source, and no later source fills that edition again. Decided by people only.
- `covers takedown publisher|work|url|site VALUE --reason "…" [--yes]` removes covers from the catalog and our storage, and keeps every later fetch from bringing them back. `covers push` then removes them from the live storage. `covers restore ID` undoes it.
- `covers hide …`, the same words, is for a cover **we** choose not to show: no page shows it, its files stay, and `covers restore ID` with `covers apply` shows it again. A rights holder's later takedown takes its files too.
- **Sexual imagery is no cover here**, whatever the book's type: nudity, bare bodies in an embrace, underwear, a bare torso as the picture, a bed scene. `covers hide url URL --reason "sexual imagery"`, for every address of the picture; the book
  then shows another cover of its own, or the plain cloth one. A dressed couple, a drawn couple, a face, medicine and classical art on a book of art stay. A popular Bangla book, or one by a well-known writer, keeps its cover unless it is very explicit: a drawn, painted or carved figure stays. After an import look at the covers of its controversial books and its romances.
- A cover never stands in an ad or a paid place without the publisher's consent.
- Where a picture came from: `clean.cover_file`, and for people `.data/covers-sources.csv` (`covers sources`).

## Author photos

`covers photos --top N` fetches Wikidata portraits, cut to a square around the face.

- Public domain and CC0 show. CC BY and CC BY-SA show with a © link to the Commons page, **only for people who have died** (`enrich.CREDIT_LICENSE`). Other licences and living people are stored, not shown.
- A publisher's own photo shows for a living author. A site's author is ours when exactly one person credited at that house has the same name.
