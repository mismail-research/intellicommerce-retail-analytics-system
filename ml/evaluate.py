"""Run the full, leak-free model evaluation and save results.

Protocol (details in models/evaluator.py):
  chronological split  train 70% | ranker 7.5% | tune 7.5% | test 15%
  signals + ARM rules from train only, rankers fitted on the ranker split,
  HRE weights tuned on the tune split, every model scored once on test.
"""
import argparse
import json
from pathlib import Path

from arm_engine import run_arm
from models.evaluator import (
    MODEL_ERA, RANKER_BACKEND, ModelEvaluator, Signals, _window, make_cases, paired_bootstrap_p, summarise,
)
from preprocess import preprocess
from progress import ProgressTracker

SPLIT = {"train": 0.70, "ranker": 0.075, "tune": 0.075, "test": 0.15}


def _rule_key(rule):
    return (tuple(sorted(rule["antecedents"])), tuple(sorted(rule["consequents"])))


def run_evaluation(
    csv_path: str,
    output_path: str | None = None,
    progress_file: str | None = None,
    *,
    seed: int = 42,
    max_baskets: int = 15000,
    max_test_cases: int = 2000,
    min_support: float = 0.02,
    min_confidence: float = 0.3,
) -> dict:
    tracker = ProgressTracker(total_steps=8, progress_file=progress_file)

    tracker.step(f"Loading & cleaning CSV: {Path(csv_path).name}")
    data = preprocess(csv_path)
    baskets, customers = _window(data["baskets"], data.get("basket_customers"), max_baskets)
    dates = data.get("basket_dates") or []
    dates = dates[-len(baskets):] if dates else []

    n = len(baskets)
    a = int(n * SPLIT["train"])
    b = int(n * (SPLIT["train"] + SPLIT["ranker"]))
    c = int(n * (SPLIT["train"] + SPLIT["ranker"] + SPLIT["tune"]))
    train, ranker_b, tune_b, test_b = baskets[:a], baskets[a:b], baskets[b:c], baskets[c:]
    if min(len(train), len(ranker_b), len(tune_b), len(test_b)) < 2:
        raise ValueError(f"Not enough baskets to evaluate ({n}); need at least ~30 multi-item invoices")

    tracker.step(f"Running Apriori on {len(train):,} training baskets...")
    arm_apriori = run_arm(train, "apriori", min_support, min_confidence, measure_memory=True)

    tracker.step(f"Running FP-Growth on {len(train):,} training baskets...")
    arm_fp = run_arm(train, "fpgrowth", min_support, min_confidence, measure_memory=True)
    identical = {_rule_key(r) for r in arm_apriori["rules"]} == {_rule_key(r) for r in arm_fp["rules"]}

    tracker.step("Building signals from the training split only...")
    signals = Signals(train, customers[:a] if customers else None, arm_fp["rules"])
    evaluator = ModelEvaluator(signals)

    tracker.step("Training tree rankers on the ranker split...")
    evaluator._fit_rankers(make_cases(ranker_b, seed=seed + 1, cap=3000))

    tracker.step("Tuning HRE fusion weights on the tune split...")
    tuning = evaluator._tune_hre(make_cases(tune_b, seed=seed + 2, cap=1500))
    print(f"    Best HRE weights: {tuning['weights']} (+ {tuning['ranker']})", flush=True)

    def on_model(i, total, name):
        pct = int(70 + (i / total) * 25)
        print(f"    Model {i}/{total}  {ProgressTracker._bar(pct)}  {pct}%  Evaluating: {name}", flush=True)

    tracker.step("Scoring every model on the held-out test split...")
    test_cases = make_cases(test_b, seed=seed + 3, cap=max_test_cases)
    run = evaluator.evaluate_models(test_cases, on_progress=on_model)
    summary = summarise(run["per_case"], seed)

    results = []
    for name, metrics in summary.items():
        results.append({
            "name": name,
            "era": MODEL_ERA.get(name, "baseline"),
            "is_proposed": name == "IntelliCommerce HRE",
            "is_ours": True,
            "source": "Our experiment",
            "runtime_ms": run["timing"][name],
            "backend": RANKER_BACKEND.get(name),
            **metrics,
        })
    arm_row = next(r for r in results if r["name"].startswith("ARM"))
    arm_row["note"] = ("Apriori and FP-Growth mine identical rules at the same thresholds; "
                       "they differ only in runtime and memory (see arm_comparison).")
    results.sort(key=lambda x: x["ndcg@10"], reverse=True)
    for i, r in enumerate(results):
        r["rank"] = i + 1

    proposed = next(r for r in results if r["is_proposed"])
    best_single = max((r for r in results if not r["is_proposed"]), key=lambda x: x["ndcg@10"])
    p_value = paired_bootstrap_p(
        [s["ndcg@10"] for s in run["per_case"][proposed["name"]]],
        [s["ndcg@10"] for s in run["per_case"][best_single["name"]]],
        seed,
    )

    output = {
        "dataset": Path(csv_path).name,
        "total_transactions": data["total_transactions"],
        "total_products": data["total_products"],
        "protocol": {
            "split": "chronological by invoice date" if any(dates) else "file order (no dates in CSV)",
            "window_baskets": n,
            "train_baskets": len(train),
            "ranker_baskets": len(ranker_b),
            "tune_baskets": len(tune_b),
            "test_baskets": len(test_b),
            "test_cases": len(test_cases),
            "train_period": [dates[0], dates[a - 1]] if any(dates) else None,
            "test_period": [dates[c], dates[-1]] if any(dates) else None,
            "context": "random 50% of each test basket shown, other 50% hidden (seeded)",
            "seed": seed,
            "leakage_guard": "rules, co-occurrence, popularity and SVD built from train split only",
        },
        "models": results,
        "hre": tuning,
        "improvement": {
            "ndcg_gain_vs_best_single": round(proposed["ndcg@10"] - best_single["ndcg@10"], 4),
            "hit_gain_vs_best_single": round(proposed["hit@10"] - best_single["hit@10"], 4),
            "best_single_model": best_single["name"],
            "proposed_rank": proposed["rank"],
            "p_value_ndcg": p_value,
            "significant_at_0.05": p_value < 0.05,
        },
        "arm_comparison": {
            "identical_rules": identical,
            "apriori": {k: arm_apriori.get(k, 0) for k in ("runtime_ms", "rule_count", "avg_lift", "peak_memory_mb")},
            "fpgrowth": {k: arm_fp.get(k, 0) for k in ("runtime_ms", "rule_count", "avg_lift", "peak_memory_mb")},
        },
    }

    tracker.step("Saving results to model_results.json...")
    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "w") as f:
            json.dump(output, f, indent=2)

    sig = "significant" if p_value < 0.05 else "NOT significant"
    tracker.done(f"HRE rank #{proposed['rank']} | best single: {best_single['name']} | p={p_value} ({sig})")
    return output


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", default=str(root / "data" / "sample" / "online_retail_sample.csv"))
    args = parser.parse_args()
    result = run_evaluation(
        args.csv,
        str(root / "data" / "processed" / "model_results.json"),
        str(root / "data" / "processed" / "training_progress.json"),
    )
    print(json.dumps(result["improvement"], indent=2))
