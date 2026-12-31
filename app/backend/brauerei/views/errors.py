"""Einheitliche API-Fehler: Django-ValidationError → HTTP 400 mit Klartext."""
from __future__ import annotations

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler


def brauklar_exception_handler(exc, context):
    if isinstance(exc, DjangoValidationError):
        message = "; ".join(exc.messages) if hasattr(exc, "messages") else str(exc)
        return Response({"detail": message}, status=status.HTTP_400_BAD_REQUEST)
    return exception_handler(exc, context)
