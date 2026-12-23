"""
Rule-based maintenance recommendation generator driven by live sensor readings,
operational parameters, and ML-predicted failure probability.

Each recommendation explicitly tags its `source` so rule-based actions are
never misrepresented as black-box ML predictions.
"""

from .config import (
    RECOMMENDATION_THRESHOLDS,
    RISK_HIGH_THRESHOLD,
    RISK_MEDIUM_THRESHOLD,
)


def _merge_thresholds(custom_thresholds=None):
    merged = {k: dict(v) for k, v in RECOMMENDATION_THRESHOLDS.items()}
    if custom_thresholds:
        for key, values in custom_thresholds.items():
            if key in merged:
                merged[key].update(values)
    return merged


def generate_recommendations(
    features,
    failure_probability,
    thresholds=None,
):
    """
    Generate prioritized maintenance recommendations from sensor conditions,
    operational parameters, and the ML model's predicted failure probability.
    """
    limits = _merge_thresholds(thresholds)
    recommendations = []

    temp = features.get("temperature")
    if temp is not None:
        t_cfg = limits["temperature"]
        if temp >= t_cfg["critical"]:
            recommendations.append(
                {
                    "priority": "High",
                    "action": "Inspect cooling system and thermal dissipation immediately",
                    "reason": (
                        f"Critical temperature ({temp} {t_cfg['unit']}) exceeds "
                        f"{t_cfg['critical']} {t_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "temperature",
                }
            )
        elif temp >= t_cfg["warning"]:
            recommendations.append(
                {
                    "priority": "Medium",
                    "action": "Inspect cooling system, coolant levels, and airflow",
                    "reason": (
                        f"Elevated temperature ({temp} {t_cfg['unit']}) exceeds "
                        f"{t_cfg['warning']} {t_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "temperature",
                }
            )

    vibration = features.get("vibration")
    if vibration is not None:
        v_cfg = limits["vibration"]
        if vibration >= v_cfg["critical"]:
            recommendations.append(
                {
                    "priority": "High",
                    "action": "Inspect bearings, shaft alignment, and mounting bolts immediately",
                    "reason": (
                        f"Critical vibration ({vibration} {v_cfg['unit']}) exceeds "
                        f"{v_cfg['critical']} {v_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "vibration",
                }
            )
        elif vibration >= v_cfg["warning"]:
            recommendations.append(
                {
                    "priority": "Medium",
                    "action": "Inspect bearings and check rotor balance",
                    "reason": (
                        f"Elevated vibration ({vibration} {v_cfg['unit']}) exceeds "
                        f"{v_cfg['warning']} {v_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "vibration",
                }
            )

    pressure = features.get("pressure")
    if pressure is not None:
        p_cfg = limits["pressure"]
        if pressure >= p_cfg["critical"]:
            recommendations.append(
                {
                    "priority": "High",
                    "action": "Inspect pressure regulation, relief valves, and seals immediately",
                    "reason": (
                        f"Critical pressure ({pressure} {p_cfg['unit']}) exceeds "
                        f"{p_cfg['critical']} {p_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "pressure",
                }
            )
        elif pressure >= p_cfg["warning"]:
            recommendations.append(
                {
                    "priority": "Medium",
                    "action": "Inspect pressure regulation and check for line restrictions",
                    "reason": (
                        f"Elevated pressure ({pressure} {p_cfg['unit']}) exceeds "
                        f"{p_cfg['warning']} {p_cfg['unit']}"
                    ),
                    "source": "sensor_threshold",
                    "metric": "pressure",
                }
            )

    hours = features.get("operating_hours")
    if hours is not None:
        h_cfg = limits["operating_hours"]
        if hours >= h_cfg["critical"]:
            recommendations.append(
                {
                    "priority": "High",
                    "action": "Schedule comprehensive wear-part overhaul",
                    "reason": (
                        f"Operating hours ({hours} {h_cfg['unit']}) exceed "
                        f"{h_cfg['critical']} {h_cfg['unit']}"
                    ),
                    "source": "operational_parameter",
                    "metric": "operating_hours",
                }
            )
        elif hours >= h_cfg["warning"]:
            recommendations.append(
                {
                    "priority": "Medium",
                    "action": "Plan routine wear inspection during next service window",
                    "reason": (
                        f"High operating hours ({hours} {h_cfg['unit']}) exceed "
                        f"{h_cfg['warning']} {h_cfg['unit']}"
                    ),
                    "source": "operational_parameter",
                    "metric": "operating_hours",
                }
            )

    torque = features.get("torque")
    if torque is not None and torque >= limits["torque"]["warning"]:
        tr_cfg = limits["torque"]
        priority = "High" if torque >= tr_cfg["critical"] else "Medium"
        recommendations.append(
            {
                "priority": priority,
                "action": "Check mechanical load, coupling, and drivetrain resistance",
                "reason": (
                    f"Torque ({torque} {tr_cfg['unit']}) exceeds "
                    f"{tr_cfg['critical'] if priority == 'High' else tr_cfg['warning']} "
                    f"{tr_cfg['unit']}"
                ),
                "source": "operational_parameter",
                "metric": "torque",
            }
        )

    rpm = features.get("rpm")
    if rpm is not None and rpm >= limits["rpm"]["warning"]:
        r_cfg = limits["rpm"]
        priority = "High" if rpm >= r_cfg["critical"] else "Medium"
        recommendations.append(
            {
                "priority": priority,
                "action": "Verify speed controller settings and reduce excessive RPM",
                "reason": (
                    f"Rotational speed ({rpm} {r_cfg['unit']}) exceeds "
                    f"{r_cfg['critical'] if priority == 'High' else r_cfg['warning']} "
                    f"{r_cfg['unit']}"
                ),
                "source": "operational_parameter",
                "metric": "rpm",
            }
        )

    pct = round(failure_probability * 100, 1)
    if failure_probability >= RISK_HIGH_THRESHOLD:
        recommendations.insert(
            0,
            {
                "priority": "High",
                "action": "Schedule preventive maintenance immediately",
                "reason": (
                    f"ML model predicted high failure probability ({pct}%)"
                ),
                "source": "ml_risk_score",
                "metric": "failure_probability",
            },
        )
    elif failure_probability >= RISK_MEDIUM_THRESHOLD:
        recommendations.insert(
            0,
            {
                "priority": "Medium",
                "action": "Increase monitoring frequency and schedule preventive inspection",
                "reason": (
                    f"ML model predicted elevated failure probability ({pct}%)"
                ),
                "source": "ml_risk_score",
                "metric": "failure_probability",
            },
        )

    if not recommendations:
        recommendations.append(
            {
                "priority": "Low",
                "action": "Continue normal monitoring and scheduled maintenance intervals",
                "reason": (
                    f"All sensor parameters are within normal ranges and predicted "
                    f"failure probability is low ({pct}%)"
                ),
                "source": "ml_risk_score",
                "metric": "failure_probability",
            }
        )

    priority_order = {"High": 0, "Medium": 1, "Low": 2}
    recommendations.sort(key=lambda item: priority_order.get(item["priority"], 3))
    return recommendations
