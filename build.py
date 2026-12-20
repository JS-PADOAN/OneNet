"""Bundle the ordered ES modules and local data for use with file://."""
import base64
import hashlib
import json
import re
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODULES = ("network", "images", "themes", "diagram", "drawing", "replay", "lessons", "course", "exams",
           "selection", "mutations", "learning", "spatial", "spatialLearning", "evolution", "performance", "corrections", "reproduction", "trials",
           "learningControls", "mutationControls", "comparison", "energy", "champions", "timeline", "volume", "app")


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


def build():
    template = (ROOT / "viewer.html").read_text(encoding="utf-8")
    css = "\n".join((ROOT / f"src/{name}.css").read_text(encoding="utf-8")
                    for name in ("style", "course", "timeline", "performance", "reproduction", "comparison", "learning", "mutations", "champions", "spatial"))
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
            .replace("/* MODULES */", "\n\n".join(modules))
            .replace("MNIST_DATA", mnist_bundle()))
    (ROOT / "Digits.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build()
