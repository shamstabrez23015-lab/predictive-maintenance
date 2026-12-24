from django.db import models
from django.utils import timezone


class Machine(models.Model):
    STATUS_CHOICES = [
        ("Healthy", "Healthy"),
        ("Warning", "Warning"),
        ("Critical", "Critical"),
    ]

    name = models.CharField(max_length=100)
    machine_type = models.CharField(max_length=100)
    location = models.CharField(max_length=100)

    temperature = models.FloatField(default=0)
    pressure = models.FloatField(default=0)
    vibration = models.FloatField(default=0)
    rpm = models.FloatField(null=True, blank=True)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="Healthy"
    )

    failure_probability = models.FloatField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name


class SensorReading(models.Model):
    machine = models.ForeignKey(
        Machine,
        on_delete=models.CASCADE,
        related_name="sensor_readings"
    )

    temperature = models.FloatField()
    pressure = models.FloatField()
    vibration = models.FloatField()
    rpm = models.FloatField(null=True, blank=True)
    is_simulated = models.BooleanField(default=False)

    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-timestamp", "-id"]
        indexes = [
            models.Index(fields=["machine", "-timestamp"]),
        ]

    def __str__(self):
        return f"{self.machine.name} - {self.timestamp}"


class Alert(models.Model):
    SEVERITY_CHOICES = [
        ("Warning", "Warning"),
        ("Critical", "Critical"),
    ]

    STATUS_CHOICES = [
        ("Active", "Active"),
        ("Acknowledged", "Acknowledged"),
        ("Resolved", "Resolved"),
    ]

    machine = models.ForeignKey(
        Machine,
        on_delete=models.CASCADE,
        related_name="alerts"
    )

    message = models.CharField(max_length=255)

    severity = models.CharField(
        max_length=20,
        choices=SEVERITY_CHOICES,
    )

    metric = models.CharField(max_length=32, blank=True, default="")

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="Active",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["machine", "severity", "status"]),
            models.Index(fields=["-created_at"]),
        ]

    @property
    def is_resolved(self):
        return self.status == "Resolved"

    def acknowledge(self):
        if self.status == "Resolved":
            raise ValueError("Cannot acknowledge a resolved alert.")
        now = timezone.now()
        self.status = "Acknowledged"
        if not self.acknowledged_at:
            self.acknowledged_at = now
        self.save(update_fields=["status", "acknowledged_at", "updated_at"])

    def resolve(self):
        now = timezone.now()
        self.status = "Resolved"
        if not self.acknowledged_at:
            self.acknowledged_at = now
        if not self.resolved_at:
            self.resolved_at = now
        self.save(
            update_fields=[
                "status",
                "acknowledged_at",
                "resolved_at",
                "updated_at",
            ]
        )

    def __str__(self):
        return f"{self.machine.name} - {self.severity} ({self.status})"


class MaintenanceHistory(models.Model):
    STATUS_CHOICES = [
        ("Completed", "Completed"),
        ("Pending", "Pending"),
    ]

    machine = models.ForeignKey(
        Machine,
        on_delete=models.CASCADE,
        related_name="maintenance_history"
    )

    maintenance = models.CharField(max_length=255)
    technician = models.CharField(max_length=100)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="Completed"
    )

    date = models.DateField()

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [
            models.Index(fields=["machine", "status"]),
            models.Index(fields=["-date"]),
        ]

    def __str__(self):
        return f"{self.machine.name} - {self.maintenance}"