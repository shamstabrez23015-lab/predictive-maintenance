from pathlib import Path

ML_DIR = Path(__file__).resolve().parent
DATA_DIR = ML_DIR / "data"
ARTIFACTS_DIR = ML_DIR / "artifacts"

SYNTHETIC_DATASET_PATH = DATA_DIR / "synthetic_industrial_failures.csv"
MODEL_ARTIFACT_PATH = ARTIFACTS_DIR / "failure_model.joblib"
METRICS_ARTIFACT_PATH = ARTIFACTS_DIR / "model_metrics.json"

DATASET_TYPE = "synthetic"
MODEL_VERSION = "1.0.0"

# Predictive input features — intentionally excludes machine IDs, names,
# locations, timestamps, and status labels to prevent data leakage.
FEATURE_COLUMNS = [
    "temperature",
    "pressure",
    "vibration",
    "rpm",
    "operating_hours",
    "torque",
]

CORE_SENSOR_FEATURES = ("temperature", "pressure", "vibration")
OPTIONAL_OPERATIONAL_FEATURES = ("rpm", "operating_hours", "torque")
TARGET_COLUMN = "failure"

FEATURE_UNITS = {
    "temperature": "°C",
    "pressure": "PSI",
    "vibration": "mm/s",
    "rpm": "RPM",
    "operating_hours": "hours",
    "torque": "Nm",
}

# Physical/sanity bounds used for input validation during inference.
FEATURE_BOUNDS = {
    "temperature": (-273.15, 500.0),
    "pressure": (0.0, 500.0),
    "vibration": (0.0, 100.0),
    "rpm": (0.0, 20000.0),
    "operating_hours": (0.0, 100000.0),
    "torque": (0.0, 1000.0),
}

# Baseline operational defaults used only when a caller omits optional fields
# (for example, when scoring an existing Machine record that stores only
# temperature, pressure, and vibration). Overwritten at load time by training
# medians stored inside the joblib artifact when available.
DEFAULT_OPERATIONAL_VALUES = {
    "rpm": 1500.0,
    "operating_hours": 2400.0,
    "torque": 42.0,
}

# Probability thresholds aligned with the Predict-X dashboard risk tiers.
RISK_HIGH_THRESHOLD = 0.70
RISK_MEDIUM_THRESHOLD = 0.40

# Decision threshold for binary predicted_failure classification.
FAILURE_DECISION_THRESHOLD = 0.50

# Default sensor thresholds for rule-based maintenance recommendations.
RECOMMENDATION_THRESHOLDS = {
    "temperature": {"warning": 75.0, "critical": 85.0, "unit": "°C"},
    "pressure": {"warning": 50.0, "critical": 60.0, "unit": "PSI"},
    "vibration": {"warning": 4.0, "critical": 6.0, "unit": "mm/s"},
    "rpm": {"warning": 2100.0, "critical": 2500.0, "unit": "RPM"},
    "operating_hours": {"warning": 4500.0, "critical": 6500.0, "unit": "hours"},
    "torque": {"warning": 62.0, "critical": 75.0, "unit": "Nm"},
}
