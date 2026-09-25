from django.contrib import admin
from .models import Machine, SensorReading

admin.site.register(Machine)
admin.site.register(SensorReading)