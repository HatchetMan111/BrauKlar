"""Rechnungen: Nummernvergabe, Summen und Übernahme aus Lieferungen."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.utils import timezone

from ..models import Delivery, Invoice, InvoiceLine
from .settings import get_settings

CENT = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


@transaction.atomic
def next_invoice_number(issued_on=None) -> str:
    settings = get_settings()
    issued_on = issued_on or timezone.localdate()
    year = issued_on.year
    prefix = (settings.invoice_prefix or "RE").strip().upper()
    base = f"{prefix}-{year}-"
    highest = 0
    for number in Invoice.objects.filter(number__startswith=base).values_list("number", flat=True):
        suffix = number[len(base):]
        if suffix.isdigit():
            highest = max(highest, int(suffix))
    return f"{base}{highest + 1:04d}"


def recalculate_invoice(invoice: Invoice) -> Invoice:
    lines = list(invoice.lines.all())
    net = sum((line.line_net for line in lines), Decimal("0"))
    tax = sum((line.line_tax for line in lines), Decimal("0"))
    invoice.net_total = _money(net)
    invoice.tax_total = _money(tax)
    invoice.gross_total = _money(net + tax)
    invoice.save(update_fields=["net_total", "tax_total", "gross_total", "updated_at"])
    return invoice


@transaction.atomic
def create_invoice_from_delivery(delivery: Delivery) -> Invoice:
    settings = get_settings()
    issued_on = timezone.localdate()
    delivered = delivery.delivered_on
    delivered_text = delivered.strftime("%d.%m.%Y") if hasattr(delivered, "strftime") else str(delivered)
    invoice = Invoice.objects.create(
        number=next_invoice_number(issued_on),
        customer=delivery.customer,
        issued_on=issued_on,
        status="offen",
        delivery=delivery,
        note=f"Rechnung zur Lieferung vom {delivered_text}",
    )
    for item in delivery.items.all():
        InvoiceLine.objects.create(
            invoice=invoice,
            description=item.description,
            quantity=item.quantity,
            unit=item.unit,
            unit_price=item.unit_price,
            tax_rate=item.tax_rate if item.tax_rate is not None else settings.default_tax_percent,
        )
    return recalculate_invoice(invoice)
