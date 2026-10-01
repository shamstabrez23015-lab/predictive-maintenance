from django.db import models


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

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="Healthy"
    )

    failure_probability = models.FloatField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)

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

    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.machine.name} - {self.timestamp}"

class Alert(models.Model):
    machine = models.ForeignKey(
        Machine,
        on_delete=models.CASCADE,
        related_name="alerts"
    )

    message = models.CharField(max_length=255)

    severity = models.CharField(
        max_length=20,
        choices=[
            ("Warning", "Warning"),
            ("Critical", "Critical"),
        ]
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.machine.name} - {self.severity}"


class MaintenanceHistory(models.Model):
    machine = models.ForeignKey(
        Machine,
        on_delete=models.CASCADE,
        related_name="maintenance_history"
    )

    maintenance = models.CharField(max_length=255)
    technician = models.CharField(max_length=100)

    status = models.CharField(
        max_length=20,
        choices=[
            ("Completed", "Completed"),
            ("Pending", "Pending"),
        ],
        default="Completed"
    )

    date = models.DateField()

    def __str__(self):
        return f"{self.machine.name} - {self.maintenance}"