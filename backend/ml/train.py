"""
Model training, validation-based selection, evaluation, and artifact saving
for the Predict-X failure prediction pipeline.

Usage (from backend/ or repo root):
    python backend/ml/train.py
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import sys

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    fbeta_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# Allow running directly as `python backend/ml/train.py`.
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ml.config import (
    ARTIFACTS_DIR,
    DATASET_TYPE,
    FEATURE_COLUMNS,
    METRICS_ARTIFACT_PATH,
    MODEL_ARTIFACT_PATH,
    MODEL_VERSION,
    SYNTHETIC_DATASET_PATH,
)
from ml.dataset import generate_synthetic_dataset, load_dataset


def _build_candidate_pipelines(random_state=42):
    """Build candidate sklearn pipelines with preprocessing included."""
    return {
        "logistic_regression": Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                (
                    "classifier",
                    LogisticRegression(
                        class_weight="balanced",
                        max_iter=1000,
                        alpha=1.0,
                        random_state=random_state,
                    ),
                ),
            ]
        ),
        "random_forest": Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "classifier",
                    RandomForestClassifier(
                        n_estimators=200,
                        max_depth=10,
                        min_samples_leaf=8,
                        class_weight="balanced_subsample",
                        random_state=random_state,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
        "gradient_boosting": Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                (
                    "classifier",
                    GradientBoostingClassifier(
                        n_estimators=150,
                        learning_rate=0.05,
                        max_depth=3,
                        random_state=random_state,
                    ),
                ),
            ]
        ),
    }


def compute_classification_metrics(y_true, y_pred, y_proba):
    """Compute binary failure-prediction metrics including failure-class recall."""
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "f2_score": round(
            float(fbeta_score(y_true, y_pred, beta=2, zero_division=0)),
            4,
        ),
        "roc_auc": round(float(roc_auc_score(y_true, y_proba)), 4),
        "confusion_matrix": cm.tolist(),
    }


def train_and_select_model(
    dataset_path=SYNTHETIC_DATASET_PATH,
    model_path=MODEL_ARTIFACT_PATH,
    metrics_path=METRICS_ARTIFACT_PATH,
    regenerate_dataset=False,
    random_state=42,
):
    """
    Train candidate models on a stratified train/validation/test split, select
    the winner on validation F2-score (weighting failure-class recall higher
    than precision), evaluate on the held-out test set, and save the joblib
    artifact + JSON metrics report.
    """
    if regenerate_dataset or not Path(dataset_path).exists():
        generate_synthetic_dataset(
            n_samples=6000,
            random_seed=random_state,
            output_path=dataset_path,
        )

    X, y = load_dataset(dataset_path)

    # Stratified 70% train / 15% validation / 15% test split.
    X_train_val, X_test, y_train_val, y_test = train_test_split(
        X,
        y,
        test_size=0.15,
        stratify=y,
        random_state=random_state,
    )
    X_train, X_val, y_train, y_val = train_test_split(
        X_train_val,
        y_train_val,
        test_size=0.1765,  # ~15% of the full dataset
        stratify=y_train_val,
        random_state=random_state,
    )

    candidates = _build_candidate_pipelines(random_state=random_state)
    validation_results = {}
    fitted_models = {}

    for name, pipeline in candidates.items():
        pipeline.fit(X_train, y_train)
        val_pred = pipeline.predict(X_val)
        val_proba = pipeline.predict_proba(X_val)[:, 1]
        validation_results[name] = compute_classification_metrics(
            y_val,
            val_pred,
            val_proba,
        )
        fitted_models[name] = pipeline

    # Select winner by validation F2-score, tie-breaking on failure-class recall.
    selected_name = max(
        validation_results.keys(),
        key=lambda model_name: (
            validation_results[model_name]["f2_score"],
            validation_results[model_name]["recall"],
            validation_results[model_name]["roc_auc"],
        ),
    )
    selected_pipeline = fitted_models[selected_name]

    # Final unbiased evaluation on the held-out test set.
    test_pred = selected_pipeline.predict(X_test)
    test_proba = selected_pipeline.predict_proba(X_test)[:, 1]
    test_metrics = compute_classification_metrics(y_test, test_pred, test_proba)

    # Compute training feature medians so optional parameters omitted at
    # inference time use representative training-set values (no test leakage).
    feature_medians = {
        col: round(float(np.nanmedian(X_train[col].values)), 3)
        for col in FEATURE_COLUMNS
    }

    report = {
        "model_name": selected_name,
        "model_version": MODEL_VERSION,
        "dataset_type": DATASET_TYPE,
        "dataset_note": (
            "Trained on a synthetic industrial predictive maintenance dataset. "
            "Validation/test metrics do NOT represent real-world factory accuracy."
        ),
        "dataset_path": str(Path(dataset_path).name),
        "selection_metric": "validation f2_score (beta=2, prioritizing failure-class recall)",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "feature_columns": FEATURE_COLUMNS,
        "feature_medians": feature_medians,
        "samples": {
            "total": int(len(X)),
            "train": int(len(X_train)),
            "validation": int(len(X_val)),
            "test": int(len(X_test)),
            "positive_rate": round(float(y.mean()), 4),
        },
        "validation_metrics": validation_results,
        "test_metrics": test_metrics,
    }

    artifact = {
        "pipeline": selected_pipeline,
        "metadata": report,
    }

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, model_path)
    Path(metrics_path).write_text(json.dumps(report, indent=2), encoding="utf-8")

    return report


def main():
    report = train_and_select_model()
    print(f"Dataset: {report['dataset_path']} ({report['dataset_type']})")
    print(
        f"Samples: total={report['samples']['total']}, "
        f"train={report['samples']['train']}, "
        f"val={report['samples']['validation']}, "
        f"test={report['samples']['test']}, "
        f"failure_rate={report['samples']['positive_rate']:.2%}"
    )
    print("\nValidation Metrics Comparison:")
    for name, metrics in report["validation_metrics"].items():
        marker = " <-- SELECTED" if name == report["model_name"] else ""
        print(
            f"  {name:20s} | acc={metrics['accuracy']:.4f} "
            f"prec={metrics['precision']:.4f} rec={metrics['recall']:.4f} "
            f"f1={metrics['f1_score']:.4f} f2={metrics['f2_score']:.4f} "
            f"auc={metrics['roc_auc']:.4f} cm={metrics['confusion_matrix']}{marker}"
        )
    tm = report["test_metrics"]
    print(
        f"\nHeld-out Test Metrics ({report['model_name']}): "
        f"acc={tm['accuracy']:.4f} prec={tm['precision']:.4f} "
        f"rec={tm['recall']:.4f} f1={tm['f1_score']:.4f} "
        f"f2={tm['f2_score']:.4f} auc={tm['roc_auc']:.4f} "
        f"cm={tm['confusion_matrix']}"
    )
    print(f"\nSaved model artifact: {MODEL_ARTIFACT_PATH}")
    print(f"Saved metrics report: {METRICS_ARTIFACT_PATH}")


if __name__ == "__main__":
    main()
