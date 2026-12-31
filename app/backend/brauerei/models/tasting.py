from __future__ import annotations

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from .base import TimeStampedModel


class TastingNote(TimeStampedModel):
    """Verkostungsnotiz zu einem Bier/Sud."""

    brew = models.ForeignKey(
        "brauerei.Brew", related_name="tastings", on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Sud",
    )
    title = models.CharField("Bezeichnung", max_length=120)
    tasted_on = models.DateField("Verkostet am", default=timezone.localdate)
    aroma = models.TextField("Duft / Aroma", blank=True)
    appearance = models.TextField("Aussehen", blank=True)
    taste = models.TextField("Geschmack", blank=True)
    finish = models.TextField("Abgang", blank=True)
    score = models.PositiveSmallIntegerField(
        "Bewertung (1–5)", default=3, validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    note = models.TextField("Notiz", blank=True)

    class Meta:
        ordering = ["-tasted_on", "-id"]
        verbose_name = "Verkostungsnotiz"
        verbose_name_plural = "Verkostungsnotizen"

    def __str__(self) -> str:
        return f"{self.title} ({self.tasted_on})"
