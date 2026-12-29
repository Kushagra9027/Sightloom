# SIGHTLOOM — Backend Service & Analytics Engine

The backend service for **SIGHTLOOM**, an AI-powered Business Intelligence and Predictive Analytics SaaS platform.

## 🏗️ Architecture

```
backend/
├── app/
│   ├── analytics/
│   │   ├── assistant/       # Conversational analytics, query planner, intent classifier
│   │   ├── profiling.py     # Deterministic dataset profiling & statistical metrics
│   │   ├── advanced_eda.py  # Outlier detection, correlation discovery, distributions
│   │   ├── prediction_feasibility.py  # Feasibility analysis & leak prevention
│   │   ├── prediction_preprocessing.py # Numeric & categorical preprocessing pipelines
│   │   ├── model_selection.py         # Universal model comparison & evaluation
│   │   └── prediction_inference.py    # Batch/row prediction inference engine
│   ├── api/
│   │   ├── auth.py          # Authentication, JWT tokens, OAuth, rate limiting
│   │   ├── datasets.py      # Dataset upload, schema inspection, isolation
│   │   ├── filters.py       # Dynamic multi-dimensional filtering & exports
│   │   ├── chat.py          # Ask Sightloom conversational API
│   │   ├── prediction.py    # Training jobs, models, and inference endpoints
│   │   └── router.py        # Central API router & health check
│   ├── core/
│   │   ├── config.py        # App configuration & signing key derivation
│   │   ├── database.py      # SQLAlchemy engine & session management
│   │   ├── rate_limit.py    # Thread-safe sliding window rate limiter
│   │   └── security.py      # Cryptographic hashing & token helpers
│   ├── models/              # SQLAlchemy ORM models
│   ├── schemas/             # Pydantic v2 validation schemas
│   ├── services/
│   │   ├── ai/              # Multi-provider AI routing (Groq, OpenRouter, Gemini)
│   │   ├── prediction_job_service.py      # Persistent job queue state machine
│   │   ├── prediction_worker.py           # Independent worker daemon
│   │   ├── prediction_artifact_service.py # HMAC-SHA256 signed model storage
│   │   └── storage.py                     # Local & cloud storage abstraction
│   └── main.py              # FastAPI application entrypoint
├── alembic/                 # Database migrations
└── tests/                   # 330+ unit, integration, and security tests
```

---

## 🚀 Running the Backend

### 1. Environment & Dependencies

```bash
python -m venv venv
.\venv\Scripts\activate   # Windows
pip install -r requirements.txt
```

### 2. Database Migrations

```bash
alembic upgrade head
```

### 3. Start FastAPI Server

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 4. Start Prediction Worker Daemon

In a separate terminal:

```bash
python -m app.services.prediction_worker
```

---

## 🧪 Testing

Run the full automated test suite:

```bash
pytest tests
```
