# IntelliCommerce

### Retail Sales Pattern Analytics and Hybrid AI Recommendation System

IntelliCommerce is a retail analytics and recommendation platform designed to analyze transactional sales data, discover purchasing patterns, and generate personalized product recommendations using association rule mining, collaborative filtering, machine learning, and hybrid recommendation techniques.

The platform integrates a React-based web interface, a Node.js backend API, and a Python-based machine learning engine to provide an integrated environment for retail data analysis, model evaluation, and recommendation generation.

## Key Features

- **Retail Sales Analytics:** Analyze transaction data and identify purchasing trends and product relationships.
- **Association Rule Mining:** Discover frequent itemsets and purchasing associations using Apriori and FP-Growth.
- **Collaborative Filtering:** Generate recommendations using item-based collaborative filtering and matrix factorization.
- **Machine Learning Rankers:** Evaluate Random Forest, XGBoost, and LightGBM models.
- **Hybrid Recommendation Ensemble:** Combine multiple recommendation signals through the IntelliCommerce HRE framework.
- **Interactive Dashboard:** Access analytics, recommendations, and model evaluation through a React-based interface.
- **Dual Storage Support:** Integrate Firebase Firestore with a local storage fallback.

## Repository Architecture

```text
frontend/          React.js + Vite web interface
backend/           Node.js API gateway and storage integration
ml/                Python machine learning and recommendation engine
data/raw/          Location for the full UCI Online Retail II dataset
data/sample/       Sample dataset subset for fast training
data/processed/    Model training and evaluation outputs
data/uploads/      User-uploaded transaction CSV files
notebooks/         Jupyter notebooks for analysis and visualization
research/          Literature figures and reference material
scripts/           Dataset preparation and utility scripts
run_all.bat        Windows startup script
run_all.sh         Linux/macOS startup script
```

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React.js, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Machine Learning | Python, Scikit-learn |
| Recommendation Algorithms | Apriori, FP-Growth, Item-CF, SVD-MF |
| Ensemble Models | Random Forest, XGBoost, LightGBM, HRE |
| Database | Firebase Firestore, Local JSON Storage |
| Analysis | Jupyter Notebook, Pandas, NumPy |
| Version Control | Git, GitHub |

## Installation and Setup

### Prerequisites

- Python 3.10 or later
- Node.js and npm
- Git
- pip (Python package manager)

### 1. Clone the Repository

```bash
git clone https://github.com/mismail-research/intellicommerce-retail-analytics-system.git
cd intellicommerce-retail-analytics-system
```

### 2. Configure the Python Environment

**Windows PowerShell:**

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r ml/requirements.txt
```

**Linux/macOS:**

```bash
python -m venv venv
source venv/bin/activate
pip install -r ml/requirements.txt
```

### 3. Configure the Backend

Create a local environment file:

`backend/.env`

Configure the required environment variables:

```env
PORT=4000
JWT_SECRET=YOUR_SECURE_RANDOM_SECRET
ML_SERVICE_URL=http://localhost:5000
FRONTEND_URL=http://localhost:5173
```

Generate a secure random JWT secret before starting the backend. Never commit `backend/.env` or expose its contents publicly.

Firebase integration is optional. Configure the appropriate Firebase credentials if Firestore is required.

### 4. Install Frontend and Backend Dependencies

**Backend:**

```bash
cd backend
npm install
```

**Frontend:**

```bash
cd ../frontend
npm install
```

## Running the Application

IntelliCommerce consists of three services:

| Service | Port | Description |
|---|---:|---|
| ML Engine | 5000 | Python machine learning service |
| Backend API | 4000 | Node.js backend gateway |
| Frontend | 5173 | React web application |

### Option A: Start All Services

**Windows:**

```powershell
.\run_all.bat
```

**Linux/macOS:**

```bash
./run_all.sh
```

### Option B: Start Services Manually

Open three separate terminal windows from the repository root.

**Terminal 1 – Machine Learning Service:**

```bash
cd ml
python app.py
```

**Terminal 2 – Backend API:**

```bash
cd backend
npm install
npm run dev
```

**Terminal 3 – Frontend Application:**

```bash
cd frontend
npm install
npm run dev
```

The Python virtual environment and dependencies must be configured before starting the ML service.

### Access the Application

Once all three services are running, open:

**http://localhost:5173**

## Demo Access

Demo accounts, if configured in the local application, are intended for development and demonstration purposes only.

Do not use demonstration credentials in production. Configure secure user accounts and administrator access before deployment.

Self-registration creates a Business Owner account. Administrator privileges are managed through the application's administration functionality.

## Dataset Specifications

IntelliCommerce uses the benchmark **UCI Online Retail II** dataset, containing approximately 1,067,371 transaction records.

The full dataset is not included in this repository because of its size (approximately 96 MB).

Download the dataset from:

[UCI Machine Learning Repository – Online Retail II](https://archive.ics.uci.edu/dataset/502/online+retail+ii)

After downloading:

1. Export both dataset sheets into CSV format.
2. Combine the records into a single CSV file.
3. Save the resulting file as:

`data/raw/online_retail.csv`

The dataset preparation utility is available at:

`scripts/prepare_uci_data.py`

A 15,000-row sample dataset is included in `data/sample/` for quick experimentation and initial model training.

## Model Training and Evaluation

The machine learning engine supports multiple recommendation algorithms and hybrid model evaluation.

### Training

Run the following commands from the repository root.

**Sample Dataset:**

```bash
python ml/train.py --sample
```

The sample configuration uses approximately 15,000 transaction rows and provides indicative results for rapid experimentation.

**Full Dataset:**

```bash
python ml/train.py
```

The full configuration uses the most recent 15,000 baskets from the prepared UCI dataset.

Training and evaluation outputs are saved to:

`data/processed/model_results.json`

These results are displayed through the application's Evaluation page.

### Evaluation Protocol

| Step | Methodology |
|---|---|
| Split | Baskets are sorted by invoice date: training 70%, ranker 7.5%, tuning 7.5%, and testing 15%. |
| Signals | Association rules, item co-occurrence, popularity, and SVD factors are constructed using training data only. |
| Rankers | Random Forest, XGBoost, and LightGBM are fitted using the ranker split. |
| HRE | Fusion weights and the tree ranker selection are optimized using the tuning split. |
| Testing | For each test basket, a seeded random half is used as context, while the remaining items are used for recommendation evaluation. |
| Metrics | Hit@10, NDCG@10, Precision@10, Recall@10, and F1, with bootstrap 95% confidence intervals. |
| Statistical Comparison | HRE versus the best single model is evaluated using a paired bootstrap test. |

### Evaluated Models

- Popularity-based recommendation
- Association Rule Mining (Apriori)
- Association Rule Mining (FP-Growth)
- Item-based Collaborative Filtering (Item-CF)
- Singular Value Decomposition Matrix Factorization (SVD-MF)
- Random Forest
- XGBoost
- LightGBM
- IntelliCommerce Hybrid Recommendation Ensemble (HRE)

Apriori and FP-Growth produce identical association rules when configured with equal thresholds in this implementation. Therefore, they share one recommendation result row, while their execution time and memory consumption are compared separately.

## Testing

Run the machine learning unit tests from the repository root:

```bash
cd ml
python -m unittest discover tests
```

## Dual Storage and Resilience

The backend supports Firebase Firestore integration and a local JSON storage fallback.

When valid Firebase credentials are provided through the supported environment variables, the application initializes Firestore.

Supported configuration variables include:

```env
FIREBASE_SERVICE_ACCOUNT_JSON=
GOOGLE_APPLICATION_CREDENTIALS=
FIREBASE_PROJECT_ID=
```

When Firebase credentials are unavailable, the backend falls back to local JSON-based storage for supported application data, including:

- Users
- Uploads
- Association rules
- Administrator parameters

This provides local operational capability without requiring a Firebase connection.

## Research and Documentation

Additional analysis and research-related materials are available in the repository.

| Resource | Description |
|---|---|
| `notebooks/Model_Comparison_Analysis.ipynb` | Model comparison analysis and performance visualizations. Re-run after training to generate results using the current evaluation protocol. |
| `scripts/prepare_uci_data.py` | Utility for preparing the UCI Online Retail II dataset. |
| `research/` | Literature figures and supporting reference material. |

Literature figures are provided for contextual reference and should not be interpreted as directly comparable experimental results unless the evaluation protocols and datasets are equivalent.

## License

See the [LICENSE](LICENSE) file for licensing information.

## Author

**Muhammad Ismail**  
Lecturer | AI & Machine Learning Researcher  
NFC-IEFR, Faisalabad, Pakistan

- [ORCID](https://orcid.org/0009-0005-4799-617X)
---

*IntelliCommerce – Retail Sales Pattern Analytics and Hybrid AI Recommendation System.*
