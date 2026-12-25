"""IntelliCommerce ML Flask service."""
import json
import os
import sys
import threading
import time
from pathlib import Path

import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from arm_engine import auto_mode_sweep, recommend_from_cooccurrence, recommend_from_rules, run_arm
from evaluate import run_evaluation
from models.evaluator import ModelEvaluator
from preprocess import preprocess

app = Flask(__name__)
CORS(app)

PROCESSED = ROOT.parent / "data" / "processed"
RULES_PATH = PROCESSED / "arm_rules.json"
DASH_CACHE = PROCESSED / "dashboard_cache.json"
COMPARE_CACHE = PROCESSED / "compare_cache.json"

STATE = {
    "csv_path": str((ROOT.parent / "data" / "raw" / "online_retail.csv").resolve()),
    "txn_col": None,
    "product_col": None,
    "data": None,
    "rules": [],
    "arm_result": None,
    "evaluation": None,
    "hybrid_ev": None,
    "dashboard_cache": None,
    "compare_cache": None,
}


# Flask serves requests on several threads and the startup warm-up runs on another,
# so the expensive one-time builds are guarded to never run twice in parallel.
_DATA_LOCK = threading.RLock()
_HYBRID_LOCK = threading.Lock()


def _ensure_data():
    if STATE["data"] is None:
        with _DATA_LOCK:
            if STATE["data"] is None:
                STATE["data"] = preprocess(
                    STATE["csv_path"],
                    txn_col=STATE.get("txn_col"),
                    product_col=STATE.get("product_col"),
                )
    return STATE["data"]


def _persist_rules(result: dict):
    """Save ARM rules so recommend stays fast across restarts."""
    RULES_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "csv_path": STATE["csv_path"],
        "rules": result.get("rules", []),
        "arm_result": {
            k: v for k, v in result.items() if k != "rules"
        },
    }
    with open(RULES_PATH, "w") as f:
        json.dump(payload, f)


def _load_rules_from_disk() -> bool:
    if not RULES_PATH.exists():
        return False
    try:
        with open(RULES_PATH) as f:
            payload = json.load(f)
        if not _same_file(payload.get("csv_path"), STATE["csv_path"]):
            return False
        rules = payload.get("rules") or []
        if not rules:
            return False
        STATE["rules"] = rules
        STATE["arm_result"] = payload.get("arm_result") or {"rule_count": len(rules)}
        return True
    except Exception:
        return False


def _ensure_rules(fast: bool = True):
    """Warm rules for live recommend. Prefer disk / single FP-Growth over full auto sweep."""
    if STATE["rules"]:
        return STATE["rules"]
    if _load_rules_from_disk():
        return STATE["rules"]
    data = _ensure_data()
    if fast:
        # One FP-Growth pass â€” seconds, not a 9-config auto sweep
        result = run_arm(data["baskets"], "fpgrowth", 0.02, 0.3)
        result["mode"] = "fast_warm"
    else:
        result = auto_mode_sweep(data["baskets"])
        result["mode"] = "auto"
    STATE["rules"] = result["rules"]
    STATE["arm_result"] = result
    _persist_rules(result)
    return STATE["rules"]


def _get_hybrid_evaluator():
    if STATE.get("hybrid_ev") is None:
        with _HYBRID_LOCK:
            if STATE.get("hybrid_ev") is None:
                data = _ensure_data()
                _ensure_rules(fast=True)
                # Reuse the HRE weights chosen on the tune split by the last evaluation run
                saved = _read_json(PROCESSED / "model_results.json") or {}
                STATE["hybrid_ev"] = ModelEvaluator.for_live(
                    data["baskets"], STATE["rules"], data.get("basket_customers"),
                    weights=(saved.get("hre") or {}).get("weights"),
                )
    return STATE["hybrid_ev"]


def _warm_up():
    """Build the dataset and the live HRE model in the background right after startup,
    so the first Hybrid recommendation is instant instead of a ~2 minute cold start."""
    try:
        started = time.time()
        _get_hybrid_evaluator()
        print(f"[warm-up] dataset + HRE model ready in {time.time() - started:.0f}s", flush=True)
    except Exception as exc:  # warm-up is best-effort; requests will retry on demand
        print(f"[warm-up] skipped: {exc}", flush=True)


def _read_json(path: Path):
    if not path.exists():
        return None
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return None


def _same_file(a: str | None, b: str | None) -> bool:
    if not a or not b:
        return False
    try:
        return Path(a).resolve() == Path(b).resolve()
    except OSError:
        return False


def _cache_matches_csv(payload: dict | None) -> bool:
    """A cache is only valid if it records the exact CSV it was built from."""
    if not payload:
        return False
    cached = payload.get("csv_path") or (payload.get("dataset") or {}).get("csv_path")
    return _same_file(cached, STATE["csv_path"])


def _write_dashboard_cache(payload: dict):
    PROCESSED.mkdir(parents=True, exist_ok=True)
    with open(DASH_CACHE, "w") as f:
        json.dump(payload, f)
    STATE["dashboard_cache"] = payload


def _write_compare_cache(payload: dict):
    PROCESSED.mkdir(parents=True, exist_ok=True)
    with open(COMPARE_CACHE, "w") as f:
        json.dump(payload, f)
    STATE["compare_cache"] = payload


DATA_ROOT = (ROOT.parent / "data").resolve()
ALLOWED_DATA_DIRS = [DATA_ROOT / d for d in ("raw", "sample", "uploads", "templates")]


class BadRequest(Exception):
    pass


@app.errorhandler(BadRequest)
def _bad_request(err):
    return jsonify({"error": str(err)}), 400


def _safe_csv_path(raw: str) -> str:
    """Only accept existing .csv files inside the project's data folders."""
    p = Path(raw)
    if not p.is_absolute():
        p = DATA_ROOT.parent / p
    p = p.resolve()
    if p.suffix.lower() != ".csv" or not any(p.is_relative_to(d) for d in ALLOWED_DATA_DIRS):
        raise BadRequest("csv_path must be a .csv file inside data/raw, data/sample, data/uploads or data/templates")
    if not p.is_file():
        raise BadRequest(f"CSV not found: {p.name}")
    return str(p)


def _apply_csv_body(body: dict):
    changed = False
    if body.get("csv_path"):
        safe = _safe_csv_path(body["csv_path"])
        if safe != STATE["csv_path"]:
            STATE["csv_path"] = safe
            changed = True
    if "txn_col" in body and body.get("txn_col") != STATE.get("txn_col"):
        STATE["txn_col"] = body.get("txn_col")
        changed = True
    if "product_col" in body and body.get("product_col") != STATE.get("product_col"):
        STATE["product_col"] = body.get("product_col")
        changed = True
    if changed:
        STATE["data"] = None
        STATE["rules"] = []
        STATE["arm_result"] = None
        STATE["hybrid_ev"] = None
        STATE["dashboard_cache"] = None
        STATE["compare_cache"] = None
        for p in (RULES_PATH, DASH_CACHE, COMPARE_CACHE):
            if p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass


@app.get("/ml/health")
def health():
    return jsonify({
        "status": "ok",
        "service": "IntelliCommerce ML Engine",
        "csv_path": STATE["csv_path"],
    })


@app.post("/ml/preprocess")
def load_data():
    body = request.get_json(silent=True) or {}
    _apply_csv_body(body)       # clears the cached data only if the CSV or column mapping changed
    d = _ensure_data()          # so re-selecting the active dataset no longer re-reads 1M rows
    return jsonify({
        "total_rows": d["total_rows"],
        "total_transactions": d["total_transactions"],
        "total_products": d["total_products"],
        "catalog_sample": d["catalog"][:10],
        "csv_path": STATE["csv_path"],
    })


@app.post("/ml/arm/analyze")
def analyze():
    body = request.get_json(silent=True) or {}
    _apply_csv_body(body)
    data = _ensure_data()
    mode = body.get("mode", "auto")

    # Doc Â§04: Manual â†’ Apriori; Auto â†’ FP-Growth sweep
    if mode == "manual":
        result = run_arm(
            data["baskets"],
            "apriori",
            float(body.get("min_support", 0.02)),
            float(body.get("min_confidence", 0.3)),
        )
        result["mode"] = "manual"
    elif mode == "hybrid":
        sup = float(body.get("min_support", 0.02))
        conf = float(body.get("min_confidence", 0.3))
        r_apriori = run_arm(data["baskets"], "apriori", sup, conf)
        r_fpgrowth = run_arm(data["baskets"], "fpgrowth", sup, conf)

        seen = set()
        merged_rules = []
        for r in (r_apriori.get("rules", []) + r_fpgrowth.get("rules", [])):
            key = (tuple(sorted(r.get("antecedents", []))), tuple(sorted(r.get("consequents", []))))
            if key not in seen:
                seen.add(key)
                merged_rules.append(r)

        total_runtime = r_apriori.get("runtime_ms", 0) + r_fpgrowth.get("runtime_ms", 0)
        avg_lift = round(sum(r.get("lift", 1.0) for r in merged_rules) / max(1, len(merged_rules)), 2) if merged_rules else 0.0

        result = {
            "algorithm": "Hybrid (Apriori + FP-Growth)",
            "mode": "hybrid",
            "rule_count": len(merged_rules),
            "avg_lift": avg_lift,
            "runtime_ms": total_runtime,
            "rules": merged_rules,
            "min_support": sup,
            "min_confidence": conf,
            "apriori_rules": r_apriori.get("rule_count", 0),
            "fpgrowth_rules": r_fpgrowth.get("rule_count", 0),
        }
    else:
        result = auto_mode_sweep(
            data["baskets"],
            supports=[float(x) for x in body.get("auto_supports") or []] or None,
            confidences=[float(x) for x in body.get("auto_confidences") or []] or None,
        )
        result["mode"] = "auto"

    STATE["rules"] = result["rules"]
    STATE["arm_result"] = result
    # Same dataset, new rules: update the live HRE's ARM signal in place instead of
    # discarding the model (rebuilding it took ~2 minutes on the full dataset).
    if STATE.get("hybrid_ev") is not None:
        STATE["hybrid_ev"].signals.set_rules(result["rules"])
    _persist_rules(result)
    return jsonify(result)


@app.get("/ml/arm/rules")
def get_rules():
    _ensure_rules(fast=True)
    return jsonify({"rules": STATE["rules"], "count": len(STATE["rules"])})


@app.get("/ml/recommend")
def recommend():
    product = request.args.get("product", "")
    if not product:
        return jsonify({"error": "product parameter required"}), 400
    rules = _ensure_rules(fast=True)
    recs = recommend_from_rules(rules, product, top_n=3)
    source = "arm"
    if not recs:
        # Instant co-occurrence fallback so UI never looks "stuck empty"
        data = _ensure_data()
        recs = recommend_from_cooccurrence(data["baskets"], product, top_n=3)
        source = "cooccurrence" if recs else "none"
    return jsonify({
        "product": product,
        "recommendations": recs,
        "rule_count": len(rules),
        "source": source,
    })


@app.post("/ml/hybrid/recommend")
def hybrid_recommend():
    body = request.get_json(silent=True) or {}
    product = body.get("product", "")
    if not product:
        return jsonify({"error": "product required"}), 400
    _apply_csv_body(body)
    ev = _get_hybrid_evaluator()
    recs = ev.hybrid_recommend(product, body.get("context", [product]), top_n=int(body.get("top_n", 5)))
    return jsonify({"product": product, "recommendations": recs, "model": "IntelliCommerce HRE", "hre": ev.describe()})


@app.post("/ml/evaluate/all")
def evaluate_all():
    body = request.get_json(silent=True) or {}
    _apply_csv_body(body)
    out_path = str(ROOT.parent / "data" / "processed" / "model_results.json")
    prog = str(ROOT.parent / "data" / "processed" / "training_progress.json")
    result = run_evaluation(STATE["csv_path"], out_path, prog)
    STATE["evaluation"] = result
    return jsonify(result)


@app.get("/ml/evaluate/results")
def evaluation_results():
    out_path = ROOT.parent / "data" / "processed" / "model_results.json"
    if out_path.exists():
        with open(out_path) as f:
            return jsonify(json.load(f))
    if STATE["evaluation"]:
        return jsonify(STATE["evaluation"])
    return jsonify({"models": [], "message": "Run POST /ml/evaluate/all first"})


TOP_PRODUCTS = 10  # best sellers sent to the dashboard


@app.get("/ml/dashboard")
def dashboard():
    # Serve precomputed KPI snapshot â€” avoid reloading the full CSV on every visit
    cached = STATE.get("dashboard_cache") or _read_json(DASH_CACHE)
    if _cache_matches_csv(cached) and cached and "sales_trend" in cached and "categories" in cached and cached.get("top_limit") == TOP_PRODUCTS:
        STATE["dashboard_cache"] = cached
        _ensure_rules(fast=True)
        cached = {**cached, "total_rules": len(STATE["rules"]) or cached.get("total_rules", 0)}
        return jsonify(cached)

    data = _ensure_data()
    df = data["dataframe"]

    # 1. Best sellers (the page shows the first 3, 6 or 9)
    top_products = (
        df.groupby("Description")["Quantity"].sum().sort_values(ascending=False).head(TOP_PRODUCTS)
        if "Quantity" in df.columns
        else df["Description"].value_counts().head(TOP_PRODUCTS)
    )
    top_list = [{"name": k, "quantity": int(v)} for k, v in top_products.items()]

    # 2. Sales Trend (Monthly)
    trend_list = []
    if "InvoiceDate" in df.columns:
        try:
            # Parse dates and group by month YYYY-MM
            df_dates = df.copy()
            df_dates["InvoiceDate_parsed"] = pd.to_datetime(df_dates["InvoiceDate"], errors="coerce")
            df_dates = df_dates.dropna(subset=["InvoiceDate_parsed"])
            if not df_dates.empty:
                df_dates["Month"] = df_dates["InvoiceDate_parsed"].dt.to_period("M").astype(str)
                if "Quantity" in df_dates.columns and "UnitPrice" in df_dates.columns:
                    df_dates["Sales"] = df_dates["Quantity"].astype(float) * df_dates["UnitPrice"].astype(float)
                    trend = df_dates.groupby("Month")["Sales"].sum().sort_index().reset_index()
                    trend_list = [{"date": row["Month"], "sales": round(float(row["Sales"]), 2)} for _, row in trend.iterrows()]
                else:
                    trend = df_dates.groupby("Month")["InvoiceNo"].nunique().sort_index().reset_index()
                    trend_list = [{"date": row["Month"], "sales": int(row["InvoiceNo"])} for _, row in trend.iterrows()]
        except Exception as e:
            print(f"Error computing sales trend: {e}", flush=True)

    # 3. Product Categories Split
    cat_list = []
    if "Category" in df.columns:
        try:
            cat_counts = df["Category"].value_counts().head(6)
            cat_list = [{"name": k, "value": int(v)} for k, v in cat_counts.items()]
        except Exception as e:
            print(f"Error computing category split: {e}", flush=True)

    _ensure_rules(fast=True)
    payload = {
        "total_transactions": data["total_transactions"],
        "total_products": data["total_products"],
        "total_rules": len(STATE["rules"]),
        "top_products": top_list,
        "top_limit": TOP_PRODUCTS,
        "sales_trend": trend_list,
        "categories": cat_list,
        "arm": STATE.get("arm_result", {}),
        "csv_path": STATE["csv_path"],
    }
    _write_dashboard_cache(payload)
    return jsonify(payload)


@app.get("/ml/products")
def get_products():
    data = _ensure_data()
    freq = data.get("item_freq") or {}
    if not freq:
        products = data.get("catalog", [])
    else:
        sorted_items = sorted(freq.items(), key=lambda x: x[1], reverse=True)
        products = [item for item, _ in sorted_items]
    return jsonify({"products": products[:500]})


@app.get("/ml/compare")
def compare_algorithms():
    cached = STATE.get("compare_cache") or _read_json(COMPARE_CACHE)
    if _cache_matches_csv(cached):
        STATE["compare_cache"] = cached
        return jsonify(cached)

    data = _ensure_data()
    n_baskets = len(data["baskets"])
    n_products = data["total_products"]

    # Same thresholds and item cap for both; run_arm measures peak memory itself
    ap = run_arm(data["baskets"], "apriori", 0.02, 0.3, measure_memory=True)
    fp = run_arm(data["baskets"], "fpgrowth", 0.02, 0.3, measure_memory=True)
    # Keep response light for the Compare page charts
    for block in (ap, fp):
        block["rules"] = (block.get("rules") or [])[:20]

    payload = {
        "csv_path": STATE["csv_path"],
        "apriori": ap,
        "fpgrowth": fp,
        "winner_speed": "fpgrowth" if fp["runtime_ms"] <= ap["runtime_ms"] else "apriori",
        "dataset": {
            "transactions": n_baskets,
            "products": n_products,
            "csv_path": STATE["csv_path"],
        },
    }
    _write_compare_cache(payload)
    return jsonify(payload)


@app.get("/ml/dataset")
def current_dataset():
    _ensure_rules(fast=True)
    return jsonify({
        "csv_path": STATE["csv_path"],
        "txn_col": STATE.get("txn_col"),
        "product_col": STATE.get("product_col"),
        "loaded": STATE["data"] is not None,
        "rule_count": len(STATE["rules"]),
    })


# Warm in-memory caches at import so first page hit is disk-fast
_load_rules_from_disk()
_dash = _read_json(DASH_CACHE)
STATE["dashboard_cache"] = _dash if _cache_matches_csv(_dash) else None
_cmp = _read_json(COMPARE_CACHE)
STATE["compare_cache"] = _cmp if _cache_matches_csv(_cmp) else None


def _port_in_use(host: str, port: int) -> bool:
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1" if host in ("0.0.0.0", "") else host, port)) == 0


if __name__ == "__main__":
    _host = os.environ.get("ML_HOST", "127.0.0.1")
    _port = int(os.environ.get("ML_PORT", "5000"))
    # On Windows several Flask servers can bind the same port at once and requests then
    # land on a random (possibly old or stuck) copy, so refuse to start a second one.
    if _port_in_use(_host, _port):
        print(f"ML service is already running on port {_port}. Stop it first (or set ML_PORT).", flush=True)
        sys.exit(1)
    if os.environ.get("ML_WARMUP", "1") == "1":
        threading.Thread(target=_warm_up, name="warm-up", daemon=True).start()
    # Debugger off and localhost-only by default: the Werkzeug debugger allows remote
    # code execution. Opt in with ML_DEBUG=1 / ML_HOST=0.0.0.0 when you really need it.
    app.run(host=_host, port=_port, debug=os.environ.get("ML_DEBUG") == "1")
