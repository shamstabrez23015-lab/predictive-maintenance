from django.db import models


class Machine(models.Model):
    STATUS_CHOICES = [
        ("Running", "Running"),
        ("Warning", "Warning"),
        ("Stopped", "Stopped"),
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
        default="Running"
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