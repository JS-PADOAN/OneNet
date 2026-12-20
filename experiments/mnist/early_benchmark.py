"""Evaluate the frozen early exits against both versions of the cascade."""
import argparse
import json
from pathlib import Path

import numpy as np

from benchmark import measure, report, summarize
from runtime import DATA, HERE, Model, compile_runtime, load, quantize_first, split


def classifiers():
    cascade = load(HERE / "cascade.npz")
    return {"cascade": cascade, "cascade8": quantize_first(cascade),
            "classic": load(HERE / "classic.npz"), "spatial": load(HERE / "spatial.npz")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--test", action="store_true", help="Also open and time the official test set")
    group.add_argument("--validation", action="store_true", help="Time the 250 OneNet images only")
    parser.add_argument("--rounds", type=int, default=0, help="Timed rounds per model")
    parser.add_argument("--output", type=Path, help="Save scores and all timings as JSON")
    args = parser.parse_args()
    if args.rounds < 0:
        parser.error("Expected a nonnegative number of rounds")
    fn = compile_runtime()
    models = {k: Model(fn, stages) for k, stages in classifiers().items()}
    _, dev, valid = split()
    datasets = {"validation": valid, "development": dev}
    if args.test:
        with np.load(DATA / "mnist.npz") as data:
            datasets["test"] = data["x_test"], data["y_test"]
    results = {}
    for split_name, images in datasets.items():
        results[split_name] = {}
        for name, model in models.items():
            score = summarize(model, *images)
            results[split_name][name] = score
            print(split_name, name, score, flush=True)
    if args.rounds:
        name = "test" if args.test else "validation" if args.validation else "development"
        x = datasets[name][0]
        repeats = (200000 + len(x) - 1) // len(x)
        samples = measure(models, x, args.rounds, repeats)
        report(samples)
        results["benchmark"] = dict(dataset=name, repeats=repeats,
                                    unit=["microjoules_per_image", "microseconds_per_image"],
                                    samples=samples)
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
