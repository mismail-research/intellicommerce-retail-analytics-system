# IntelliCommerce

Retail pattern analytics and hybrid AI recommendation platform.

## Repository Architecture

```
frontend/          React.js + Vite Web Interface
backend/           Node.js API Gateway + Firebase / Local Store
ml/                Python ML Engine (Apriori, FP-Growth, HRE Ensemble)
data/raw/          UCI Online Retail Transaction CSV
data/sample/       Sample dataset subset for fast training
data/processed/    Model training and evaluation outputs
data/uploads/      User-uploaded transaction CSVs
research/          Literature figures (context only, not comparable with our results)
```

## Running Locally

```bash
# Option A: Run all services with one command
./run_all.sh

# Option B: Manual service initialization
# 1. ML Service (Port 5000, localhost only). The venv lives in the repo root.
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r ml/requirements.txt
cd ml && python app.py          # set ML_DEBUG=1 only for local debugging

# 2. Backend Gateway (Port 4000)
cd backend && npm install && npm run dev

# 3. Frontend Web App (Port 5173)
cd frontend && npm install && npm run dev
```

Access the application in your browser at: **http://localhost:5173**

### Default Accounts

| Role | Email | Password |
|---|---|---|
| Business Owner | owner@demo.com | demo123 |
| Admin | admin@demo.com | admin123 |

Demo accounts are for local use only. Set a strong `JWT_SECRET` in `backend/.env`
(the backend refuses to start without one when `NODE_ENV=production`).
Self-registration always creates a Business Owner; admins promote users from the Admin page.

## Model Training & Evaluation

```bash
cd ml
python train.py --sample   # 15k-row sample, ~20 s (508 baskets: results are indicative only)
python train.py            # full UCI dataset (most recent 15,000 baskets), a few minutes
```

Results go to `data/processed/model_results.json` and are shown on the **Evaluation** page.

### Evaluation protocol

| Step | What happens |
|---|---|
| Split | Baskets sorted by invoice date: train 70% → ranker 7.5% → tune 7.5% → test 15% |
| Signals | ARM rules, item co-occurrence, popularity and SVD factors are built from **train only** (no test leakage) |
| Rankers | Random Forest / XGBoost / LightGBM are fitted on the ranker split |
| HRE | Fusion weights (and which tree ranker to fuse) are grid-searched on the tune split |
| Test | For each test basket a seeded random half is shown as context, the other half must be recommended |
| Metrics | Hit@10, NDCG@10, Precision@10, Recall@10, F1, with bootstrap 95% CIs; HRE vs best single model uses a paired bootstrap test |

Models: Popularity, ARM (Apriori and FP-Growth mine identical rules at equal thresholds, so they share
one row; their runtime and memory are compared separately), Item-CF (cosine), SVD-MF, Random Forest,
XGBoost, LightGBM and the IntelliCommerce HRE.

### Tests

```bash
cd ml && python -m unittest discover tests
```

## Dataset Specifications

IntelliCommerce defaults to the benchmark **UCI Online Retail II** dataset (~1,067,371 rows). It is
not stored in git (96 MB): download it from https://archive.ics.uci.edu/dataset/502/online+retail+ii,
export both sheets to one CSV and save it as `data/raw/online_retail.csv`
(`scripts/prepare_uci_data.py` can help). The 15,000-row sample in `data/sample/` is included.

## Dual Storage & Resiliency

The backend initializes Firebase Firestore when credentials (`FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`) are supplied. If missing, it transparently falls back to a local JSON mirror (`users`, `uploads`, `rules`, `admin_params`) in `data/firestore/`, ensuring zero-config offline operational capability.

## Further Material

| Document | Content Summary |
|---|---|
| [`notebooks/Model_Comparison_Analysis.ipynb`](notebooks/Model_Comparison_Analysis.ipynb) | Performance charts (re-run it after `train.py`; older outputs used the previous protocol) |
