from rest_framework.routers import DefaultRouter
from .views import MachineViewSet, SensorReadingViewSet

router = DefaultRouter()

router.register(r'machines', MachineViewSet)
router.register(r'sensor-readings', SensorReadingViewSet)

urlpatterns = router.urls