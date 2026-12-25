"""Association rule mining with Apriori and FP-Growth."""
import time
import tracemalloc
from collections import Counter
from typing import Dict, List, Tuple

import pandas as pd
from mlxtend.frequent_patterns import apriori, association_rules, fpgrowth
from mlxtend.preprocessing import TransactionEncoder


def _top_items(baskets: List[List[str]], max_items: int) -> set:
    counts = Counter()
    for basket in baskets:
        counts.update(set(basket))
    return {item for item, _ in counts.most_common(max_items)}


def _filter_baskets(baskets: List[List[str]], keep: set) -> List[List[str]]:
    filtered = []
    for basket in baskets:
        items = sorted({x for x in basket if x in keep})
        if len(items) >= 2:
            filtered.append(items)
    return filtered


def _encode_transactions(baskets: List[List[str]]) -> Tuple[pd.DataFrame, list]:
    te = TransactionEncoder()
    te_ary = te.fit(baskets).transform(baskets)
    return pd.DataFrame(te_ary, columns=te.columns_), list(te.columns_)


def run_arm(
    baskets: List[List[str]],
    algorithm: str = "fpgrowth",
    min_support: float = 0.02,
    min_confidence: float = 0.3,
    min_lift: float = 1.0,
    max_items: int = 200,
    measure_memory: bool = False,
) -> Dict:
    """Mine rules. With measure_memory, a second traced run records peak memory.

    Tracing slows Python allocations, so runtime always comes from the untraced run.
    """
    result = _run_arm(baskets, algorithm, min_support, min_confidence, min_lift, max_items)
    if measure_memory:
        tracemalloc.start()
        try:
            _run_arm(baskets, algorithm, min_support, min_confidence, min_lift, max_items)
            _, peak = tracemalloc.get_traced_memory()
        finally:
            tracemalloc.stop()
        result["peak_memory_mb"] = round(peak / (1024 * 1024), 2)
    return result


def _prepare(baskets, max_items):
    """Keep the top items (same cap for both algorithms, so comparisons are fair) and one-hot encode."""
    keep = _top_items(baskets, max_items)
    work = _filter_baskets(baskets, keep)
    encoded = _encode_transactions(work)[0] if len(work) >= 2 else pd.DataFrame()
    return keep, work, encoded


def _mine(encoded, algorithm, min_support):
    if algorithm == "apriori":
        return apriori(encoded, min_support=min_support, use_colnames=True, max_len=3, low_memory=True)
    return fpgrowth(encoded, min_support=min_support, use_colnames=True, max_len=3)


def _empty(algorithm, start):
    return {"rules": [], "runtime_ms": round((time.time() - start) * 1000, 2), "algorithm": algorithm,
            "rule_count": 0, "avg_lift": 0}


def _run_arm(baskets, algorithm, min_support, min_confidence, min_lift, max_items) -> Dict:
    start = time.time()
    if len(baskets) < 2:
        return _empty(algorithm, start)
    keep, work, encoded = _prepare(baskets, max_items)
    if encoded.empty:
        return _empty(algorithm, start)

    # Adaptive support for sparse samples
    min_support = max(min_support, 3 / len(work))
    frequent = _mine(encoded, algorithm, min_support)
    if frequent.empty:
        return _empty(algorithm, start)

    rules, avg_lift = _rules_from(frequent, min_confidence, min_lift)
    return {
        "rules": rules,
        "runtime_ms": round((time.time() - start) * 1000, 2),
        "algorithm": algorithm,
        "rule_count": len(rules),
        "avg_lift": avg_lift,
        "items_used": len(keep),
        "baskets_used": len(work),
    }


def _rules_from(frequent, min_confidence, min_lift=1.0):
    """Frequent item sets → top-500 rules (list of dicts) and their average lift."""
    if frequent.empty:
        return [], 0
    rules_df = association_rules(frequent, metric="confidence", min_threshold=min_confidence)
    if min_lift > 0 and not rules_df.empty:
        rules_df = rules_df[rules_df["lift"] >= min_lift]
    if rules_df.empty:
        return [], 0

    # Keep the top 500 by lift. Many rules tie on lift, so break ties deterministically
    # (confidence, support, then rule text); otherwise Apriori and FP-Growth, which emit
    # the same rules in different orders, would keep different rules at the cutoff.
    rules_df = rules_df.assign(
        _key=[" | ".join(sorted(map(str, a))) + " -> " + " | ".join(sorted(map(str, c)))
              for a, c in zip(rules_df["antecedents"], rules_df["consequents"])]
    )
    rules_df = rules_df.sort_values(
        ["lift", "confidence", "support", "_key"], ascending=[False, False, False, True], kind="mergesort"
    ).head(500)
    rules = []
    for _, row in rules_df.iterrows():
        ant = sorted([str(x) for x in row["antecedents"]])
        cons = sorted([str(x) for x in row["consequents"]])
        rules.append({
            "antecedents": ant,
            "consequents": cons,
            "support": round(float(row["support"]), 4),
            "confidence": round(float(row["confidence"]), 4),
            "lift": round(float(row["lift"]), 4),
        })
    return rules, round(float(rules_df["lift"].mean()), 4)


DEFAULT_AUTO_SUPPORTS = [0.01, 0.02, 0.03]
DEFAULT_AUTO_CONFIDENCES = [0.3, 0.4, 0.5]


def auto_mode_sweep(
    baskets: List[List[str]],
    supports: List[float] | None = None,
    confidences: List[float] | None = None,
    min_rules: int = 10,
) -> Dict:
    """Doc §04 Auto Mode: FP-Growth over a support/confidence grid.

    Retail baskets are sparse (most items appear in <3% of invoices), so the grid
    uses supports of 1-3%. Picking purely on average lift rewards configs that
    return a handful of rare rules, so a config must produce at least `min_rules`
    rules to win; if none does, the config with the most rules is used.
    """
    supports = sorted(supports or DEFAULT_AUTO_SUPPORTS)
    confidences = confidences or DEFAULT_AUTO_CONFIDENCES
    start = time.time()

    # Encode and run FP-Growth ONCE at the lowest support. The frequent item sets for a
    # higher support are exactly those rows with support >= that value, so every grid
    # cell is evaluated from this single mining pass (identical results, ~9x faster).
    if len(baskets) < 2:
        return {**_empty("fpgrowth", start), "sweep": []}
    keep, work, encoded = _prepare(baskets, 200)
    if encoded.empty:
        return {**_empty("fpgrowth", start), "sweep": []}
    floor = 3 / len(work)
    all_frequent = _mine(encoded, "fpgrowth", max(supports[0], floor))
    mined_ms = (time.time() - start) * 1000

    tried = []
    for support in supports:
        frequent = all_frequent[all_frequent["support"] >= max(support, floor)]
        for confidence in confidences:
            t = time.time()
            rules, avg_lift = _rules_from(frequent, confidence)
            tried.append({
                "rules": rules, "algorithm": "fpgrowth", "rule_count": len(rules), "avg_lift": avg_lift,
                "runtime_ms": round((time.time() - t) * 1000, 2), "items_used": len(keep), "baskets_used": len(work),
                "min_support": support, "min_confidence": confidence,
            })

    eligible = [r for r in tried if r["rule_count"] >= min_rules]
    if eligible:
        best = max(eligible, key=lambda r: (r.get("avg_lift") or 0, r["rule_count"]))
    else:
        best = max(tried, key=lambda r: (r["rule_count"], r.get("avg_lift") or 0))

    best["sweep"] = [
        {k: r[k] for k in ("min_support", "min_confidence", "rule_count", "avg_lift", "runtime_ms")}
        for r in tried
    ]
    best["runtime_ms"] = round((time.time() - start) * 1000, 2)
    best["mining_ms"] = round(mined_ms, 2)
    return best


def recommend_from_rules(rules: List[Dict], product: str, top_n: int = 3) -> List[Dict]:
    product = product.upper().strip()
    recs = []
    for rule in rules:
        ants = [a.upper() for a in rule["antecedents"]]
        # Exact match, or soft match when the typed name is a near-variant of an antecedent
        hit = product in ants or any(product in a or a in product for a in ants if len(product) >= 8)
        if hit:
            for cons in rule["consequents"]:
                if cons.upper() != product:
                    recs.append({
                        "product": cons,
                        "confidence": rule["confidence"],
                        "lift": rule["lift"],
                        "support": rule["support"],
                    })
    recs.sort(key=lambda x: x["lift"], reverse=True)
    seen = set()
    unique = []
    for r in recs:
        key = r["product"].upper()
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique[:top_n]


def recommend_from_cooccurrence(baskets: List[List[str]], product: str, top_n: int = 3) -> List[Dict]:
    """Fast fallback when no ARM rule matches the typed product."""
    product = product.upper().strip()
    pair = Counter()
    item_count = Counter()
    solo = 0
    # Cap scan for latency on full Online Retail
    use = baskets if len(baskets) <= 8000 else baskets[:: max(1, len(baskets) // 8000)][:8000]
    for basket in use:
        items = {x.upper() for x in basket}
        item_count.update(items)
        if product not in items:
            continue
        solo += 1
        for other in items:
            if other != product:
                pair[other] += 1
    if solo == 0 or not pair:
        return []
    n = len(use)
    out = []
    for item, cnt in pair.items():
        if cnt < 2:  # a single co-purchase is noise, not a pattern
            continue
        conf = cnt / solo
        # Real lift: P(item | product) / P(item)
        lift = conf / (item_count[item] / n)
        out.append({
            "product": item,
            "confidence": round(conf, 4),
            "lift": round(lift, 4),
            "support": round(cnt / n, 4),
        })
    out.sort(key=lambda r: (r["confidence"], r["lift"]), reverse=True)
    return out[:top_n]
