from django.conf import settings
from rest_framework import permissions


class WriteAuthOrReadOnly(permissions.BasePermission):
    """
    Allow read-only access for monitoring dashboards, while protecting
    mutating operations (`POST`, `PUT`, `PATCH`, `DELETE`) with authentication
    whenever `settings.API_REQUIRE_AUTH_FOR_WRITES` is enabled.

    `API_REQUIRE_AUTH_FOR_WRITES` defaults to `True` in production (`DEBUG=False`)
    and can also be enabled explicitly in development via environment variable.
    """

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        if not getattr(settings, "API_REQUIRE_AUTH_FOR_WRITES", False):
            return True
        return bool(request.user and request.user.is_authenticated)


class AdminOrReadOnly(permissions.BasePermission):
    """Require staff/admin user for destructive operations when auth is enabled."""

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        if not getattr(settings, "API_REQUIRE_AUTH_FOR_WRITES", False):
            return True
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_staff
        )
