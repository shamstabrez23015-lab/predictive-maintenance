from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    AlertViewSet,
    AuthLoginView,
    AuthLogoutView,
    AuthStatusView,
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
    path("auth/login/", AuthLoginView.as_view(), name="auth-login"),
    path("auth/logout/", AuthLogoutView.as_view(), name="auth-logout"),
    path("auth/me/", AuthStatusView.as_view(), name="auth-me"),
    *router.urls,
]
