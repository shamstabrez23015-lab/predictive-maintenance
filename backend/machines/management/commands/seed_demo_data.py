from datetime import date, datetime, timedelta, timezone as dt_timezone

from django.core.management.base import BaseCommand
from django.db import transaction

from machines.models import Alert, Machine, MaintenanceHistory, SensorReading
from machines.telemetry import process_sensor_reading

# Fixed UTC anchor keeps seeded timestamps deterministic so repeated runs
# of `seed_demo_data` never create duplicate historical readings.
DEMO_ANCHOR_TIME = datetime(2026, 12, 20, 12, 0, tzinfo=dt_timezone.utc)

DEMO_MACHINES = [
    {
        "name": "CNC Lathe 01",
        "machine_type": "CNC Machine",
        "location": "Plant A - Bay 1",
        "failure_probability": 0.12,
        "readings": [
            (-5, 62.0, 38.0, 1.4),
            (-4, 63.5, 39.2, 1.5),
            (-3, 64.1, 40.0, 1.6),
            (-2, 63.8, 39.5, 1.5),
            (-1, 64.4, 40.4, 1.7),
            (0, 65.0, 41.0, 1.6),
        ],
        "resolved_alerts": [],
        "acknowledged_metrics": [],
        "maintenance": [
            ("2026-11-15", "Spindle lubrication and alignment check", "Rahul", "Completed"),
            ("2026-12-28", "Quarterly coolant filter replacement", "Priya", "Pending"),
        ],
    },
    {
        "name": "Assembly Conveyor 04",
        "machine_type": "Conveyor System",
        "location": "Plant A - Line 2",
        "failure_probability": 0.18,
        "readings": [
            (-5, 58.2, 34.0, 1.2),
            (-4, 59.0, 34.8, 1.3),
            (-3, 60.1, 35.5, 1.4),
            (-2, 59.7, 35.2, 1.3),
            (-1, 60.8, 36.1, 1.5),
            (0, 61.2, 36.5, 1.4),
        ],
        "resolved_alerts": [
            (
                "vibration",
                "Warning",
                "Vibration warning threshold reached: 4.2 mm/s (threshold: 4.0 mm/s)",
                datetime(2026, 12, 10, 9, 30, tzinfo=dt_timezone.utc),
            ),
        ],
        "acknowledged_metrics": [],
        "maintenance": [
            ("2026-12-11", "Belt tension adjustment and roller swap", "Amit", "Completed"),
            ("2026-11-02", "Motor drive inspection", "Rahul", "Completed"),
        ],
    },
    {
        "name": "Cooling Tower Pump 06",
        "machine_type": "Centrifugal Pump",
        "location": "Plant B - Utilities",
        "failure_probability": 0.15,
        "readings": [
            (-5, 54.0, 32.5, 1.1),
            (-4, 55.2, 33.1, 1.2),
            (-3, 56.0, 33.8, 1.2),
            (-2, 55.8, 34.0, 1.3),
            (-1, 56.4, 34.2, 1.3),
            (0, 56.9, 34.6, 1.2),
        ],
        "resolved_alerts": [],
        "acknowledged_metrics": [],
        "maintenance": [
            ("2026-11-28", "Mechanical seal inspection and oil top-up", "Suresh", "Completed"),
        ],
    },
    {
        "name": "Rotary Compressor 08",
        "machine_type": "Air Compressor",
        "location": "Plant A - Bay 3",
        "failure_probability": 0.48,
        "readings": [
            (-5, 68.5, 44.0, 2.3),
            (-4, 70.2, 46.5, 2.6),
            (-3, 72.8, 48.0, 2.9),
            (-2, 74.1, 49.4, 3.2),
            (-1, 75.6, 51.0, 3.5),
            (0, 76.8, 52.3, 3.6),
        ],
        "resolved_alerts": [],
        "acknowledged_metrics": ["pressure"],
        "maintenance": [
            ("2026-10-20", "Air intake filter replacement", "Amit", "Completed"),
            ("2026-12-24", "Pressure valve calibration and oil change", "Suresh", "Pending"),
        ],
    },
    {
        "name": "Injection Molder 12",
        "machine_type": "Molding Press",
        "location": "Plant B - Line 1",
        "failure_probability": 0.57,
        "readings": [
            (-5, 71.0, 43.0, 2.8),
            (-4, 73.4, 44.2, 3.1),
            (-3, 75.2, 45.8, 3.4),
            (-2, 77.0, 46.5, 3.7),
            (-1, 78.6, 47.1, 4.1),
            (0, 79.5, 47.8, 4.3),
        ],
        "resolved_alerts": [
            (
                "temperature",
                "Warning",
                "Temperature warning threshold reached: 75.8 °C (threshold: 75.0 °C)",
                datetime(2026, 11, 22, 14, 0, tzinfo=dt_timezone.utc),
            ),
        ],
        "acknowledged_metrics": ["temperature"],
        "maintenance": [
            ("2026-11-23", "Cooling line flush and nozzle cleaning", "Priya", "Completed"),
            ("2026-12-23", "Bearing lubrication and thermal sensor check", "Rahul", "Pending"),
        ],
    },
    {
        "name": "Gearbox Unit 15",
        "machine_type": "Industrial Gearbox",
        "location": "Plant B - Line 3",
        "failure_probability": 0.44,
        "readings": [
            (-5, 67.0, 41.5, 3.2),
            (-4, 68.5, 42.0, 3.5),
            (-3, 69.8, 42.9, 3.9),
            (-2, 70.6, 43.3, 4.2),
            (-1, 71.2, 43.8, 4.5),
            (0, 72.0, 44.1, 4.8),
        ],
        "resolved_alerts": [],
        "acknowledged_metrics": [],
        "maintenance": [
            ("2026-10-30", "Gear oil viscosity test and replacement", "Amit", "Completed"),
            ("2026-12-25", "Shaft alignment and vibration diagnostics", "Suresh", "Pending"),
        ],
    },
    {
        "name": "Hydraulic Press 17",
        "machine_type": "Hydraulic Press",
        "location": "Plant A - Bay 4",
        "failure_probability": 0.86,
        "readings": [
            (-5, 76.0, 47.0, 4.1),
            (-4, 79.4, 49.0, 4.8),
            (-3, 82.1, 50.5, 5.6),
            (-2, 85.0, 51.8, 6.2),
            (-1, 87.3, 52.4, 6.8),
            (0, 89.0, 51.0, 7.2),
        ],
        "resolved_alerts": [
            (
                "pressure",
                "Critical",
                "Critical pressure detected: 61.4 PSI (threshold: 60.0 PSI)",
                datetime(2026, 12, 1, 8, 15, tzinfo=dt_timezone.utc),
            ),
        ],
        "acknowledged_metrics": [],
        "maintenance": [
            ("2026-12-02", "Hydraulic hose replacement and pressure relief test", "Rahul", "Completed"),
            ("2026-12-21", "Emergency bearing and seal overhaul", "Amit", "Pending"),
        ],
    },
    {
        "name": "Turbine Generator 21",
        "machine_type": "Gas Turbine",
        "location": "Plant C - Powerhouse",
        "failure_probability": 0.91,
        "readings": [
            (-5, 78.5, 51.0, 4.5),
            (-4, 81.2, 54.5, 5.1),
            (-3, 84.0, 57.8, 5.8),
            (-2, 86.4, 60.2, 6.4),
            (-1, 88.2, 61.9, 6.9),
            (0, 90.4, 63.2, 7.5),
        ],
        "resolved_alerts": [],
        "acknowledged_metrics": ["vibration"],
        "maintenance": [
            ("2026-11-10", "Rotor balancing and exhaust valve check", "Priya", "Completed"),
            ("2026-12-22", "Urgent turbine blade and bearing inspection", "Suresh", "Pending"),
        ],
    },
]


class Command(BaseCommand):
    help = (
        "Idempotently populate demo machines, sensor readings, alerts, and "
        "maintenance history for Predict-X."
    )

    @transaction.atomic
    def handle(self, *args, **options):
        created_machines = 0
        created_readings = 0
        created_alerts = 0
        created_maintenance = 0

        for spec in DEMO_MACHINES:
            machine, machine_created = Machine.objects.get_or_create(
                name=spec["name"],
                defaults={
                    "machine_type": spec["machine_type"],
                    "location": spec["location"],
                    "failure_probability": spec["failure_probability"],
                },
            )
            if machine_created:
                created_machines += 1
            else:
                updated_fields = []
                if machine.machine_type in ("", "Unknown"):
                    machine.machine_type = spec["machine_type"]
                    updated_fields.append("machine_type")
                if machine.location in ("", "Unknown"):
                    machine.location = spec["location"]
                    updated_fields.append("location")
                if machine.failure_probability == 0:
                    machine.failure_probability = spec["failure_probability"]
                    updated_fields.append("failure_probability")
                if updated_fields:
                    machine.save(update_fields=updated_fields)

            latest_reading = None
            for hour_offset, temp, pressure, vibration in spec["readings"]:
                ts = DEMO_ANCHOR_TIME + timedelta(hours=hour_offset * 4)
                reading = SensorReading.objects.filter(
                    machine=machine,
                    timestamp=ts,
                ).first()
                if reading is None:
                    reading = SensorReading.objects.create(
                        machine=machine,
                        temperature=temp,
                        pressure=pressure,
                        vibration=vibration,
                    )
                    SensorReading.objects.filter(pk=reading.pk).update(timestamp=ts)
                    reading.timestamp = ts
                    created_readings += 1
                latest_reading = reading

            for metric, severity, message, created_ts in spec["resolved_alerts"]:
                alert, alert_created = Alert.objects.get_or_create(
                    machine=machine,
                    metric=metric,
                    severity=severity,
                    message=message,
                    status="Resolved",
                    defaults={
                        "acknowledged_at": created_ts + timedelta(minutes=20),
                        "resolved_at": created_ts + timedelta(hours=2),
                    },
                )
                if alert_created:
                    Alert.objects.filter(pk=alert.pk).update(created_at=created_ts)
                    created_alerts += 1

            if latest_reading is not None:
                result = process_sensor_reading(latest_reading)
                created_alerts += len(result["alerts_created"])

            for metric in spec["acknowledged_metrics"]:
                alert = Alert.objects.filter(
                    machine=machine,
                    metric=metric,
                    status="Active",
                ).first()
                if alert is not None:
                    alert.acknowledge()

            for maint_date_str, description, technician, maint_status in spec["maintenance"]:
                _, maint_created = MaintenanceHistory.objects.get_or_create(
                    machine=machine,
                    date=date.fromisoformat(maint_date_str),
                    maintenance=description,
                    defaults={
                        "technician": technician,
                        "status": maint_status,
                    },
                )
                if maint_created:
                    created_maintenance += 1

        self.stdout.write(
            self.style.SUCCESS(
                "Seed complete: "
                f"{created_machines} machine(s), "
                f"{created_readings} sensor reading(s), "
                f"{created_alerts} alert(s), "
                f"{created_maintenance} maintenance record(s) created. "
                f"DB totals: {Machine.objects.count()} machine(s), "
                f"{SensorReading.objects.count()} sensor reading(s), "
                f"{Alert.objects.count()} alert(s), "
                f"{MaintenanceHistory.objects.count()} maintenance record(s)."
            )
        )
