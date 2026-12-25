#!/usr/bin/env python3
"""Train/evaluate all models with progress % shown in terminal.

Usage:
  python train.py              → full dataset (data/raw/)
  python train.py --sample     → fast test (data/sample/, ~20 min on 2014 MacBook)
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from evaluate import run_evaluation

OUT = ROOT.parent / "data" / "processed" / "model_results.json"
PROG = ROOT.parent / "data" / "processed" / "training_progress.json"

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", action="store_true", help="Use 15k row sample (faster)")
    args = parser.parse_args()

    if args.sample:
        csv = ROOT.parent / "data" / "sample" / "online_retail_sample.csv"
    else:
        csv = ROOT.parent / "data" / "raw" / "online_retail.csv"
        if not csv.exists() or csv.stat().st_size < 1000:
            csv = ROOT.parent / "data" / "sample" / "online_retail_sample.csv"
            print("WARNING: Full dataset not found, using sample.")

    print("=" * 60)
    print("  IntelliCommerce Training")
    print(f"  Dataset : {csv.name}")
    print(f"  Progress: {PROG}")
    print("=" * 60)

    result = run_evaluation(str(csv), str(OUT), str(PROG))

    imp = result["improvement"]
    print(f"Best single model : {imp['best_single_model']}")
    print(f"HRE rank          : #{imp['proposed_rank']}")
    print(f"NDCG improvement  : +{imp['ndcg_gain_vs_best_single']}")
    print(f"Results saved     : {OUT}")
