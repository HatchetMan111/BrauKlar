from __future__ import annotations

from decimal import Decimal

from django.db import models
from django.utils import timezone

from .base import TimeStampedModel
from .recipes import Recipe


class Tank(TimeStampedModel):
    KIND_CHOICES = [
        ("gaertank", "Gärtank"),
        ("lagertank", "Lagertank"),
        ("sonstiges", "Sonstiges"),
    ]

    name = models.CharField("Name", max_length=80, unique=True)
    capacity_l = models.DecimalField("Fassungsvermögen (l)", max_digits=8, decimal_places=1, default=Decimal("50"))
    kind = models.CharField("Art", max_length=20, choices=KIND_CHOICES, default="gaertank")
    location = models.CharField("Standort", max_length=120, blank=True)
    active = models.BooleanField("Aktiv", default=True)
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        ordering = ["name", "id"]
        verbose_name = "Tank"
        verbose_name_plural = "Tanks"

    def __str__(self) -> str:
        return self.name


class Brew(TimeStampedModel):
    """Ein Sud (Brauvorgang) mit Protokoll, Gärwerten und Abfüllung."""

    STATUS_CHOICES = [
        ("geplant", "Geplant"),
        ("gebraut", "Gebraut"),
        ("gaert", "Gärung"),
        ("reift", "Reifung"),
        ("abgefuellt", "Abgefüllt"),
        ("archiviert", "Archiviert"),
    ]

    brew_number = models.CharField("Sudnummer", max_length=40, unique=True)
    recipe = models.ForeignKey(Recipe, related_name="brews", on_delete=models.PROTECT, verbose_name="Rezept")
    brewed_on = models.DateField("Braudatum", null=True, blank=True)
    status = models.CharField("Status", max_length=20, choices=STATUS_CHOICES, default="geplant")
    volume_l = models.DecimalField("Ausbeute (l)", max_digits=8, decimal_places=1, null=True, blank=True)
    og_plato = models.DecimalField("Stammwürze (°P)", max_digits=5, decimal_places=2, null=True, blank=True)
    fg_plato = models.DecimalField("Endvergärung (°P)", max_digits=5, decimal_places=2, null=True, blank=True)
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        ordering = ["-brewed_on", "-id"]
        verbose_name = "Sud"
        verbose_name_plural = "Sude"

    def __str__(self) -> str:
        return f"{self.brew_number} – {self.recipe.name}"

    @property
    def calculated_abv(self) -> Decimal | None:
        """Grobe Alkoholschätzung aus Stammwürze und Endvergärung (°P)."""
        if self.og_plato is None or self.fg_plato is None:
            return None
        og = Decimal(str(self.og_plato))
        fg = Decimal(str(self.fg_plato))
        delta = og - fg
        if delta <= 0:
            return Decimal("0.0")
        return (delta * Decimal("0.52")).quantize(Decimal("0.1"))

    @property
    def active_tank_assignment(self):
        return self.tank_assignments.filter(ended_at__isnull=True).select_related("tank").first()


class BrewLog(TimeStampedModel):
    STEP_CHOICES = [
        ("maischen", "Maischen"),
        ("laeutern", "Läutern"),
        ("kochen", "Kochen"),
        ("whirlpool", "Whirlpool"),
        ("kuehlen", "Kühlen"),
        ("gaerung", "Gärung"),
        ("abfuellung", "Abfüllung"),
        ("sonstiges", "Sonstiges"),
    ]

    brew = models.ForeignKey(Brew, related_name="logs", on_delete=models.CASCADE)
    at = models.DateTimeField("Zeitpunkt", default=timezone.now)
    step = models.CharField("Schritt", max_length=20, choices=STEP_CHOICES, default="sonstiges")
    note = models.TextField("Notiz")

    class Meta:
        ordering = ["at", "id"]
        verbose_name = "Sudprotokoll-Eintrag"
        verbose_name_plural = "Sudprotokoll-Einträge"

    def __str__(self) -> str:
        return f"{self.brew.brew_number} – {self.get_step_display()}"


class FermentationReading(TimeStampedModel):
    """Messwert der Gärüberwachung – auch offline im Sudhaus erfassbar."""

    brew = models.ForeignKey(Brew, related_name="readings", on_delete=models.CASCADE)
    measured_at = models.DateTimeField("Messzeitpunkt", default=timezone.now)
    temp_c = models.DecimalField("Temperatur (°C)", max_digits=5, decimal_places=2, null=True, blank=True)
    gravity_plato = models.DecimalField("Spindelwert (°P)", max_digits=5, decimal_places=2, null=True, blank=True)
    ph = models.DecimalField("pH-Wert", max_digits=4, decimal_places=2, null=True, blank=True)
    note = models.CharField("Notiz", max_length=200, blank=True)

    class Meta:
        ordering = ["-measured_at", "-id"]
        verbose_name = "Gärungsmessung"
        verbose_name_plural = "Gärungsmessungen"

    def __str__(self) -> str:
        return f"{self.brew.brew_number} @ {self.measured_at:%d.%m.%Y %H:%M}"


class TankAssignment(TimeStampedModel):
    """Tankbelegung: welcher Sud ist wann in welchem Tank."""

    tank = models.ForeignKey(Tank, related_name="assignments", on_delete=models.CASCADE, verbose_name="Tank")
    brew = models.ForeignKey(Brew, related_name="tank_assignments", on_delete=models.CASCADE, verbose_name="Sud")
    started_at = models.DateTimeField("Belegt seit", default=timezone.now)
    ended_at = models.DateTimeField("Belegt bis", null=True, blank=True)
    note = models.CharField("Notiz", max_length=200, blank=True)

    class Meta:
        ordering = ["-started_at", "-id"]
        verbose_name = "Tankbelegung"
        verbose_name_plural = "Tankbelegungen"

    def __str__(self) -> str:
        return f"{self.tank.name}: {self.brew.brew_number}"

    @property
    def is_active(self) -> bool:
        return self.ended_at is None
