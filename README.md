# Predict-X — Industrial Predictive Maintenance System

Predict-X is a full-stack industrial monitoring and failure-prediction web application built with **Django REST Framework**, **scikit-learn**, and **React + Vite**. It tracks machine telemetry (`temperature`, `pressure`, `vibration`, and `RPM`), evaluates failure risk with a trained classification model, automatically generates deduplicated alerts when thresholds are breached, and manages maintenance schedules and history.

---

## Features

- **Live Monitoring Dashboard (`/`)**: KPI counters, machine status distribution bar, machine status table, machine-selectable sensor charts (Temperature, Pressure, Vibration), ML failure prediction + tagged recommendations, recent alerts, recent maintenance, manual refresh, configurable **Live polling**, last-updated timestamp, and a **Simulated Data Active** indicator.
- **Machine Management (`/machines` & `/machines/:id`)**: Search, status filtering, full CRUD with client/server validation, delete confirmation modal, manual sensor reading logging (including optional RPM), on-demand **Run ML Prediction** button, per-machine history charts, alerts, and maintenance summary.
- **Alert Management (`/alerts`)**: Warning/Critical alert list, filters by severity/machine/status, full lifecycle timestamps (`created_at`, `acknowledged_at`, `resolved_at`), duplicate alert suppression, **Acknowledge** & **Resolve** actions, and quick **Schedule** link to Maintenance.
- **Maintenance Workflows (`/maintenance`)**: Add, edit, filter by machine/status, sort by date, toggle **Pending ↔ Completed**, assign technicians, track completion rate, and delete with confirmation.
- **Advanced Analytics (`/analytics`)**: Machine Health Distribution (pie chart), Failure-Risk Distribution (`Low`, `Medium`, `High` buckets), Per-Machine Failure Risk bar chart, Historical Sensor Trend Analysis (`Min`/`Avg`/`Max` + `Rising`/`Falling`/`Stable`), and Maintenance Activity Summary (stacked tasks by technician).
- **Settings (`/settings`)**: `localStorage`-persisted dashboard preferences (temperature unit `°C`/`°F`, auto-refresh interval, chart reading limit, compact table density), API info, and live ML model metadata from `GET /api/predict/`.
- **Real Token Authentication**: DRF `TokenAuthentication` + `SessionAuthentication` (`/api/auth/login/`, `/api/auth/logout/`, `/api/auth/me/`), sidebar Sign In / Sign Out UI, automatic write-endpoint protection when `API_REQUIRE_AUTH_FOR_WRITES=True` (default when `DJANGO_DEBUG=False`), and staff-only machine deletion when auth enforcement is active.
- **Standalone Sensor Simulator (`backend/sensor_simulator.py`)**: Streams smooth, bounded, clearly flagged (`is_simulated: true`) telemetry through the Django REST API using Python stdlib only.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python `3.13`, Django `6.1`, Django REST Framework `3.18.0`, `django-cors-headers`, SQLite (configurable via `DJANGO_DB_PATH`) |
| **Machine Learning** | `scikit-learn 1.10.0`, `pandas 3.1.2`, `numpy 2.5.5`, `joblib 1.6.0` |
| **Frontend** | React `19.2`, Vite `8.2`, React Router DOM, Recharts `3.10`, `lucide-react`, plain CSS |
| **Testing** | Django `TestCase` / DRF `APITestCase`, Vitest `5.1`, React Testing Library, `jsdom`, ESLint `10` |
| **Deployment Prep** | Environment-driven Django settings, `Procfile`, `requirements-prod.txt` (`gunicorn`), `STATIC_ROOT` |

---

## Architecture Overview

```text
React + Vite Frontend (frontend/)
  ├── Centralized API client (VITE_API_URL + optional DRF Token header)
  └── Pages: Dashboard, Machines, Machine Detail, Alerts, Maintenance, Analytics, Settings, 404
            │
            ▼  HTTP / JSON REST API
Django REST Framework Backend (backend/)
  ├── config/   (env-based settings, URL routing, root-friendly test runner)
  ├── machines/ (models, serializers, viewsets, permissions, telemetry service, seed command)
  ├── ml/       (synthetic dataset generator, training pipeline, predictor, rule-based recommendations)
  └── sensor_simulator.py  (optional standalone HTTP telemetry generator)
            │
            ▼
SQLite Database (db.sqlite3) + Saved ML Artifact (ml/artifacts/failure_model.joblib)
```

---

## Project Folder Structure

```text
predictive-maintenance/
├── .env.example                 # Root reference pointing to backend/frontend env files
├── .gitignore                   # Excludes .env, db.sqlite3, venv, node_modules, dist, staticfiles
├── README.md                    # Complete project documentation
├── backend/
│   ├── .env.example             # Backend environment variables template
│   ├── Procfile                 # Production WSGI start command (gunicorn)
│   ├── README.md                # Backend-specific API & simulator notes
│   ├── manage.py
│   ├── requirements.txt         # Runtime + ML dependencies (pinned)
│   ├── requirements-prod.txt    # Production extras (gunicorn)
│   ├── sensor_simulator.py      # Standalone simulated telemetry streamer
│   ├── config/
│   │   ├── settings.py          # Env-driven config, DRF auth, CORS, thresholds, prod headers
│   │   ├── test_runner.py       # Discovers backend/ tests when run from repo root
│   │   ├── urls.py
│   │   └── wsgi.py / asgi.py
│   ├── machines/
│   │   ├── models.py            # Machine, SensorReading, Alert, MaintenanceHistory
│   │   ├── serializers.py       # Validation, lifecycle timestamps, telemetry hook
│   │   ├── views.py             # ViewSets, filtering/ordering, PredictView, Auth views
│   │   ├── permissions.py       # WriteAuthOrReadOnly & AdminOrReadOnly
│   │   ├── pagination.py        # OptionalPageNumberPagination
│   │   ├── telemetry.py         # Threshold status sync, alert dedup, ML scoring
│   │   ├── urls.py              # DRF router + /api/predict/ + /api/auth/*
│   │   ├── admin.py
│   │   ├── tests.py             # Full backend unit, ML, simulator, and auth test suite
│   │   ├── migrations/          # 0001 through 0007
│   │   └── management/commands/seed_demo_data.py
│   └── ml/
│       ├── README.md            # Dataset, features, algorithms, metrics, limitations
│       ├── config.py
│       ├── dataset.py           # Synthetic generator & leakage-checked loader
│       ├── train.py             # Train/compare models, select by val F2, export joblib
│       ├── predictor.py         # Cached inference service & input validation
│       ├── recommendations.py   # Tagged rule-based maintenance recommendations
│       ├── data/synthetic_industrial_failures.csv
│       └── artifacts/           # failure_model.joblib & model_metrics.json (no secrets/PII)
└── frontend/
    ├── .env.example             # VITE_API_URL template
    ├── index.html
    ├── package.json
    ├── vite.config.js           # Vite + Vitest config
    ├── eslint.config.js
    └── src/
        ├── App.jsx / App.css / main.jsx
        ├── services/            # api.js + api.test.js
        ├── context/             # AuthContext, PreferencesContext, ToastContext
        ├── utils/format.js      # Risk tiers, temp conversion, trend stats, date helpers
        ├── components/          # Sidebar, StatCard, SensorChart, PredictionCard, AlertCard, etc.
        ├── pages/               # Dashboard, Machines, MachineDetail, Alerts, Maintenance, Analytics, Settings, NotFound
        └── test/setup.js
```

---

## Installation & Setup

### Prerequisites
- Python `3.11+` (developed on `3.13.7`)
- Node.js `18+` and `npm`

### 1. Backend Setup

```bash
cd backend
python -m venv venv

# Activate virtual environment:
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
# macOS / Linux:
# source venv/bin/activate

pip install -r requirements.txt

# Optional: copy env template and customize
cp .env.example .env

python manage.py migrate
python manage.py seed_demo_data

# Optional: create a Django user/admin for authenticated writes & /admin/
python manage.py createsuperuser

python manage.py runserver
```

The API runs at `http://127.0.0.1:8000/api/`.

### 2. Frontend Setup

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env   # sets VITE_API_URL=http://127.0.0.1:8000
npm run dev
```

The React app runs at `http://localhost:5173`.

---

## ML Model Training & Evaluation

### Dataset (Synthetic — Important Notice)

No real-world industrial dataset was bundled locally, so `backend/ml/dataset.py` generates a **synthetic** dataset (`6,000` samples, seed `42`, failure rate `16.77%`) saved to `backend/ml/data/synthetic_industrial_failures.csv`.

- **Features (no leakage):** `temperature`, `pressure`, `vibration`, `rpm`, `operating_hours`, `torque`
- **Excluded:** machine IDs, names, locations, timestamps, and status labels
- **Target:** `failure` (`0` = normal, `1` = imminent failure)
- **Important limitation:** These metrics validate the ML pipeline only. They do **not** represent real-world factory accuracy.

### Train / Retrain

```bash
python backend/ml/train.py
```

Models are trained using a stratified `70% / 15% / 15%` split (`train=4,199`, `val=901`, `test=900`) and selected on **validation F2-score (`beta=2`)** to prioritize failure-class recall:

| Split / Model | Accuracy | Precision | Recall | F1 | F2 | ROC-AUC | Confusion Matrix `[[TN, FP], [FN, TP]]` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Val: `logistic_regression` | `0.7536` | `0.3780` | `0.7285` | `0.4977` | `0.6145` | `0.8243` | `[[569, 181], [41, 110]]` |
| Val: **`random_forest` (Selected)** | `0.8158` | `0.4670` | `0.7020` | `0.5608` | `0.6378` | `0.8332` | `[[629, 121], [45, 106]]` |
| Val: `gradient_boosting` | `0.8646` | `0.6495` | `0.4172` | `0.5081` | `0.4494` | `0.8423` | `[[716, 34], [88, 63]]` |
| **Test: `random_forest`** | **`0.8511`** | **`0.5431`** | **`0.7086`** | **`0.6149`** | **`0.6679`** | **`0.8559`** | **`[[659, 90], [44, 107]]`** |

See [backend/ml/README.md](backend/ml/README.md) for full details.

---

## Live Sensor Simulator

With Django running:

```bash
# Stream simulated telemetry every 5s (default safety cap: 200 readings; Ctrl+C to stop)
python backend/sensor_simulator.py

# Stream 3 cycles in mixed mode for selected machines
python backend/sensor_simulator.py --machines 1,4,7 --mode mixed --cycles 3 --interval 2

# Preview simulated readings without posting to the database
python backend/sensor_simulator.py --dry-run --cycles 2

# Pass a DRF token if API_REQUIRE_AUTH_FOR_WRITES=True
python backend/sensor_simulator.py --token <your-api-token>
```

---

## API Endpoints

All endpoints are rooted at `/api/`. List endpoints return plain JSON arrays by default and paginated DRF envelopes (`count`, `next`, `previous`, `results`) when `?page=` or `?page_size=` is supplied.

| Endpoint | Methods | Filters / Actions / Notes |
| :--- | :--- | :--- |
| `/api/machines/` | `GET`, `POST`, `GET/{id}/`, `PUT/{id}/`, `PATCH/{id}/`, `DELETE/{id}/` | `?status=Healthy\|Warning\|Critical`, `?ordering=...`; `DELETE` requires staff when write auth is enabled |
| `/api/sensor-readings/` | `GET`, `POST`, `GET/{id}/`, `PUT/{id}/`, `PATCH/{id}/`, `DELETE/{id}/` | `?machine=<id>`, `?is_simulated=true\|false`, `?ordering=timestamp\|-timestamp`, optional pagination; `POST` updates parent `Machine`, runs ML probability scoring, and generates deduplicated alerts |
| `/api/alerts/` | `GET`, `POST`, `GET/{id}/`, `PUT/{id}/`, `PATCH/{id}/`, `DELETE/{id}/` | `?machine=<id>`, `?severity=Warning\|Critical`, `?status=Active\|Acknowledged\|Resolved`, `?ordering=...` |
| `/api/alerts/{id}/acknowledge/` | `POST` | Transitions `Active` alert to `Acknowledged` (`400` if already `Resolved`) |
| `/api/alerts/{id}/resolve/` | `POST` | Transitions alert to `Resolved` and records timestamps |
| `/api/maintenance-history/` | `GET`, `POST`, `GET/{id}/`, `PUT/{id}/`, `PATCH/{id}/`, `DELETE/{id}/` | `?machine=<id>`, `?status=Completed\|Pending`, `?ordering=date\|-date` |
| `/api/predict/` | `GET`, `POST` | `GET` returns model metadata & metrics; `POST` runs ML inference (`machine_id` updates DB unless `update_machine: false`; updating requires auth when write auth is enabled) |
| `/api/auth/login/` | `POST` | Exchanges `{ username, password }` for `{ token, user }` |
| `/api/auth/logout/` | `POST` | Revokes caller's DRF token (requires auth) |
| `/api/auth/me/` | `GET` | Returns `{ authenticated, auth_required_for_writes, user }` |

---

## Testing & Verification

### Backend
```bash
# Works from repo root or backend/
python backend/manage.py check
python backend/manage.py test -v 2
```

### Frontend
```bash
cd frontend
npm run lint
npm run test
npm run build
```

---

## Production Deployment Notes

This repository is **prepared** for deployment, **not currently deployed**:

1. Set `DJANGO_DEBUG=False`, a strong random `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` in your host environment (see `backend/.env.example`).
2. Install `backend/requirements-prod.txt` on a Linux host and start with `backend/Procfile` (`gunicorn config.wsgi:application`).
3. Run `python backend/manage.py migrate` and `python backend/manage.py collectstatic`.
4. Build `frontend/` with `VITE_API_URL` pointing to your deployed backend URL and serve `frontend/dist/`.
5. For multi-user production traffic, switch `DATABASES` from SQLite to PostgreSQL.

---

## Screenshots

_Add screenshots of the live Dashboard, Machine Detail view, Alerts, Maintenance, and Analytics pages here (e.g., `docs/screenshots/`)._

---

## Limitations & Future Improvements

- **Synthetic ML data:** Replace `synthetic_industrial_failures.csv` with real historical plant telemetry and labeled failure logs before production use.
- **Database backend:** Uses SQLite by default for portability; migrate to PostgreSQL for concurrent production workloads.
- **Real-time transport:** Live Dashboard uses configurable HTTP polling; WebSockets (Django Channels) can reduce latency further.
- **Role granularity & auth hardening:** Current auth uses DRF `TokenAuthentication` with `is_staff` checks for machine deletion; add JWT rotation, password reset flows, and per-plant RBAC for enterprise deployment.
- **Bundle splitting:** Vite builds cleanly but warns on the Recharts chunk size (`>500 kB`); lazy-loading `/analytics` can reduce initial load size.
- **Git filename casing on Windows:** If committing from Windows, verify `SensorChart.jsx`, `Sidebar.css`, `StatCard.jsx`, `StatCard.css`, and `Dashboard.jsx` retain PascalCase names in Git for Linux CI compatibility.
