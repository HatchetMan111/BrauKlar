"""Session-Login, CSRF-Cookie und Passwortwechsel."""
from __future__ import annotations

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def me(request):
    user = request.user
    if user is not None and user.is_authenticated:
        return Response({"authenticated": True, "id": user.id, "username": user.username})
    return Response({"authenticated": False})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_view(request):
    username = str(request.data.get("username", "")).strip()
    password = str(request.data.get("password", ""))
    if not username or not password:
        return Response(
            {"detail": "Bitte Benutzername und Passwort eingeben."}, status=status.HTTP_400_BAD_REQUEST
        )
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response(
            {"detail": "Benutzername oder Passwort ist falsch."}, status=status.HTTP_400_BAD_REQUEST
        )
    login(request, user)
    return Response({"authenticated": True, "id": user.id, "username": user.username})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    logout(request)
    return Response({"detail": "Abgemeldet."})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def change_password(request):
    current = str(request.data.get("current_password", ""))
    new = str(request.data.get("new_password", ""))
    if not request.user.check_password(current):
        return Response({"detail": "Das aktuelle Passwort ist nicht korrekt."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        validate_password(new, request.user)
    except DjangoValidationError as exc:
        return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
    request.user.set_password(new)
    request.user.save(update_fields=["password"])
    update_session_auth_hash(request, request.user)
    return Response({"detail": "Passwort wurde geändert."})
