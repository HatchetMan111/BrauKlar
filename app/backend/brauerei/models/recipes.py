from __future__ import annotations

from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models

from .base import TimeStampedModel


class Recipe(TimeStampedModel):
    """Bierrezept mit Zielwerten und Zutatenliste."""

    name = models.CharField("Name", max_length=120)
    style = models.CharField("Biersorte", max_length=80, blank=True)
    description = models.TextField("Beschreibung", blank=True)
    batch_size_l = models.DecimalField("Sudmenge (l)", max_digits=8, decimal_places=1, default=Decimal("20"))
    target_og_plato = models.DecimalField("Stammwürze (°P)", max_digits=5, decimal_places=1, null=True, blank=True)
    target_fg_plato = models.DecimalField("Endvergärung (°P)", max_digits=5, decimal_places=1, null=True, blank=True)
    target_ibu = models.DecimalField("Bittere (IBU)", max_digits=5, decimal_places=1, null=True, blank=True)
    target_abv = models.DecimalField("Alkohol (% vol)", max_digits=4, decimal_places=1, null=True, blank=True)
    boil_time_min = models.PositiveSmallIntegerField("Kochzeit (min)", default=60)
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        ordering = ["name", "id"]
        verbose_name = "Rezept"
        verbose_name_plural = "Rezepte"

    def __str__(self) -> str:
        return self.name


class RecipeIngredient(TimeStampedModel):
    KIND_CHOICES = [
        ("malz", "Malz"),
        ("hopfen", "Hopfen"),
        ("hefe", "Hefe"),
        ("sonstiges", "Sonstiges"),
    ]
    UNIT_CHOICES = [("kg", "kg"), ("g", "g"), ("l", "l"), ("Stk", "Stk")]

    recipe = models.ForeignKey(Recipe, related_name="ingredients", on_delete=models.CASCADE)
    kind = models.CharField("Art", max_length=20, choices=KIND_CHOICES, default="malz")
    name = models.CharField("Zutat", max_length=120)
    quantity = models.DecimalField("Menge", max_digits=9, decimal_places=3, validators=[MinValueValidator(Decimal("0"))])
    unit = models.CharField("Einheit", max_length=10, choices=UNIT_CHOICES, default="kg")
    note = models.CharField("Hinweis", max_length=200, blank=True)

    class Meta:
        ordering = ["kind", "name", "id"]
        verbose_name = "Rezeptzutat"
        verbose_name_plural = "Rezeptzutaten"

    def __str__(self) -> str:
        return f"{self.quantity} {self.unit} {self.name}"


class LabelData(TimeStampedModel):
    """Kennzeichnungsdaten für das Etikett (LMIV-Pflichtangaben)."""

    recipe = models.OneToOneField(Recipe, related_name="label", on_delete=models.CASCADE)
    product_name = models.CharField("Produktname", max_length=120, blank=True)
    beer_style = models.CharField("Biersorte", max_length=80, blank=True)
    ingredients_text = models.TextField("Zutaten", default="Wasser, Gerstenmalz, Hopfen, Hefe")
    allergens = models.CharField("Allergene", max_length=200, default="Glutenhaltiges Getreide (Gerste)")
    alcohol_percent = models.DecimalField("Alkohol (% vol)", max_digits=4, decimal_places=1, null=True, blank=True)
    original_gravity = models.DecimalField("Stammwürze (°P)", max_digits=5, decimal_places=1, null=True, blank=True)
    net_volume_ml = models.PositiveIntegerField("Nennfüllmenge (ml)", default=500)
    best_before_months = models.PositiveSmallIntegerField("Mindesthaltbarkeit (Monate)", default=6)
    lot_number = models.CharField("Los-Kennzeichnung", max_length=60, blank=True)
    manufacturer_name = models.CharField("Hersteller", max_length=160, blank=True)
    manufacturer_address = models.TextField("Anschrift", blank=True)
    additional_info = models.TextField("Zusatzangaben", blank=True)

    class Meta:
        verbose_name = "Etikettendaten"
        verbose_name_plural = "Etikettendaten"

    def __str__(self) -> str:
        return f"Etikett {self.recipe.name}"
