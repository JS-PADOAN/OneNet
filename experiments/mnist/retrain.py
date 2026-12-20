"""Recreate the five selected networks on Apple silicon. Does not read test images."""
import argparse
from functools import partial
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np

from runtime import save, split


class Conv(nn.Module):
    def __init__(self, width, side):
        super().__init__()
        self.side = side

        def block(cin, cout, pad=1):
            return [nn.Conv2d(cin, cout, 3, padding=pad, bias=False),
                    nn.BatchNorm(cout), nn.ReLU()]

        w = width
        layers = [*block(1, w), nn.MaxPool2d(2, 2), *block(w, 2*w)]
        if side == 14:
            layers += [nn.MaxPool2d(2, 2)]
            features, dropout = 3 * 3 * 2*w, .12
        else:
            layers += [*block(2*w, 2*w), nn.MaxPool2d(2, 2), *block(2*w, 4*w, 0)]
            features, dropout = (side // 4 - 2)**2 * 4*w, .3
        self.conv = nn.Sequential(*layers)
        self.output = nn.Sequential(nn.Dropout(dropout), nn.Linear(features, 10))

    def __call__(self, x):
        if self.side == 14:
            x = mx.mean(x.reshape(-1, 14, 2, 14, 2), axis=(2, 4))[:, :, :, None]
        elif self.side == 24:
            x = x[:, 2:26, 2:26]
        return self.output(self.conv(x).reshape(x.shape[0], -1))


def augment(images, scale):
    n = images.shape[0]
    x = mx.arange(28)[None, None, :] - 13.5
    y = mx.arange(28)[None, :, None] - 13.5

    def jitter(size):
        return mx.random.uniform(low=-size*scale, high=size*scale, shape=(n, 1, 1))

    angle = jitter(.24)
    u = x*(1+jitter(.13)) + y*(angle+jitter(.15)) + jitter(2) + 13.5
    v = y*(1+jitter(.13)) - x*angle + jitter(2) + 13.5
    u, v = mx.clip(u, 0, 26.9999), mx.clip(v, 0, 26.9999)
    a, b = u.astype(mx.int32), v.astype(mx.int32)
    dx, dy = u-a, v-b
    pos = mx.arange(n)[:, None, None]*784 + 28*b + a
    z = images.reshape(-1)
    top = (1-dx)*z[pos] + dx*z[pos+1]
    bottom = (1-dx)*z[pos+28] + dx*z[pos+29]
    return ((1-dy)*top + dy*bottom)[:, :, :, None]


def export_conv(model, epoch):
    # Fold batch normalization into each convolution for inference.
    layers = []
    for i in [0, 4]:
        conv, bn = model.conv.layers[i:i+2]
        factor = np.array(bn.weight) / np.sqrt(np.array(bn.running_var) + 1e-5)
        w = np.array(conv.weight).transpose(1, 2, 3, 0) * factor
        b = np.array(bn.bias) - factor * np.array(bn.running_mean)
        layers.append((1, 1, 1, w, b))
    linear = model.output.layers[1]
    layers.append((0, 0, 0, np.array(linear.weight).T, np.array(linear.bias)))
    return dict(seed=61, epoch=epoch, side=14, mode="avg",
                threshold=1.000524 if epoch == 24 else 0, layers=layers)


def train_conv(train, seed, width, side, scale, epochs, rate, export_epochs=()):
    mx.random.seed(seed)
    x, y = map(mx.array, train)
    x = x[:, :, :, None].astype(mx.float32) / 255
    model = Conv(width, side)
    optimizer = optim.AdamW(learning_rate=rate, weight_decay=.01)

    def loss(model, x, y):
        return mx.mean(nn.losses.cross_entropy(model(augment(x, scale)), y))

    loss_grad = nn.value_and_grad(model, loss)
    state = [model.state, optimizer.state, mx.random.state]

    @partial(mx.compile, inputs=state, outputs=state)
    def step(x, y):
        value, gradients = loss_grad(model, x, y)
        optimizer.update(model, gradients)
        return value

    mx.eval(model.parameters())
    checkpoints = {}
    batch = 256
    for epoch in range(1, epochs + 1):
        model.train()
        order = mx.random.permutation(len(x))
        optimizer.learning_rate = rate * min(1., .04 + 1.8 * (1 - epoch/epochs))
        for start in range(0, len(x)-batch+1, batch):
            ids = order[start:start+batch]
            value = step(x[ids], y[ids])
            mx.async_eval(state, value)
        mx.eval(state, value)
        model.eval()
        print(f"seed {seed}  epoch {epoch}  loss {value.item():.4f}", flush=True)
        if epoch in export_epochs:
            checkpoints[epoch] = export_conv(model, epoch)
            if epoch == max(export_epochs):
                return [checkpoints[e] for e in export_epochs]
    return np.concatenate([np.array(model(x[i:i+batch])) for i in range(0, len(x), batch)])


def softmax(z):
    p = z - z.max(1, keepdims=True)
    np.exp(p, out=p)
    p /= p.sum(1, keepdims=True)
    return p


def student(images, targets, seed, mode, side, hidden, threshold):
    if mode == "avg":
        x = images.reshape(-1, 14, 2, 14, 2).sum((2, 4), dtype=np.float32) / 1020
    else:
        x = images[:, ::2, ::2].astype(np.float32) / 255
    k = (14 - side) // 2
    x = np.ascontiguousarray(x[:, k:-k, k:-k].reshape(len(x), -1))
    layers = dense_layers(x, targets, seed, hidden)
    return dict(seed=seed, epoch=0, side=side, mode=mode, threshold=threshold, layers=layers)


def dense_layers(x, targets, seed, hidden, epochs=30, learning_rate=.007, masks=None):
    rng = np.random.default_rng(seed)
    dims = [x.shape[1], *hidden, 10]
    params = []
    for i, (a, b) in enumerate(zip(dims, dims[1:])):
        w = rng.standard_normal((a, b), dtype=np.float32) * np.float32((2/a)**.5)
        if masks is not None and i < len(hidden):
            w *= masks[i]
        params.extend([w, np.zeros(b, dtype=np.float32)])
    if masks is not None:
        # Early-exit trials used separate initialization and shuffle streams.
        rng = np.random.default_rng(seed)
    m, v = [[np.zeros_like(p) for p in params] for _ in range(2)]
    step = 0
    for epoch in range(1, epochs + 1):
        order = rng.permutation(len(x))
        rate = learning_rate * min(1., .08 + 2*(1 - epoch/epochs))
        for start in range(0, len(x), 256):
            ids = order[start:start+256]
            acts = [x[ids]]
            for w, b in zip(params[:-2:2], params[1:-2:2]):
                acts.append(np.maximum(0, acts[-1] @ w + b))
            error = (softmax(acts[-1] @ params[-2] + params[-1]) - targets[ids]) / len(ids)
            step += 1
            adjusted = rate * (1 - .999**step)**.5 / (1 - .9**step)
            for i in reversed(range(len(acts))):
                j = 2*i
                dw, db = acts[i].T @ error, error.sum(0)
                if i:
                    error = (error @ params[j].T) * (acts[i] > 0)
                for k, grad in [(j, dw), (j+1, db)]:
                    m[k] *= .9
                    m[k] += .1*grad
                    v[k] *= .999
                    v[k] += .001*(grad*grad)
                    params[k] -= adjusted*m[k] / (np.sqrt(v[k]) + 1e-8)
                if masks is not None and i < len(hidden):
                    params[j] *= masks[i]
    return [(0, 0, 0, w, b) for w, b in zip(params[::2], params[1::2])]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New .npz file for the replica")
    args = parser.parse_args()
    if args.output.suffix != ".npz" or args.output.exists():
        parser.error("Choose an unused .npz output path")
    train, _, _ = split()
    teachers = [train_conv(train, 42, 16, 28, 1., 22, .003),
                train_conv(train, 43, 8, 24, .65, 24, .003)]
    targets = .9*softmax(np.mean(teachers, axis=0)/4) + .1*np.eye(10, dtype=np.float32)[train[1]]
    stages = [
        student(train[0], targets, 308, "avg", 10, [32], 1.068729),
        student(train[0], targets, 326, "0", 10, [48, 32], 1.269041),
        student(train[0], targets, 305, "avg", 12, [48, 32], .568988),
    ]
    stages.extend(train_conv(train, 61, 12, 14, 1.05, 36, .004, (24, 18)))
    save(stages, args.output)


if __name__ == "__main__":
    main()
