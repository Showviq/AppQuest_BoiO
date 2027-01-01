"""Takes the see-through "rokomari.com" mark off a Rokomari cover (D-061, docs/catalog/covers.md "Covers").

    clean_cover(picture) -> Result(picture, marks, left, flag)

Only for Rokomari's covers: Rokomari has allowed showing them without its mark, no other shop has.
A mark is a fixed drawing at a fixed place. How strong it is and which colour it has was measured for each pixel over thousands
of covers (2026-12-25). Here each known mark is looked for, its strength on this cover is fitted, and it is subtracted: the picture
below comes back. Only where the mark hides nearly everything is the picture filled in from around it.

The measured marks are pictures of a shop's logo, so they are not in this public repository: they lie in `.data/cover_marks`.
Works on Rokomari's own file, never on our small copy: shrinking blurs the mark and it no longer fits.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

SIZES = {260: 372, 185: 265, 112: 160}   # width: height of the shop's own sizes; others go through _odd
LINES = {260: 4, 185: 4, 112: 4}         # up to this many versions of the text line per size
CLEAR = .2                               # a mark that still fits better than this afterwards may still show
# Diagonal marks on 185x265 covers. 0 and 1: the shop's Bangla name as an outline, 2: a grey band with its web address, 3 and 4: the band with
# dark letters, 5: the outline at another angle, 6: outline 0 one and a half pixels
# lower. The shop did not always put the outline at the same place (measured 2026-12-29 over 260 covers),
# and one pixel beside it a thin line no longer fits: (down, right) from the measured place.
STRIPS = 7
STRIP_PLACES = {0: ((0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (1, 2), (2, 2), (-1, -1), (-1, -2), (-2, -2))}
STRIP_FAINT = .15                        # pictures without the mark fit up to about .12
# The outline also lies anywhere on the cover, in three drawings (2026-12-30): 0, 7 a little larger, 8 steeper. Being found by chance is
# much easier over a whole cover, so size of the match, fit and edges are weighed together (_anywhere): of 3,271 covers 3 reach
# this with the drawings mirrored, which no cover carries.
OUTLINES = (0, 7, 8)
BANDS = (2, 3, 4, 9, 10)                 # the name on a grey band; 9 and 10: drawing 4 smaller, higher on the cover
SURE = 1.7
STRONG = 3.5                             # some covers carry it this many times stronger
BOLD = slice(160, 212)                   # rows of the bolder web address on a 260x372 cover


@dataclass
class Result:
    picture: np.ndarray
    marks: list[str]    # what was found: "line0 0.72>0.05" (fit before > after), "corner kept" (tried, did not get weaker, undone)
    left: float         # the worst fit left
    flag: str           # "" | none: no mark found | doubt: one may still show | solid: a white band hides the picture, nothing to recover


class Marks:
    """The measured marks. a: how much of the picture the mark hides, b: the colour it adds, M: where it is."""

    FILES = ("line260", "line185", "line112", "corner260", "corner185", *(f"strip{i}" for i in range(11)), "bold260", "solid112")

    def __init__(self, folder: Path):
        gone = [n for n in self.FILES if not (Path(folder) / f"m_{n}.npz").exists()]
        if gone:
            raise FileNotFoundError(f"the measured marks are not in {folder}: {', '.join(gone)}")
        m = {}
        for n in self.FILES:
            with np.load(Path(folder) / f"m_{n}.npz") as z:
                m[n] = {k: z[k] for k in z.files}
        self.line = {w: m[f"line{w}"] for w in SIZES}
        self.corner = {w: m[f"corner{w}"] for w in (260, 185)}
        self.strips = [m[f"strip{i}"] for i in range(11)]
        self.outlines = {i: _drawing(m[f"strip{i}"]) for i in OUTLINES}
        self.bold, self.solid = m["bold260"], m["solid112"]
        self.disc = {(w, i): _disc(self.line[w][f"a{i}"]) for w in SIZES for i in range(LINES[w]) if f"a{i}" in self.line[w]}


# ───────────── picture helpers (Y, Cr, Cb as floats) ─────────────

def _ycc(rgb):
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb).astype(np.float32)


def _rgb(y):
    return cv2.cvtColor(np.clip(y + .5, 0, 255).astype(np.uint8), cv2.COLOR_YCrCb2RGB)


def _blur(z, s):
    return cv2.GaussianBlur(z, (0, 0), s, borderType=cv2.BORDER_REFLECT)


def _wider(M):
    return cv2.dilate(M.astype(np.uint8), np.ones((3, 3), np.uint8))


def _fill(y, hidden, radius=3):
    return _ycc(cv2.inpaint(_rgb(y), hidden.astype(np.uint8), radius, cv2.INPAINT_TELEA))


def _around(y, M, s):
    """The picture guessed from outside the mark M, and how plain it is there."""
    w = (~M).astype(np.float32)
    m = v = seen = None
    for f in (1, 2.5, 6):   # the nearest clean picture first; wider only where there is none
        n = _blur(w, s * f)
        k = np.clip((n - .004) / .02, 0, 1)
        n = n + 1e-9
        mm = np.stack([_blur(y[..., c] * w, s * f) / n for c in range(3)], -1)
        vv = _blur(y[..., 0] ** 2 * w, s * f) / n - mm[..., 0] ** 2
        if m is None:
            m, v, seen = mm, vv, k
        else:
            m = m * seen[..., None] + mm * (1 - seen[..., None])
            v = v * seen + vv * (1 - seen)
            seen = seen + (1 - seen) * k
    return m, np.sqrt(np.maximum(v, 0))


# ───────────── is the mark here? ─────────────

def _detail(g, k):
    g = g.astype(np.float32)
    return g - cv2.medianBlur(g.astype(np.uint8), k).astype(np.float32)


def _ncc(h, t, m, c=25):
    h, t = np.clip(h, -c, c)[m], np.clip(t, -c, c)[m]
    h, t = h - h.mean(), t - t.mean()
    return float((h * t).sum() / np.sqrt((h ** 2).sum() * (t ** 2).sum() + 1e-3))


def _match(y, a, b, M, k):
    """How well the fine detail here fits the mark as it would look on this ground, how visible the mark would be, how busy the picture is."""
    ground, _ = _around(y, M, 4)
    look = (1 - a[..., 0]) * ground[..., 0] + b[..., 0]
    e = _wider(M) > 0
    h, r = _detail(np.clip(y[..., 0], 0, 255), k), _detail(np.clip(look, 0, 255), k)
    return _ncc(h, r, e), float(np.abs(r[e]).mean()), float(np.abs(h[e]).mean())


def _edges_left(y, a, b):
    """The steps along the mark's own edges after subtracting it, over those before. Under 1.1 or so the mark is there; where it is
    not, subtracting draws its edges into the picture. Its solid letter does not count: too little of the picture is left there."""
    e = np.abs(a) + np.abs(b) / 255 * .5
    solid = _wider(a[..., 0] > .62) > 0
    wx, wy = np.abs(np.diff(e, axis=1))[:-1], np.abs(np.diff(e, axis=0))[:, :-1]
    wx[(solid[:, 1:] | solid[:, :-1])[:-1]] = 0
    wy[(solid[1:] | solid[:-1])[:, :-1]] = 0

    def steps(z):
        x, v = np.minimum(np.abs(np.diff(z, axis=1))[:-1], 30) * wx, np.minimum(np.abs(np.diff(z, axis=0))[:, :-1], 30) * wy
        return float(((x + v).sum((0, 1)) * (1, 2, 2)).sum())
    return min(steps(np.clip(_subtract(y, a, b, g), 0, 255)) for g in (.8, .9, 1, 1.1, 1.2)) / (steps(y) + 1e-3)


def _drawing(S):
    """An outline cut to its own size: (a, b, M, how its light and its colours look on dark, middle and light ground)."""
    rows, cols = np.where(S["M"].any(1))[0], np.where(S["M"].any(0))[0]
    q = slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1)
    M = S["M"][q]
    a, b = (np.where(M[..., None], S[k][q], 0).astype(np.float32) for k in "ab")

    def fine(z):
        return (z - _blur(z, 2.5)).astype(np.float32)
    return a, b, M, [fine(b[..., 0] - a[..., 0] * g) for g in (40, 128, 225)], [fine(b[..., c] - a[..., c] * 128) for c in (1, 2)]


def _anywhere(y, marks: Marks, text: slice):
    """The outline wherever it lies on the cover: (kind, fit, window, a, b, M), or None. text: rows of the text line, not looked at."""
    pad, seen, best = 100, [], (SURE, None)
    for c, lim in ((0, 14), (1, 8), (2, 8)):
        h = np.clip(_detail(np.clip(y[..., c], 0, 255), 9), -lim, lim).astype(np.float32)
        h[text] = 0
        seen.append(np.pad(h, pad))
    for j, (a, b, M, light, colour) in marks.outlines.items():
        q = np.max([cv2.matchTemplate(seen[0], t, cv2.TM_CCOEFF_NORMED) for t in light], 0)
        q = np.nan_to_num(q + .7 * sum(cv2.matchTemplate(seen[c + 1], t, cv2.TM_CCOEFF_NORMED) for c, t in enumerate(colour)), posinf=0, neginf=0)
        top, (x, v) = cv2.minMaxLoc(q)[1::2]
        near = []
        for dy, dx in ((dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)):
            t, l = v - pad + dy, x - pad + dx
            win = slice(max(0, t), min(y.shape[0], t + M.shape[0])), slice(max(0, l), min(y.shape[1], l + M.shape[1]))
            cut = slice(win[0].start - t, win[0].stop - t), slice(win[1].start - l, win[1].stop - l)
            if M[cut].sum() >= 300:
                near.append((_match(y[win], a[cut], b[cut], M[cut], 7)[0], win, a[cut], b[cut], M[cut]))
        if near:
            fit = max(near, key=lambda n: n[0])
            sure = (top / (q.std() + 1e-6) / 10 + 4 * fit[0] + 4 * (1.1 - min(_edges_left(y[fit[1]], *fit[2:4]), 1.5))
                    - max(0, 1500 - fit[4].sum()) / 1000)   # half off the cover: little to go by
            if sure > best[0]:
                best = sure, (j, *fit)
    return best[1]


def _disc(a):
    """The round logo at the head of a text line, a filled blob about as wide as high: (window, distance from its middle, radius)."""
    d = (cv2.GaussianBlur((a[..., 0] > .12).astype(np.float32), (0, 0), .6) > .5).astype(np.uint8)
    n, _, st, _ = cv2.connectedComponentsWithStats(d)
    c = [(st[i, 4], i) for i in range(1, n)
         if .8 < st[i, 2] / st[i, 3] < 1.25 and st[i, 4] > .68 * st[i, 2] * st[i, 3] and st[i, 2] >= 10 and st[i, 0] < 80]
    if not c:
        return None
    x, y, w, h, _ = st[max(c)[1]]
    cx, cy, r = x + (w - 1) / 2, y + (h - 1) / 2, (w + h) / 4
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    half = int(r) + 8
    win = (slice(max(0, int(cy) - half), int(cy) + half + 1), slice(max(0, int(cx) - half), int(cx) + half + 1))
    return win, np.hypot(xx - cx, yy - cy)[win], r


# ───────────── taking it off ─────────────

def _subtract(y, a, b, g):
    return (y - b * g) / (1 - np.clip(a * g, 0, .95))


def _remove(y, a, b, M, solid=.8, s=12):
    """Fits the strength here (it varies smoothly), subtracts, and fills in only what the mark hides (a > solid)."""
    e = a[..., 0] + np.abs(b[..., 0]) / 255 * .5
    ex, ey = np.abs(np.diff(e, axis=1))[:-1], np.abs(np.diff(e, axis=0))[:, :-1]

    def edges_left(z):   # the right strength leaves no step along the mark's edges
        return np.minimum(np.abs(np.diff(z, axis=1))[:-1], 40) * ex + np.minimum(np.abs(np.diff(z, axis=0))[:, :-1], 40) * ey
    G = np.arange(.6, 1.36, .05)
    C = np.stack([cv2.GaussianBlur(edges_left(_subtract(y, a, b, g)[..., 0]), (0, 0), s) for g in G])
    g0 = G[C.sum((1, 2)).argmin()]
    C = C + (.03 * C.mean((0,))[None] + 1e-3) * (((G - g0) / .1) ** 2)[:, None, None]
    g = cv2.GaussianBlur(np.pad(G[C.argmin(0)], ((0, 1), (0, 1)), mode="edge").astype(np.float32), (0, 0), s / 2)[..., None]
    z = np.clip(_subtract(y, a, b, g), 0, 255)
    # thin leftovers along the mark's edges: only small steps are smoothed, the picture's own lines stay
    lap = sum(np.abs(cv2.Laplacian(q.astype(np.float32), cv2.CV_32F)) / d for q, d in ((a[..., 0], 1), (b[..., 0], 255)))
    k = np.clip(cv2.GaussianBlur(lap * 4, (0, 0), .7), 0, 1)[..., None]
    d = z - np.stack([cv2.medianBlur(z[..., c].astype(np.uint8), 5) for c in range(3)], -1).astype(np.float32)
    z = z - k * np.exp(-(d / 14) ** 2) * d
    hidden = (a[..., 0] > solid) & M
    if hidden.any():
        z = _fill(z, hidden)
    o = y.copy()
    o[M] = z[M]
    return o


def _remove_disc(y, a, b, M, rr, r, solid=.55, rim=1.1):
    """A round logo: a smooth fill on plain ground, else subtracted, with its solid letter and rim filled in (rim=0: subtracted too,
    better on busy artwork, where a filled rim shows as a ring)."""
    yy, xx = np.mgrid[0:y.shape[0], 0:y.shape[1]]
    ring, disc = (rr > r + 2) & (rr < r + 6), rr < r + 1.6

    def plane(m):
        return np.c_[xx[m], yy[m], np.ones(m.sum())].astype(np.float64)
    src = y[ring]
    keep = np.ones(len(src), bool)
    for _ in range(3):
        P = np.linalg.lstsq(plane(ring)[keep], src[keep], rcond=None)[0]
        e = np.abs(src - plane(ring) @ P).max(1)
        keep = e <= max(4, np.percentile(e, 85))
    o = _remove(y, a, b, M, solid=2)
    # plain outside AND, once subtracted, plain inside: never paint over artwork that only the inside has
    inside, letter = np.abs(o[disc] - plane(disc) @ P)[..., 0], (a[..., 0] > solid)[disc]
    if np.percentile(e, 88) < 9 and np.percentile(inside[~letter], 93) < 16:
        f = plane(disc) @ P
        f[:, 0] += np.random.default_rng(0).normal(0, min(2.5, e[keep].std()), len(f))   # a little grain: a flat patch shows
        o[disc] = f
        return np.clip(o, 0, 255)
    z = _fill(o, ((a[..., 0] > solid) | (np.abs(rr - r) < rim)) & disc)
    o[disc] = z[disc]
    return o


def _polish(z, a, b, M, near=14, fill=.9):
    """After subtracting: what is left of the letters is measured section by section and taken off too (either sign), then on calm
    ground the untouched picture between the strokes settles the thin strokes."""
    def fine(g):
        return g - _blur(g, 2.2)
    z = z.copy()
    al = a[..., 0].astype(np.float32)
    t, e = fine(al), _wider(M).astype(np.float32)
    for _ in range(3):
        for c in range(3):
            tt = t if c == 0 else fine(cv2.GaussianBlur(al, (0, 0), .8))
            h, lim = fine(z[..., c].astype(np.float32)), 22 if c == 0 else 14
            w = e * np.exp(-(cv2.GaussianBlur(np.abs(h), (0, 0), 1.5) / 9) ** 2)   # calm places decide
            k = _blur((w * np.clip(h, -lim, lim) * tt).astype(np.float32), near) / (_blur((w * tt * tt).astype(np.float32), near) + 4e-4)
            z[..., c] -= np.clip(k, -70, 70) * al * M
    z = np.clip(z, 0, 255)
    core = M & (al > .06)
    ground, q = _around(z, core, 1.6)
    d = z - ground
    calm = np.exp(-(q / 6.5) ** 2) * np.exp(-(cv2.GaussianBlur(np.abs(d[..., 0]).astype(np.float32), (0, 0), .8) / 15) ** 2)
    w = (fill * calm * core)[..., None]
    o = z - w * d
    o[..., 0] += np.random.default_rng(1).normal(0, 1, q.shape) * np.minimum(q, 3) * .6 * w[..., 0]
    return np.clip(o, 0, 255)


def _remove_line(z, a, b, M, solid=.68):
    o = _remove(z, a, b, M, solid)
    p = _polish(o, a, b, M)
    o[M] = p[M]
    return o


# ───────────── one cover ─────────────

def _strip_at(marks: Marks, j: int, down=0, right=0):
    """Diagonal mark j moved from its measured place: (j, window, a, b, M); what falls off the cover is cut."""
    S = marks.strips[j]
    y0, x0 = int(S["y0"]) + down, int(S["x0"]) + right
    h, w = min(S["M"].shape[0], 265 - y0), min(S["M"].shape[1], 185 - x0)
    return j, (slice(y0, y0 + h), slice(x0, x0 + w)), S["a"][:h, :w], S["b"][:h, :w], S["M"][:h, :w]


def kinds_off(marks: list[str]) -> set[str]:
    """The kinds of mark that came off: {"line", "strip"}. One that was tried and undone does not count."""
    return {m.split()[0].rstrip("0123456789") for m in marks if "kept" not in m}


def _known(img, marks: Marks, thr=.22):
    """The marks of the shop's own three sizes, at their places. thr: how well the text line must fit."""
    y, w, did = _ycc(img), img.shape[1], []

    def step(name, win, a, b, M, off, thr, k):
        s, seen, _ = _match(y[win], a, b, M, k)
        if s < thr or seen < (.35 if name != "logo" else .15):   # too faint on this ground to see: leave it alone
            return False
        o = off(y[win])
        s2 = _match(o, a, b, M, k)[0]
        if s2 > s * .75:   # it did not get weaker: undo
            did.append(name + " kept")
            return False
        y[win] = o
        did.append(f"{name} {s:.2f}>{s2:.2f}")
        return True

    L = marks.line[w]
    win = (slice(int(L["y0"]), int(L["y1"])), slice(None))
    i = max((_match(y[win], L[f"a{i}"], L[f"b{i}"], L[f"M{i}"], 7)[0], i) for i in range(LINES[w]) if f"a{i}" in L)[1]
    a, b, M = L[f"a{i}"], L[f"b{i}"], L[f"M{i}"].copy()
    if q := marks.disc[w, i]:
        M[q[0]] &= q[1] > q[2] + 1.8   # the logo is taken off on its own, below
    found = step(f"line{i}", win, a, b, M, lambda z: _remove_line(z, a, b, M), thr, 7)

    # the small logo on its own: on white it is the only part that shows
    best = None
    for (ww, j), q in marks.disc.items():
        if ww != w or q is None or (found and j != i):   # the text says which logo it is
            continue
        v = (slice(win[0].start + q[0][0].start, win[0].start + q[0][0].stop), q[0][1])
        a2, b2, m2 = L[f"a{j}"][q[0]], L[f"b{j}"][q[0]], q[1] < q[2] + 1.8
        if y[v].shape != a2.shape:
            continue
        s, seen, got = _match(y[v], a2, b2, m2, 9)
        if best is None or s > best[0]:
            best = (s, seen, got, v, a2, b2, m2, q)
    if best:
        s, seen, got, v, a2, b2, m2, q = best
        calm = got < 2.2 * seen + 2   # real letters have far more contrast than the logo would
        if (found and s > .12 and (thr > .2 or calm)) or (s > .5 and calm):
            step("logo", v, a2, b2, m2, lambda z: _remove_disc(z, a2, b2, m2, q[1], q[2]), .12, 9)

    if w in marks.corner:
        C = marks.corner[w]
        step("corner", (slice(int(C["y0"]), None), slice(int(C["x0"]), None)), C["a"], C["b"], C["M"],
             lambda z: _remove_disc(z, C["a"], C["b"], C["M"], C["rr"], float(C["r"])), .4, 9)
        v = y[int(C["y0"]):, int(C["x0"]):]
        # on busy artwork it fits less well (.15-.4); there its edges tell it from a round thing in the picture
        if w == 185 and not any(d.startswith("corner") for d in did) and _edges_left(v, C["a"], C["b"]) < 1.28:
            step("corner", (slice(int(C["y0"]), None), slice(int(C["x0"]), None)), C["a"], C["b"], C["M"],
                 lambda z: _remove_disc(z, C["a"], C["b"], C["M"], C["rr"], float(C["r"]), rim=0), .15, 9)
    if w == 185:
        def strip(tries, thr):
            best = max((_match(y[v], a, b, M, 7)[0], j, n) for n, (j, v, a, b, M) in enumerate(tries))
            j, v, a, b, M = tries[best[2]]
            step(f"strip{j}", v, a, b, M, lambda z: _remove(z, a, b, M), thr, 7)
        strip([_strip_at(marks, j) for j in range(3)], .25)
        if not any(d.startswith("strip") for d in did):   # the rarer kinds and places, and fainter ones
            strip([_strip_at(marks, j, *at) for j in range(STRIPS) for at in STRIP_PLACES.get(j, ((0, 0),))], STRIP_FAINT)
        if "strip" not in kinds_off(did):   # a band on busy or white ground hardly fits, but its edges go when it is subtracted
            bands = [(_match(y[v], a, b, M, 7)[0], j) for j, v, a, b, M in (_strip_at(marks, j) for j in BANDS) if _edges_left(y[v], a * M[..., None], b * M[..., None]) < 1.1]
            if bands and max(bands)[0] > .08:
                strip([_strip_at(marks, max(bands)[1])], .08)
        if "strip" not in kinds_off(did) and (at := _anywhere(y, marks, slice(116, 149))):
            j, fit, v, a, b, M = at
            tried = [d for d in did if d.startswith("strip")]
            for g in (1, STRONG):
                if step(f"strip{j}", v, a * g, b * g, M, lambda z: _remove(z, a * g, b * g, M), 0, 7):
                    did[:] = [d for d in did if d not in tried and d != f"strip{j} kept"]
                    break
    return _rgb(y), did


def _scaled(a, b, M, s):
    if abs(s - 1) < .004:
        return a.astype(np.float32), b.astype(np.float32), M
    size = (max(1, round(a.shape[1] * s)), max(1, round(a.shape[0] * s)))
    f = cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR
    return (cv2.resize(a.astype(np.float32), size, interpolation=f), cv2.resize(b.astype(np.float32), size, interpolation=f),
            cv2.resize(M.astype(np.float32), size, interpolation=cv2.INTER_LINEAR) > .2)


def _placed(h, w, a, b, M, top, left):
    """The mark on an h x w cover with its corner at (top, left); parts outside are cut."""
    t0, l0, t1, l1 = max(0, top), max(0, left), min(h, top + a.shape[0]), min(w, left + a.shape[1])
    if t1 - t0 < 6 or l1 - l0 < 20:
        return None
    A, B, N = np.zeros((h, w, 3), np.float32), np.zeros((h, w, 3), np.float32), np.zeros((h, w), bool)
    src, dst = (slice(t0 - top, t1 - top), slice(l0 - left, l1 - left)), (slice(t0, t1), slice(l0, l1))
    A[dst], B[dst], N[dst] = a[src], b[src], M[src]
    return A, B, N


def _odd(img, marks: Marks):
    """A cover in an unusual size: the known marks, looked for at other scales and a little around their places."""
    y, did = _ycc(img), []
    h, w = y.shape[:2]

    def go(name, tries, thr, off):
        pad = 30
        g = np.pad(np.clip(_detail(np.clip(y[..., 0], 0, 255), 7), -25, 25), pad).astype(np.float32)
        best = None
        for a, b, M, cy, cx, ry, rx in tries:
            t = (a[..., 0] - cv2.GaussianBlur(a[..., 0], (0, 0), 2.5)).astype(np.float32)
            if t.shape[0] > h + 12 or t.shape[0] > g.shape[0] or t.shape[1] > g.shape[1]:
                continue
            r = cv2.matchTemplate(g, t, cv2.TM_CCOEFF_NORMED)
            y0, x0 = int(round(cy + pad)), int(round(cx + pad))
            ys, xs = slice(max(0, y0 - ry), y0 + ry + 1), slice(max(0, x0 - rx), x0 + rx + 1)
            q = r[ys, xs]
            if not q.size:
                continue
            at = np.unravel_index(q.argmax(), q.shape)
            if best is None or q[at] > best[0]:
                best = (float(q[at]), a, b, M, at[0] + ys.start - pad, at[1] + xs.start - pad)
        if not best or best[0] < thr or not (on := _placed(h, w, *best[1:])):
            return
        s, o = _match(y, *on, 7)[0], off(y, *on)
        s2 = _match(o, *on, 7)[0]
        if s2 > s * .75:
            did.append(name + " kept")
            return
        y[:] = o
        did.append(f"{name} {s:.2f}>{s2:.2f}")

    tries = []
    for bw, bh in ((112, 160), (185, 265), (260, 372)):
        L = marks.line[bw]
        for j in range(3):
            for s in sorted({1.0, round(w / bw, 3), round(h / bh, 3)}) if f"a{j}" in L else ():
                if not .35 < s < 2.6 or (s == 1 and abs(w - bw) > 26):
                    continue
                m = _scaled(L[f"a{j}"], L[f"b{j}"], L[f"M{j}"], s)
                cy = h / 2 + (L["y0"] - bh / 2) * s
                tries += [(*m, cy, (w - bw * s) / 2, 5, 16), (*m, cy, 0, 5, 3)]
    go("line", tries, .22, _remove_line)
    go("strip", [(*_scaled(S["a"], S["b"], S["M"], s), h - (265 - S["y0"]) * s, w - (185 - S["x0"]) * s, 4, 4)
                 for S in marks.strips[:3] for s in sorted({round(w / 185, 3), round(h / 265, 3)})], .3, _remove)
    return _rgb(y), did


def _bold(img, marks: Marks):
    """The bolder web address some 260x372 covers carry; (None, []) when it is not there."""
    B = marks.bold
    v = np.clip(_detail(cv2.cvtColor(img[BOLD], cv2.COLOR_RGB2GRAY), 9), -60, 60).ravel()
    v = v - v.mean()
    fit = float(v @ B["T"] / (np.linalg.norm(v) + 1e-6))
    if fit <= .3:
        return None, []
    img = img.copy()
    img[BOLD] = _rgb(_remove_line(_ycc(img[BOLD]), B["a"], B["b"], B["M"], solid=.6))
    out, did = _known(img, marks, thr=.18)   # some carry the normal mark underneath as well
    if any(d.startswith("line") and "kept" not in d for d in did):   # both: the bold strokes were taken off twice, so they are filled in
        out = out.copy()
        m = ((B["a"][..., 0] > .3) & B["M"]).astype(np.uint8)
        m[:, :42] = 0
        out[BOLD] = cv2.inpaint(out[BOLD], cv2.dilate(m, np.ones((2, 2), np.uint8)), 3, cv2.INPAINT_TELEA)
    return out, [f"bold {fit:.2f}"] + did


def _judge(did) -> tuple[float, str]:
    left = max((float(m) for x in did for m in re.findall(r">(-?[\d.]+)", x)), default=0)
    return left, "none" if not did else "doubt" if any("kept" in x for x in did) or left > CLEAR else ""


def clean_cover(img: np.ndarray, marks: Marks) -> Result:
    """img: an RGB picture (height, width, 3), exactly as the shop serves it."""
    h, w = img.shape[:2]
    Z = marks.solid
    if (w, h) == (112, 160) and np.abs(img[85:, 30:].astype(np.float32) - Z["m"]).mean(-1)[Z["M"]].mean() < 20:
        return Result(img, [], 1, "solid")
    if SIZES.get(w) != h:
        out, did = _odd(img, marks)
        return Result(out, did, *_judge(did))
    if w == 260:
        out, did = _bold(img, marks)
        if did and not all("kept" in d for d in did):
            return Result(out, did, *_judge(did))
    out, did = _known(img, marks)
    if not did:   # nothing seen: once more, looking for a faint one
        out, did = _known(img, marks, thr=.1)
        if did and all("kept" in d for d in did):
            out, did = img, []
    return Result(out, did, *_judge(did))
