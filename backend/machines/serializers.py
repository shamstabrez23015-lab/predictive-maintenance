from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Alert, Machine, MaintenanceHistory, SensorReading
from .telemetry import process_sensor_reading


class MachineSerializer(serializers.ModelSerializer):
    class Meta:
        model = Machine
        fields = "__all__"

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Machine name cannot be blank.")
        return cleaned

    def validate_failure_probability(self, value):
        if value < 0 or value > 1:
            raise serializers.ValidationError(
                "Failure probability must be between 0 and 1."
            )
        return value

    def validate_pressure(self, value):
        if value < 0:
            raise serializers.ValidationError("Pressure cannot be negative.")
        return value

    def validate_vibration(self, value):
        if value < 0:
            raise serializers.ValidationError("Vibration cannot be negative.")
        return value

    def validate_rpm(self, value):
        if value is not None and (value < 0 or value > 20000):
            raise serializers.ValidationError("RPM must be between 0 and 20000.")
        return value


class SensorReadingSerializer(serializers.ModelSerializer):
    machine_name = serializers.CharField(source="machine.name", read_only=True)

    class Meta:
        model = SensorReading
        fields = [
            "id",
            "machine",
            "machine_name",
            "temperature",
            "pressure",
            "vibration",
            "rpm",
            "is_simulated",
            "timestamp",
        ]
        read_only_fields = ["id", "machine_name", "timestamp"]

    def validate_temperature(self, value):
        if value < -273.15:
            raise serializers.ValidationError(
                "Temperature cannot be below absolute zero (-273.15 °C)."
            )
        return value

    def validate_pressure(self, value):
        if value < 0:
            raise serializers.ValidationError("Pressure cannot be negative.")
        return value

    def validate_vibration(self, value):
        if value < 0:
            raise serializers.ValidationError("Vibration cannot be negative.")
        return value

    def validate_rpm(self, value):
        if value is not None and (value < 0 or value > 20000):
            raise serializers.ValidationError("RPM must be between 0 and 20000.")
        return value

    def create(self, validated_data):
        with transaction.atomic():
            reading = super().create(validated_data)
            process_sensor_reading(reading)
        return reading


class AlertSerializer(serializers.ModelSerializer):
    machine_name = serializers.CharField(source="machine.name", read_only=True)
    is_resolved = serializers.BooleanField(read_only=True)

    class Meta:
        model = Alert
        fields = [
            "id",
            "machine",
            "machine_name",
            "message",
            "severity",
            "metric",
            "status",
            "is_resolved",
            "created_at",
            "updated_at",
            "acknowledged_at",
            "resolved_at",
        ]
        read_only_fields = [
            "id",
            "machine_name",
            "is_resolved",
            "created_at",
            "updated_at",
            "acknowledged_at",
            "resolved_at",
        ]

    def validate_message(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Alert message cannot be blank.")
        return cleaned

    def create(self, validated_data):
        status = validated_data.get("status", "Active")
        now = timezone.now()
        if status == "Acknowledged":
            validated_data["acknowledged_at"] = now
        elif status == "Resolved":
            validated_data["acknowledged_at"] = now
            validated_data["resolved_at"] = now
        return super().create(validated_data)

    def update(self, instance, validated_data):
        new_status = validated_data.get("status", instance.status)
        if new_status != instance.status:
            now = timezone.now()
            if new_status == "Active":
                validated_data["acknowledged_at"] = None
                validated_data["resolved_at"] = None
            elif new_status == "Acknowledged":
                if not instance.acknowledged_at:
                    validated_data["acknowledged_at"] = now
                validated_data["resolved_at"] = None
            elif new_status == "Resolved":
                if not instance.acknowledged_at:
                    validated_data["acknowledged_at"] = now
                if not instance.resolved_at:
                    validated_data["resolved_at"] = now
        return super().update(instance, validated_data)


class MaintenanceHistorySerializer(serializers.ModelSerializer):
    machine_name = serializers.CharField(source="machine.name", read_only=True)

    class Meta:
        model = MaintenanceHistory
        fields = [
            "id",
            "machine",
            "machine_name",
            "maintenance",
            "technician",
            "status",
            "date",
        ]
        read_only_fields = ["id", "machine_name"]

    def validate_maintenance(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(
                "Maintenance description cannot be blank."
            )
        return cleaned

    def validate_technician(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(
                "Technician name cannot be blank."
            )
        return cleaned
