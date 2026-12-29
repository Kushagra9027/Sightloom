# SIGHTLOOM

> **Turn data into direction.**

**SIGHTLOOM** is an enterprise-grade, dataset-agnostic AI Business Intelligence and Predictive Analytics SaaS platform. Designed for modern data teams and decision-makers, Sightloom transforms raw tabular data into verified statistical findings, interactive visual representations, conversational answers, and production-ready machine learning models.

---

## 🌟 Key Capabilities

### 1. Dynamic Dataset Profiling & Exploratory Analytics
- **Dataset-Agnostic Ingestion**: Supports `.csv`, `.xlsx`, and `.xls` files with automatic delimiter and schema detection.
- **Semantic Type Classification**: Automatically detects numeric metrics, categorical dimensions, datetime series, boolean flags, and unique identifiers.
- **Statistical Profiling**: Calculates missing values, distinct counts, duplicate records, distributions, quantiles, and data health scores.
- **Interactive Multi-Dimension Filtering**: Real-time slice-and-dice across categorical segments with instant metric updates.

### 2. Ask Sightloom — Conversational Analytics
- **Dataset-Aware Natural Language Interface**: Query your data in plain English to uncover trends, outliers, distributions, and cross-tab correlations.
- **Strict Analytical Execution Perimeter**: Natural language queries are converted into deterministic query plans executed in Python/Pandas—never hallucinated by generative models.
- **Enterprise Multi-Provider AI Routing**: High-speed AI interpretation powered by Groq, OpenRouter, and Google Gemini with automatic failover and circuit breaker protection.

### 3. Universal Predictive Intelligence Engine
- **Automated Prediction Feasibility**: Evaluates dataset size, target leakage, class imbalance, and temporal frequency before training begins.
- **Multi-Track Model Selection**:
  - **Tabular Regression**: Ridge, Random Forest, LightGBM, XGBoost.
  - **Tabular Classification**: Logistic Regression, Random Forest, LightGBM, XGBoost.
  - **Time-Series Forecasting**: Exponential Smoothing, ARIMA/SARIMAX, Prophet-style baselines.
- **Out-of-Sample Validation**: Evaluates models using cross-validation and rolling-origin temporal splits rather than training accuracy.

### 4. Durable Prediction Worker & Artifact Infrastructure
- **Persistent Database Queue**: Reliable task dispatching with atomic claims, heartbeats, leases, and crash recovery.
- **HMAC-SHA256 Authenticated Artifacts**: Model weights and preprocessing pipelines are signed with dedicated cryptographic keys to eliminate tampering risks.
- **Transactional Outbox Cleanup**: Deterministic file reconciliation preventing orphaned artifacts across worker executions.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Recharts, Lucide Icons |
| **Backend API** | FastAPI, Pydantic v2, Uvicorn, Python 3.11+ |
| **Database & ORM** | PostgreSQL, SQLAlchemy 2.0, Alembic Migrations |
| **Computation Engine** | Pandas, NumPy, SciPy, scikit-learn, LightGBM, XGBoost, statsmodels |
| **AI Orchestration** | Groq SDK, Google GenAI SDK, OpenRouter, ProviderRouter Failover |
| **Authentication** | JWT Bearer tokens, HttpOnly refresh cookies, Bcrypt hashing |

---

## 🚀 Quickstart Guide

### Prerequisites
- Python 3.11+
- Node.js 18+ and npm
- PostgreSQL database

### 1. Backend Setup

```bash
cd backend
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Visit [http://localhost:5173](http://localhost:5173) in your browser.

---

## 🔒 Security & Privacy

- **Tenant Isolation**: All datasets, conversational sessions, models, and predictions are strictly scoped to the authenticated user's workspace.
- **No Generative Code Execution**: Natural language inquiries execute through verified, sandboxed Pandas operations.
- **Cryptographic Artifact Signing**: Preprocessing pipelines and model binaries are verified with HMAC-SHA256 before deserialization.

---

## 📄 License & Attribution

Copyright © 2026 Sightloom Inc. All rights reserved.
