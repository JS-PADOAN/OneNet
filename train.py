"""Train the original models or regenerate the native MNIST reference."""
import json
import sys

import numpy as np

from build import ROOT, build


def digits():
    from sklearn.datasets import load_digits
    from sklearn.model_selection import train_test_split
    x, y = load_digits(return_X_y=True)
    return train_test_split(x / 16, y, test_size=360, stratify=y, random_state=42)


# Polylines in a centred coordinate system. Each list describes a pen stroke.
SYMBOLS = {
    "Cercle": [[(np.cos(t), np.sin(t)) for t in np.linspace(0, 2 * np.pi, 33)]],
    "Carré": [[(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]],
    "Triangle": [[(0, -1), (1, 1), (-1, 1), (0, -1)]],
    "+": [[(-1, 0), (1, 0)], [(0, -1), (0, 1)]],
    "−": [[(-1, 0), (1, 0)]],
    "×": [[(-1, -1), (1, 1)], [(1, -1), (-1, 1)]],
    "=": [[(-1, -.45), (1, -.45)], [(-1, .45), (1, .45)]],
}


def synthetic(classes, seed):
    from sklearn.model_selection import train_test_split
    rng = np.random.default_rng(seed)
    y, x = np.indices((8, 8)) - 3.5
    images, labels = [], []
    for label, name in enumerate(classes):
        for _ in range(200):
            # Vary aspect ratio, tilt, position, pen width and shape.
            angle = rng.normal(0, .095)
            c, s = np.cos(angle), np.sin(angle)
            transform = np.array([[c, -s], [s, c]]) @ np.diag(rng.uniform([2.35, 2.2], [2.95, 3.2]))
            offset = rng.uniform(-.35, .35, 2)
            dist = np.full((8, 8), np.inf)
            for stroke in SYMBOLS[name]:
                points = np.array(stroke) @ transform.T + offset + rng.normal(0, .12, (len(stroke), 2))
                for (u, v), (dx, dy) in zip(points, np.diff(points, axis=0)):
                    t = np.clip(((x-u)*dx + (y-v)*dy) / (dx*dx + dy*dy), 0, 1)
                    dist = np.minimum(dist, np.hypot(x-u-t*dx, y-v-t*dy))
            ink = np.clip(rng.uniform(.85, 1.28) - dist, 0, 1)
            images.append(np.round(ink.ravel() * 16) / 16)
            labels.append(label)
    return train_test_split(np.array(images), np.array(labels), test_size=.2,
                            stratify=labels, random_state=seed)


def train(name, classes, split, epochs, augment=False, mnist=False):
    base, T, labels, t = split
    X, y = base, labels
    if augment:
        from scipy.ndimage import shift
        images = base.reshape(-1, 8, 8)
        X = np.vstack([base] + [
            shift(images, (0, i, j), order=1, mode='grid-constant').reshape(-1, 64)
            for i, j in [(0, .55), (0, -.55), (.35, 0), (-.35, 0)]
        ])
        y = np.tile(labels, 5)
    Y = np.eye(len(classes))[y]
    rng = np.random.default_rng(42)
    params = []
    for a, b in [(X.shape[1], 32), (32, 16), (16, len(classes))]:
        params.extend([rng.normal(size=(a, b)) * np.sqrt(2 / a), np.zeros(b)])
    W, b, V, c, U, d = params

    def forward(x):
        h = np.maximum(0, x @ W + b)
        k = np.maximum(0, h @ V + c)
        z = k @ U + d
        p = np.exp(z - z.max(1, keepdims=True))
        return h, k, p / p.sum(1, keepdims=True)

    m = [np.zeros_like(a) for a in params]
    v = [a.copy() for a in m]
    step = 0
    history = []
    checkpoints = [U.round(7).tolist()]
    batches = 469 if mnist else 90 if augment else 15
    for _ in range(epochs):
        for idx in np.array_split(rng.permutation(len(X)), batches):
            x = X[idx]
            h, k, p = forward(x)
            # Cross-entropy gradient through softmax, then two ReLU layers.
            e = (p - Y[idx]) / len(idx)
            f = (e @ U.T) * (k > 0)
            g = (f @ V.T) * (h > 0)
            grads = [x.T @ g, g.sum(0), h.T @ f, f.sum(0), k.T @ e, e.sum(0)]
            step += 1
            for i, (a, grad) in enumerate(zip(params, grads)):
                m[i] = .9 * m[i] + .1 * grad
                v[i] = .999 * v[i] + .001 * grad ** 2
                a -= .003 * (m[i] / (1 - .9 ** step)) / (np.sqrt(v[i] / (1 - .999 ** step)) + 1e-8)
        checkpoints.append(U.round(7).tolist())
        pred = forward(X)[2]
        history.append([float(-(Y * np.log(pred + 1e-15)).sum() / len(X)),
                        float((pred.argmax(1) == Y.argmax(1)).mean())])
    for a in params:
        a[:] = a.round(7)
    probs = forward(T)[2]
    correct = int((probs.argmax(1) == t).sum())
    print(f"{name}: {correct}/{len(t)}")
    model = dict(name=name, classes=classes, checkpoints=checkpoints,
                 weights=[a.tolist() for a in params], history=history, correct=correct)
    if not mnist:
        model.update(samples=(T*16).astype(int).tolist(), labels=t.tolist(),
                     train=(base*16).astype(int).tolist(), targets=labels.tolist())
    return model


def train_mnist():
    with np.load(ROOT / "data/mnist.npz", allow_pickle=False) as raw:
        split = (raw["x_train"].reshape(-1, 784) / 255, raw["x_test"].reshape(-1, 784) / 255,
                 raw["y_train"], raw["y_test"])
    model = train("MNIST", list("0123456789"), split, 12, mnist=True)
    (ROOT / "data/mnist-model.json").write_text(json.dumps(model, separators=(',', ':')), encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:] == ["--mnist"]:
        train_mnist()
        build()
        sys.exit(0)
    shapes = ["Cercle", "Carré", "Triangle"]
    operators = ["+", "−", "×", "="]
    models = [
        train("Chiffres manuscrits", list("0123456789"), digits(), 45, True),
        train("Formes géométriques", shapes, synthetic(shapes, 71), 25),
        train("Signes de calcul", operators, synthetic(operators, 72), 25),
    ]
    path = ROOT / "data/models.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(models, ensure_ascii=False, separators=(',', ':')), encoding="utf-8")
    build()
