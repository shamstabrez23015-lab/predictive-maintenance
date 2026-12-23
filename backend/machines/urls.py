from rest_framework.routers import DefaultRouter

from .views import (
    AlertViewSet,
    MachineViewSet,
    MaintenanceHistoryViewSet,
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

urlpatterns = router.urls
