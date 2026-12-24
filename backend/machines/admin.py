from django.contrib import admin

from .models import Alert, Machine, MaintenanceHistory, SensorReading


@admin.register(Machine)
class MachineAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "name",
        "machine_type",
        "location",
        "status",
        "temperature",
        "pressure",
        "vibration",
        "failure_probability",
    )
    list_filter = ("status", "machine_type", "location")
    search_fields = ("name", "machine_type", "location")


@admin.register(SensorReading)
class SensorReadingAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "machine",
        "temperature",
        "pressure",
        "vibration",
        "rpm",
        "is_simulated",
        "timestamp",
    )
    list_filter = ("machine", "is_simulated")
    ordering = ("-timestamp",)


@admin.register(Alert)
class AlertAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "machine",
        "severity",
        "metric",
        "status",
        "message",
        "created_at",
    )
    list_filter = ("severity", "status", "metric", "machine")
    search_fields = ("message", "machine__name")


@admin.register(MaintenanceHistory)
class MaintenanceHistoryAdmin(admin.ModelAdmin):
    list_display = ("id", "machine", "date", "maintenance", "technician", "status")
    list_filter = ("status", "machine", "date")
    search_fields = ("maintenance", "technician", "machine__name")
