"""Measuring a mark (cover_marks_learn.py) on covers made here: random pictures, some with a see-through drawing of known strength."""
import unittest

import cv2
import numpy as np

from boio_catalog import cover_marks_learn as cml

H, W, STRENGTH = 60, 120, .4


def drawing() -> np.ndarray:
    m = np.zeros((H, W), np.uint8)
    cv2.putText(m, "mark", (14, 40), cv2.FONT_HERSHEY_SIMPLEX, 1, 1, 3)
    return m > 0


def cover(rng, marked: bool) -> np.ndarray:
    y, x = np.mgrid[0:H, 0:W]
    base = rng.uniform(30, 190, 3) + np.stack([x * rng.uniform(-.3, .3) + y * rng.uniform(-.3, .3)] * 3, -1)
    pic = np.ascontiguousarray(np.clip(base, 0, 255).astype(np.uint8))
    for _ in range(3):   # artwork, elsewhere on each cover
        at = (int(rng.integers(0, W)), int(rng.integers(0, H)))
        cv2.circle(pic, at, int(rng.integers(3, 9)), [int(v) for v in rng.integers(0, 255, 3)], -1)
    if marked:
        a = STRENGTH * drawing()[..., None]
        pic = np.round(pic * (1 - a) + 255 * a).astype(np.uint8)
    return pic


class Measuring(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = np.random.default_rng(2)
        cls.marked = [i % 2 == 0 for i in range(120)]
        cls.W = np.stack([cover(rng, m) for m in cls.marked])

    def test_the_covers_with_the_mark_are_found_from_three(self):
        fit = cml.group(self.W, [0, 2, 4])
        found = fit > cml.SAME
        self.assertGreater(np.mean([f for f, m in zip(found, self.marked) if m]), .85)
        self.assertLess(np.mean([f for f, m in zip(found, self.marked) if not m]), .02)

    def test_an_unnamed_mark_is_found_without_examples(self):
        _, on = cml.kinds(self.W)[0]
        self.assertGreater(len(on), 40)
        self.assertGreater(np.mean([self.marked[i] for i in on]), .95)

    def test_its_strength_is_measured_and_the_picture_comes_back(self):
        own = self.W[self.marked]
        a, b, M = cml.measure(own, cml.extent(own, 5))
        inside = cv2.erode(drawing().astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        self.assertAlmostEqual(float(np.median(a[..., 0][inside])), STRENGTH, delta=.06)
        self.assertLess(float(a[..., 0][~M].max()), 1e-6)
        truth = cover(np.random.default_rng(99), False)
        r, _ = cml.prove("line", {}, truth[None], a, b, M)
        self.assertLess(r["now"], r["marked"] / 3)
        self.assertLess(r["now"], 8)

    def test_flat_parts_need_wide(self):
        """The fine detail shows the edges of a band, not its middle."""
        rng = np.random.default_rng(3)
        band = np.zeros((H, W, 1))
        band[18:46] = STRENGTH
        band[[18, 45]] = .7   # its thin rim, as on the shop's bands
        own = np.stack([np.round(cover(rng, False) * (1 - band) + 255 * band).astype(np.uint8) for _ in range(60)])
        self.assertFalse(cml.extent(own, 5)[32, 60])
        self.assertTrue(cml.extent(own, 41)[32, 60])


if __name__ == "__main__":
    unittest.main()
