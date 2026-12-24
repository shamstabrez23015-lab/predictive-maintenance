from datetime import date, timedelta
from io import StringIO

from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from ml.config import MODEL_ARTIFACT_PATH
from ml.dataset import FORBIDDEN_LEAKAGE_COLUMNS, load_dataset
from ml.predictor import (
    InvalidPredictionInputError,
    ModelNotReadyError,
    clear_model_cache,
    load_model_bundle,
    predict_failure,
)
from ml.recommendations import generate_recommendations

from .models import Alert, Machine, MaintenanceHistory, SensorReading
from .serializers import (
    AlertSerializer,
    MachineSerializer,
    MaintenanceHistorySerializer,
    SensorReadingSerializer,
)
from .telemetry import evaluate_reading, process_sensor_reading


class ModelTests(TestCase):
    def setUp(self):
        self.machine = Machine.objects.create(
            name="Test Press 01",
            machine_type="Hydraulic Press",
            location="Plant A",
            temperature=65.0,
            pressure=40.0,
            vibration=2.0,
            status="Healthy",
            failure_probability=0.15,
        )

    def test_machine_str_and_defaults(self):
        default_machine = Machine.objects.create(
            name="Default Pump",
            machine_type="Pump",
            location="Bay 2",
        )
        self.assertEqual(str(self.machine), "Test Press 01")
        self.assertEqual(default_machine.status, "Healthy")
        self.assertEqual(default_machine.temperature, 0)
        self.assertEqual(default_machine.failure_probability, 0)

    def test_sensor_reading_str(self):
        reading = SensorReading.objects.create(
            machine=self.machine,
            temperature=68.0,
            pressure=42.0,
            vibration=2.2,
        )
        self.assertIn("Test Press 01", str(reading))

    def test_alert_lifecycle_methods(self):
        alert = Alert.objects.create(
            machine=self.machine,
            message="High vibration detected",
            severity="Critical",
            metric="vibration",
        )
        self.assertEqual(alert.status, "Active")
        self.assertFalse(alert.is_resolved)
        self.assertIsNone(alert.acknowledged_at)
        self.assertIsNone(alert.resolved_at)
        self.assertEqual(str(alert), "Test Press 01 - Critical (Active)")

        alert.acknowledge()
        alert.refresh_from_db()
        self.assertEqual(alert.status, "Acknowledged")
        self.assertIsNotNone(alert.acknowledged_at)
        self.assertFalse(alert.is_resolved)

        alert.resolve()
        alert.refresh_from_db()
        self.assertEqual(alert.status, "Resolved")
        self.assertTrue(alert.is_resolved)
        self.assertIsNotNone(alert.resolved_at)

        with self.assertRaises(ValueError):
            alert.acknowledge()

    def test_maintenance_history_str_and_default(self):
        record = MaintenanceHistory.objects.create(
            machine=self.machine,
            maintenance="Oil replacement",
            technician="Rahul",
            date=date(2026, 12, 1),
        )
        self.assertEqual(record.status, "Completed")
        self.assertEqual(str(record), "Test Press 01 - Oil replacement")


class SerializerValidationTests(TestCase):
    def setUp(self):
        self.machine = Machine.objects.create(
            name="Lathe 02",
            machine_type="CNC",
            location="Plant B",
        )

    def test_machine_serializer_validation(self):
        serializer = MachineSerializer(
            data={
                "name": "   ",
                "machine_type": "CNC",
                "location": "Plant B",
                "failure_probability": 1.5,
                "pressure": -5,
                "vibration": -1,
            }
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("name", serializer.errors)
        self.assertIn("failure_probability", serializer.errors)
        self.assertIn("pressure", serializer.errors)
        self.assertIn("vibration", serializer.errors)

    def test_sensor_reading_serializer_validation(self):
        serializer = SensorReadingSerializer(
            data={
                "machine": self.machine.id,
                "temperature": -300,
                "pressure": -10,
                "vibration": -0.5,
            }
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("temperature", serializer.errors)
        self.assertIn("pressure", serializer.errors)
        self.assertIn("vibration", serializer.errors)

    def test_alert_serializer_validation_and_timestamps(self):
        invalid = AlertSerializer(
            data={
                "machine": self.machine.id,
                "message": "   ",
                "severity": "Warning",
            }
        )
        self.assertFalse(invalid.is_valid())
        self.assertIn("message", invalid.errors)

        valid = AlertSerializer(
            data={
                "machine": self.machine.id,
                "message": "Overheating detected",
                "severity": "Critical",
                "status": "Resolved",
            }
        )
        self.assertTrue(valid.is_valid(), valid.errors)
        alert = valid.save()
        self.assertIsNotNone(alert.acknowledged_at)
        self.assertIsNotNone(alert.resolved_at)
        self.assertTrue(valid.data["is_resolved"])
        self.assertEqual(valid.data["machine_name"], "Lathe 02")

        reopened = AlertSerializer(alert, data={"status": "Active"}, partial=True)
        self.assertTrue(reopened.is_valid(), reopened.errors)
        alert = reopened.save()
        self.assertIsNone(alert.acknowledged_at)
        self.assertIsNone(alert.resolved_at)

    def test_maintenance_serializer_validation(self):
        invalid = MaintenanceHistorySerializer(
            data={
                "machine": self.machine.id,
                "maintenance": "  ",
                "technician": "",
                "status": "Pending",
                "date": "2026-12-10",
            }
        )
        self.assertFalse(invalid.is_valid())
        self.assertIn("maintenance", invalid.errors)
        self.assertIn("technician", invalid.errors)


class TelemetryProcessingTests(APITestCase):
    def setUp(self):
        self.machine = Machine.objects.create(
            name="Pump 09",
            machine_type="Centrifugal Pump",
            location="Plant C",
        )
        self.url = reverse("sensorreading-list")

    def test_healthy_reading_updates_machine_without_alerts(self):
        response = self.client.post(
            self.url,
            {
                "machine": self.machine.id,
                "temperature": 62.5,
                "pressure": 40.0,
                "vibration": 1.8,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.temperature, 62.5)
        self.assertEqual(self.machine.pressure, 40.0)
        self.assertEqual(self.machine.vibration, 1.8)
        self.assertEqual(self.machine.status, "Healthy")
        self.assertEqual(Alert.objects.count(), 0)

    def test_warning_reading_updates_status_and_creates_alert(self):
        response = self.client.post(
            self.url,
            {
                "machine": self.machine.id,
                "temperature": 78.0,
                "pressure": 42.0,
                "vibration": 2.0,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, "Warning")
        alerts = Alert.objects.filter(machine=self.machine)
        self.assertEqual(alerts.count(), 1)
        self.assertEqual(alerts[0].severity, "Warning")
        self.assertEqual(alerts[0].metric, "temperature")
        self.assertEqual(alerts[0].status, "Active")

    def test_duplicate_alerts_prevented_for_repeated_readings(self):
        payload = {
            "machine": self.machine.id,
            "temperature": 88.0,
            "pressure": 45.0,
            "vibration": 6.5,
        }
        first = self.client.post(self.url, payload, format="json")
        second = self.client.post(self.url, payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, "Critical")
        # One alert for temperature and one for vibration; second reading skipped both
        self.assertEqual(Alert.objects.filter(machine=self.machine).count(), 2)

        # Acknowledged alerts still suppress duplicates
        temp_alert = Alert.objects.get(machine=self.machine, metric="temperature")
        temp_alert.acknowledge()
        self.client.post(self.url, payload, format="json")
        self.assertEqual(
            Alert.objects.filter(machine=self.machine, metric="temperature").count(),
            1,
        )

        # Resolving allows a subsequent breach to generate a fresh alert
        temp_alert.resolve()
        self.client.post(self.url, payload, format="json")
        self.assertEqual(
            Alert.objects.filter(machine=self.machine, metric="temperature").count(),
            2,
        )

    def test_escalation_from_warning_to_critical_creates_new_alert(self):
        self.client.post(
            self.url,
            {
                "machine": self.machine.id,
                "temperature": 77.0,
                "pressure": 40.0,
                "vibration": 1.5,
            },
            format="json",
        )
        self.client.post(
            self.url,
            {
                "machine": self.machine.id,
                "temperature": 87.0,
                "pressure": 40.0,
                "vibration": 1.5,
            },
            format="json",
        )
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, "Critical")
        severities = set(
            Alert.objects.filter(machine=self.machine, metric="temperature").values_list(
                "severity", flat=True
            )
        )
        self.assertEqual(severities, {"Warning", "Critical"})

    @override_settings(
        SENSOR_THRESHOLDS={
            "temperature": {"warning": 50.0, "critical": 60.0, "unit": "°C"},
            "pressure": {"warning": 100.0, "critical": 120.0, "unit": "PSI"},
            "vibration": {"warning": 10.0, "critical": 15.0, "unit": "mm/s"},
        }
    )
    def test_custom_configured_thresholds(self):
        overall, breaches = evaluate_reading(62.0, 80.0, 5.0)
        self.assertEqual(overall, "Critical")
        self.assertEqual(len(breaches), 1)
        self.assertEqual(breaches[0]["metric"], "temperature")

        reading = SensorReading.objects.create(
            machine=self.machine,
            temperature=55.0,
            pressure=80.0,
            vibration=5.0,
        )
        result = process_sensor_reading(reading)
        self.assertEqual(result["status"], "Warning")
        self.assertEqual(len(result["alerts_created"]), 1)


class MachineAPITests(APITestCase):
    def setUp(self):
        self.m1 = Machine.objects.create(
            name="Machine A",
            machine_type="Lathe",
            location="Bay 1",
            status="Healthy",
            failure_probability=0.1,
        )
        self.m2 = Machine.objects.create(
            name="Machine B",
            machine_type="Press",
            location="Bay 2",
            status="Critical",
            failure_probability=0.9,
        )

    def test_machine_crud_and_status_filter(self):
        list_resp = self.client.get(reverse("machine-list"))
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertIsInstance(list_resp.data, list)
        self.assertEqual(len(list_resp.data), 2)

        filtered = self.client.get(reverse("machine-list"), {"status": "critical"})
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered.data), 1)
        self.assertEqual(filtered.data[0]["name"], "Machine B")

        create_resp = self.client.post(
            reverse("machine-list"),
            {
                "name": "Machine C",
                "machine_type": "Drill",
                "location": "Bay 3",
                "failure_probability": 0.3,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        created_id = create_resp.data["id"]

        patch_resp = self.client.patch(
            reverse("machine-detail", args=[created_id]),
            {"location": "Bay 4"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["location"], "Bay 4")

        del_resp = self.client.delete(reverse("machine-detail", args=[created_id]))
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)


class SensorReadingAPITests(APITestCase):
    def setUp(self):
        self.m1 = Machine.objects.create(name="M1", machine_type="Pump", location="A")
        self.m2 = Machine.objects.create(name="M2", machine_type="Fan", location="B")
        base = timezone.now()
        self.r1 = SensorReading.objects.create(
            machine=self.m1, temperature=60, pressure=35, vibration=1.0
        )
        self.r2 = SensorReading.objects.create(
            machine=self.m1, temperature=65, pressure=38, vibration=1.5
        )
        self.r3 = SensorReading.objects.create(
            machine=self.m2, temperature=70, pressure=42, vibration=2.0
        )
        SensorReading.objects.filter(pk=self.r1.pk).update(
            timestamp=base - timedelta(hours=3)
        )
        SensorReading.objects.filter(pk=self.r2.pk).update(
            timestamp=base - timedelta(hours=2)
        )
        SensorReading.objects.filter(pk=self.r3.pk).update(
            timestamp=base - timedelta(hours=1)
        )

    def test_filter_order_and_optional_pagination(self):
        url = reverse("sensorreading-list")

        # Unpaginated by default (backwards compatible with frontend)
        all_resp = self.client.get(url)
        self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
        self.assertIsInstance(all_resp.data, list)
        self.assertEqual(len(all_resp.data), 3)
        self.assertEqual(all_resp.data[0]["id"], self.r3.id)

        # Ascending timestamp ordering
        asc_resp = self.client.get(url, {"ordering": "timestamp"})
        self.assertEqual(asc_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in asc_resp.data],
            [self.r1.id, self.r2.id, self.r3.id],
        )

        # Filter by machine ID
        m1_resp = self.client.get(url, {"machine": self.m1.id})
        self.assertEqual(m1_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(m1_resp.data), 2)
        self.assertTrue(all(item["machine"] == self.m1.id for item in m1_resp.data))

        # Explicit pagination
        paged_resp = self.client.get(url, {"page": 1, "page_size": 2})
        self.assertEqual(paged_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(paged_resp.data["count"], 3)
        self.assertEqual(len(paged_resp.data["results"]), 2)
        self.assertIsNotNone(paged_resp.data["next"])

        # Invalid query parameters return 400
        self.assertEqual(
            self.client.get(url, {"machine": "abc"}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(url, {"ordering": "nonexistent"}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )


class AlertAPITests(APITestCase):
    def setUp(self):
        self.m1 = Machine.objects.create(name="M1", machine_type="Press", location="A")
        self.m2 = Machine.objects.create(name="M2", machine_type="Lathe", location="B")
        self.a1 = Alert.objects.create(
            machine=self.m1,
            message="Temp warning",
            severity="Warning",
            metric="temperature",
            status="Active",
        )
        self.a2 = Alert.objects.create(
            machine=self.m2,
            message="Vibration critical",
            severity="Critical",
            metric="vibration",
            status="Active",
        )

    def test_alert_crud_filtering_and_actions(self):
        list_url = reverse("alert-list")

        # Filter by machine, severity, status
        by_machine = self.client.get(list_url, {"machine": self.m1.id})
        self.assertEqual(len(by_machine.data), 1)
        self.assertEqual(by_machine.data[0]["id"], self.a1.id)

        by_severity = self.client.get(list_url, {"severity": "critical"})
        self.assertEqual(len(by_severity.data), 1)
        self.assertEqual(by_severity.data[0]["id"], self.a2.id)

        # Invalid severity returns 400
        bad_sev = self.client.get(list_url, {"severity": "Info"})
        self.assertEqual(bad_sev.status_code, status.HTTP_400_BAD_REQUEST)

        # Create
        create_resp = self.client.post(
            list_url,
            {
                "machine": self.m1.id,
                "message": "Manual pressure alert",
                "severity": "Warning",
                "metric": "pressure",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        created_id = create_resp.data["id"]

        # Retrieve & update
        detail_url = reverse("alert-detail", args=[created_id])
        self.assertEqual(
            self.client.get(detail_url).status_code, status.HTTP_200_OK
        )
        upd_resp = self.client.patch(
            detail_url,
            {"severity": "Critical", "message": "Escalated manually"},
            format="json",
        )
        self.assertEqual(upd_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(upd_resp.data["severity"], "Critical")

        # Acknowledge action
        ack_resp = self.client.post(reverse("alert-acknowledge", args=[created_id]))
        self.assertEqual(ack_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ack_resp.data["status"], "Acknowledged")
        self.assertIsNotNone(ack_resp.data["acknowledged_at"])

        # Resolve action
        res_resp = self.client.post(reverse("alert-resolve", args=[created_id]))
        self.assertEqual(res_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(res_resp.data["status"], "Resolved")
        self.assertTrue(res_resp.data["is_resolved"])
        self.assertIsNotNone(res_resp.data["resolved_at"])

        # Cannot acknowledge an already resolved alert
        bad_ack = self.client.post(reverse("alert-acknowledge", args=[created_id]))
        self.assertEqual(bad_ack.status_code, status.HTTP_400_BAD_REQUEST)

        # Filter by status
        resolved_list = self.client.get(list_url, {"status": "Resolved"})
        self.assertEqual(len(resolved_list.data), 1)
        self.assertEqual(resolved_list.data[0]["id"], created_id)

        # Delete
        del_resp = self.client.delete(detail_url)
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)


class MaintenanceHistoryAPITests(APITestCase):
    def setUp(self):
        self.m1 = Machine.objects.create(name="M1", machine_type="Press", location="A")
        self.m2 = Machine.objects.create(name="M2", machine_type="Pump", location="B")
        self.h1 = MaintenanceHistory.objects.create(
            machine=self.m1,
            maintenance="Oil change",
            technician="Rahul",
            status="Completed",
            date=date(2026, 11, 10),
        )
        self.h2 = MaintenanceHistory.objects.create(
            machine=self.m2,
            maintenance="Bearing replacement",
            technician="Amit",
            status="Pending",
            date=date(2026, 12, 20),
        )

    def test_maintenance_crud_filtering_and_ordering(self):
        list_url = reverse("maintenancehistory-list")

        # Default ordering is newest date first
        all_resp = self.client.get(list_url)
        self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r["id"] for r in all_resp.data], [self.h2.id, self.h1.id])

        # Ascending date ordering
        asc_resp = self.client.get(list_url, {"ordering": "date"})
        self.assertEqual([r["id"] for r in asc_resp.data], [self.h1.id, self.h2.id])

        # Filter by machine and status
        by_machine = self.client.get(list_url, {"machine": self.m1.id})
        self.assertEqual(len(by_machine.data), 1)
        self.assertEqual(by_machine.data[0]["id"], self.h1.id)

        by_status = self.client.get(list_url, {"status": "pending"})
        self.assertEqual(len(by_status.data), 1)
        self.assertEqual(by_status.data[0]["id"], self.h2.id)

        # Invalid status returns 400
        bad_status = self.client.get(list_url, {"status": "Overdue"})
        self.assertEqual(bad_status.status_code, status.HTTP_400_BAD_REQUEST)

        # Create, retrieve, update, delete
        create_resp = self.client.post(
            list_url,
            {
                "machine": self.m1.id,
                "maintenance": "Sensor recalibration",
                "technician": "Priya",
                "status": "Pending",
                "date": "2026-12-25",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        created_id = create_resp.data["id"]

        detail_url = reverse("maintenancehistory-detail", args=[created_id])
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_200_OK)

        upd_resp = self.client.patch(
            detail_url,
            {"status": "Completed"},
            format="json",
        )
        self.assertEqual(upd_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(upd_resp.data["status"], "Completed")

        del_resp = self.client.delete(detail_url)
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)


class SeedDemoDataCommandTests(TestCase):
    def test_seed_demo_data_is_idempotent(self):
        out1 = StringIO()
        call_command("seed_demo_data", stdout=out1)

        machine_count = Machine.objects.count()
        reading_count = SensorReading.objects.count()
        alert_count = Alert.objects.count()
        maint_count = MaintenanceHistory.objects.count()

        self.assertGreaterEqual(machine_count, 8)
        self.assertGreater(reading_count, 0)
        self.assertGreater(alert_count, 0)
        self.assertGreater(maint_count, 0)

        statuses = set(Machine.objects.values_list("status", flat=True))
        self.assertEqual(statuses, {"Healthy", "Warning", "Critical"})

        alert_statuses = set(Alert.objects.values_list("status", flat=True))
        self.assertEqual(alert_statuses, {"Active", "Acknowledged", "Resolved"})

        # Running a second time creates zero duplicates
        out2 = StringIO()
        call_command("seed_demo_data", stdout=out2)

        self.assertEqual(Machine.objects.count(), machine_count)
        self.assertEqual(SensorReading.objects.count(), reading_count)
        self.assertEqual(Alert.objects.count(), alert_count)
        self.assertEqual(MaintenanceHistory.objects.count(), maint_count)
        self.assertIn("0 machine(s)", out2.getvalue())


class MLPipelineTests(TestCase):
    def test_dataset_has_no_leakage_columns(self):
        X, y = load_dataset()
        self.assertGreater(len(X), 0)
        self.assertEqual(len(X), len(y))
        self.assertFalse(FORBIDDEN_LEAKAGE_COLUMNS.intersection(X.columns))
        self.assertEqual(set(y.unique()), {0, 1})

    def test_model_artifact_exists_and_reloads_after_cache_clear(self):
        self.assertTrue(Path(MODEL_ARTIFACT_PATH).exists())
        clear_model_cache()
        bundle = load_model_bundle(force_reload=True)
        self.assertIn("pipeline", bundle)
        self.assertIn("metadata", bundle)
        self.assertEqual(bundle["metadata"]["dataset_type"], "synthetic")

        # Simulate server restart by clearing in-memory cache and re-predicting.
        clear_model_cache()
        res = predict_failure(
            {
                "temperature": 62.0,
                "pressure": 38.0,
                "vibration": 1.4,
                "rpm": 1480,
                "operating_hours": 1200,
                "torque": 38,
            }
        )
        self.assertGreaterEqual(res["failure_probability"], 0.0)
        self.assertLessEqual(res["failure_probability"], 1.0)
        self.assertEqual(res["defaulted_features"], [])

    def test_predict_failure_fills_optional_defaults_and_validates_inputs(self):
        res = predict_failure(
            {"temperature": 88.0, "pressure": 56.0, "vibration": 6.8}
        )
        self.assertGreaterEqual(res["failure_probability"], 0.0)
        self.assertLessEqual(res["failure_probability"], 1.0)
        self.assertEqual(
            set(res["defaulted_features"]),
            {"rpm", "operating_hours", "torque"},
        )
        self.assertTrue(len(res["recommendations"]) >= 1)

        # Higher risk machine should produce higher probability than healthy machine.
        healthy = predict_failure(
            {
                "temperature": 55.0,
                "pressure": 33.0,
                "vibration": 1.1,
                "rpm": 1350,
                "operating_hours": 500,
                "torque": 32,
            }
        )
        self.assertGreater(res["failure_probability"], healthy["failure_probability"])

        # Missing required sensor or invalid values raise InvalidPredictionInputError.
        with self.assertRaises(InvalidPredictionInputError):
            predict_failure({"temperature": 70.0})

        with self.assertRaises(InvalidPredictionInputError):
            predict_failure(
                {"temperature": -300.0, "pressure": -1.0, "vibration": float("nan")}
            )

        with self.assertRaises(InvalidPredictionInputError):
            predict_failure(
                {"temperature": True, "pressure": "abc", "vibration": 2.0}
            )

    def test_recommendations_reflect_sensors_and_ml_risk(self):
        recs = generate_recommendations(
            features={
                "temperature": 87.0,
                "pressure": 63.0,
                "vibration": 6.9,
                "operating_hours": 7000.0,
            },
            failure_probability=0.82,
        )
        metrics = {rec["metric"] for rec in recs}
        self.assertTrue(
            {"temperature", "pressure", "vibration", "failure_probability"}.issubset(
                metrics
            )
        )
        sources = {rec["source"] for rec in recs}
        self.assertIn("sensor_threshold", sources)
        self.assertIn("ml_risk_score", sources)

        healthy_recs = generate_recommendations(
            features={"temperature": 58.0, "pressure": 35.0, "vibration": 1.2},
            failure_probability=0.08,
        )
        self.assertEqual(len(healthy_recs), 1)
        self.assertEqual(healthy_recs[0]["priority"], "Low")


class PredictionAPITests(APITestCase):
    def setUp(self):
        self.url = reverse("predict")
        self.critical_machine = Machine.objects.create(
            name="Critical Press",
            machine_type="Hydraulic Press",
            location="Plant A",
            temperature=89.0,
            pressure=59.0,
            vibration=7.2,
            status="Healthy",
            failure_probability=0.0,
        )
        self.healthy_machine = Machine.objects.create(
            name="Healthy Pump",
            machine_type="Pump",
            location="Plant B",
            temperature=57.0,
            pressure=34.0,
            vibration=1.2,
            status="Warning",
            failure_probability=0.9,
        )

    def test_get_model_info(self):
        resp = self.client.get(self.url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("model_name", resp.data)
        self.assertIn("validation_metrics", resp.data)
        self.assertIn("test_metrics", resp.data)
        self.assertEqual(resp.data["dataset_type"], "synthetic")

    def test_stateless_prediction_endpoint(self):
        resp = self.client.post(
            self.url,
            {
                "temperature": 86.0,
                "pressure": 58.0,
                "vibration": 6.5,
                "rpm": 2150,
                "operating_hours": 5200,
                "torque": 68,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(resp.data["machine_id"])
        self.assertFalse(resp.data["updated_machine"])
        self.assertGreaterEqual(resp.data["failure_probability"], 0.0)
        self.assertLessEqual(resp.data["failure_probability"], 1.0)
        self.assertIn(resp.data["risk_level"], {"Low", "Medium", "High"})
        self.assertEqual(resp.data["dataset_type"], "synthetic")
        self.assertGreater(len(resp.data["recommendations"]), 0)

    def test_machine_prediction_updates_db_fields(self):
        resp = self.client.post(
            self.url,
            {"machine_id": self.critical_machine.id},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["updated_machine"])
        self.critical_machine.refresh_from_db()
        self.assertEqual(
            self.critical_machine.failure_probability,
            resp.data["failure_probability"],
        )
        self.assertEqual(
            self.critical_machine.status,
            resp.data["predicted_status"],
        )
        self.assertGreater(self.critical_machine.failure_probability, 0.5)

        # Healthy machine scored with update_machine=False leaves DB untouched
        prev_prob = self.healthy_machine.failure_probability
        prev_status = self.healthy_machine.status
        dry_run = self.client.post(
            self.url,
            {"machine_id": self.healthy_machine.id, "update_machine": False},
            format="json",
        )
        self.assertEqual(dry_run.status_code, status.HTTP_200_OK)
        self.assertFalse(dry_run.data["updated_machine"])
        self.healthy_machine.refresh_from_db()
        self.assertEqual(self.healthy_machine.failure_probability, prev_prob)
        self.assertEqual(self.healthy_machine.status, prev_status)

    def test_prediction_error_responses(self):
        # Missing required sensor values
        missing = self.client.post(self.url, {"temperature": 70}, format="json")
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-integer machine_id
        bad_id = self.client.post(self.url, {"machine_id": "abc"}, format="json")
        self.assertEqual(bad_id.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-boolean update_machine
        bad_flag = self.client.post(
            self.url,
            {
                "machine_id": self.healthy_machine.id,
                "update_machine": "yes",
            },
            format="json",
        )
        self.assertEqual(bad_flag.status_code, status.HTTP_400_BAD_REQUEST)

        # Unknown machine_id
        not_found = self.client.post(self.url, {"machine_id": 999999}, format="json")
        self.assertEqual(not_found.status_code, status.HTTP_404_NOT_FOUND)

        # Missing model artifact returns 503 Service Unavailable
        with patch(
            "machines.views.predict_failure",
            side_effect=ModelNotReadyError("Model missing"),
        ):
            unavail = self.client.post(
                self.url,
                {"temperature": 70, "pressure": 40, "vibration": 2.0},
                format="json",
            )
            self.assertEqual(unavail.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)


class SensorSimulatorIntegrationTests(APITestCase):
    def setUp(self):
        self.healthy = Machine.objects.create(
            name="Sim Healthy",
            machine_type="Pump",
            location="Plant A",
            temperature=62.0,
            pressure=38.0,
            vibration=1.5,
            status="Healthy",
        )
        self.critical = Machine.objects.create(
            name="Sim Critical",
            machine_type="Press",
            location="Plant A",
            temperature=88.0,
            pressure=62.0,
            vibration=6.9,
            status="Critical",
        )

    def test_simulator_posts_valid_simulated_readings_through_api(self):
        from sensor_simulator import PROFILE_RANGES, SensorSimulator

        django_client = self.client

        class TestApiAdapter:
            def get_machines(self):
                return django_client.get(reverse("machine-list")).data

            def post_sensor_reading(self, payload):
                resp = django_client.post(
                    reverse("sensorreading-list"),
                    payload,
                    format="json",
                )
                assert resp.status_code == status.HTTP_201_CREATED, resp.data
                return resp.data

        simulator = SensorSimulator(
            api_client=TestApiAdapter(),
            interval=0.1,
            mode="mixed",
            max_readings=10,
            seed=7,
        )
        summary = simulator.run(cycles=2)

        self.assertEqual(summary["cycles_completed"], 2)
        self.assertEqual(summary["readings_sent"], 4)
        self.assertEqual(summary["errors"], 0)
        self.assertEqual(SensorReading.objects.filter(is_simulated=True).count(), 4)

        # Verify bounded ranges and RPM persistence on Machine
        for state in simulator.states:
            ranges = PROFILE_RANGES[state.profile]
            for metric in ("temperature", "pressure", "vibration", "rpm"):
                low, high, _ = ranges[metric]
                val = getattr(state, metric)
                self.assertGreaterEqual(val, low)
                self.assertLessEqual(val, high)

        self.healthy.refresh_from_db()
        self.critical.refresh_from_db()
        self.assertIsNotNone(self.healthy.rpm)
        self.assertIsNotNone(self.critical.rpm)
        self.assertGreater(Alert.objects.filter(machine=self.critical).count(), 0)

        # Verify ?is_simulated filter
        sim_only = self.client.get(
            reverse("sensorreading-list"),
            {"is_simulated": "true"},
        )
        self.assertEqual(sim_only.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sim_only.data), 4)

        bad_filter = self.client.get(
            reverse("sensorreading-list"),
            {"is_simulated": "maybe"},
        )
        self.assertEqual(bad_filter.status_code, status.HTTP_400_BAD_REQUEST)

    def test_simulator_respects_max_readings_cap(self):
        from sensor_simulator import SensorSimulator

        class FakeClient:
            def get_machines(self):
                return [
                    {"id": 1, "name": "M1", "status": "Healthy"},
                    {"id": 2, "name": "M2", "status": "Warning"},
                ]

            def post_sensor_reading(self, payload):
                return {"id": 1, **payload}

        sim = SensorSimulator(
            api_client=FakeClient(),
            interval=0.1,
            mode="mixed",
            max_readings=3,
            seed=1,
        )
        summary = sim.run(cycles=5)
        self.assertEqual(summary["readings_sent"], 3)
        self.assertEqual(summary["errors"], 0)


class AuthAndPermissionsTests(APITestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        User = get_user_model()
        self.operator = User.objects.create_user(
            username="operator",
            password="StrongPassword123!",
            is_staff=False,
        )
        self.admin = User.objects.create_user(
            username="admin_user",
            password="AdminPassword123!",
            is_staff=True,
        )
        self.machine = Machine.objects.create(
            name="Protected Press",
            machine_type="Hydraulic Press",
            location="Bay 1",
            temperature=70.0,
            pressure=40.0,
            vibration=2.0,
        )

    def test_token_login_me_and_logout_flow(self):
        # Unauthenticated status check
        me_anon = self.client.get(reverse("auth-me"))
        self.assertEqual(me_anon.status_code, status.HTTP_200_OK)
        self.assertFalse(me_anon.data["authenticated"])

        # Bad credentials return 401
        bad_login = self.client.post(
            reverse("auth-login"),
            {"username": "operator", "password": "wrong"},
            format="json",
        )
        self.assertEqual(bad_login.status_code, status.HTTP_401_UNAUTHORIZED)

        # Valid login returns token
        login = self.client.post(
            reverse("auth-login"),
            {"username": "operator", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        token = login.data["token"]
        self.assertTrue(len(token) > 10)

        # Authenticated status check
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        me_auth = self.client.get(reverse("auth-me"))
        self.assertTrue(me_auth.data["authenticated"])
        self.assertEqual(me_auth.data["user"]["username"], "operator")

        # Logout revokes token
        logout = self.client.post(reverse("auth-logout"))
        self.assertEqual(logout.status_code, status.HTTP_200_OK)
        me_after = self.client.get(reverse("auth-me"))
        self.assertEqual(me_after.status_code, status.HTTP_401_UNAUTHORIZED)

    @override_settings(API_REQUIRE_AUTH_FOR_WRITES=True)
    def test_write_and_admin_endpoints_require_auth_when_enabled(self):
        # Read-only GET stays accessible for monitoring dashboards
        self.assertEqual(
            self.client.get(reverse("machine-list")).status_code,
            status.HTTP_200_OK,
        )

        # Anonymous write requests are blocked with 401
        self.assertEqual(
            self.client.post(
                reverse("maintenancehistory-list"),
                {
                    "machine": self.machine.id,
                    "maintenance": "Unauthorized task",
                    "technician": "Anon",
                    "status": "Pending",
                    "date": "2026-12-24",
                },
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(
                reverse("predict"),
                {"machine_id": self.machine.id, "update_machine": True},
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        # Dry-run prediction remains allowed without mutating DB
        self.assertEqual(
            self.client.post(
                reverse("predict"),
                {"machine_id": self.machine.id, "update_machine": False},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        # Non-staff operator can log maintenance but CANNOT delete a machine (403)
        op_token = self.client.post(
            reverse("auth-login"),
            {"username": "operator", "password": "StrongPassword123!"},
            format="json",
        ).data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {op_token}")

        create_maint = self.client.post(
            reverse("maintenancehistory-list"),
            {
                "machine": self.machine.id,
                "maintenance": "Operator scheduled task",
                "technician": "Operator",
                "status": "Pending",
                "date": "2026-12-24",
            },
            format="json",
        )
        self.assertEqual(create_maint.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            self.client.delete(
                reverse("machine-detail", args=[self.machine.id])
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Staff admin CAN delete a machine
        admin_token = self.client.post(
            reverse("auth-login"),
            {"username": "admin_user", "password": "AdminPassword123!"},
            format="json",
        ).data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {admin_token}")
        self.assertEqual(
            self.client.delete(
                reverse("machine-detail", args=[self.machine.id])
            ).status_code,
            status.HTTP_204_NO_CONTENT,
        )
