"""Biersteuerbuch: Monats-/Jahresauswertung der steuerpflichtigen Lagerbewegungen."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from ..models import TaxEntry
from .settings import get_settings

CENT = Decimal("0.01")
HL = Decimal("100")


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def entry_tax(entry: TaxEntry, default_rate: Decimal) -> Decimal:
    if not entry.taxable:
        return Decimal("0.00")
    rate = entry.tax_rate if entry.tax_rate is not None else default_rate
    return _money((entry.volume_l / HL) * rate)


def tax_summary(year: int) -> dict:
    """Monatliche Auswertung inkl. Steuerbetrag für ein Kalenderjahr."""
    settings = get_settings()
    default_rate = settings.tax_rate_per_hl
    entries = list(TaxEntry.objects.filter(booked_on__year=year).order_by("booked_on", "id"))

    months = []
    totals = {
        "einlagerung_l": Decimal("0"),
        "steuerpflichtig_l": Decimal("0"),
        "steuerfrei_l": Decimal("0"),
        "steuer_eur": Decimal("0"),
        "buchungen": 0,
    }
    for month in range(1, 13):
        month_entries = [e for e in entries if e.booked_on.month == month]
        einlagerung = sum((e.volume_l for e in month_entries if e.kind == "einlagerung"), Decimal("0"))
        taxable = [e for e in month_entries if e.taxable]
        steuerpflichtig = sum((e.volume_l for e in taxable), Decimal("0"))
        steuerfrei = sum(
            (e.volume_l for e in month_entries if not e.taxable and e.kind != "einlagerung"), Decimal("0")
        )
        tax = sum((entry_tax(e, default_rate) for e in taxable), Decimal("0"))
        months.append(
            {
                "month": month,
                "einlagerung_l": einlagerung,
                "steuerpflichtig_l": steuerpflichtig,
                "steuerfrei_l": steuerfrei,
                "steuer_eur": _money(tax),
                "buchungen": len(month_entries),
            }
        )
        totals["einlagerung_l"] += einlagerung
        totals["steuerpflichtig_l"] += steuerpflichtig
        totals["steuerfrei_l"] += steuerfrei
        totals["steuer_eur"] += tax
        totals["buchungen"] += len(month_entries)

    totals["steuer_eur"] = _money(totals["steuer_eur"])
    return {
        "year": year,
        "rate": default_rate,
        "months": months,
        "totals": totals,
    }
