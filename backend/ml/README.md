# Predict-X ML Failure Prediction Module

Modular scikit-learn training, evaluation, inference, and rule-based recommendation pipeline for predicting industrial machine failures.

## Dataset (Synthetic)

> **Important Limitation:** No real industrial dataset was available locally, so this module uses a **synthetic** dataset saved to `backend/ml/data/synthetic_industrial_failures.csv` (`6,000` samples, seed `42`, failure rate `16.77%`).
>
> **These validation and test metrics demonstrate pipeline correctness only — they are NOT evidence of real-world factory accuracy.** Before deploying in production, retrain on historical plant telemetry and labeled failure logs.

### Predictive Features (No Leakage)

Machine IDs, names, locations, timestamps, and status labels are explicitly excluded from model inputs:

| Feature | Unit | Source / Default if Omitted |
| :--- | :--- | :--- |
| `temperature` | `°C` | Required (or from `Machine.temperature`) |
| `pressure` | `PSI` | Required (or from `Machine.pressure`) |
| `vibration` | `mm/s` | Required (or from `Machine.vibration`) |
| `rpm` | `RPM` | Optional (training median if omitted) |
| `operating_hours` | `hours` | Optional (training median if omitted) |
| `torque` | `Nm` | Optional (training median if omitted) |

Target label: `failure` (`0` = no imminent failure, `1` = imminent failure).

The synthetic generator models four domain-informed degradation regimes (thermal/cooling degradation, bearing wear/misalignment, overpressure/hydraulic stress, and combined fatigue), adds Gaussian noise and occasional benign load spikes, and samples labels via a smooth logistic probability curve.

## Training & Model Selection

Run from the repository root (or `backend/`):

```bash
python backend/ml/train.py
```

The training script:

1. Performs a stratified `70% / 15% / 15%` split (`train=4,199`, `validation=901`, `test=900`).
2. Fits full scikit-learn `Pipeline` objects (median imputation + scaling where appropriate + classifier):
   - **Logistic Regression** (`SimpleImputer` + `StandardScaler` + `LogisticRegression(class_weight="balanced")`)
   - **Random Forest** (`SimpleImputer` + `RandomForestClassifier(n_estimators=200, max_depth=10, min_samples_leaf=8, class_weight="balanced_subsample")`)
   - **Gradient Boosting** (`SimpleImputer` + `StandardScaler` + `GradientBoostingClassifier(n_estimators=150, learning_rate=0.05, max_depth=3)`)
3. Selects the winning model on **validation F2-score** (`beta=2`), prioritizing **failure-class recall** so fewer impending failures are missed while still penalizing excessive false alarms.
4. Evaluates the winner on the held-out **test set** and saves:
   - `backend/ml/artifacts/failure_model.joblib` (fitted pipeline + metadata + training medians)
   - `backend/ml/artifacts/model_metrics.json` (full metrics report)

## Current Evaluation Metrics (Synthetic Data)

| Split / Model | Accuracy | Precision | Recall | F1 | F2 | ROC-AUC | Confusion Matrix `[[TN, FP], [FN, TP]]` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Val: `logistic_regression` | `0.7536` | `0.3780` | `0.7285` | `0.4977` | `0.6145` | `0.8243` | `[[569, 181], [41, 110]]` |
| Val: **`random_forest` (Selected)** | `0.8158` | `0.4670` | `0.7020` | `0.5608` | `0.6378` | `0.8332` | `[[629, 121], [45, 106]]` |
| Val: `gradient_boosting` | `0.8646` | `0.6495` | `0.4172` | `0.5081` | `0.4494` | `0.8423` | `[[716, 34], [88, 63]]` |
| **Test: `random_forest`** | **`0.8511`** | **`0.5431`** | **`0.7086`** | **`0.6149`** | **`0.6679`** | **`0.8559`** | **`[[659, 90], [44, 107]]`** |

Notice how `gradient_boosting` achieved the highest raw accuracy (`0.8646`) on validation, yet missed over `58%` of failures (`recall=0.4172`). Selecting by F2-score chose `random_forest`, which maintains strong failure-class recall (`0.7086` on test) alongside better precision and F1 than Logistic Regression.

## API Usage (`/api/predict/`)

- **`GET /api/predict/`** — Returns loaded model metadata, feature list, `dataset_type`, and validation/test metrics.
- **`POST /api/predict/`** — Runs ML inference and returns `failure_probability` (`0`–`1`), `predicted_failure`, `risk_level` (`Low`/`Medium`/`High`), `predicted_status` (`Healthy`/`Warning`/`Critical`), `features_used`, `defaulted_features`, and `recommendations`.
  - Pass `machine_id` (optional) to load sensors from an existing `Machine` record and update its `failure_probability` and `status` (pass `"update_machine": false` for a dry run).
  - Omit `machine_id` and pass `temperature`, `pressure`, `vibration` (plus optional `rpm`, `operating_hours`, `torque`) for stateless prediction.

## Recommendations Disclaimer

Maintenance recommendations in `backend/ml/recommendations.py` are **explicitly rule-based** and tag each entry with its `source`:

- `sensor_threshold` — Driven by configured warning/critical limits (e.g., high vibration → inspect bearings; high temperature → inspect cooling system; high pressure → inspect pressure regulation).
- `operational_parameter` — Driven by high `operating_hours`, `torque`, or `rpm`.
- `ml_risk_score` — Driven by the ML model's predicted `failure_probability`.

## Known Limitations

- Training data is synthetic and assumes simplified relationships between 6 sensor features and failure.
- Existing `Machine` records currently store only `temperature`, `pressure`, and `vibration`; omitted operational fields (`rpm`, `operating_hours`, `torque`) fall back to training medians and are flagged in `defaulted_features`.
- Real-world deployment requires historical labeled failure logs, per-machine-type calibration, temporal/rolling window features, and periodic retraining to handle sensor drift.
