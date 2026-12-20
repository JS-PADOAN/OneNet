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


def paired_gain(samples):
    """Compare medians, resampling whole forward/reverse pairs to retain order balance."""
    classic = np.asarray(samples["classic"])[:, 0]
    cascade = np.asarray(samples["cascade8"])[:, 0]
    if len(classic) < 4 or len(classic) % 2 or min(classic.min(), cascade.min()) <= 0:
        return None
    rng = np.random.default_rng(42)
    pairs = len(classic) // 2
    estimates = []
    for _ in range(50):
        groups = rng.integers(0, pairs, size=(1000, pairs))
        idx = (2 * groups[:, :, None] + np.arange(2)).reshape(1000, -1)
        ratio = np.median(classic[idx], axis=1) / np.median(cascade[idx], axis=1)
        estimates.extend(100 * (1 - ratio))
    return dict(classic_saving_percent=float(100 * (1 - np.median(classic) / np.median(cascade))),
                interval_95=np.percentile(estimates, [2.5, 97.5]).tolist(),
                wins=int((classic < cascade).sum()), rounds=len(classic))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--test", action="store_true", help="Also open and time the official test set")
    group.add_argument("--validation", action="store_true", help="Time the 250 OneNet images only")
    parser.add_argument("--confirm", action="store_true",
                        help="Compare classic and cascade8 on one million test images per round")
    parser.add_argument("--rounds", type=int, default=0, help="Timed rounds per model")
    parser.add_argument("--output", type=Path, help="Save scores and all timings as JSON")
    args = parser.parse_args()
    if args.rounds < 0:
        parser.error("Expected a nonnegative number of rounds")
    if args.confirm and not (args.test and args.rounds):
        parser.error("--confirm requires --test and --rounds")
    fn = compile_runtime()
    models = {k: Model(fn, stages) for k, stages in classifiers().items()}
    if args.confirm:
        models = {name: models[name] for name in ("cascade8", "classic")}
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
        repeats = 100 if args.confirm else (200000 + len(x) - 1) // len(x)
        samples = measure(models, x, args.rounds, repeats)
        report(samples)
        comparison = paired_gain(samples)
        if comparison:
            print("Classic relative to cascade8", comparison)
            results["classic_vs_cascade8"] = comparison
        results["benchmark"] = dict(dataset=name, repeats=repeats,
                                    unit=["microjoules_per_image", "microseconds_per_image"],
                                    samples=samples)
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
