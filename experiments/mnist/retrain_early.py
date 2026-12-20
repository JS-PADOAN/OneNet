"""Recreate both early-exit models on Apple silicon without any test data."""
import argparse
from functools import partial
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np

from retrain import augment, dense_layers, softmax, train_conv
from runtime import quantize_first, save, split


def connections(seed, side, widths, density, previous):
    """Select nearest pixels and previous neurons separately in 3D."""
    grid = np.indices((side, side)).reshape(2, -1).T
    sensors = np.c_[np.zeros(side**2), (grid + .5 + (14-side)/2)/14].astype(np.float32)
    groups = [sensors] if previous is None else [sensors, previous]
    coords, masks = [], []
    for i, width in enumerate(widths):
        rng = np.random.default_rng(seed + 10000 + 100*i)
        targets = rng.uniform(.05, .95, (width, 3)).astype(np.float32)
        parts = []
        for source in groups:
            distance = ((source[:, None] - targets[None])**2).sum(2)
            near = np.argsort(distance, axis=0)[:round(len(source)*density)]
            mask = np.zeros_like(distance)
            np.put_along_axis(mask, near, 1, axis=0)
            parts.append(mask)
        masks.append(np.vstack(parts))
        coords.append(targets)
        groups = [targets]
    return coords, masks


def third_block(train, stages, masks, seed, epoch):
    """Augment images and propagate through the two frozen blocks on each step."""
    mx.random.seed(seed)
    images = mx.array(train[0])[:, :, :, None].astype(mx.float32) / 255
    labels = mx.array(train[1])
    m, n = [mx.array(mask.T) for mask in masks]
    frozen = [(mx.array(w), mx.array(b)) for stage in stages
              for _, _, _, w, b in stage["layers"][:-1]]

    class Head(nn.Module):
        def __init__(self):
            super().__init__()
            self.a = nn.Linear(196+32, 64)
            self.b = nn.Linear(64, 64)
            self.out = nn.Linear(64, 10)
            self.drop = nn.Dropout(.12)

        def __call__(self, x):
            a = nn.relu(x @ (self.a.weight*m).T + self.a.bias)
            b = nn.relu(a @ (self.b.weight*n).T + self.b.bias)
            return self.out(self.drop(b))

    def loss(model, x, y):
        grid = mx.mean(augment(x, .55).reshape(-1, 14, 2, 14, 2), axis=(2, 4))
        a = nn.relu(grid[:, 2:12, 2:12].reshape(-1, 100) @ frozen[0][0] + frozen[0][1])
        features = mx.concatenate([grid[:, 1:13, 1:13].reshape(-1, 144), a], axis=1)
        for w, b in frozen[1:]:
            features = nn.relu(features @ w + b)
        z = model(mx.concatenate([grid.reshape(-1, 196), features], axis=1))
        return mx.mean(nn.losses.cross_entropy(z, y))

    model = Head()
    optimizer = optim.AdamW(learning_rate=.004, weight_decay=.01)
    grad = nn.value_and_grad(model, loss)
    state = [model.state, optimizer.state, mx.random.state]

    @partial(mx.compile, inputs=state, outputs=state)
    def step(x, y):
        value, gradients = grad(model, x, y)
        optimizer.update(model, gradients)
        return value

    mx.eval(model.parameters())
    for e in range(1, epoch+1):
        order = mx.random.permutation(len(images))
        optimizer.learning_rate = .004 * min(1., .04 + 1.8*(1-e/26))
        for i in range(0, len(images)-255, 256):
            ids = order[i:i+256]
            value = step(images[ids], labels[ids])
            mx.async_eval(state, value)
        mx.eval(state, value)
    return [(0, 0, 0, np.ascontiguousarray(np.array(layer.weight).T * mask), np.array(layer.bias))
            for layer, mask in zip([model.a, model.b, model.out], [*masks, 1])]


def build(train, teachers, conv, spatial):
    grid = train[0].reshape(-1, 14, 2, 14, 2).sum((2, 4), dtype=np.float32) / 1020
    labels = np.eye(10, dtype=np.float32)[train[1]]
    if spatial:
        first = (684, 10, [24], 1.821668, 30)
        third = (1103, 14, [64, 64], 2.349057, 14)
    else:
        first = (1002, 10, [32], 1.473364, 38)
        third = (1100, 14, [64, 64], 1.075236, 15)
    second = (726, 12, [64, 32], .727810 if spatial else .737773, 32)
    stages = []
    previous = None
    hidden = None
    for i, (seed, side, widths, threshold, epochs) in enumerate([first, second, third]):
        coords, masks = connections(seed, side, widths, .72 if spatial else 1, previous)
        if i < 2:
            k = (14-side)//2
            x = np.ascontiguousarray(grid[:, k:-k, k:-k].reshape(len(grid), -1))
            if hidden is not None:
                x = np.concatenate([x, hidden], 1)
            count, temp = (3, 4.) if i else (2, 2.5) if spatial else (3, 3.)
            targets = .9*softmax(np.mean(teachers[:count], axis=0)/temp) + .1*labels
            layers = dense_layers(x, targets, seed, widths, epochs, .004 if i else .007, masks)
            hidden = x
            for _, _, _, w, b in layers[:-1]:
                hidden = np.maximum(hidden @ w + b, 0)
        else:
            layers = third_block(train, stages, masks, seed, epochs)
        stage = dict(block="dense", seed=seed, epoch=0, mode="avg", side=side,
                     threshold=threshold, layers=layers)
        if spatial:
            stage.update(density=.72, coords=[xyz.tolist() for xyz in coords])
        stages.append(stage)
        previous = coords[-1]

    # Reuse the same 7x7 maps if a second readout is requested.
    stem, head, last = conv
    readout = last if spatial else head
    stages.append(dict(stem, block="conv", threshold=0 if spatial else .5, residual=.1,
                       layers=stem["layers"][:1]+readout["layers"][1:], readout=readout["epoch"]))
    if not spatial:
        stages.append(dict(last, block="refine", side=7, threshold=0, residual=.1,
                           layers=last["layers"][1:]))
    return quantize_first(stages)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New directory for both replicas")
    args = parser.parse_args()
    args.output.mkdir()
    train, _, _ = split()
    teachers = [train_conv(train, 42, 16, 28, 1., 22, .003),
                train_conv(train, 43, 8, 24, .65, 24, .003),
                train_conv(train, 51, 8, 24, 1.15, 26, .004)]
    conv = train_conv(train, 61, 12, 14, 1.05, 36, .004, (31, 22, 24))
    for name in ("classic", "spatial"):
        save(build(train, teachers, conv, name == "spatial"), args.output / (name + ".npz"))


if __name__ == "__main__":
    main()
