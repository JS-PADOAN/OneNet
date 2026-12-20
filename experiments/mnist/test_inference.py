"""Verify the frozen classifier without touching the 10,000 test images."""
import unittest

import numpy as np

from benchmark import summarize
from early_benchmark import classifiers, paired_gain
from runtime import HERE, Model, compile_runtime, load, reference, split


def logits(stage, x):
    """Independent NumPy forward pass for the five selected stages and reference."""
    z = x.astype(np.float32) / 255
    if stage["mode"] == "avg":
        z = z.reshape(-1, 14, 2, 14, 2).mean((2, 4))
    elif stage["mode"] == "0":
        z = z[:, ::2, ::2]
    else:
        assert stage["mode"] == "full"
    border = (z.shape[1] - stage["side"]) // 2
    if border:
        z = z[:, border:-border, border:-border]
    return forward(stage, z[..., None])[0]


def forward(stage, z):
    maps = None
    for j, (stride, pad, pool, w, b) in enumerate(stage["layers"]):
        if j + 1 == len(stage["layers"]):
            hidden = z
        if stride:
            padded = np.pad(z, ((0, 0), (pad, pad), (pad, pad), (0, 0)))
            patches = np.lib.stride_tricks.sliding_window_view(padded, (3, 3), axis=(1, 2))
            z = np.einsum("byxchw,hwco->byxo", patches[:, ::stride, ::stride], w,
                          optimize=True) + b
        elif not j and "scales" in stage:
            pixels = np.rint(z.reshape(len(z), -1) * 255).astype(np.int32)
            sums = pixels @ w.astype(np.int32)
            z = sums.astype(np.float32) * np.asarray(stage["scales"], np.float32) + b
        else:
            z = z.reshape(len(z), -1) @ np.asarray(w, np.float32) + np.asarray(b, np.float32)
        if j + 1 < len(stage["layers"]):
            z = np.maximum(0, z)
        if pool:
            n = z.shape[1] // 2
            z = z[:, :2*n, :2*n].reshape(len(z), n, 2, n, 2, -1).max((2, 4))
        if j == 0:
            maps = z
    return z, hidden, maps


def early_predictions(stages, x):
    # Compute every head for every example, independently of the C++ routing.
    pooled = x.reshape(-1, 14, 2, 14, 2).sum((2, 4), dtype=np.float32)
    pooled = (pooled + 2) // 4 / 255 if "scales" in stages[0] else pooled / 1020
    hidden = np.empty((len(x), 0), np.float32)
    previous = 0
    for stage in stages:
        side = stage["side"]
        block = stage.get("block")
        if block == "refine":
            inputs = maps
        elif block == "conv":
            inputs = pooled[..., None]
        elif block == "dense" or "scales" in stage:
            k = (14 - side) // 2
            pixels = pooled[:, k:k+side, k:k+side].reshape(len(x), -1)
            inputs = np.concatenate((pixels, hidden), axis=1)
        else:
            yield logits(stage, x)
            continue
        z, hidden, maps = forward(stage, inputs)
        previous = z + stage.get("residual", 0) * previous
        yield previous


class InferenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fn = compile_runtime()
        cls.stages = load(HERE / "cascade.npz")
        cls.model = Model(cls.fn, cls.stages)
        _, cls.dev, cls.val = split()

    def test_partition_and_scores(self):
        np.testing.assert_array_equal(np.bincount(self.val[1]), np.full(10, 25))
        self.assertEqual(self.model.macs, [3520, 6656, 8768, 150336, 150336])
        self.assertEqual(summarize(self.model, *self.val)["correct"], 250)
        self.assertEqual(summarize(self.model, *self.dev)["correct"], 2723)

    def test_paired_energy_comparison(self):
        samples = {"classic": [[1., .3], [2., .3]] * 3, "cascade8": [[2., .1], [4., .1]] * 3}
        self.assertEqual(paired_gain(samples), dict(classic_saving_percent=50.,
                         interval_95=[50., 50.], wins=6, rounds=6))
        samples["classic"][0][0] = 0
        self.assertIsNone(paired_gain(samples))

    def test_routing(self):
        x = np.concatenate((self.val[0], self.dev[0]))
        labels, exits, _ = self.model.evaluate(x)
        pending = np.arange(len(x))
        for i, stage in enumerate(self.stages):
            scores = logits(stage, x[pending])
            gap = np.diff(np.sort(scores, axis=1)[:, -2:], axis=1).ravel()
            stop = gap >= stage["threshold"]
            ids = pending[stop]
            np.testing.assert_array_equal(labels[ids], scores[stop].argmax(1))
            self.assertTrue(len(ids) and np.all(exits[ids] == i))
            pending = pending[~stop]
        self.assertEqual(len(pending), 0)

    def test_individual_stages(self):
        x = self.val[0]
        for stage in self.stages + reference():
            labels, _, _ = Model(self.fn, [stage]).evaluate(x)
            np.testing.assert_array_equal(labels, logits(stage, x).argmax(1))

    def test_shared_routing(self):
        for name, stages in classifiers().items():
            with self.subTest(model=name):
                model = Model(self.fn, stages)
                self.assertEqual(summarize(model, *self.val)["correct"], 250)
                self.assertGreaterEqual(summarize(model, *self.dev)["correct"], 2723)
                x = self.val[0]
                heads = list(early_predictions(stages, x))
                labels, exits, _ = model.evaluate(x)
                pending = np.ones(len(x), bool)
                for i, scores in enumerate(heads):
                    gap = np.diff(np.sort(scores, axis=1)[:, -2:], axis=1).ravel()
                    stop = pending & (gap >= stages[i]["threshold"])
                    np.testing.assert_array_equal(exits == i, stop)
                    np.testing.assert_array_equal(labels[stop], scores[stop].argmax(1))
                    pending &= ~stop
                    # Check even heads that are reached very rarely.
                    forced = [dict(stage, threshold=1e6) for stage in stages[:i+1]]
                    last, used, _ = Model(self.fn, forced).evaluate(x)
                    self.assertTrue(np.all(used == i))
                    np.testing.assert_array_equal(last, scores.argmax(1))
                self.assertFalse(pending.any())

    def test_3d_neighbors(self):
        previous = None
        for stage in classifiers()["spatial"]:
            if stage["block"] != "dense":
                continue
            n = stage["side"]
            grid = np.indices((n, n)).reshape(2, -1).T
            sensors = np.c_[np.zeros(n*n), (grid + .5 + (14-n)/2)/14].astype(np.float32)
            groups = [sensors] if previous is None else [sensors, previous]
            for layer, coords in zip(stage["layers"], stage["coords"]):
                xyz = np.asarray(coords, np.float32)
                start = 0
                for group in groups:
                    distances = ((group[:, None] - xyz[None])**2).sum(2)
                    k = round(len(group) * stage["density"])
                    far = np.argsort(distances, axis=0)[k:]
                    weights = layer[3][start:start+len(group)]
                    self.assertFalse(np.take_along_axis(weights, far, axis=0).any())
                    self.assertTrue(weights.any())
                    start += len(group)
                groups = [xyz]
                previous = xyz

    def test_invalid_shapes(self):
        stages = classifiers()["classic"]
        with self.assertRaises(ValueError):
            Model(self.fn, stages[1:])
        with self.assertRaises(ValueError):
            Model(self.fn, stages[:-2] + stages[-1:])
        with self.assertRaises(ValueError):
            Model(self.fn, [dict(stages[0], scales=[1])])
        with self.assertRaises(ValueError):
            Model(self.fn, [dict(self.stages[0], side=14)])
        with self.assertRaises(ValueError):
            self.model.evaluate(np.zeros((1, 8, 8)))


if __name__ == "__main__":
    unittest.main()
