"""Regression tests for the review fixes.  Run from ml/:  python -m unittest discover tests"""
import sys
import tempfile
import unittest
from pathlib import Path

ML = Path(__file__).resolve().parents[1]
ROOT = ML.parent
sys.path.insert(0, str(ML))

import pandas as pd  # noqa: E402

from arm_engine import auto_mode_sweep, recommend_from_cooccurrence, run_arm  # noqa: E402
from metrics import hit_rate_at_k, ndcg_at_k, precision_at_k, recall_at_k  # noqa: E402
from models.evaluator import ModelEvaluator, Signals, make_cases, paired_bootstrap_p  # noqa: E402
from preprocess import build_basket_table  # noqa: E402

SMOKE = ROOT / "data" / "templates" / "smoke_test_transactions.csv"


class MetricsTest(unittest.TestCase):
    def test_perfect_and_empty_rankings(self):
        rel = {"A", "B"}
        self.assertEqual(hit_rate_at_k(rel, ["A", "X"]), 1.0)
        self.assertAlmostEqual(ndcg_at_k(rel, ["A", "B"]), 1.0)
        self.assertEqual(precision_at_k(rel, ["A", "X"], k=2), 0.5)
        self.assertEqual(recall_at_k(rel, ["A"]), 0.5)
        self.assertEqual(ndcg_at_k(rel, []), 0.0)


class PreprocessTest(unittest.TestCase):
    def test_line_order_kept_and_baskets_chronological(self):
        df = pd.DataFrame({
            "InvoiceNo": ["2", "2", "1", "1", "1"],
            "Description": ["ZEBRA", "APPLE", "MANGO", "BANANA", "MANGO"],
            "InvoiceDate": ["2010-01-02", "2010-01-02", "2010-01-01", "2010-01-01", "2010-01-01"],
            "CustomerID": ["c2", "c2", "c1", "c1", "c1"],
        })
        baskets, dates, custs = build_basket_table(df)
        self.assertEqual(baskets, [["MANGO", "BANANA"], ["ZEBRA", "APPLE"]])  # by date, not alphabetical
        self.assertEqual(custs, ["c1", "c2"])
        self.assertTrue(dates[0] < dates[1])


class ArmTest(unittest.TestCase):
    BASKETS = [["A", "B"], ["A", "B", "C"], ["A", "C"], ["B", "C"], ["A", "B"], ["D", "E"]] * 5

    def test_apriori_and_fpgrowth_mine_identical_rules(self):
        key = lambda r: (tuple(r["antecedents"]), tuple(r["consequents"]))  # noqa: E731
        ap = run_arm(self.BASKETS, "apriori", 0.1, 0.3)
        fp = run_arm(self.BASKETS, "fpgrowth", 0.1, 0.3)
        self.assertEqual({key(r) for r in ap["rules"]}, {key(r) for r in fp["rules"]})

    def test_identical_rules_when_500_cap_cuts_through_ties(self):
        # Real sample data: 4,689 rules, 20 of them tied on lift at position 500
        from preprocess import preprocess
        baskets = preprocess(str(ROOT / "data" / "sample" / "online_retail_sample.csv"))["baskets"]
        ap = run_arm(baskets, "apriori", 0.02, 0.3)
        fp = run_arm(baskets, "fpgrowth", 0.02, 0.3)
        self.assertEqual(ap["rule_count"], 500)
        self.assertEqual(ap["rules"], fp["rules"])  # same rules, same order

    def test_memory_is_measured_when_requested(self):
        self.assertGreater(run_arm(self.BASKETS, "fpgrowth", 0.1, 0.3, measure_memory=True)["peak_memory_mb"], 0)

    def test_auto_sweep_finds_rules_and_reports_grid(self):
        res = auto_mode_sweep(self.BASKETS, min_rules=1)
        self.assertGreater(res["rule_count"], 0)
        self.assertEqual(len(res["sweep"]), 9)

    def test_cooccurrence_lift_is_real_lift(self):
        # D and E always appear together in 1/6 of baskets: lift = 1 / (5/30) = 6
        recs = recommend_from_cooccurrence(self.BASKETS, "D")
        self.assertEqual(recs[0]["product"], "E")
        self.assertAlmostEqual(recs[0]["lift"], 6.0, places=3)


class EvaluatorTest(unittest.TestCase):
    def test_cases_split_each_basket_into_disjoint_halves(self):
        basket = ["A", "B", "C", "D", "E"]
        (context, hidden), = make_cases([basket], seed=1)
        self.assertFalse(set(context) & hidden)
        self.assertEqual(set(context) | hidden, set(basket))

    def test_signals_only_know_training_items(self):
        train = [["A", "B"], ["A", "B", "C"]]
        sig = Signals(train, rules=[])
        self.assertNotIn("Z", sig.item_count)
        self.assertEqual(sig.cf_scores({"Z"})[0], {})

    def test_paired_bootstrap(self):
        self.assertLess(paired_bootstrap_p([1.0] * 50, [0.0] * 50), 0.05)
        self.assertGreater(paired_bootstrap_p([0.0] * 50, [1.0] * 50), 0.5)

    def test_live_hybrid_recommend_returns_items(self):
        baskets = [["A", "B", "C"], ["A", "B"], ["B", "C"], ["A", "C", "D"]] * 30
        rules = run_arm(baskets, "fpgrowth", 0.1, 0.3)["rules"]
        recs = ModelEvaluator.for_live(baskets, rules).hybrid_recommend("A", top_n=3)
        self.assertTrue(recs)
        self.assertNotIn("A", [r["product"] for r in recs])


class EndToEndTest(unittest.TestCase):
    def test_evaluation_runs_on_smoke_dataset(self):
        from evaluate import run_evaluation
        with tempfile.TemporaryDirectory() as tmp:
            out = run_evaluation(str(SMOKE), str(Path(tmp) / "r.json"), str(Path(tmp) / "p.json"))
        names = [m["name"] for m in out["models"]]
        self.assertEqual(len(names), len(set(names)), "duplicate model rows")
        self.assertNotIn("NCF", names)
        self.assertNotIn("LightGCN", names)
        p = out["protocol"]
        self.assertEqual(p["train_baskets"] + p["ranker_baskets"] + p["tune_baskets"] + p["test_baskets"],
                         p["window_baskets"])
        for m in out["models"]:
            lo, hi = m["ci95"]["ndcg@10"]
            self.assertLessEqual(lo, m["ndcg@10"] + 1e-9)
            self.assertGreaterEqual(hi, m["ndcg@10"] - 1e-9)


class CsvPathGuardTest(unittest.TestCase):
    def test_rejects_files_outside_data_folders(self):
        import app
        with self.assertRaises(app.BadRequest):
            app._safe_csv_path(str(ML / "app.py"))
        with self.assertRaises(app.BadRequest):
            app._safe_csv_path("C:/Windows/win.ini")
        self.assertTrue(app._safe_csv_path(str(SMOKE)).endswith("smoke_test_transactions.csv"))


if __name__ == "__main__":
    unittest.main()
