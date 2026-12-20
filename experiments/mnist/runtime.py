"""Single-image CPU inference for independent networks and shared early exits."""
import ctypes as ct
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "data"
MODES = ("full", "avg", "max", "0", "1", "2", "3")
BLOCKS = ("independent", "dense", "conv", "refine")


def split():
    with np.load(DATA / "mnist.npz") as data:
        x, y = data["x_train"], data["y_train"]
    # Same 25 first occurrences per class as src/lessons.mjs::courseSplit.
    valid = np.sort(np.concatenate([np.flatnonzero(y == k)[:25] for k in range(10)]))
    pool = np.setdiff1d(np.arange(len(y)), valid)
    return [(x[i], y[i]) for i in (pool[:-2750], pool[-2750:], valid)]


def reference():
    weights = json.loads((DATA / "mnist-model.json").read_text())["weights"]
    return [dict(side=28, mode="full", threshold=0, layers=[
        (0, 0, 0, w, b) for w, b in zip(weights[::2], weights[1::2])
    ])]


def save(stages, path):
    config, arrays = [], {}
    for i, stage in enumerate(stages):
        desc = dict(stage, layers=[])
        for j, (stride, pad, pool, w, b) in enumerate(stage["layers"]):
            desc["layers"].append([stride, pad, pool])
            arrays[f"w{i}_{j}"] = np.asarray(w, np.float32)
            arrays[f"b{i}_{j}"] = np.asarray(b, np.float32)
        config.append(desc)
    np.savez_compressed(path, config=json.dumps(config), **arrays)


def load(path):
    with np.load(path, allow_pickle=False) as data:
        stages = json.loads(data["config"].item())
        for i, stage in enumerate(stages):
            stage["layers"] = [
                (*opts, data[f"w{i}_{j}"], data[f"b{i}_{j}"])
                for j, opts in enumerate(stage["layers"])
            ]
    return stages


def quantize_first(stages):
    """Quantize only the first projection. Keep the classifier in float32."""
    first = stages[0]
    stride, pad, pool, w, b = first["layers"][0]
    if first["mode"] != "avg" or stride or "scales" in first:
        raise ValueError("Expected an unquantized dense projection of 2x2 means")
    # One scale per output. Incorporate division by 255 into dequantization.
    scale = np.maximum(np.abs(w).max(axis=0), np.float32(1e-8)) / 127
    quantized = np.rint(w / scale).astype(np.int8)
    layers = [(stride, pad, pool, quantized, b), *first["layers"][1:]]
    return [dict(first, scales=(scale / 255).tolist(), layers=layers), *stages[1:]]


class Layer(ct.Structure):
    _fields_ = [(k, ct.c_int) for k in ("inputs", "outputs", "stride", "pad", "pool")] + [
        ("weights", ct.c_void_p), ("bias", ct.c_void_p)]


class Stage(ct.Structure):
    _fields_ = [("side", ct.c_int), ("mode", ct.c_int), ("count", ct.c_int),
                ("threshold", ct.c_float), ("layers", ct.POINTER(Layer)),
                ("block", ct.c_int), ("residual", ct.c_float),
                ("packed", ct.c_void_p), ("scales", ct.c_void_p), ("offsets", ct.c_void_p)]


def compile_runtime():
    mac = sys.platform == "darwin"
    flags = ["-dynamiclib", "-mcpu=native"] if mac else ["-shared", "-fPIC", "-march=native"]
    with tempfile.TemporaryDirectory() as temp:
        target = Path(temp) / "libinfer.so"
        subprocess.run(["c++", "-std=c++17", "-O3", "-ffast-math", *flags,
                        str(HERE / "infer.cpp"), "-o", str(target)], check=True)
        fn = ct.CDLL(str(target)).run
        fn.argtypes = [ct.POINTER(Stage), ct.c_int, ct.c_void_p, ct.c_int, ct.c_int,
                       ct.c_void_p, ct.c_void_p, ct.c_void_p]
        fn.restype = ct.c_int
    return fn


class Model:
    def __init__(self, fn, stages):
        if not 1 <= len(stages) <= 255:
            raise ValueError("Invalid stage count")
        self.fn = fn
        self.stages = (Stage * len(stages))()
        self.macs, self.buffers = [], []
        width, previous = 0, None
        for i, stage in enumerate(stages):
            side = stage["side"]
            mode = MODES.index(stage["mode"])
            if not isinstance(side, int) or not 1 <= side <= (14 if mode else 28):
                raise ValueError("Invalid input shape")
            layers = (Layer * len(stage["layers"]))()
            block = stage.get("block", "independent")
            residual = stage.get("residual", 0)
            allowed = {"independent": (None, "independent"), "dense": (None, "dense"),
                       "conv": ("dense",), "refine": ("conv",)}
            if previous not in allowed[block] or not np.isfinite(residual):
                raise ValueError("Invalid exit order or residual")
            previous = block
            self.stages[i] = Stage(side, mode, len(layers), stage["threshold"], layers,
                                   BLOCKS.index(block), residual)
            channels, pixels, macs = 1, side * side, 0
            if block == "dense":
                if mode != 1 or len(layers) < 2 or any(layer[0] for layer in stage["layers"]):
                    raise ValueError("Invalid dense exit")
                pixels += width
            if block in ("conv", "refine"):
                spec = [(1, 1, 1, 12), (1, 1, 1, 24), (0, 0, 0, 10)]
                if block == "refine":
                    spec = spec[1:]
                    channels = 12
                if (side != (14 if block == "conv" else 7) or mode != 1 or
                        [(s, p, m, len(b)) for s, p, m, _, b in stage["layers"]] != spec):
                    raise ValueError("Invalid shared convolution")
            for j, (stride, pad, pool, w, b) in enumerate(stage["layers"]):
                w, b = [np.ascontiguousarray(v, dtype=np.float32) for v in (w, b)]
                self.buffers.extend((w, b))
                if stride not in (0, 1, 2) or pad not in (0, 1) or pool not in (0, 1):
                    raise ValueError("Invalid kernel")
                if stride:
                    if not side:
                        raise ValueError("Convolution after dense layer")
                    shape = (3, 3, channels, b.size)
                    side = (side + 2 * pad - 3) // stride + 1
                    pixels = side * side
                    if side < (2 if pool else 1):
                        raise ValueError("Invalid filter size")
                else:
                    channels *= pixels
                    pixels, side = 1, 0
                    shape = (channels, b.size)
                if (w.shape != shape or b.ndim != 1 or b.size * pixels > 16384
                        or not np.isfinite(w).all() or not np.isfinite(b).all()):
                    raise ValueError("Invalid parameters")
                macs += pixels * w.size
                layers[j] = Layer(channels, b.size, stride, pad, pool, w.ctypes.data, b.ctypes.data)
                channels = b.size
                if stride and pool:
                    side //= 2
                    pixels = side * side
            if side or channels != 10:
                raise ValueError("Expected ten logits")
            if "scales" in stage:
                weights = np.asarray(stage["layers"][0][3])
                scales = np.ascontiguousarray(stage["scales"], dtype=np.float32)
                if (i or mode != 1 or stage["side"] % 2 or layers[0].stride or len(layers) < 2
                        or scales.shape != (layers[0].outputs,) or not np.isfinite(scales).all()
                        or np.any(weights != weights.astype(np.int8))):
                    raise ValueError("Invalid 8-bit projection")
                packed = np.ascontiguousarray(weights.astype(np.int8).reshape(
                    -1, 4, layers[0].outputs).transpose(0, 2, 1))
                offsets = weights.sum(axis=0, dtype=np.int32) * 128
                self.buffers.extend((packed, offsets, scales))
                self.stages[i].packed = packed.ctypes.data
                self.stages[i].offsets = offsets.ctypes.data
                self.stages[i].scales = scales.ctypes.data
            if block == "dense":
                width = layers[-1].inputs
                if width > 160:
                    raise ValueError("Hidden state exceeds buffer")
            if block in ("conv", "refine"):
                macs += 10
            self.macs.append(macs)

    def evaluate(self, images, repeats=1):
        x = np.ascontiguousarray(images, dtype=np.uint8)
        if not 0 < len(x) < 2**21 or x.shape[1:] != (28, 28) or not 0 < repeats < 2**31:
            raise ValueError("Expected MNIST images and positive repetitions")
        labels, exits = np.empty(len(x), np.uint8), np.empty(len(x), np.uint8)
        stats = np.empty(2, np.float64)
        status = self.fn(self.stages, len(self.stages), x.ctypes.data, len(x), repeats,
                         labels.ctypes.data, exits.ctypes.data, stats.ctypes.data)
        if status:
            raise ValueError("Unsupported channel count")
        return labels, exits, stats
