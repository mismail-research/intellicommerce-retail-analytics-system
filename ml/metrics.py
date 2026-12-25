"""Unified evaluation metrics for recommendation models."""
import math
from typing import Dict, List, Sequence


def hit_rate_at_k(relevant: set, ranked: Sequence, k: int = 10) -> float:
    if not relevant:
        return 0.0
    top = ranked[:k]
    return 1.0 if any(item in relevant for item in top) else 0.0


def ndcg_at_k(relevant: set, ranked: Sequence, k: int = 10) -> float:
    if not relevant:
        return 0.0
    dcg = 0.0
    for i, item in enumerate(ranked[:k]):
        if item in relevant:
            dcg += 1.0 / math.log2(i + 2)
    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(ideal_hits))
    return dcg / idcg if idcg > 0 else 0.0


def precision_at_k(relevant: set, ranked: Sequence, k: int = 10) -> float:
    if k == 0:
        return 0.0
    top = ranked[:k]
    hits = sum(1 for item in top if item in relevant)
    return hits / k


def recall_at_k(relevant: set, ranked: Sequence, k: int = 10) -> float:
    if not relevant:
        return 0.0
    top = ranked[:k]
    hits = sum(1 for item in top if item in relevant)
    return hits / len(relevant)


def f1_score(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return 2 * precision * recall / (precision + recall)


def aggregate_metrics(samples: List[Dict]) -> Dict[str, float]:
    # "accuracy" was removed: it was an alias of hit@10, which double-counted one metric.
    keys = ["hit@10", "ndcg@10", "precision@10", "recall@10", "f1"]
    if not samples:
        return {k: 0 for k in keys}
    out = {}
    for key in keys:
        out[key] = round(sum(s[key] for s in samples) / len(samples), 4)
    return out
