"""Compare single-image predictions with warm weights, on the same images."""
import argparse
import json
from pathlib import Path

import numpy as np

from runtime import DATA, HERE, Model, compile_runtime, load, reference, split


def summarize(model, x, y):
    labels, exits, _ = model.evaluate(x)
    return dict(correct=int((labels == y).sum()), n=len(x),
                exits=np.bincount(exits, minlength=len(model.macs)).tolist(),
                mean_macs=float(np.cumsum(model.macs)[exits].mean()),
                max_macs=sum(model.macs))


def measure(models, images, rounds, repeats):
    samples = {name: [] for name in models}
    for model in models.values():
        model.evaluate(images, min(5, repeats))
    rng = np.random.default_rng(42)
    # Reverse the order in paired rounds to balance drift.
    for r in range(rounds):
        if r % 2 == 0:
            order = list(models)
            rng.shuffle(order)
        else:
            order.reverse()
        for name in order:
            _, _, stats = models[name].evaluate(images, repeats)
            samples[name].append(stats.tolist())
    return samples


def report(samples):
    for name, pairs in samples.items():
        energy, delay = np.array(pairs).T
        print(name, end="  ")
        if energy.min() > 0:
            lo, med, hi = np.percentile(energy, [25, 50, 75])
            print(f"{med:.3f} µJ/image [Q1 {lo:.3f}, Q3 {hi:.3f}]", end="  ")
        else:
            print("CPU energy unavailable", end="  ")
        print(f"{np.median(delay):.3f} µs/image")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=HERE / "cascade.npz")
    parser.add_argument("--test", action="store_true", help="Also open the official test set")
    parser.add_argument("--rounds", type=int, default=0, help="Timed rounds per model")
    parser.add_argument("--output", type=Path, help="Save scores and all timings as JSON")
    args = parser.parse_args()
    fn = compile_runtime()
    models = {"reference": Model(fn, reference()), "cascade": Model(fn, load(args.model))}
    _, dev, valid = split()
    # The reference was trained on all 60,000 images. Its only held-out score is test.
    results = {name: summarize(models["cascade"], *data)
               for name, data in [("validation", valid), ("development", dev)]}
    x = dev[0]
    if args.test:
        with np.load(DATA / "mnist.npz") as data:
            x, y = data["x_test"], data["y_test"]
        results["test"] = {name: summarize(model, x, y) for name, model in models.items()}
    print(json.dumps(results, indent=2))
    if args.rounds:
        repeats = (200000 + len(x) - 1) // len(x)
        samples = measure(models, x, args.rounds, repeats)
        report(samples)
        results["benchmark"] = dict(dataset="test" if args.test else "development",
                                    unit=["microjoules_per_image", "microseconds_per_image"],
                                    repeats=repeats, samples=samples)
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
