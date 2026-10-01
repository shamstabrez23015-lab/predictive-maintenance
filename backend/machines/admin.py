from django.contrib import admin
from .models import (
    Machine,
    SensorReading,
    Alert,
    MaintenanceHistory,
)

admin.site.register(Machine)
admin.site.register(SensorReading)
admin.site.register(Alert)
admin.site.register(MaintenanceHistory)