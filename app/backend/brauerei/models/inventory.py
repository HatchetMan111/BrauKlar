from __future__ import annotations

from decimal import Decimal

from django.db import models
from django.utils import timezone

from .base import TimeStampedModel
from .brewing import Brew


class InventoryItem(TimeStampedModel):
    """Rohstoff (Malz, Hopfen, Hefe, Sonstiges) mit aktuellem Bestand."""

    CATEGORY_CHOICES = [
        ("malz", "Malz"),
        ("hopfen", "Hopfen"),
        ("hefe", "Hefe"),
        ("sonstiges", "Sonstiges"),
    ]
    UNIT_CHOICES = [("kg", "kg"), ("g", "g"), ("l", "l"), ("Stk", "Stk")]

    name = models.CharField("Bezeichnung", max_length=120)
    category = models.CharField("Kategorie", max_length=20, choices=CATEGORY_CHOICES, default="malz")
    unit = models.CharField("Einheit", max_length=10, choices=UNIT_CHOICES, default="kg")
    stock_quantity = models.DecimalField("Bestand", max_digits=10, decimal_places=3, default=Decimal("0"))
    reorder_level = models.DecimalField(
        "Meldebestand", max_digits=10, decimal_places=3, default=Decimal("0"),
        help_text="Warnung, wenn der Bestand diesen Wert erreicht oder unterschreitet (0 = aus).",
    )
    supplier = models.CharField("Lieferant", max_length=120, blank=True)
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        ordering = ["category", "name", "id"]
        verbose_name = "Rohstoff"
        verbose_name_plural = "Rohstoffe"

    def __str__(self) -> str:
        return f"{self.name} ({self.stock_quantity} {self.unit})"

    @property
    def low_stock(self) -> bool:
        return self.reorder_level > 0 and self.stock_quantity <= self.reorder_level


class Purchase(TimeStampedModel):
    """Rohstoff-Einkauf; erhöht den Bestand über eine Bestandsbewegung."""

    item = models.ForeignKey(InventoryItem, related_name="purchases", on_delete=models.PROTECT, verbose_name="Rohstoff")
    purchased_on = models.DateField("Einkaufsdatum", default=timezone.localdate)
    quantity = models.DecimalField("Menge", max_digits=10, decimal_places=3)
    unit_price = models.DecimalField("Preis gesamt (€)", max_digits=10, decimal_places=2, null=True, blank=True)
    supplier = models.CharField("Lieferant", max_length=120, blank=True)
    lot_number = models.CharField("Charge/Los", max_length=60, blank=True)
    best_before = models.DateField("Mindestens haltbar bis", null=True, blank=True)
    note = models.CharField("Notiz", max_length=200, blank=True)

    class Meta:
        ordering = ["-purchased_on", "-id"]
        verbose_name = "Einkauf"
        verbose_name_plural = "Einkäufe"

    def __str__(self) -> str:
        return f"{self.purchased_on}: {self.quantity} {self.item.unit} {self.item.name}"


class StockMovement(TimeStampedModel):
    """Bestandsbewegung (Zugang, Entnahme, Korrektur) – das Bestandsbuch."""

    KIND_CHOICES = [
        ("zugang", "Zugang"),
        ("entnahme", "Entnahme"),
        ("korrektur", "Korrektur"),
    ]

    item = models.ForeignKey(InventoryItem, related_name="movements", on_delete=models.CASCADE, verbose_name="Rohstoff")
    moved_on = models.DateField("Datum", default=timezone.localdate)
    kind = models.CharField("Art", max_length=20, choices=KIND_CHOICES, default="entnahme")
    quantity = models.DecimalField(
        "Menge", max_digits=10, decimal_places=3,
        help_text="Bei Entnahme positiv eingeben (wird abgezogen); Korrektur darf negativ sein.",
    )
    brew = models.ForeignKey(
        Brew, related_name="stock_movements", on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Sud",
    )
    note = models.CharField("Notiz", max_length=200, blank=True)

    class Meta:
        ordering = ["-moved_on", "-id"]
        verbose_name = "Bestandsbewegung"
        verbose_name_plural = "Bestandsbewegungen"

    def __str__(self) -> str:
        return f"{self.moved_on}: {self.kind} {self.quantity} {self.item.name}"
