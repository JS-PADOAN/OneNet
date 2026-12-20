"""Bundle the ordered ES modules and local data for use with file://."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODULES = ("network", "themes", "diagram", "drawing", "replay", "lessons", "course", "exams",
           "selection", "evolution", "performance", "corrections", "reproduction", "trials",
           "comparison", "timeline", "app")


def build():
    template = (ROOT / "viewer.html").read_text(encoding="utf-8")
    css = "\n".join((ROOT / f"src/{name}.css").read_text(encoding="utf-8")
                    for name in ("style", "course", "timeline", "performance", "reproduction", "comparison"))
    models = (ROOT / "data/models.json").read_text(encoding="utf-8")
    json.loads(models)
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
            .replace("/* MODULES */", "\n\n".join(modules)))
    (ROOT / "Digits.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build()
