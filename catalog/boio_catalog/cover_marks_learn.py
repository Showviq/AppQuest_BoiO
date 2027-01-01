"""Measures a new kind of Rokomari mark and proves that a removal is right. The method, step by step: docs/catalog/cover-marks.md.

    python -m boio_catalog.cover_marks_learn sheet --flag none|doubt|ok|any [--rows 150:215]    before and after, to look at
    python -m boio_catalog.cover_marks_learn find --size 185x265 --rows 118:265 --pool all --without strip,corner
    python -m boio_catalog.cover_marks_learn learn NAME --size 260x372 --rows 160:212 --seeds KEY,KEY,KEY
    python -m boio_catalog.cover_marks_learn test [NAME ...]                                    against pictures whose truth is known

Reads Rokomari's own files (`covers_original`) and the log of `covers_recovered`. Writes only sheets and candidates
(`cover_marks/work`, or --out): a mark in use is never overwritten, and no cover is changed.
"""
from __future__ import annotations

import argparse
import csv
import random
import warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import covers
from .cover_marks import _around, _detail, _match, _remove, _remove_disc, _remove_line, _rgb, _wider, _ycc

SAME = .45          # two covers carry the same mark when their fine detail agrees this well on the mark's own pixels
FEW = 12            # fewer covers than this do not measure a mark: the artwork of single covers would show in it
HELD_BACK = 5       # every fifth cover of the group is not learned from, only looked at
FOUND = {"line": .22, "corn": .4, "stri": .25}   # the thresholds of cover_marks._known


def log() -> dict[str, tuple[str, str, str]]:
    """key -> (size, marks, flag), the newest line of each cover."""
    with open(covers.CLEAN_DIR / "_log.csv", encoding="utf-8", newline="") as f:
        return {r[0]: (r[1], r[2], r[4]) for r in csv.reader(f) if len(r) > 4}


def original(key: str) -> np.ndarray:
    return np.asarray(Image.open(covers.ORIGINAL_DIR / key).convert("RGB"))


def windows(keys, rows: slice, cols: slice = slice(None)) -> np.ndarray:
    with ThreadPoolExecutor(12) as ex:   # the disk is slow, not the decoding
        return np.stack(list(ex.map(lambda k: original(k)[rows, cols], keys)))


# ───────────── measuring ─────────────

def _fine(W: np.ndarray, soft=0.) -> np.ndarray:
    """The fine detail of each window as one line of numbers. Clipped, so that strong artwork does not drown a faint mark."""
    H = [np.clip(_detail(cv2.cvtColor(x, cv2.COLOR_RGB2GRAY), 9), -25, 25) for x in W]
    return np.stack([(cv2.GaussianBlur(h, (0, 0), soft) if soft else h).ravel() for h in H])


def _unit(V: np.ndarray) -> np.ndarray:
    V = V - V.mean(-1, keepdims=True)
    return V / (np.linalg.norm(V, axis=-1, keepdims=True) + 1e-6)


def group(W: np.ndarray, seeds: list[int], same: float = SAME) -> np.ndarray:
    """How well each window fits the seeds' mark. First roughly over the whole window, then only on the mark's own pixels: a thin line
    is a hundredth of the picture, and compared whole the artwork decides."""
    S, H = _unit(_fine(W, 1)), _fine(W)
    fit = S @ _unit(S[seeds].mean(0))
    on = np.argsort(-fit)[:max(FEW, int((fit > .3).sum()))]
    for _ in range(5):
        t = np.median(H[np.union1d(on, seeds)[:400]], 0).reshape(W.shape[1:3])
        at = (_wider(np.abs(t) > max(2, np.percentile(np.abs(t), 99) * .3)) > 0).ravel()
        fit = _unit(H[:, at]) @ _unit(t.ravel()[at])
        on = np.where(fit > same)[0]
        if len(on) < 3:
            break
        on = on[np.argsort(-fit[on])]
    return fit


def kinds(W: np.ndarray, most=8, sample=1500, near=.25) -> list[tuple[np.ndarray, np.ndarray]]:
    """Marks nobody has named yet: (template, covers that carry it), the commonest first. Pictures differ from cover to cover, a mark
    does not, so the cover whose fine detail agrees with the most others carries one. Softened, so that a pixel's shift still agrees."""
    V = _unit(_fine(W, 1))
    left, out = np.arange(len(V)), []
    while len(out) < most and len(left) >= FEW:
        part = left[:sample]
        G = V[part] @ V[part].T
        np.fill_diagonal(G, 0)
        i = (G > near).sum(1).argmax()
        t = V[part[np.r_[i, np.argsort(-G[i])[:10]]]].mean(0)
        for _ in range(6):
            t /= np.linalg.norm(t) + 1e-6
            on = V[left] @ t > near
            if on.sum() < FEW:
                break
            t = V[left][on].mean(0)
        if on.sum() < FEW:
            break
        fit = V[left] @ (t / np.linalg.norm(t))
        on = fit > near
        out.append((t, left[on][np.argsort(-fit[on])]))
        left = left[~on]
    return out


def find(size: str, rows: slice, cols: slice, pool: str, without: str, limit: int, near: float, out: Path) -> None:
    keys = _pool(log(), size, pool, without)
    random.Random(1).shuffle(keys)
    print(f"{len(keys):,} covers of {size}; looking at {min(limit, len(keys)):,}")
    W = windows(keys[:limit], rows, cols)
    items = []
    for n, (t, on) in enumerate(kinds(W, near=near)):
        look = np.median(np.stack([_detail(cv2.cvtColor(W[i], cv2.COLOR_RGB2GRAY), 9) for i in on[:200]]), 0)
        print(f"  kind {n}: {len(on):>5} covers ({len(on) / len(W):.0%})   --seeds {','.join(keys[i] for i in on[:4])}")
        items.append((f"kind {n}: {len(on)} covers", np.repeat(np.clip(128 + look[..., None] * 6, 0, 255).astype(np.uint8), 3, 2), None))
        items += [(keys[i], W[i], None) for i in on[:7]]
    if items:
        _sheet(items, out / "find.png", 8, 195)
        print(f"look at: {out / 'find.png'}  (first of each row: what its covers share)")


def _pool(L, size: str, pool: str, without: str = "") -> list[str]:
    flags, no = pool.split(","), [w for w in without.split(",") if w]
    return [k for k, (z, m, f) in L.items() if z == size and (pool == "all" or (f or "ok") in flags) and not any(w in m for w in no)]


def extent(W: np.ndarray, wide=5) -> np.ndarray:
    """Where the mark is, a little generous: what stays in the fine detail once the covers' own pictures cancel out. That shows edges
    only; `wide` is the width in pixels of the flat parts between them (a band, a filled letter), which are taken in too."""
    d = np.abs(np.median(np.stack([_detail(cv2.cvtColor(x, cv2.COLOR_RGB2GRAY), 9) for x in W]), 0))
    n, at, st, _ = cv2.connectedComponentsWithStats(_wider(d > max(1.5, 18 / len(W) ** .5)))   # more covers, less artwork left in d
    M = np.isin(at, [i for i in range(1, n) if st[i, 4] > 20]).astype(np.uint8)   # single specks are artwork
    M = cv2.copyMakeBorder(M, wide, wide, wide, wide, cv2.BORDER_REPLICATE)   # a band runs on over the cover's edge
    return cv2.morphologyEx(M, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (wide, wide)))[wide:-wide, wide:-wide] > 0


def _measure(Y, M, s, plain, need):
    """For each pixel a line through (picture below, picture with the mark) over many covers: its slope is 1 - a, its offset b.
    The picture below is guessed from beside the mark, so each pixel uses the covers that are plain there."""
    guess = [_around(y, M, s) for y in Y]
    below, busy = np.stack([g[0] for g in guess]), np.stack([g[1] for g in guess])
    limit = np.maximum(plain, np.sort(busy, 0)[min(need, len(Y) - 1)])
    use = np.repeat((busy <= limit)[..., None], 3, 3)
    w = use.astype(np.float32)
    for _ in range(8):   # covers that disagree (artwork under the mark) lose their say
        n = w.sum(0) + 1e-6
        mx, my = (w * below).sum(0) / n, (w * Y).sum(0) / n
        slope = ((w * (below - mx) * (Y - my)).sum(0) + n * 4) / ((w * (below - mx) ** 2).sum(0) + n * 4)
        b = my - slope * mx
        off = np.abs(Y - slope * below - b)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            usual = np.nan_to_num(np.nanmedian(np.where(use, off, np.nan), 0))
        w = (use & (off < np.maximum(3, 2.5 * usual))).astype(np.float32)
    a = np.clip(1 - slope, 0, .97)
    a[..., 1] = a[..., 2] = a.sum(-1) / 3   # colour is noisier than brightness, so it leans on it
    for c in (1, 2):
        b[..., c] = (w[..., c] * (Y[..., c] - (1 - a[..., c]) * below[..., c])).sum(0) / (w[..., c].sum(0) + 1e-6)
    a[~M] = 0
    b[~M] = 0
    return a, b


def measure(W: np.ndarray, M: np.ndarray, plain=6, need=25):
    """(a, b, M): how much of the picture each pixel hides, the colour it adds, where the mark is. Twice: with the generous extent,
    then only where a mark was measured, so that the picture below is guessed from closer by."""
    Y = np.stack([_ycc(x) for x in W])
    need = min(need, len(Y) // 2)
    a, b = _measure(Y, M, 4, plain, need)
    shows = np.abs(b[..., 0] - a[..., 0] * np.median(Y[..., 0])) / 255 + np.abs(b[..., 1:] - a[..., 1:] * 128).max(-1) / 255
    N = ((a[..., 0] > .035) | (shows > .02)) & M
    N = (cv2.medianBlur(N.astype(np.uint8), 3) > 0) | (((a[..., 0] > .09) | (shows > .05)) & M)
    N = (_wider(N) > 0) & M
    return (*_measure(Y, N, 2, plain, need), N)


def learn(name: str, size: str, rows: slice, cols: slice, seeds: list[str], pool: str, without: str, limit: int, same: float, wide: int, out: Path) -> Path:
    keys = [k for k in _pool(log(), size, pool, without) if k not in seeds]
    random.Random(1).shuffle(keys)
    keys = seeds + keys[:limit]
    W = windows(keys, rows, cols)
    fit = group(W, list(range(len(seeds))), same)
    order = [i for i in np.argsort(-fit) if fit[i] > same]
    print(f"{len(keys):,} covers of {size} looked at; the same mark on {len(order)} (fit > .3: {(fit > .3).sum()}, > {same}: {(fit > same).sum()}, > .6: {(fit > .6).sum()})")
    if len(order) < FEW:
        raise SystemExit(f"too few to measure (at least {FEW}): give other seeds, or look in more covers (--pool all --limit 8000)")
    held = order[::HELD_BACK]
    W1 = W[[i for i in order if i not in held]][:600]
    a, b, M = measure(W1, extent(W1, wide))
    strong = np.percentile(a[..., 0][M], [50, 90, 99])
    print(f"measured from {len(W1)} covers; hides {strong[0]:.0%} of the picture at its middle pixel, {strong[1]:.0%} and {strong[2]:.0%} at its strongest tenth and hundredth")
    p = out / f"m_{name}.npz"
    p.parent.mkdir(parents=True, exist_ok=True)
    np.savez(p, a=a, b=b, M=M, x0=cols.start or 0, y0=rows.start, y1=rows.stop, size=size, keys=np.array([keys[i] for i in order]))
    pairs = [(f"{keys[i]} {fit[i]:.2f} {'not learned from' if i in held else ''}", W[i], _rgb(_off(name, W[i], a, b, M)))
             for i in held + [i for i in order if i not in held]]
    _sheet([("strength", np.repeat(np.clip(a[..., :1] * 255, 0, 255).astype(np.uint8), 3, 2), None)] + pairs[:47], out / f"learn-{name}.png")
    print(f"candidate: {p}\nlook at:   {out / f'learn-{name}.png'}  (covers it did not learn from come first)")
    return p


# ───────────── proving ─────────────

def _off(name, img, a, b, M, z=None):
    y = _ycc(img)
    if name.startswith("corner") and z is not None:
        return _remove_disc(y, a, b, M, z["rr"], float(z["r"]))
    return _remove(y, a, b, M) if name.startswith("strip") else _remove_line(y, a, b, M)


def stamp(truth: np.ndarray, a, b, M, g: float) -> np.ndarray:
    """The picture with the mark on it, at strength g, saved the way the shop saves it."""
    y = _ycc(truth)
    z = _rgb(y * (1 - a * g * M[..., None]) + b * g * M[..., None])
    return cv2.imdecode(cv2.imencode(".jpg", z[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])[1], cv2.IMREAD_COLOR)[..., ::-1]


def prove(name: str, z: dict, truths: np.ndarray, a, b, M) -> tuple[dict, list]:
    rng, rows, pairs = np.random.default_rng(5), [], []
    thr = FOUND.get(name[:4], .22)
    for T in truths:
        J = stamp(T, a, b, M, rng.uniform(.85, 1.12))
        y, j = _ycc(T), _ycc(J)
        o = _off(name, J, a, b, M, z)
        painted = _ycc(cv2.inpaint(np.ascontiguousarray(J), M.astype(np.uint8), 3, cv2.INPAINT_TELEA))
        err = [float(np.abs(q - y)[M].mean()) for q in (j, painted, o)]
        rows.append((*err, _match(j, a, b, M, 7)[0] >= thr, _match(y, a, b, M, 7)[0] >= thr))
        pairs.append((err[2] - err[0], T, J, _rgb(o)))
    r = np.array(rows, float)
    return dict(covers=len(r), marked=r[:, 0].mean(), painted=r[:, 1].mean(), now=r[:, 2].mean(), worse=(r[:, 2] > r[:, 0] + .5).mean(),
                found=r[:, 3].mean(), false=r[:, 4].mean()), sorted(pairs, key=lambda p: -p[0])


def tests(names: list[str], n: int, out: Path) -> dict[str, dict]:
    """Stamps each mark on pictures without it, takes it off again and compares with the picture. The text line is on nearly every
    cover, so it is stamped above its own place; the others on covers where they were not found."""
    L, done, worst = log(), {}, []
    for p in sorted(covers.MARKS_DIR.glob("m_*.npz")) + sorted(out.glob("m_*.npz")):
        name = p.stem[2:]
        if (names and name not in names) or name.startswith("solid"):   # a solid band hides everything: nothing to compare
            continue
        with np.load(p) as f:
            z = {k: f[k] for k in f.files}
        size = str(z["size"]) if "size" in z else {"260": "260x372", "112": "112x160"}.get(name[-3:], "185x265")
        kinds = [(f"{name}.{j}", z[f"a{j}"], z[f"b{j}"], z[f"M{j}"]) for j in range(4) if f"a{j}" in z] or [(name, z["a"], z["b"], z["M"])]
        kind = "corner" if name.startswith("corner") else "strip" if name.startswith("strip") else None
        h, w = kinds[0][1].shape[:2]
        y0, x0 = int(z["y0"]), int(z.get("x0", 0))
        rows = slice(y0, y0 + h) if kind else slice(max(0, y0 - h - 8), max(0, y0 - h - 8) + h)
        keys = [k for k, (s, m, f) in L.items() if s == size and f == "" and not (kind and kind in m)]
        T = windows(random.Random(3).sample(keys, min(n, len(keys))), rows, slice(x0, x0 + w))
        for label, a, b, M in kinds:
            r, pairs = prove(name, z, T, a, b, M)
            done[label] = r
            worst += [(f"{label}: truth | with the mark | taken off", *q[1:]) for q in pairs[:3]]
            print(f"  {label:<12} {r['covers']:>4} covers   error with the mark {r['marked']:5.1f}   painted over {r['painted']:5.1f}   taken off {r['now']:5.1f}   "
                  f"made worse {r['worse']:4.0%}   found {r['found']:4.0%}   seen where it is not {r['false']:4.0%}", flush=True)
    if worst:
        _sheet(worst, out / "test-worst.png")
        print(f"the worst of each: {out / 'test-worst.png'}")
    return done


# ───────────── looking ─────────────

def _sheet(items, path: Path, across=3, width=520):
    """Rows of pictures side by side, each with its label."""
    def one(it):
        pics = [Image.fromarray(np.ascontiguousarray(p)) for p in it[1:] if p is not None]
        w = (width - 6) // (max(2, len(pics)) if len(it) != 3 or it[2] is not None else 1)
        return [p.resize((w, max(1, round(p.height * w / p.width))), Image.LANCZOS) for p in pics]
    cells = [one(it) for it in items]
    tops = [max(p.height for c in cells[i:i + across] for p in c) + 16 for i in range(0, len(cells), across)]
    S = Image.new("RGB", (across * width, sum(tops) or 1), "white")
    d = ImageDraw.Draw(S)
    for i, (it, pics) in enumerate(zip(items, cells)):
        x, y = i % across * width, sum(tops[:i // across])
        d.text((x, y), it[0], fill="red")
        for c, p in enumerate(pics):
            S.paste(p, (x + c * (p.width + 2), y + 13))
    path.parent.mkdir(parents=True, exist_ok=True)
    S.save(path)


def sheet(flag: str, n: int, seed: int, rows: slice | None, out: Path) -> Path:
    L = log()
    keys = [k for k, (_, _, f) in L.items() if (flag == "any" or (f or "ok") == flag) and covers.has_clean(k)]
    keys = random.Random(seed).sample(keys, min(n, len(keys)))

    def pair(k):
        a = Image.open(covers.ORIGINAL_DIR / k).convert("RGB")
        b = Image.open(covers.CLEAN_DIR / f"{k}-256.webp").convert("RGB")
        size = (256, 366)
        a, b = (np.asarray(p.resize(size, Image.LANCZOS)) for p in (a, b))
        return f"{k} {L[k][1]} {L[k][2]}", *((a, b) if rows is None else (a[rows], b[rows]))
    with ThreadPoolExecutor(12) as ex:
        items = list(ex.map(pair, keys))
    p = out / f"sheet-{flag}.png"
    _sheet(items, p, *((3, 520) if rows else (8, 195)))
    print(f"{len(items)} covers, the shop's file and ours: {p}")
    return p


def _span(s: str) -> slice:
    a, b = s.split(":")
    return slice(int(a), int(b))


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m boio_catalog.cover_marks_learn", description="Rokomari's marks: look, measure, prove (docs/catalog/cover-marks.md)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sheet", help="random covers before and after")
    s.add_argument("--flag", default="any", choices=("any", "ok", "none", "doubt"))
    s.add_argument("--n", type=int, default=48)
    s.add_argument("--seed", type=int, default=random.randrange(10 ** 6), help="another seed, other covers")
    s.add_argument("--rows", type=_span, help="only these rows of a 256x366 picture, larger (150:215 = the web address)")
    f = sub.add_parser("find", help="marks nobody has named yet: groups of covers that share a drawing")
    f.add_argument("--near", type=float, default=.2, help="how alike two covers must be; lower finds fainter marks and more nonsense")
    s = sub.add_parser("learn", help="measure a new kind of mark from a few covers that carry it")
    s.add_argument("name")
    s.add_argument("--seeds", required=True, help="3 or more keys (ab/abcdef…), of covers that clearly carry it; `find` prints some")
    s.add_argument("--same", type=float, default=SAME, help="how well a cover must fit to be learned from")
    s.add_argument("--wide", type=int, default=5, help="width of the mark's flat parts in pixels: a band 41, filled letters 13")
    for q in (f, s):
        q.add_argument("--size", required=True, help="260x372, 185x265, 112x160")
        q.add_argument("--rows", type=_span, required=True, help="where on the cover, 118:265")
        q.add_argument("--cols", type=_span, default=slice(0, None))
        q.add_argument("--pool", default="none,doubt", help="which covers: flags of _log.csv (ok, none, doubt), or all")
        q.add_argument("--without", default="", help="only covers on which these were not found: strip,corner")
        q.add_argument("--limit", type=int, default=6000 if q is s else 2500)
    s = sub.add_parser("test", help="stamp, take off, compare with the truth")
    s.add_argument("names", nargs="*", help="line260, corner185, a candidate's name; none = all")
    s.add_argument("--n", type=int, default=120)
    for q in sub.choices.values():
        q.add_argument("--out", type=Path, default=covers.MARKS_DIR / "work", help="folder for sheets and candidates")
    a = ap.parse_args(argv)
    if a.cmd == "sheet":
        sheet(a.flag, a.n, a.seed, a.rows, a.out)
    elif a.cmd == "find":
        find(a.size, a.rows, a.cols, a.pool, a.without, a.limit, a.near, a.out)
    elif a.cmd == "learn":
        learn(a.name, a.size, a.rows, a.cols, a.seeds.split(","), a.pool, a.without, a.limit, a.same, a.wide, a.out)
    else:
        tests(a.names, a.n, a.out)


if __name__ == "__main__":
    main()
