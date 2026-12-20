"""Verify the frozen classifier without touching the 10,000 test images."""
import unittest

import numpy as np

from benchmark import summarize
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
    z = z[..., None]
    for j, (stride, pad, pool, w, b) in enumerate(stage["layers"]):
        if stride:
            padded = np.pad(z, ((0, 0), (pad, pad), (pad, pad), (0, 0)))
            patches = np.lib.stride_tricks.sliding_window_view(padded, (3, 3), axis=(1, 2))
            z = np.einsum("byxchw,hwco->byxo", patches[:, ::stride, ::stride], w,
                          optimize=True) + b
        else:
            z = z.reshape(len(z), -1) @ np.asarray(w, np.float32) + np.asarray(b, np.float32)
        if j + 1 < len(stage["layers"]):
            z = np.maximum(0, z)
        if pool:
            n = z.shape[1] // 2
            z = z[:, :2*n, :2*n].reshape(len(z), n, 2, n, 2, -1).max((2, 4))
    return z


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

    def test_invalid_shapes(self):
        with self.assertRaises(ValueError):
            Model(self.fn, [dict(self.stages[0], side=14)])
        with self.assertRaises(ValueError):
            self.model.evaluate(np.zeros((1, 8, 8)))


if __name__ == "__main__":
    unittest.main()
