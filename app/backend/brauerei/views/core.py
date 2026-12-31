"""Health, Einstellungen, Übersicht, öffentliche Rückverfolgbarkeit und SPA-Auslieferung."""
from __future__ import annotations

from django.conf import settings as django_settings
from django.db import connection
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Brew, Customer, InventoryItem, Invoice, Keg, Recipe, Tank
from ..serializers import (
    AppSettingsSerializer,
    BrewSerializer,
    FermentationReadingSerializer,
    InventoryItemSerializer,
    TankSerializer,
)
from ..services.kegs import trace_payload
from ..services.settings import get_settings
from ..services.tax import tax_summary


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except Exception:  # noqa: BLE001 – Healthcheck muss auch bei DB-Fehler antworten
        return Response({"status": "error", "db": "error"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    return Response({"status": "ok", "db": "ok", "version": "1.0.0"})


class SettingsView(APIView):
    def get(self, request):
        return Response(AppSettingsSerializer(get_settings()).data)

    def put(self, request):
        obj = get_settings()
        serializer = AppSettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class DashboardView(APIView):
    def get(self, request):
        settings = get_settings()
        year = timezone.localdate().year
        today = timezone.localdate()

        active_assignments = list(
            Tank.objects.filter(active=True)
            .prefetch_related("assignments__brew__recipe")
            .order_by("name")
        )
        brews_in_progress = Brew.objects.filter(
            status__in=["gebraut", "gaert", "reift"]
        ).select_related("recipe").order_by("brewed_on", "id")
        low_stock = [item for item in InventoryItem.objects.all() if item.low_stock]
        open_invoices = Invoice.objects.filter(status="offen").select_related("customer")
        recent_readings = []
        for brew in Brew.objects.filter(status__in=["gaert", "reift"]).select_related("recipe"):
            reading = brew.readings.order_by("-measured_at").first()
            if reading:
                recent_readings.append(reading)
        recent_readings.sort(key=lambda r: r.measured_at, reverse=True)

        summary = tax_summary(year)
        return Response(
            {
                "brewery_name": settings.brewery_name,
                "today": today,
                "counts": {
                    "recipes": Recipe.objects.count(),
                    "brews": Brew.objects.count(),
                    "brews_in_progress": brews_in_progress.count(),
                    "active_tanks": Tank.objects.filter(active=True).count(),
                    "kegs": Keg.objects.count(),
                    "kegs_full": Keg.objects.filter(status="voll").count(),
                    "customers": Customer.objects.count(),
                    "open_invoices": open_invoices.count(),
                    "low_stock": len(low_stock),
                },
                "open_invoices_sum": sum((inv.gross_total for inv in open_invoices), 0),
                "brews_in_progress": BrewSerializer(
                    brews_in_progress.prefetch_related("readings", "kegs", "tank_assignments__tank"), many=True
                ).data,
                "tanks": TankSerializer(active_assignments, many=True).data,
                "low_stock_items": InventoryItemSerializer(low_stock, many=True).data[:6],
                "recent_readings": FermentationReadingSerializer(recent_readings[:5], many=True).data,
                "tax": {
                    "year": year,
                    "steuer_eur": summary["totals"]["steuer_eur"],
                    "steuerpflichtig_l": summary["totals"]["steuerpflichtig_l"],
                    "steuerfrei_l": summary["totals"]["steuerfrei_l"],
                    "einlagerung_l": summary["totals"]["einlagerung_l"],
                },
            }
        )


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def trace_view(request, token):
    keg = Keg.objects.select_related("brew", "brew__recipe").filter(token=token).first()
    if keg is None:
        return Response(
            {"detail": "Dieses Gebinde ist nicht bekannt. Bitte den QR-Code auf dem Fass erneut scannen."},
            status=status.HTTP_404_NOT_FOUND,
        )
    return Response(trace_payload(keg))


def spa_view(request, path=""):
    """Fallback für alle Frontend-Routen (Deep-Links) – liefert index.html ohne aggressives Caching."""
    dist = django_settings.FRONTEND_DIST
    index = dist / "index.html"
    if not index.is_file():
        return HttpResponse(
            "Das BrauKlar-Frontend ist nicht gebaut (dist/index.html fehlt). "
            "Bitte im Projektordner „app/frontend“ mit „npm ci && npm run build“ bauen.",
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
            content_type="text/plain; charset=utf-8",
        )
    response = HttpResponse(index.read_bytes(), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response
