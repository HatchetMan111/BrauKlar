from __future__ import annotations

from decimal import Decimal

from django.db import models
from django.utils import timezone

from .base import TimeStampedModel


class Customer(TimeStampedModel):
    name = models.CharField("Name", max_length=160)
    contact_person = models.CharField("Ansprechpartner", max_length=120, blank=True)
    street = models.CharField("Straße", max_length=160, blank=True)
    zip_code = models.CharField("PLZ", max_length=20, blank=True)
    city = models.CharField("Ort", max_length=120, blank=True)
    email = models.EmailField("E-Mail", blank=True)
    phone = models.CharField("Telefon", max_length=60, blank=True)
    notes = models.TextField("Notizen", blank=True)

    class Meta:
        ordering = ["name", "id"]
        verbose_name = "Kunde"
        verbose_name_plural = "Kunden"

    def __str__(self) -> str:
        return self.name

    @property
    def address_block(self) -> str:
        lines = [self.name]
        if self.contact_person:
            lines.append(f"z. Hd. {self.contact_person}")
        if self.street:
            lines.append(self.street)
        city_line = " ".join(part for part in [self.zip_code, self.city] if part)
        if city_line:
            lines.append(city_line)
        return "\n".join(lines)


class Delivery(TimeStampedModel):
    STATUS_CHOICES = [
        ("geplant", "Geplant"),
        ("geliefert", "Geliefert"),
    ]

    customer = models.ForeignKey(Customer, related_name="deliveries", on_delete=models.PROTECT, verbose_name="Kunde")
    delivered_on = models.DateField("Lieferdatum", default=timezone.localdate)
    status = models.CharField("Status", max_length=20, choices=STATUS_CHOICES, default="geplant")
    note = models.TextField("Notiz", blank=True)

    class Meta:
        ordering = ["-delivered_on", "-id"]
        verbose_name = "Lieferung"
        verbose_name_plural = "Lieferungen"

    def __str__(self) -> str:
        return f"Lieferung {self.delivered_on} an {self.customer.name}"


class DeliveryItem(TimeStampedModel):
    delivery = models.ForeignKey(Delivery, related_name="items", on_delete=models.CASCADE)
    keg = models.ForeignKey(
        "brauerei.Keg", related_name="delivery_items", on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Gebinde",
    )
    description = models.CharField("Beschreibung", max_length=160)
    quantity = models.DecimalField("Menge", max_digits=10, decimal_places=2, default=Decimal("1"))
    unit = models.CharField("Einheit", max_length=20, default="Stk")
    unit_price = models.DecimalField("Einzelpreis (€)", max_digits=10, decimal_places=2, default=Decimal("0"))
    tax_rate = models.DecimalField("Umsatzsteuer (%)", max_digits=5, decimal_places=2, default=Decimal("19.00"))

    class Meta:
        ordering = ["id"]
        verbose_name = "Lieferposition"
        verbose_name_plural = "Lieferpositionen"

    def __str__(self) -> str:
        return self.description

    @property
    def line_net(self) -> Decimal:
        return (Decimal(str(self.quantity)) * Decimal(str(self.unit_price))).quantize(Decimal("0.01"))


class Invoice(TimeStampedModel):
    STATUS_CHOICES = [
        ("offen", "Offen"),
        ("bezahlt", "Bezahlt"),
        ("storniert", "Storniert"),
    ]

    number = models.CharField("Rechnungsnummer", max_length=40, unique=True)
    customer = models.ForeignKey(Customer, related_name="invoices", on_delete=models.PROTECT, verbose_name="Kunde")
    issued_on = models.DateField("Rechnungsdatum", default=timezone.localdate)
    due_on = models.DateField("Fällig am", null=True, blank=True)
    status = models.CharField("Status", max_length=20, choices=STATUS_CHOICES, default="offen")
    delivery = models.ForeignKey(
        Delivery, related_name="invoices", on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Lieferung",
    )
    note = models.TextField("Notiz", blank=True)
    net_total = models.DecimalField("Netto (€)", max_digits=12, decimal_places=2, default=Decimal("0"))
    tax_total = models.DecimalField("Umsatzsteuer (€)", max_digits=12, decimal_places=2, default=Decimal("0"))
    gross_total = models.DecimalField("Brutto (€)", max_digits=12, decimal_places=2, default=Decimal("0"))

    class Meta:
        ordering = ["-issued_on", "-id"]
        verbose_name = "Rechnung"
        verbose_name_plural = "Rechnungen"

    def __str__(self) -> str:
        return f"{self.number} – {self.customer.name}"


class InvoiceLine(TimeStampedModel):
    invoice = models.ForeignKey(Invoice, related_name="lines", on_delete=models.CASCADE)
    description = models.CharField("Beschreibung", max_length=160)
    quantity = models.DecimalField("Menge", max_digits=10, decimal_places=2, default=Decimal("1"))
    unit = models.CharField("Einheit", max_length=20, default="Stk")
    unit_price = models.DecimalField("Einzelpreis (€)", max_digits=10, decimal_places=2, default=Decimal("0"))
    tax_rate = models.DecimalField("Umsatzsteuer (%)", max_digits=5, decimal_places=2, default=Decimal("19.00"))

    class Meta:
        ordering = ["id"]
        verbose_name = "Rechnungsposition"
        verbose_name_plural = "Rechnungspositionen"

    def __str__(self) -> str:
        return self.description

    @property
    def line_net(self) -> Decimal:
        return (Decimal(str(self.quantity)) * Decimal(str(self.unit_price))).quantize(Decimal("0.01"))

    @property
    def line_tax(self) -> Decimal:
        return (self.line_net * Decimal(str(self.tax_rate)) / Decimal("100")).quantize(Decimal("0.01"))

    @property
    def line_gross(self) -> Decimal:
        return self.line_net + self.line_tax
