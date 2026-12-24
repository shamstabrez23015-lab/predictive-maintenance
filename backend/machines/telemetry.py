from django.conf import settings
from django.db import transaction

from ml.predictor import ModelNotReadyError, predict_failure

from .models import Alert, Machine

DEFAULT_SENSOR_THRESHOLDS = {
    "temperature": {"warning": 75.0, "critical": 85.0, "unit": "°C"},
    "pressure": {"warning": 50.0, "critical": 60.0, "unit": "PSI"},
    "vibration": {"warning": 4.0, "critical": 6.0, "unit": "mm/s"},
}

SEVERITY_RANK = {
    "Healthy": 0,
    "Warning": 1,
    "Critical": 2,
}

UNRESOLVED_ALERT_STATUSES = ("Active", "Acknowledged")


def get_sensor_thresholds():
    """Return configured sensor thresholds merged with defaults."""
    configured = getattr(settings, "SENSOR_THRESHOLDS", None) or {}
    merged = {}
    for metric, defaults in DEFAULT_SENSOR_THRESHOLDS.items():
        override = configured.get(metric, {})
        merged[metric] = {**defaults, **override}
    return merged


def evaluate_metric(metric, value, thresholds=None):
    """Evaluate a single metric value against warning and critical limits."""
    limits = (thresholds or get_sensor_thresholds())[metric]
    warning_limit = limits["warning"]
    critical_limit = limits["critical"]
    unit = limits.get("unit", "")

    if value >= critical_limit:
        return "Critical", critical_limit, unit
    if value >= warning_limit:
        return "Warning", warning_limit, unit
    return "Healthy", None, unit


def evaluate_reading(temperature, pressure, vibration, thresholds=None):
    """Evaluate all metrics of a reading and return overall status + breaches."""
    active_thresholds = thresholds or get_sensor_thresholds()
    values = {
        "temperature": temperature,
        "pressure": pressure,
        "vibration": vibration,
    }

    overall_status = "Healthy"
    breaches = []

    for metric, value in values.items():
        severity, threshold, unit = evaluate_metric(
            metric,
            value,
            active_thresholds,
        )
        if SEVERITY_RANK[severity] > SEVERITY_RANK[overall_status]:
            overall_status = severity

        if severity != "Healthy":
            label = metric.capitalize()
            unit_suffix = f" {unit}" if unit else ""
            if severity == "Critical":
                message = (
                    f"Critical {metric} detected: {value}{unit_suffix} "
                    f"(threshold: {threshold}{unit_suffix})"
                )
            else:
                message = (
                    f"{label} warning threshold reached: {value}{unit_suffix} "
                    f"(threshold: {threshold}{unit_suffix})"
                )
            breaches.append(
                {
                    "metric": metric,
                    "value": value,
                    "severity": severity,
                    "threshold": threshold,
                    "unit": unit,
                    "message": message,
                }
            )

    return overall_status, breaches


def process_sensor_reading(reading):
    """
    Update parent Machine telemetry and status from a SensorReading, and
    create deduplicated Alert records for any breached thresholds.
    """
    overall_status, breaches = evaluate_reading(
        temperature=reading.temperature,
        pressure=reading.pressure,
        vibration=reading.vibration,
    )

    alerts_created = []
    alerts_skipped = []

    with transaction.atomic():
        machine = Machine.objects.select_for_update().get(pk=reading.machine_id)
        machine.temperature = reading.temperature
        machine.pressure = reading.pressure
        machine.vibration = reading.vibration
        machine.status = overall_status
        update_fields = ["temperature", "pressure", "vibration", "status"]

        prediction_input = {
            "temperature": reading.temperature,
            "pressure": reading.pressure,
            "vibration": reading.vibration,
        }
        if reading.rpm is not None:
            machine.rpm = reading.rpm
            update_fields.append("rpm")
            prediction_input["rpm"] = reading.rpm

        try:
            prediction = predict_failure(
                prediction_input,
                recommendation_thresholds=get_sensor_thresholds(),
            )
            machine.failure_probability = prediction["failure_probability"]
            update_fields.append("failure_probability")
        except ModelNotReadyError:
            pass

        machine.save(update_fields=update_fields)

        for breach in breaches:
            duplicate_exists = Alert.objects.filter(
                machine=machine,
                metric=breach["metric"],
                severity=breach["severity"],
                status__in=UNRESOLVED_ALERT_STATUSES,
            ).exists()

            if duplicate_exists:
                alerts_skipped.append(breach["metric"])
                continue

            alert = Alert.objects.create(
                machine=machine,
                message=breach["message"],
                severity=breach["severity"],
                metric=breach["metric"],
                status="Active",
            )
            alerts_created.append(alert)

    return {
        "machine": machine,
        "status": overall_status,
        "alerts_created": alerts_created,
        "alerts_skipped": alerts_skipped,
    }
