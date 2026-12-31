from __future__ import annotations

from decimal import Decimal

from django.db import models
from django.utils import timezone

from .base import TimeStampedModel


class AppSettings(TimeStampedModel):
    """Singleton mit Betriebsdaten (Brauerei, Steuersatz, Rechnungsvorgaben)."""

    brewery_name = models.CharField("Brauerei-Name", max_length=160, default="Meine Brauerei")
    street = models.CharField("Straße", max_length=160, blank=True)
    zip_code = models.CharField("PLZ", max_length=20, blank=True)
    city = models.CharField("Ort", max_length=120, blank=True)
    phone = models.CharField("Telefon", max_length=60, blank=True)
    email = models.EmailField("E-Mail", blank=True)
    website = models.CharField("Website", max_length=200, blank=True)
    tax_number = models.CharField("Steuernummer", max_length=60, blank=True)
    tax_rate_per_hl = models.DecimalField(
        "Biersteuersatz (€ pro hl)", max_digits=6, decimal_places=2, default=Decimal("14.53"),
        help_text="Regelsteuersatz; für Kleinbrauereien ggf. ermäßigten Satz eintragen.",
    )
    default_tax_percent = models.DecimalField(
        "Umsatzsteuer Standard (%)", max_digits=5, decimal_places=2, default=Decimal("19.00"),
    )
    invoice_prefix = models.CharField("Rechnungspräfix", max_length=12, default="RE")
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        verbose_name = "Einstellungen"
        verbose_name_plural = "Einstellungen"

    def __str__(self) -> str:
        return self.brewery_name


class TaxEntry(TimeStampedModel):
    """Buchung im Biersteuerbuch (steuerpflichtige und steuerfreie Lagerbewegungen)."""

    KIND_CHOICES = [
        ("einlagerung", "Einlagerung"),
        ("entnahme", "Entnahme (steuerpflichtig)"),
        ("ausfuhr", "Ausfuhr (steuerfrei)"),
        ("vernichtung", "Vernichtung / Verlust"),
        ("rueckgabe", "Rückgabe"),
        ("sonstiges", "Sonstiges"),
    ]
    # Vorgabe für die Checkbox "steuerpflichtig" je Bewegungsart.
    KIND_DEFAULT_TAXABLE = {
        "einlagerung": False,
        "entnahme": True,
        "ausfuhr": False,
        "vernichtung": False,
        "rueckgabe": False,
        "sonstiges": True,
    }

    booked_on = models.DateField("Buchungsdatum", default=timezone.localdate)
    kind = models.CharField("Bewegungsart", max_length=20, choices=KIND_CHOICES, default="entnahme")
    volume_l = models.DecimalField("Menge (l)", max_digits=10, decimal_places=2)
    taxable = models.BooleanField("Steuerpflichtig", default=True)
    tax_rate = models.DecimalField(
        "Steuersatz (€/hl)", max_digits=6, decimal_places=2, null=True, blank=True,
        help_text="Leer = aktueller Satz aus den Einstellungen.",
    )
    brew = models.ForeignKey(
        "brauerei.Brew", related_name="tax_entries", on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Sud",
    )
    note = models.CharField("Notiz / Beleg", max_length=200, blank=True)

    class Meta:
        ordering = ["-booked_on", "-id"]
        verbose_name = "Biersteuerbuchung"
        verbose_name_plural = "Biersteuerbuchungen"

    def __str__(self) -> str:
        return f"{self.booked_on}: {self.get_kind_display()} {self.volume_l} l"
