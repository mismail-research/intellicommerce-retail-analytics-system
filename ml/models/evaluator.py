"""Recommendation baselines and the IntelliCommerce HRE hybrid ensemble.

Evaluation protocol (leak-free, see ModelEvaluator.evaluate_all):

    baskets sorted by invoice date
    |------------ train 70% ------------|-- ranker 7.5% --|-- tune 7.5% --|---- test 15% ----|

  * every signal (ARM rules, co-occurrence, popularity, SVD factors) is built
    from TRAIN baskets only, so no model has seen a test basket;
  * the tree rankers (RF / XGBoost / LightGBM) are fitted on RANKER baskets,
    whose labels the signals never saw;
  * the HRE fusion weights are grid-searched on TUNE baskets;
  * every model is scored exactly once on TEST baskets.

For each held-out basket a seeded random half of its items is shown as the
context ("already in the cart") and the model must recommend the hidden half.
"""
import itertools
import math
import random
import time
import warnings
from collections import Counter, defaultdict
from typing import Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier, HistGradientBoostingClassifier, RandomForestClassifier

from metrics import aggregate_metrics, f1_score, hit_rate_at_k, ndcg_at_k, precision_at_k, recall_at_k

try:
    from xgboost import XGBClassifier
    HAS_XGB = True
except Exception:
    HAS_XGB = False

try:
    from lightgbm import LGBMClassifier
    HAS_LGBM = True
except Exception:
    HAS_LGBM = False

K = 10
# Feature matrix columns built for every (context, candidate) pair
CF, ARM, MF, POP, CONF_MAX, LOG_COUNT, CTX_LEN = range(7)
FEATURE_NAMES = ["item_cf", "arm", "svd_mf", "popularity", "max_confidence", "log_count", "context_len"]

MODEL_ERA = {
    "Popularity": "baseline",
    "ARM (Apriori / FP-Growth)": "legacy",
    "Item-CF": "classic",
    "SVD-MF": "classic",
    "Random Forest": "old_ml",
    "XGBoost": "ml",
    "LightGBM": "modern_ml",
    "IntelliCommerce HRE": "proposed",
}

# HRE weight grid: (item_cf, arm, svd_mf, popularity, tree_ranker)
HRE_GRID = {
    "item_cf": [0.5, 1.0],
    "arm": [0.0, 0.25, 0.5, 1.0],
    "svd_mf": [0.0, 0.25, 0.5, 1.0],
    "popularity": [0.0, 0.1, 0.25],
    "ranker": [0.0, 0.5, 1.0, 2.0],
}
DEFAULT_HRE_WEIGHTS = {"item_cf": 1.0, "arm": 0.25, "svd_mf": 0.25, "popularity": 0.1, "ranker": 0.5}


def _normalise(scores: Dict[str, float]) -> Dict[str, float]:
    if not scores:
        return {}
    top = max(scores.values())
    return {k: v / top for k, v in scores.items()} if top > 0 else {}


def _top(scores: Dict[str, float], n: int) -> List[str]:
    return [k for k, _ in sorted(scores.items(), key=lambda kv: (-kv[1], kv[0]))[:n]]


class Signals:
    """Every recommendation signal, built from one set of (training) baskets."""

    def __init__(
        self,
        baskets: List[List[str]],
        customers: Optional[List[Optional[str]]] = None,
        rules: Optional[List[Dict]] = None,
        mf_items: int = 1000,
        mf_dim: int = 32,
        max_basket_len: int = 50,
    ):
        self.item_count: Counter = Counter()
        for b in baskets:
            self.item_count.update(set(b))
        max_c = max(self.item_count.values()) if self.item_count else 1
        self.popularity = {k: v / max_c for k, v in self.item_count.items()}
        self.log_count = {k: math.log1p(v) / math.log1p(max_c) for k, v in self.item_count.items()}
        self.pop_ranked = [k for k, _ in self.item_count.most_common()]

        # Item-item co-occurrence (long baskets truncated to bound O(n^2) pairs)
        self.cooc: Dict[str, Counter] = defaultdict(Counter)
        for b in baskets:
            items = list(dict.fromkeys(b))[:max_basket_len]
            for i, a in enumerate(items):
                for c in items[i + 1:]:
                    self.cooc[a][c] += 1
                    self.cooc[c][a] += 1

        self.timers: Dict[str, float] = defaultdict(float)
        self.set_rules(rules or [])
        self._build_mf(baskets, customers, mf_items, mf_dim)

    def set_rules(self, rules: List[Dict]):
        """Swap in a new rule set (e.g. after a fresh analysis) without rebuilding the other signals."""
        self.rules = rules
        self._rules = [
            (frozenset(r["antecedents"]), list(r["consequents"]), float(r["confidence"]) * float(r["lift"]))
            for r in rules
        ]

    # --- SVD matrix factorisation over customer (or basket) purchase histories ---
    def _build_mf(self, baskets, customers, n_items, dim):
        self.mf_index, self.mf_emb, self.mf_names = None, None, None
        items = [k for k, _ in self.item_count.most_common(n_items)]
        if len(items) < 3:
            return
        idx = {it: i for i, it in enumerate(items)}
        rows: Dict[object, set] = defaultdict(set)
        for i, b in enumerate(baskets):
            key = customers[i] if customers and customers[i] else ("basket", i)
            rows[key].update(idx[x] for x in b if x in idx)
        rows = {k: v for k, v in rows.items() if v}
        if len(rows) < 2:
            return
        m = np.zeros((len(rows), len(items)), dtype=np.float32)
        for r, cols in enumerate(rows.values()):
            m[r, list(cols)] = 1.0
        try:
            _, s, vt = np.linalg.svd(m, full_matrices=False)
        except np.linalg.LinAlgError:
            return
        k = max(1, min(dim, len(s)))
        emb = vt[:k].T * np.sqrt(s[:k])
        norms = np.linalg.norm(emb, axis=1, keepdims=True)
        self.mf_emb = emb / np.where(norms == 0, 1, norms)
        self.mf_index = idx
        self.mf_names = items

    # --- per-context scores (each normalised to max 1) ---
    def cf_scores(self, ctx: set) -> Tuple[Dict[str, float], Dict[str, float]]:
        """Cosine item-CF summed over the context, plus max P(candidate | context item)."""
        cf: Dict[str, float] = defaultdict(float)
        conf: Dict[str, float] = defaultdict(float)
        for a in ctx:
            ca = self.item_count.get(a)
            if not ca:
                continue
            for c, n in self.cooc.get(a, {}).items():
                if c in ctx:
                    continue
                cf[c] += n / math.sqrt(ca * self.item_count[c])
                conf[c] = max(conf[c], n / ca)
        return _normalise(cf), dict(conf)

    def arm_scores(self, ctx: set) -> Dict[str, float]:
        """Fire every rule whose whole antecedent is in the context; score = conf x lift."""
        out: Dict[str, float] = {}
        for ants, cons, w in self._rules:
            if ants <= ctx:
                for c in cons:
                    if c not in ctx and w > out.get(c, 0):
                        out[c] = w
        return _normalise(out)

    def mf_scores(self, ctx: set) -> Dict[str, float]:
        if self.mf_emb is None:
            return {}
        rows = [self.mf_index[a] for a in ctx if a in self.mf_index]
        if not rows:
            return {}
        q = self.mf_emb[rows].mean(axis=0)
        qn = np.linalg.norm(q)
        if qn == 0:
            return {}
        sims = self.mf_emb @ (q / qn)
        out = {self.mf_names[i]: float(s) for i, s in enumerate(sims) if s > 0 and self.mf_names[i] not in ctx}
        return _normalise(out)

    def _timed(self, key, fn, *args):
        t = time.perf_counter()
        out = fn(*args)
        self.timers[key] += time.perf_counter() - t
        return out

    def case_matrix(self, context: Sequence[str], per_signal: int = 50, pop_top: int = 100):
        """Candidate items and their feature matrix for one context.

        Time spent per signal is accumulated in self.timers so each model can be
        charged only for the signals it actually uses.
        """
        ctx = set(context)
        cf, conf = self._timed("item_cf", self.cf_scores, ctx)
        arm = self._timed("arm", self.arm_scores, ctx)
        mf = self._timed("svd_mf", self.mf_scores, ctx)
        t = time.perf_counter()
        cands = set(_top(cf, per_signal)) | set(arm) | set(_top(mf, per_signal))
        cands |= {p for p in self.pop_ranked[:pop_top] if p not in ctx}
        items = sorted(cands)
        feats = np.array(
            [[cf.get(i, 0.0), arm.get(i, 0.0), mf.get(i, 0.0), self.popularity.get(i, 0.0),
              conf.get(i, 0.0), self.log_count.get(i, 0.0), len(ctx) / 10.0] for i in items],
            dtype=np.float64,
        ).reshape(len(items), len(FEATURE_NAMES))
        self.timers["features"] += time.perf_counter() - t
        return items, feats


def make_cases(baskets: List[List[str]], seed: int, cap: Optional[int] = None):
    """Hide a seeded random half of each basket; the other half is the context."""
    rng = random.Random(seed)
    cases = []
    for b in baskets:
        items = list(dict.fromkeys(b))
        if len(items) < 2:
            continue
        rng.shuffle(items)
        k = max(1, len(items) // 2)
        cases.append((items[:k], set(items[k:])))
    if cap and len(cases) > cap:
        cases = rng.sample(cases, cap)
    return cases


def rank_top_k(items: List[str], scores: np.ndarray, k: int = K) -> List[str]:
    """Top-k items with a positive score (ties broken by name for determinism)."""
    order = sorted(range(len(items)), key=lambda i: (-scores[i], items[i]))
    return [items[i] for i in order[:k] if scores[i] > 0]


def case_metrics(relevant: set, ranked: List[str], k: int = K) -> Dict[str, float]:
    p = precision_at_k(relevant, ranked, k)
    r = recall_at_k(relevant, ranked, k)
    return {
        "hit@10": hit_rate_at_k(relevant, ranked, k),
        "ndcg@10": ndcg_at_k(relevant, ranked, k),
        "precision@10": p,
        "recall@10": r,
        "f1": f1_score(p, r),
    }


def bootstrap_ci(values: Sequence[float], seed: int = 0, n_boot: int = 1000) -> List[float]:
    v = np.asarray(values, dtype=float)
    if len(v) == 0:
        return [0.0, 0.0]
    rng = np.random.default_rng(seed)
    means = v[rng.integers(0, len(v), size=(n_boot, len(v)))].mean(axis=1)
    return [round(float(np.percentile(means, 2.5)), 4), round(float(np.percentile(means, 97.5)), 4)]


def paired_bootstrap_p(a: Sequence[float], b: Sequence[float], seed: int = 0, n_boot: int = 2000) -> float:
    """One-sided p-value for 'mean(a) > mean(b)' from a paired bootstrap."""
    d = np.asarray(a, dtype=float) - np.asarray(b, dtype=float)
    if len(d) == 0:
        return 1.0
    rng = np.random.default_rng(seed)
    means = d[rng.integers(0, len(d), size=(n_boot, len(d)))].mean(axis=1)
    return round(float((means <= 0).mean()), 4)


def _make_rankers() -> Dict[str, object]:
    rankers = {"Random Forest": RandomForestClassifier(n_estimators=100, max_depth=8, random_state=42, n_jobs=1)}
    rankers["XGBoost"] = (
        XGBClassifier(n_estimators=100, max_depth=4, learning_rate=0.1, objective="binary:logistic",
                      eval_metric="logloss", random_state=42, verbosity=0, n_jobs=1)
        if HAS_XGB else HistGradientBoostingClassifier(max_depth=4, max_iter=100, random_state=42)
    )
    rankers["LightGBM"] = (
        LGBMClassifier(n_estimators=100, max_depth=4, learning_rate=0.1, random_state=42,
                       verbose=-1, n_jobs=1, force_col_wise=True)
        if HAS_LGBM else GradientBoostingClassifier(n_estimators=100, max_depth=3, random_state=42)
    )
    return rankers


RANKER_BACKEND = {
    "Random Forest": "sklearn.RandomForest",
    "XGBoost": "xgboost" if HAS_XGB else "sklearn.HistGradientBoosting (xgboost not installed)",
    "LightGBM": "lightgbm" if HAS_LGBM else "sklearn.GradientBoosting (lightgbm not installed)",
}


def _proba(model, feats: np.ndarray) -> np.ndarray:
    if len(feats) == 0:
        return np.zeros(0)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return model.predict_proba(feats)[:, 1]


class ModelEvaluator:
    """Builds signals, fits rankers, tunes HRE and evaluates every model."""

    def __init__(self, signals: Signals):
        self.signals = signals
        self.rankers: Dict[str, object] = {}
        self.hre_ranker: Optional[str] = None
        self.hre_weights: Dict[str, float] = dict(DEFAULT_HRE_WEIGHTS)

    # ---------- construction ----------
    @classmethod
    def for_live(cls, baskets: List[List[str]], rules: List[Dict], customers=None,
                 weights: Optional[Dict[str, float]] = None, max_baskets: int = 15000):
        """Serving mode: signals from the most recent 90% of the window, ranker fitted on the last 10%."""
        baskets, customers = _window(baskets, customers, max_baskets)
        cut = max(1, int(len(baskets) * 0.9))
        ev = cls(Signals(baskets[:cut], customers[:cut] if customers else None, rules))
        ev._fit_rankers(make_cases(baskets[cut:], seed=7, cap=1500), only=["LightGBM"])
        ev.hre_ranker = "LightGBM" if "LightGBM" in ev.rankers else None
        if weights:
            ev.hre_weights = {**DEFAULT_HRE_WEIGHTS, **weights}
        return ev

    # ---------- rankers ----------
    def _fit_rankers(self, cases, only: Optional[List[str]] = None, neg_per_case: int = 20, seed: int = 42):
        rng = np.random.default_rng(seed)
        xs, ys = [], []
        for context, hidden in cases:
            items, feats = self.signals.case_matrix(context)
            if not items:
                continue
            labels = np.array([1 if it in hidden else 0 for it in items])
            pos = np.flatnonzero(labels == 1)
            neg = np.flatnonzero(labels == 0)
            if len(neg) > neg_per_case:
                neg = rng.choice(neg, neg_per_case, replace=False)
            keep = np.concatenate([pos, neg])
            xs.append(feats[keep])
            ys.append(labels[keep])
        self.ranker_train_rows = int(sum(len(y) for y in ys))
        if not xs:
            return
        x, y = np.vstack(xs), np.concatenate(ys)
        if len(set(y.tolist())) < 2:
            return  # need positives and negatives
        for name, model in _make_rankers().items():
            if only and name not in only:
                continue
            print(f"    Training {name} ranker on {len(y):,} rows...", flush=True)
            model.fit(x, y)
            self.rankers[name] = model

    # ---------- scoring ----------
    def _score_matrix(self, context) -> Tuple[List[str], np.ndarray]:
        """Columns: item_cf, arm, svd_mf, popularity, then one column per ranker."""
        items, feats = self.signals.case_matrix(context)
        cols = [feats[:, CF], feats[:, ARM], feats[:, MF], feats[:, POP]]
        for name in self.rankers:
            t = time.perf_counter()
            cols.append(_proba(self.rankers[name], feats))
            self.signals.timers[name] += time.perf_counter() - t
        return items, np.column_stack(cols) if items else np.zeros((0, 4 + len(self.rankers)))

    def _hre_vector(self, weights: Dict[str, float], ranker: Optional[str]) -> np.ndarray:
        w = [weights["item_cf"], weights["arm"], weights["svd_mf"], weights["popularity"]]
        names = list(self.rankers)
        extra = [weights["ranker"] if (ranker and n == ranker) else 0.0 for n in names]
        return np.array(w + extra)

    def _tune_hre(self, cases) -> Dict:
        """Grid-search HRE fusion weights (and which ranker to fuse) on the tune split."""
        keys = list(HRE_GRID)
        combos = []  # (weights dict, ranker name)
        for ranker in (list(self.rankers) or [None]):
            for values in itertools.product(*(HRE_GRID[k] for k in keys)):
                weights = dict(zip(keys, values))
                if ranker is None and weights["ranker"]:
                    continue
                combos.append((weights, ranker))
        wmat = np.stack([self._hre_vector(w, r) for w, r in combos], axis=1)  # (cols, n_combos)
        discounts = 1.0 / np.log2(np.arange(2, K + 2))

        totals = np.zeros(len(combos))
        n = 0
        for context, hidden in cases:
            items, m = self._score_matrix(context)
            n += 1
            if not items or not hidden:
                continue
            scores = m @ wmat                                   # (n_items, n_combos)
            order = np.argsort(-scores, axis=0, kind="stable")[:K]  # items are name-sorted → same ties as rank_top_k
            rel = np.array([it in hidden for it in items])
            top_scores = np.take_along_axis(scores, order, axis=0)
            gains = rel[order] & (top_scores > 0)
            idcg = discounts[: min(len(hidden), K)].sum()
            totals += (gains * discounts[: order.shape[0], None]).sum(axis=0) / idcg
        mean = totals / max(1, n)
        best_i = int(np.argmax(mean))
        self.hre_weights, self.hre_ranker = combos[best_i]
        return {"weights": self.hre_weights, "ranker": self.hre_ranker,
                "tune_ndcg@10": round(float(mean[best_i]), 4), "combinations_tried": len(combos)}

    def evaluate_models(self, cases, on_progress: Optional[Callable] = None) -> Dict[str, Dict]:
        """Score every model on the same cases; returns per-case metric lists and timings."""
        ranker_names = list(self.rankers)
        col = {"Item-CF": 0, "ARM (Apriori / FP-Growth)": 1, "SVD-MF": 2, "Popularity": 3}
        col.update({n: 4 + i for i, n in enumerate(ranker_names)})
        names = ["Popularity", "ARM (Apriori / FP-Growth)", "Item-CF", "SVD-MF", *ranker_names, "IntelliCommerce HRE"]
        per_case = {n: [] for n in names}
        timing = {n: 0.0 for n in names}
        hre_w = self._hre_vector(self.hre_weights, self.hre_ranker)

        self.signals.timers.clear()
        mats = [(self._score_matrix(c), hidden) for c, hidden in cases]
        tm = self.signals.timers
        all_signals = tm["item_cf"] + tm["arm"] + tm["svd_mf"] + tm["features"]
        # Each model is charged only for the signals it needs (seconds, summed over test cases)
        signal_cost = {
            "Popularity": tm["features"],
            "ARM (Apriori / FP-Growth)": tm["arm"],
            "Item-CF": tm["item_cf"],
            "SVD-MF": tm["svd_mf"],
            **{n: all_signals + tm[n] for n in ranker_names},
            "IntelliCommerce HRE": all_signals + (tm[self.hre_ranker] if self.hre_ranker else 0.0),
        }

        for i, name in enumerate(names, 1):
            if on_progress:
                on_progress(i, len(names), name)
            start = time.perf_counter()
            for (items, m), hidden in mats:
                scores = m @ hre_w if name == "IntelliCommerce HRE" else (m[:, col[name]] if len(items) else m)
                per_case[name].append(case_metrics(hidden, rank_top_k(items, scores) if len(items) else []))
            total_s = time.perf_counter() - start + signal_cost[name]
            timing[name] = round(total_s * 1000 / max(1, len(mats)), 3)  # ms per recommendation request
        return {"per_case": per_case, "timing": timing}

    # ---------- live recommendations ----------
    def hybrid_recommend(self, product: str, context: Optional[List[str]] = None, top_n: int = 5) -> List[Dict]:
        ctx = [c.upper().strip() for c in (context or [product])]
        product = product.upper().strip()
        if product not in ctx:
            ctx.append(product)
        items, m = self._score_matrix(ctx)
        if not items:
            return []
        w = self._hre_vector(self.hre_weights, self.hre_ranker)
        scores = m @ w
        arm = self.signals.arm_scores(set(ctx))
        ranker_col = 4 + list(self.rankers).index(self.hre_ranker) if self.hre_ranker in self.rankers else None
        out = []
        for item in rank_top_k(items, scores, top_n):
            i = items.index(item)
            score = float(scores[i])
            reason = (f"Customers who bought {product} also bought {item} (association rule)"
                      if item in arm else "Hybrid score: item-CF + ARM + SVD-MF + tree ranker")
            # Weighted contribution of each signal to this item's score (they sum to `score`)
            signals = {
                "item_cf": float(m[i, 0] * w[0]), "arm": float(m[i, 1] * w[1]),
                "svd_mf": float(m[i, 2] * w[2]), "popularity": float(m[i, 3] * w[3]),
                "ranker": float(m[i, ranker_col] * w[ranker_col]) if ranker_col is not None else 0.0,
            }
            out.append({"product": item, "score": round(score, 4), "reason": reason,
                        "signals": {k: round(v, 4) for k, v in signals.items()}})
        return out

    def describe(self) -> Dict:
        """Weights and ranker the live HRE uses (shown on the Hybrid page)."""
        return {"weights": self.hre_weights, "ranker": self.hre_ranker}


def _window(baskets, customers, max_baskets):
    """Keep the most recent `max_baskets` baskets (input is chronological)."""
    if max_baskets and len(baskets) > max_baskets:
        baskets = baskets[-max_baskets:]
        customers = customers[-max_baskets:] if customers else None
    return baskets, customers


def summarise(per_case: Dict[str, List[Dict]], seed: int) -> Dict[str, Dict]:
    out = {}
    for name, samples in per_case.items():
        out[name] = {
            **aggregate_metrics(samples),
            "ci95": {
                "ndcg@10": bootstrap_ci([s["ndcg@10"] for s in samples], seed),
                "hit@10": bootstrap_ci([s["hit@10"] for s in samples], seed),
            },
        }
    return out
