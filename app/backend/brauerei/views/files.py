"""Datei-Endpunkte (PDF/QR) als explizite Routen – ohne trailing slash."""
from __future__ import annotations

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view

from ..models import Brew, Invoice, Keg, Recipe
from ..services.pdf import brew_protocol_pdf, invoice_pdf, keg_label_pdf, label_pdf
from ..services.qr import qr_svg


def _public_base(request) -> str:
    base = request.query_params.get("base", "").strip()
    if base.startswith(("http://", "https://")) and len(base) <= 200:
        return base.rstrip("/")
    return request.build_absolute_uri("/").rstrip("/")


@api_view(["GET"])
def recipe_label_pdf(request, pk):
    return label_pdf(get_object_or_404(Recipe, pk=pk))


@api_view(["GET"])
def brew_protocol_pdf_view(request, pk):
    return brew_protocol_pdf(get_object_or_404(Brew, pk=pk))


@api_view(["GET"])
def keg_qr_svg(request, pk):
    keg = get_object_or_404(Keg, pk=pk)
    url = f"{_public_base(request)}/trace/{keg.token}"
    response = HttpResponse(qr_svg(url), content_type="image/svg+xml")
    response["Cache-Control"] = "no-cache"
    return response


@api_view(["GET"])
def keg_label_pdf_view(request, pk):
    keg = get_object_or_404(Keg, pk=pk)
    url = f"{_public_base(request)}/trace/{keg.token}"
    return keg_label_pdf(keg, url)


@api_view(["GET"])
def invoice_pdf_view(request, pk):
    return invoice_pdf(get_object_or_404(Invoice, pk=pk))
