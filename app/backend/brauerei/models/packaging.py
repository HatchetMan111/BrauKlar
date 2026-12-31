from __future__ import annotations

import uuid
from decimal import Decimal

from django.db import models
from django.utils import timezone

from .base import TimeStampedModel
from .brewing import Brew


class Keg(TimeStampedModel):
    """Abfüllgebinde mit eindeutiger Kennung, QR-Token und Rückverfolgbarkeit."""

    KIND_CHOICES = [
        ("keg", "Keg"),
        ("fass", "Fass"),
        ("flasche", "Flasche"),
    ]
    STATUS_CHOICES = [
        ("voll", "Voll"),
        ("zugestellt", "Zugestellt"),
        ("leer", "Leer beim Kunden"),
        ("zurueck", "Zurück im Lager"),
        ("gereinigt", "Gereinigt"),
    ]

    brew = models.ForeignKey(Brew, related_name="kegs", on_delete=models.PROTECT, verbose_name="Sud")
    code = models.CharField("Kennung", max_length=40, unique=True)
    kind = models.CharField("Gebindeart", max_length=20, choices=KIND_CHOICES, default="keg")
    capacity_l = models.DecimalField("Füllmenge (l)", max_digits=6, decimal_places=2, default=Decimal("30"))
    filled_at = models.DateField("Abfülldatum", default=timezone.localdate)
    status = models.CharField("Status", max_length=20, choices=STATUS_CHOICES, default="voll")
    token = models.UUIDField("QR-Token", default=uuid.uuid4, unique=True, editable=False)
    note = models.CharField("Notiz", max_length=200, blank=True)

    class Meta:
        ordering = ["-filled_at", "-id"]
        verbose_name = "Gebinde"
        verbose_name_plural = "Gebinde"

    def __str__(self) -> str:
        return f"{self.code} ({self.capacity_l} l, {self.brew.brew_number})"
