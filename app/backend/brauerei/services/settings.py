"""Zentrale Einstellungen (Singleton) mit sicherer Initialisierung."""
from __future__ import annotations

from ..models import AppSettings

SETTINGS_PK = 1


def get_settings() -> AppSettings:
    obj, _ = AppSettings.objects.get_or_create(pk=SETTINGS_PK)
    return obj
