"""Biersteuerbuch: Buchungen, Jahresauswertung, CSV- und PDF-Export."""
from __future__ import annotations

from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import TaxEntry
from ..serializers import TaxEntrySerializer
from ..services.csv_export import csv_response
from ..services.pdf import tax_year_pdf
from ..services.settings import get_settings
from ..services.tax import entry_tax, tax_summary
from .base import ExportModelViewSet


class TaxEntryViewSet(ExportModelViewSet):
    queryset = TaxEntry.objects.select_related("brew").all()
    serializer_class = TaxEntrySerializer
    csv_filename = "biersteuerbuch"
    csv_columns = [
        ("Datum", "booked_on"),
        ("Bewegungsart", lambda o: o.get_kind_display()),
        ("Menge (l)", "volume_l"),
        ("Steuerpflichtig", "taxable"),
        ("Satz (€/hl)", lambda o: o.tax_rate if o.tax_rate is not None else get_settings().tax_rate_per_hl),
        ("Steuer (€)", lambda o: entry_tax(o, get_settings().tax_rate_per_hl)),
        ("Sud", lambda o: o.brew.brew_number if o.brew_id else ""),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("year"):
            qs = qs.filter(booked_on__year=params["year"])
        if params.get("kind"):
            qs = qs.filter(kind=params["kind"])
        if params.get("month"):
            qs = qs.filter(booked_on__month=params["month"])
        return qs


def _year_from_request(request) -> int:
    raw = request.query_params.get("year")
    if raw:
        try:
            return int(raw)
        except ValueError:
            pass
    return timezone.localdate().year


@api_view(["GET"])
def tax_summary_view(request):
    return Response(tax_summary(_year_from_request(request)))


@api_view(["GET"])
def tax_book_csv(request):
    year = _year_from_request(request)
    settings = get_settings()
    entries = TaxEntry.objects.filter(booked_on__year=year).select_related("brew").order_by("booked_on", "id")
    headers = ["Datum", "Bewegungsart", "Menge (l)", "Steuerpflichtig", "Satz (€/hl)", "Steuer (€)", "Sud", "Notiz"]
    rows = []
    for entry in entries:
        rate = entry.tax_rate if entry.tax_rate is not None else settings.tax_rate_per_hl
        rows.append(
            [
                entry.booked_on,
                entry.get_kind_display(),
                entry.volume_l,
                entry.taxable,
                rate,
                entry_tax(entry, settings.tax_rate_per_hl),
                entry.brew.brew_number if entry.brew_id else "",
                entry.note,
            ]
        )
    return csv_response(f"biersteuerbuch-{year}.csv", headers, rows)


@api_view(["GET"])
def tax_book_pdf(request):
    year = _year_from_request(request)
    return tax_year_pdf(year)
