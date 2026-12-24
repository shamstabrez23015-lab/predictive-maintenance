# Predict-X Backend (Django REST API)

Django `6.1` + Django REST Framework `3.18.0` backend for the **Predict-X Industrial Predictive Maintenance System**.

## Quick Start

From the `backend/` directory (with the virtual environment activated):

```bash
# Apply database migrations
python manage.py migrate

# Seed realistic demo data (safe to run multiple times)
python manage.py seed_demo_data

# Run system checks and tests (works from repo root or backend/)
python manage.py check
python manage.py test

# Start the development server
python manage.py runserver
```

On Windows PowerShell without activating the venv:

```powershell
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py seed_demo_data
.\venv\Scripts\python.exe manage.py test machines
.\venv\Scripts\python.exe manage.py runserver
```

## Automatic Telemetry Processing & Thresholds

Whenever a new `SensorReading` is created through the API (or passed to `machines.telemetry.process_sensor_reading()`), the backend:

1. Updates the parent `Machine`'s latest `temperature`, `pressure`, and `vibration`.
2. Evaluates each metric against `SENSOR_THRESHOLDS` configured in `config/settings.py`:

| Metric | Warning | Critical | Unit |
| :--- | :--- | :--- | :--- |
| `temperature` | `>= 75.0` | `>= 85.0` | `°C` |
| `pressure` | `>= 50.0` | `>= 60.0` | `PSI` |
| `vibration` | `>= 4.0` | `>= 6.0` | `mm/s` |

3. Updates `Machine.status` to the highest triggered severity (`Healthy`, `Warning`, or `Critical`).
4. Creates `Alert` records for any breached metric with `status="Active"`.
5. **Deduplication:** Skips creating a new alert if an unresolved (`Active` or `Acknowledged`) alert already exists for the same `(machine, metric, severity)`. Escalating from `Warning` to `Critical` creates a new `Critical` alert; resolving an alert allows future breaches to raise a new alert.

## API Endpoints

All endpoints are rooted at `/api/` and registered via DRF `DefaultRouter`.

### Pagination Behavior

List endpoints use `OptionalPageNumberPagination`:

- **No pagination params:** Returns a plain JSON array (keeps existing frontend calls backwards-compatible).
- **With `?page=` or `?page_size=`:** Returns a standard DRF paginated response (`count`, `next`, `previous`, `results`). Default `page_size` is `20`, max is `100`.

### 1. Machines — `/api/machines/`

- **Methods:** `GET`, `POST`, `GET /{id}/`, `PUT /{id}/`, `PATCH /{id}/`, `DELETE /{id}/`
- **Filters:** `?status=Healthy|Warning|Critical` (case-insensitive)
- **Ordering:** `?ordering=id|name|status|temperature|pressure|vibration|failure_probability|created_at` (prefix `-` for descending)
- **Validation:** Non-blank `name`, `failure_probability` in `[0, 1]`, non-negative `pressure` and `vibration`.

### 2. Sensor Readings — `/api/sensor-readings/`

- **Methods:** `GET`, `POST`, `GET /{id}/`, `PUT /{id}/`, `PATCH /{id}/`, `DELETE /{id}/`
- **Filters:** `?machine=<machine_id>`
- **Ordering:** `?ordering=timestamp|temperature|pressure|vibration|id` (prefix `-` for descending; default `-timestamp,-id`)
- **Pagination:** Optional via `?page=<n>&page_size=<m>`
- **Validation:** `temperature >= -273.15`, non-negative `pressure` and `vibration`.
- **Side effect on `POST`:** Runs automatic telemetry processing (updates parent machine and creates deduplicated alerts).

Example `POST /api/sensor-readings/`:

```json
{
  "machine": 1,
  "temperature": 86.5,
  "pressure": 54.0,
  "vibration": 6.4
}
```

### 3. Alerts — `/api/alerts/`

- **Methods:** `GET`, `POST`, `GET /{id}/`, `PUT /{id}/`, `PATCH /{id}/`, `DELETE /{id}/`
- **Custom Actions:**
  - `POST /api/alerts/{id}/acknowledge/` — Marks alert `Acknowledged` and records `acknowledged_at` (returns `400` if already `Resolved`).
  - `POST /api/alerts/{id}/resolve/` — Marks alert `Resolved` and records `resolved_at` (and `acknowledged_at` if unset).
- **Filters:**
  - `?machine=<machine_id>`
  - `?severity=Warning|Critical` (case-insensitive)
  - `?status=Active|Acknowledged|Resolved` (case-insensitive)
- **Ordering:** `?ordering=created_at|severity|status|id` (prefix `-` for descending; default `-created_at,-id`)
- **Fields:** Includes `machine_name`, `metric`, `status`, read-only `is_resolved`, `created_at`, `updated_at`, `acknowledged_at`, and `resolved_at`.

### 4. Maintenance History — `/api/maintenance-history/`

- **Methods:** `GET`, `POST`, `GET /{id}/`, `PUT /{id}/`, `PATCH /{id}/`, `DELETE /{id}/`
- **Filters:**
  - `?machine=<machine_id>`
  - `?status=Completed|Pending` (case-insensitive)
- **Ordering:** `?ordering=date|status|id` (prefix `-` for descending; default `-date,-id`)
- **Validation:** Non-blank `maintenance` and `technician`.

## Error Handling

Invalid query parameters (non-integer `machine`, unsupported `severity`/`status`, or unknown `ordering` field) return HTTP `400 Bad Request` with descriptive JSON error details.

## ML Failure Prediction (`/api/predict/`)

Day 2 adds a modular scikit-learn failure prediction pipeline under [ml/README.md](ml/README.md):

- **`GET /api/predict/`** — Returns active model metadata, feature list, `dataset_type` (`"synthetic"`), and validation/test metrics.
- **`POST /api/predict/`** — Predicts failure probability (`0`–`1`), risk level, recommended status, and tagged maintenance recommendations. Updates `Machine.failure_probability` and `Machine.status` when `machine_id` is supplied (unless `"update_machine": false`).
- **Training:** `python backend/ml/train.py` (saves `ml/artifacts/failure_model.joblib` and `ml/artifacts/model_metrics.json`).
- **Dependencies:** Pinned in `backend/requirements.txt`.

## Live Sensor Data Simulator

Run the standalone simulator alongside Django to stream continuously changing, clearly labeled **simulated** readings (`temperature`, `pressure`, `vibration`, `rpm`, `is_simulated: true`) through `POST /api/sensor-readings/`:

```bash
# Run continuously every 5s (default safety cap: 200 readings; Ctrl+C to stop)
python backend/sensor_simulator.py

# Run 3 cycles in mixed mode for specific machines
python backend/sensor_simulator.py --machines 1,4,7 --mode mixed --cycles 3 --interval 2

# Preview simulated readings without writing to the database
python backend/sensor_simulator.py --dry-run --cycles 2
```

Filter simulated vs recorded readings via `GET /api/sensor-readings/?is_simulated=true|false`.

## Demo Data Seeding

```bash
python manage.py seed_demo_data
```

Populates **8 realistic machines** (3 `Healthy`, 3 `Warning`, 2 `Critical`) with:

- 6 timestamped sensor readings per machine (48 total) anchored deterministically in UTC.
- Active, Acknowledged, and Resolved alerts across Warning and Critical severities.
- Completed and Pending maintenance history records.

Running the command repeatedly is safe and idempotent—it updates metadata on the pre-existing `Hydraulic Press 17` record if present and creates zero duplicate records.
