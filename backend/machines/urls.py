from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    AlertViewSet,
    MachineViewSet,
    MaintenanceHistoryViewSet,
    PredictView,
    SensorReadingViewSet,
)

router = DefaultRouter()

router.register(r"machines", MachineViewSet, basename="machine")
router.register(r"sensor-readings", SensorReadingViewSet, basename="sensorreading")
router.register(r"alerts", AlertViewSet, basename="alert")
router.register(
    r"maintenance-history",
    MaintenanceHistoryViewSet,
    basename="maintenancehistory",
)

urlpatterns = [
    path("predict/", PredictView.as_view(), name="predict"),
    *router.urls,
]
