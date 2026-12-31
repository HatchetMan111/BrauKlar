"""Rohstoffbestand, Einkäufe und Bestandsbewegungen."""
from __future__ import annotations

from django.db.models import F
from rest_framework import status
from rest_framework.response import Response

from ..models import InventoryItem, Purchase, StockMovement
from ..serializers import InventoryItemSerializer, PurchaseSerializer, StockMovementSerializer
from .base import ExportModelViewSet


class InventoryItemViewSet(ExportModelViewSet):
    queryset = InventoryItem.objects.all()
    serializer_class = InventoryItemSerializer
    csv_filename = "rohstoffe"
    csv_columns = [
        ("Bezeichnung", "name"),
        ("Kategorie", lambda o: o.get_category_display()),
        ("Bestand", "stock_quantity"),
        ("Einheit", "unit"),
        ("Meldebestand", "reorder_level"),
        ("Unter Meldebestand", "low_stock"),
        ("Lieferant", "supplier"),
        ("Notizen", "notes"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("category"):
            qs = qs.filter(category=params["category"])
        if params.get("low_stock") == "1":
            qs = qs.filter(reorder_level__gt=0, stock_quantity__lte=F("reorder_level"))
        if params.get("q"):
            qs = qs.filter(name__icontains=params["q"])
        return qs

    def destroy(self, request, *args, **kwargs):
        item = self.get_object()
        if item.purchases.exists() or item.movements.exists():
            return Response(
                {
                    "detail": "Dieser Rohstoff hat bereits Einkäufe oder Bewegungen und kann nicht gelöscht "
                    "werden. Bitte den Bestand auf 0 korrigieren und den Eintrag behalten."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


class PurchaseViewSet(ExportModelViewSet):
    """Einkäufe sind Buchungen: anlegen und lesen, nicht ändern/löschen (Bestandsbuch)."""

    queryset = Purchase.objects.select_related("item").all()
    serializer_class = PurchaseSerializer
    http_method_names = ["get", "post", "head", "options"]
    csv_filename = "einkaeufe"
    csv_columns = [
        ("Datum", "purchased_on"),
        ("Rohstoff", lambda o: o.item.name),
        ("Menge", "quantity"),
        ("Einheit", lambda o: o.item.unit),
        ("Preis (€)", "unit_price"),
        ("Lieferant", "supplier"),
        ("Charge/Los", "lot_number"),
        ("MHD", "best_before"),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("item"):
            qs = qs.filter(item_id=self.request.query_params["item"])
        return qs


class StockMovementViewSet(ExportModelViewSet):
    """Bestandsbewegungen sind unveränderliche Buchungen."""

    queryset = StockMovement.objects.select_related("item", "brew").all()
    serializer_class = StockMovementSerializer
    http_method_names = ["get", "post", "head", "options"]
    csv_filename = "bestandsbewegungen"
    csv_columns = [
        ("Datum", "moved_on"),
        ("Rohstoff", lambda o: o.item.name),
        ("Art", lambda o: o.get_kind_display()),
        ("Menge", "quantity"),
        ("Einheit", lambda o: o.item.unit),
        ("Sud", lambda o: o.brew.brew_number if o.brew_id else ""),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("item"):
            qs = qs.filter(item_id=params["item"])
        if params.get("brew"):
            qs = qs.filter(brew_id=params["brew"])
        if params.get("kind"):
            qs = qs.filter(kind=params["kind"])
        return qs
