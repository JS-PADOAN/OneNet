"""Bundle the ordered ES modules and local data for use with file://."""
import ast
import base64
import hashlib
import json
import re
import statistics
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODULES = ("network", "images", "cascade", "themes", "diagram", "drawing", "replay", "lessons", "course", "exams",
           "selection", "mutations", "learning", "spatial", "spatialLearning", "evolution", "performance", "corrections", "reproduction", "trials",
           "learningControls", "mutationControls", "comparison", "energy", "champions", "timeline", "volume", "cascadeView", "app")


def mnist_bundle():
    # Keras archive, four uint8 arrays. Keep the offline build independent of numpy.
    path = ROOT / "data/mnist.npz"
    expected = "731c5ac602752760c8e48fbffcf8c3b850d9dc2a2aedcf2cc48468fc17b673d1"
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError("Invalid MNIST archive")
    with zipfile.ZipFile(path) as archive:
        raw = bytearray()
        for key, count in (("y_train", 60000), ("y_test", 10000),
                           ("x_train", 60000 * 784), ("x_test", 10000 * 784)):
            array = archive.read(key + ".npy")
            offset = 10 + int.from_bytes(array[8:10], 'little')
            assert len(array) == count + offset
            raw.extend(array[offset:])
    return base64.b64encode(zlib.compress(raw)).decode("ascii")


def pack_stages(path):
    """Pack the frozen float32 arrays in input-major order, without numpy."""
    with zipfile.ZipFile(path) as archive:
        def read_array(key):
            data = archive.read(key + ".npy")
            if not data.startswith(b"\x93NUMPY\x01\x00"):
                raise ValueError(f"Unexpected NPY version for {key}")
            offset = 10 + int.from_bytes(data[8:10], "little")
            return ast.literal_eval(data[10:offset].decode("ascii")), data[offset:]

        def tensor(key):
            info, raw = read_array(key)
            shape = info["shape"]
            if info["descr"] != "<f4":
                raise ValueError(f"Unexpected float format for {key}")
            if info["fortran_order"]:
                # The last two CNN classifiers are transposed matrices.
                rows, cols = shape
                cells = [raw[i:i+4] for i in range(0, len(raw), 4)]
                raw = b"".join(cells[c * rows + r] for r in range(rows) for c in range(cols))
            return base64.b64encode(raw).decode("ascii")

        stages = json.loads(read_array("config")[1].decode("utf-32le"))
        for i, stage in enumerate(stages):
            stage["layers"] = [
                dict(stride=stride, pad=pad, pool=pool, weights=tensor(f"w{i}_{j}"), bias=tensor(f"b{i}_{j}"))
                for j, (stride, pad, pool) in enumerate(stage["layers"])
            ]
    return stages


def cascade_bundle():
    folder = ROOT / "experiments/mnist"
    results = json.loads((folder / "results.json").read_text())
    for model, runs in results["benchmark"]["samples"].items():
        results["test"][model]["microjoules"] = statistics.median(pair[0] for pair in runs)
    comparison = {}
    for filename in ("early-results.json", "early-validation.json"):
        run = json.loads((folder / filename).read_text())
        dataset = run["benchmark"]["dataset"]
        comparison[dataset] = run[dataset]
        for model, pairs in run["benchmark"]["samples"].items():
            comparison[dataset][model]["microjoules"] = statistics.median(p[0] for p in pairs)
    early = {name: pack_stages(folder / f"{name}.npz") for name in ("classic", "spatial")}
    return json.dumps(dict(stages=pack_stages(folder / "cascade.npz"), early=early,
                           comparison=comparison, test=results["test"], validation=results["validation"]),
                      separators=(",", ":"))


def build():
    template = (ROOT / "viewer.html").read_text(encoding="utf-8")
    css = "\n".join((ROOT / f"src/{name}.css").read_text(encoding="utf-8")
                    for name in ("style", "course", "timeline", "performance", "reproduction", "comparison", "learning", "mutations", "champions", "spatial", "cascade"))
    models = (ROOT / "data/models.json").read_text(encoding="utf-8")
    json.loads(models)
    mnist_model = (ROOT / "data/mnist-model.json").read_text(encoding="utf-8")
    json.loads(mnist_model)
    modules = []
    for name in MODULES:
        code = (ROOT / f"src/{name}.mjs").read_text(encoding="utf-8")
        # Only named, single-line imports of earlier modules are supported.
        for dependency in re.findall(r"^import \{.*?\} from '\./(\w+)\.mjs'$", code, re.M):
            assert dependency in MODULES[:MODULES.index(name)]
        code = re.sub(r"^import \{.*?\} from '\./\w+\.mjs'$", "", code, flags=re.M)
        code = re.sub(r"^export (?=(?:function\*?|const|class) )", "", code, flags=re.M)
        modules.append(f"// {name}.mjs\n{code.strip()}")
    page = (template.replace("/* STYLES */", css)
            .replace("MODEL_DATA", models.replace("<", r"\u003c"))
            .replace("MNIST_MODEL", mnist_model)
            .replace("CASCADE_MODEL", cascade_bundle())
            .replace("/* MODULES */", "\n\n".join(modules))
            .replace("MNIST_DATA", mnist_bundle()))
    (ROOT / "Digits.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build()
