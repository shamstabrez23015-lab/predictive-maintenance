from django.contrib.auth import authenticate
from rest_framework import permissions, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from ml.predictor import (
    InvalidPredictionInputError,
    ModelNotReadyError,
    get_model_info,
    predict_failure,
)

from .models import Alert, Machine, MaintenanceHistory, SensorReading
from .pagination import OptionalPageNumberPagination
from .permissions import AdminOrReadOnly, WriteAuthOrReadOnly
from .serializers import (
    AlertSerializer,
    MachineSerializer,
    MaintenanceHistorySerializer,
    SensorReadingSerializer,
)
from .telemetry import get_sensor_thresholds


def _parse_int_param(request, name):
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    try:
        return int(raw)
    except (TypeError, ValueError) as exc:
        raise ValidationError(
            {name: f"'{raw}' is not a valid integer {name} ID."}
        ) from exc


def _parse_choice_param(request, name, allowed_choices):
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    lookup = {choice.lower(): choice for choice in allowed_choices}
    normalized = lookup.get(raw.strip().lower())
    if normalized is None:
        allowed_display = ", ".join(allowed_choices)
        raise ValidationError(
            {name: f"Invalid value '{raw}'. Allowed values: {allowed_display}."}
        )
    return normalized


def _apply_ordering(queryset, request, allowed_fields, default_ordering):
    raw = request.query_params.get("ordering")
    if not raw:
        return queryset.order_by(*default_ordering)

    requested_fields = [part.strip() for part in raw.split(",") if part.strip()]
    if not requested_fields:
        return queryset.order_by(*default_ordering)

    invalid = [field for field in requested_fields if field not in allowed_fields]
    if invalid:
        allowed_display = ", ".join(sorted(allowed_fields))
        raise ValidationError(
            {
                "ordering": (
                    f"Invalid ordering field(s): {', '.join(invalid)}. "
                    f"Allowed values: {allowed_display}."
                )
            }
        )
    return queryset.order_by(*requested_fields)


class MachineViewSet(viewsets.ModelViewSet):
    queryset = Machine.objects.all()
    serializer_class = MachineSerializer
    pagination_class = OptionalPageNumberPagination

    def get_permissions(self):
        # Deleting a machine is an administrative action protected by staff permission
        # when authentication enforcement is active.
        if self.action == "destroy":
            return [AdminOrReadOnly()]
        return [WriteAuthOrReadOnly()]

    ALLOWED_ORDERING = {
        "id",
        "-id",
        "name",
        "-name",
        "status",
        "-status",
        "temperature",
        "-temperature",
        "pressure",
        "-pressure",
        "vibration",
        "-vibration",
        "failure_probability",
        "-failure_probability",
        "created_at",
        "-created_at",
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        machine_status = _parse_choice_param(
            self.request,
            "status",
            [choice for choice, _ in Machine.STATUS_CHOICES],
        )
        if machine_status:
            queryset = queryset.filter(status=machine_status)
        return _apply_ordering(
            queryset,
            self.request,
            self.ALLOWED_ORDERING,
            ("id",),
        )


class SensorReadingViewSet(viewsets.ModelViewSet):
    queryset = SensorReading.objects.select_related("machine").all()
    serializer_class = SensorReadingSerializer
    pagination_class = OptionalPageNumberPagination

    ALLOWED_ORDERING = {
        "id",
        "-id",
        "timestamp",
        "-timestamp",
        "temperature",
        "-temperature",
        "pressure",
        "-pressure",
        "vibration",
        "-vibration",
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        machine_id = _parse_int_param(self.request, "machine")
        if machine_id is not None:
            queryset = queryset.filter(machine_id=machine_id)
        simulated_param = self.request.query_params.get("is_simulated")
        if simulated_param not in (None, ""):
            normalized = simulated_param.strip().lower()
            if normalized in ("true", "1", "yes"):
                queryset = queryset.filter(is_simulated=True)
            elif normalized in ("false", "0", "no"):
                queryset = queryset.filter(is_simulated=False)
            else:
                raise ValidationError(
                    {
                        "is_simulated": (
                            f"Invalid value '{simulated_param}'. "
                            "Use 'true' or 'false'."
                        )
                    }
                )
        return _apply_ordering(
            queryset,
            self.request,
            self.ALLOWED_ORDERING,
            ("-timestamp", "-id"),
        )


class AlertViewSet(viewsets.ModelViewSet):
    queryset = Alert.objects.select_related("machine").all()
    serializer_class = AlertSerializer
    pagination_class = OptionalPageNumberPagination

    ALLOWED_ORDERING = {
        "id",
        "-id",
        "created_at",
        "-created_at",
        "severity",
        "-severity",
        "status",
        "-status",
    }

    def get_queryset(self):
        queryset = super().get_queryset()

        machine_id = _parse_int_param(self.request, "machine")
        if machine_id is not None:
            queryset = queryset.filter(machine_id=machine_id)

        severity = _parse_choice_param(
            self.request,
            "severity",
            [choice for choice, _ in Alert.SEVERITY_CHOICES],
        )
        if severity:
            queryset = queryset.filter(severity=severity)

        alert_status = _parse_choice_param(
            self.request,
            "status",
            [choice for choice, _ in Alert.STATUS_CHOICES],
        )
        if alert_status:
            queryset = queryset.filter(status=alert_status)

        return _apply_ordering(
            queryset,
            self.request,
            self.ALLOWED_ORDERING,
            ("-created_at", "-id"),
        )

    @action(detail=True, methods=["post"])
    def acknowledge(self, request, pk=None):
        alert = self.get_object()
        try:
            alert.acknowledge()
        except ValueError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = self.get_serializer(alert)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        alert = self.get_object()
        alert.resolve()
        serializer = self.get_serializer(alert)
        return Response(serializer.data, status=status.HTTP_200_OK)


class MaintenanceHistoryViewSet(viewsets.ModelViewSet):
    queryset = MaintenanceHistory.objects.select_related("machine").all()
    serializer_class = MaintenanceHistorySerializer
    pagination_class = OptionalPageNumberPagination

    ALLOWED_ORDERING = {
        "id",
        "-id",
        "date",
        "-date",
        "status",
        "-status",
    }

    def get_queryset(self):
        queryset = super().get_queryset()

        machine_id = _parse_int_param(self.request, "machine")
        if machine_id is not None:
            queryset = queryset.filter(machine_id=machine_id)

        maintenance_status = _parse_choice_param(
            self.request,
            "status",
            [choice for choice, _ in MaintenanceHistory.STATUS_CHOICES],
        )
        if maintenance_status:
            queryset = queryset.filter(status=maintenance_status)

        return _apply_ordering(
            queryset,
            self.request,
            self.ALLOWED_ORDERING,
            ("-date", "-id"),
        )


class PredictView(APIView):
    """
    ML failure prediction endpoint.

    GET  /api/predict/  -> Return active model metadata and evaluation metrics.
    POST /api/predict/  -> Predict failure probability, risk tier, and
                           maintenance recommendations. Optionally updates the
                           specified Machine's `failure_probability` and `status`.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        try:
            info = get_model_info()
        except ModelNotReadyError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(info, status=status.HTTP_200_OK)

    def post(self, request):
        data = request.data
        if not isinstance(data, dict):
            return Response(
                {"detail": "Request body must be a JSON object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        update_machine_raw = data.get("update_machine", True)
        if not isinstance(update_machine_raw, bool):
            return Response(
                {"update_machine": "'update_machine' must be a boolean."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_machine_id = data.get("machine_id", data.get("machine"))
        will_mutate_machine = (
            raw_machine_id is not None and raw_machine_id != "" and update_machine_raw
        )
        if will_mutate_machine and not WriteAuthOrReadOnly().has_permission(request, self):
            return Response(
                {"detail": "Authentication credentials were not provided."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        machine = None
        if raw_machine_id is not None and raw_machine_id != "":
            if isinstance(raw_machine_id, bool):
                return Response(
                    {"machine_id": "'machine_id' must be a valid integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                machine_id = int(raw_machine_id)
            except (TypeError, ValueError):
                return Response(
                    {"machine_id": f"'{raw_machine_id}' is not a valid integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            machine = Machine.objects.filter(pk=machine_id).first()
            if machine is None:
                return Response(
                    {"detail": f"Machine with id={machine_id} was not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

        feature_payload = {}
        if machine is not None:
            feature_payload["temperature"] = machine.temperature
            feature_payload["pressure"] = machine.pressure
            feature_payload["vibration"] = machine.vibration
            if machine.rpm is not None:
                feature_payload["rpm"] = machine.rpm

        for key in (
            "temperature",
            "pressure",
            "vibration",
            "rpm",
            "operating_hours",
            "torque",
        ):
            if key in data:
                feature_payload[key] = data[key]

        try:
            result = predict_failure(
                feature_payload,
                recommendation_thresholds=get_sensor_thresholds(),
            )
        except ModelNotReadyError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except InvalidPredictionInputError as exc:
            return Response(exc.errors, status=status.HTTP_400_BAD_REQUEST)

        updated_machine = False
        if machine is not None and update_machine_raw:
            machine.failure_probability = result["failure_probability"]
            machine.status = result["predicted_status"]
            machine.save(update_fields=["failure_probability", "status"])
            updated_machine = True

        response_payload = {
            "machine_id": machine.id if machine is not None else None,
            "machine_name": machine.name if machine is not None else None,
            "updated_machine": updated_machine,
            **result,
        }
        return Response(response_payload, status=status.HTTP_200_OK)


class AuthLoginView(APIView):
    """Exchange Django username & password for a DRF API token."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        username = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))
        if not username or not password:
            return Response(
                {"detail": "Both username and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(request, username=username, password=password)
        if user is None or not user.is_active:
            return Response(
                {"detail": "Invalid username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {
                "token": token.key,
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                    "is_staff": user.is_staff,
                },
            },
            status=status.HTTP_200_OK,
        )


class AuthLogoutView(APIView):
    """Revoke the caller's active DRF API token."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"detail": "Signed out."}, status=status.HTTP_200_OK)


class AuthStatusView(APIView):
    """Return current authentication state and API write-protection setting."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from django.conf import settings

        is_auth = bool(request.user and request.user.is_authenticated)
        return Response(
            {
                "authenticated": is_auth,
                "auth_required_for_writes": bool(
                    getattr(settings, "API_REQUIRE_AUTH_FOR_WRITES", False)
                ),
                "user": (
                    {
                        "id": request.user.id,
                        "username": request.user.username,
                        "email": request.user.email,
                        "is_staff": request.user.is_staff,
                    }
                    if is_auth
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )
