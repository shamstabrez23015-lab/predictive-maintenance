"""
Reusable ML inference service for Predict-X industrial failure prediction.
"""

import math
import threading

import joblib
import pandas as pd

from .config import (
    CORE_SENSOR_FEATURES,
    DEFAULT_OPERATIONAL_VALUES,
    FAILURE_DECISION_THRESHOLD,
    FEATURE_BOUNDS,
    FEATURE_COLUMNS,
    MODEL_ARTIFACT_PATH,
    OPTIONAL_OPERATIONAL_FEATURES,
    RISK_HIGH_THRESHOLD,
    RISK_MEDIUM_THRESHOLD,
)
from .recommendations import generate_recommendations

_CACHE_LOCK = threading.Lock()
_CACHED_BUNDLE = None
_CACHED_PATH = None


class ModelNotReadyError(RuntimeError):
    """Raised when the trained ML model artifact cannot be loaded."""


class InvalidPredictionInputError(ValueError):
    """Raised when prediction inputs are missing or outside valid bounds."""

    def __init__(self, errors):
        self.errors = errors
        super().__init__(str(errors))


def load_model_bundle(model_path=MODEL_ARTIFACT_PATH, force_reload=False):
    """Load and cache the joblib bundle containing the fitted pipeline + metadata."""
    global _CACHED_BUNDLE, _CACHED_PATH
    resolved = str(model_path)

    with _CACHE_LOCK:
        if (
            not force_reload
            and _CACHED_BUNDLE is not None
            and _CACHED_PATH == resolved
        ):
            return _CACHED_BUNDLE

        try:
            bundle = joblib.load(resolved)
        except FileNotFoundError as exc:
            raise ModelNotReadyError(
                f"Trained model artifact not found at '{resolved}'. "
                "Run `python backend/ml/train.py` to train and save the model."
            ) from exc
        except Exception as exc:
            raise ModelNotReadyError(
                f"Failed to load trained model artifact at '{resolved}': {exc}"
            ) from exc

        if (
            not isinstance(bundle, dict)
            or "pipeline" not in bundle
            or "metadata" not in bundle
        ):
            raise ModelNotReadyError(
                "Invalid model artifact format: expected dict with 'pipeline' and 'metadata'."
            )

        _CACHED_BUNDLE = bundle
        _CACHED_PATH = resolved
        return bundle


def clear_model_cache():
    """Clear the in-memory cached model bundle (useful after retraining or in tests)."""
    global _CACHED_BUNDLE, _CACHED_PATH
    with _CACHE_LOCK:
        _CACHED_BUNDLE = None
        _CACHED_PATH = None


def classify_risk(failure_probability):
    """Map failure probability in [0, 1] to dashboard risk tier and Machine status."""
    if failure_probability >= RISK_HIGH_THRESHOLD:
        return "High", "Critical"
    if failure_probability >= RISK_MEDIUM_THRESHOLD:
        return "Medium", "Warning"
    return "Low", "Healthy"


def _parse_numeric_feature(name, value):
    if isinstance(value, bool):
        raise ValueError(f"'{name}' must be a numeric value, not a boolean.")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"'{name}' must be a valid number.") from exc

    if not math.isfinite(parsed):
        raise ValueError(f"'{name}' must be a finite number.")

    low, high = FEATURE_BOUNDS[name]
    if parsed < low or parsed > high:
        raise ValueError(f"'{name}' must be between {low} and {high}.")
    return parsed


def validate_and_prepare_features(payload, feature_medians=None):
    """Validate incoming features and fill omitted optional parameters with medians."""
    if not isinstance(payload, dict):
        raise InvalidPredictionInputError(
            {"detail": "Input payload must be a mapping of feature names to numbers."}
        )

    errors = {}
    prepared = {}
    defaulted = []
    defaults = {**DEFAULT_OPERATIONAL_VALUES, **(feature_medians or {})}

    for col in CORE_SENSOR_FEATURES:
        if col not in payload or payload[col] is None:
            errors[col] = f"'{col}' is required."
            continue
        try:
            prepared[col] = _parse_numeric_feature(col, payload[col])
        except ValueError as exc:
            errors[col] = str(exc)

    for col in OPTIONAL_OPERATIONAL_FEATURES:
        if col not in payload or payload[col] is None:
            prepared[col] = float(defaults[col])
            defaulted.append(col)
            continue
        try:
            prepared[col] = _parse_numeric_feature(col, payload[col])
        except ValueError as exc:
            errors[col] = str(exc)

    if errors:
        raise InvalidPredictionInputError(errors)

    ordered = {col: prepared[col] for col in FEATURE_COLUMNS}
    return ordered, defaulted


def predict_failure(
    payload,
    model_path=MODEL_ARTIFACT_PATH,
    recommendation_thresholds=None,
):
    """
    Run ML inference for a machine's sensor readings and operational parameters.

    Returns a dictionary containing the failure probability in [0, 1], binary
    prediction, risk level, recommended machine status, model metadata, and
    actionable maintenance recommendations.
    """
    bundle = load_model_bundle(model_path=model_path)
    pipeline = bundle["pipeline"]
    metadata = bundle["metadata"]

    features, defaulted = validate_and_prepare_features(
        payload,
        feature_medians=metadata.get("feature_medians"),
    )

    frame = pd.DataFrame([features], columns=metadata["feature_columns"])
    raw_proba = float(pipeline.predict_proba(frame)[0][1])
    failure_probability = round(min(max(raw_proba, 0.0), 1.0), 4)

    risk_level, predicted_status = classify_risk(failure_probability)
    recommendations = generate_recommendations(
        features=features,
        failure_probability=failure_probability,
        thresholds=recommendation_thresholds,
    )

    return {
        "failure_probability": failure_probability,
        "predicted_failure": failure_probability >= FAILURE_DECISION_THRESHOLD,
        "risk_level": risk_level,
        "predicted_status": predicted_status,
        "features_used": features,
        "defaulted_features": defaulted,
        "model_name": metadata["model_name"],
        "model_version": metadata["model_version"],
        "dataset_type": metadata["dataset_type"],
        "recommendations": recommendations,
    }


def get_model_info(model_path=MODEL_ARTIFACT_PATH):
    """Return metadata and evaluation metrics for the loaded ML model."""
    bundle = load_model_bundle(model_path=model_path)
    return dict(bundle["metadata"])
