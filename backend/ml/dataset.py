"""
Synthetic industrial predictive maintenance dataset generator and loader.

IMPORTANT:
This dataset is SYNTHETIC (generated programmatically from domain-informed
degradation modes with Gaussian sensor noise and probabilistic failure labels).
It is NOT real-world plant telemetry and must NOT be treated as proof of
production industrial accuracy.
"""

from pathlib import Path

import numpy as np
import pandas as pd

from .config import (
    DATA_DIR,
    FEATURE_COLUMNS,
    SYNTHETIC_DATASET_PATH,
    TARGET_COLUMN,
)

FORBIDDEN_LEAKAGE_COLUMNS = {"id", "machine_id", "name", "status", "failure_probability"}


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -30.0, 30.0)))


def generate_synthetic_dataset(
    n_samples=6000,
    random_seed=42,
    output_path=SYNTHETIC_DATASET_PATH,
):
    """
    Generate a synthetic industrial sensor dataset with realistic failure modes,
    overlapping class distributions, sensor noise, and probabilistic labels.

    Failure modes modeled:
    1. Thermal / cooling degradation (elevated temperature + moderate load)
    2. Bearing wear / misalignment (elevated vibration + high hours/RPM)
    3. Overpressure / hydraulic stress (elevated pressure + high torque)
    4. Combined wear fatigue (gradual drift across all sensors + long runtime)
    """
    rng = np.random.default_rng(random_seed)

    # Base healthy operating distributions aligned with Predict-X thresholds:
    # temperature warn=75 / crit=85 °C
    # pressure    warn=50 / crit=60 PSI
    # vibration   warn=4.0 / crit=6.0 mm/s
    temperature = rng.normal(loc=63.0, scale=6.0, size=n_samples)
    pressure = rng.normal(loc=39.0, scale=5.5, size=n_samples)
    vibration = rng.normal(loc=2.0, scale=0.75, size=n_samples)
    rpm = rng.normal(loc=1520.0, scale=220.0, size=n_samples)
    operating_hours = rng.uniform(low=100.0, high=7500.0, size=n_samples)
    torque = rng.normal(loc=41.0, scale=8.0, size=n_samples)

    # Inject gradual degradation regimes for a realistic subset of observations.
    regime = rng.choice(
        ["normal", "thermal", "bearing", "hydraulic", "combined"],
        size=n_samples,
        p=[0.58, 0.11, 0.11, 0.10, 0.10],
    )

    thermal_mask = regime == "thermal"
    temperature[thermal_mask] += rng.uniform(10.0, 29.0, size=thermal_mask.sum())
    torque[thermal_mask] += rng.uniform(4.0, 18.0, size=thermal_mask.sum())
    pressure[thermal_mask] += rng.uniform(1.0, 8.0, size=thermal_mask.sum())

    bearing_mask = regime == "bearing"
    vibration[bearing_mask] += rng.uniform(1.8, 5.8, size=bearing_mask.sum())
    rpm[bearing_mask] += rng.uniform(150.0, 750.0, size=bearing_mask.sum())
    operating_hours[bearing_mask] = np.maximum(
        operating_hours[bearing_mask],
        rng.uniform(2500.0, 7500.0, size=bearing_mask.sum()),
    )

    hydraulic_mask = regime == "hydraulic"
    pressure[hydraulic_mask] += rng.uniform(9.0, 28.0, size=hydraulic_mask.sum())
    torque[hydraulic_mask] += rng.uniform(10.0, 28.0, size=hydraulic_mask.sum())
    temperature[hydraulic_mask] += rng.uniform(3.0, 12.0, size=hydraulic_mask.sum())

    combined_mask = regime == "combined"
    temperature[combined_mask] += rng.uniform(7.0, 21.0, size=combined_mask.sum())
    pressure[combined_mask] += rng.uniform(6.0, 18.0, size=combined_mask.sum())
    vibration[combined_mask] += rng.uniform(1.3, 4.2, size=combined_mask.sum())
    operating_hours[combined_mask] += rng.uniform(1200.0, 3000.0, size=combined_mask.sum())
    torque[combined_mask] += rng.uniform(6.0, 20.0, size=combined_mask.sum())

    # Occasional benign load spikes (forces models to consider multiple sensors).
    spike_indices = rng.choice(n_samples, size=int(n_samples * 0.04), replace=False)
    rpm[spike_indices] += rng.uniform(200.0, 450.0, size=spike_indices.size)
    torque[spike_indices] += rng.uniform(6.0, 14.0, size=spike_indices.size)

    # Enforce physical lower/upper bounds.
    temperature = np.clip(temperature, 35.0, 120.0)
    pressure = np.clip(pressure, 15.0, 95.0)
    vibration = np.clip(vibration, 0.2, 12.0)
    rpm = np.clip(rpm, 600.0, 3200.0)
    operating_hours = np.clip(operating_hours, 50.0, 10000.0)
    torque = np.clip(torque, 10.0, 110.0)

    # Smooth probabilistic failure risk (prevents trivial separable labels).
    temp_excess = np.maximum(0.0, temperature - 73.0) / 10.0
    press_excess = np.maximum(0.0, pressure - 48.0) / 10.0
    vib_excess = np.maximum(0.0, vibration - 3.8) / 1.8
    hours_risk = np.maximum(0.0, operating_hours - 3500.0) / 2500.0
    torque_excess = np.maximum(0.0, torque - 55.0) / 15.0
    rpm_excess = np.maximum(0.0, rpm - 1900.0) / 500.0

    # Interaction terms reflect real compounding mechanical stress.
    log_odds = (
        -3.55
        + 1.35 * temp_excess
        + 1.25 * press_excess
        + 1.65 * vib_excess
        + 0.70 * hours_risk
        + 0.55 * torque_excess
        + 0.35 * rpm_excess
        + 0.75 * temp_excess * vib_excess
        + 0.55 * press_excess * torque_excess
        + rng.normal(0.0, 0.45, size=n_samples)
    )
    failure_prob = _sigmoid(log_odds)
    failure = rng.binomial(1, failure_prob, size=n_samples).astype(int)

    df = pd.DataFrame(
        {
            "temperature": np.round(temperature, 2),
            "pressure": np.round(pressure, 2),
            "vibration": np.round(vibration, 3),
            "rpm": np.round(rpm, 1),
            "operating_hours": np.round(operating_hours, 1),
            "torque": np.round(torque, 2),
            TARGET_COLUMN: failure,
        }
    )

    if output_path is not None:
        output_file = Path(output_path)
        output_file.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(output_file, index=False)

    return df


def load_dataset(dataset_path=SYNTHETIC_DATASET_PATH):
    """Load dataset CSV and validate required features with zero leakage."""
    path = Path(dataset_path)
    if not path.exists():
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        df = generate_synthetic_dataset(output_path=path)
    else:
        df = pd.read_csv(path)

    missing_columns = [
        col for col in [*FEATURE_COLUMNS, TARGET_COLUMN] if col not in df.columns
    ]
    if missing_columns:
        raise ValueError(f"Dataset is missing required columns: {missing_columns}")

    leakage_present = FORBIDDEN_LEAKAGE_COLUMNS.intersection(FEATURE_COLUMNS)
    if leakage_present:
        raise ValueError(f"Leakage columns detected in features: {leakage_present}")

    X = df[FEATURE_COLUMNS].copy()
    y = df[TARGET_COLUMN].astype(int).copy()
    return X, y
