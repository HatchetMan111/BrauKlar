"""Sude, Sudprotokoll, Gärüberwachung, Tanks und Tankbelegung."""
from __future__ import annotations

from django.db.models import Q
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import Brew, BrewLog, FermentationReading, Tank, TankAssignment
from ..serializers import (
    BrewLogSerializer,
    BrewSerializer,
    FermentationReadingSerializer,
    TankAssignmentSerializer,
    TankSerializer,
)
from ..services.tanks import end_assignment
from .base import ExportModelViewSet


class BrewViewSet(ExportModelViewSet):
    queryset = (
        Brew.objects.select_related("recipe")
        .prefetch_related("readings", "kegs", "tank_assignments__tank")
        .all()
    )
    serializer_class = BrewSerializer
    csv_filename = "sude"
    csv_columns = [
        ("Sudnummer", "brew_number"),
        ("Rezept", lambda o: o.recipe.name),
        ("Braudatum", "brewed_on"),
        ("Status", lambda o: o.get_status_display()),
        ("Ausbeute (l)", "volume_l"),
        ("Stammwürze (°P)", "og_plato"),
        ("Endvergärung (°P)", "fg_plato"),
        ("Alkohol (% vol, geschätzt)", lambda o: o.calculated_abv),
        ("Notizen", "notes"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("recipe"):
            qs = qs.filter(recipe_id=params["recipe"])
        if params.get("q"):
            qs = qs.filter(Q(brew_number__icontains=params["q"]) | Q(recipe__name__icontains=params["q"]))
        return qs


class BrewLogViewSet(ExportModelViewSet):
    queryset = BrewLog.objects.select_related("brew").all()
    serializer_class = BrewLogSerializer
    csv_filename = "sudprotokolle"
    csv_columns = [
        ("Sud", lambda o: o.brew.brew_number),
        ("Zeitpunkt", "at"),
        ("Schritt", lambda o: o.get_step_display()),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("brew"):
            qs = qs.filter(brew_id=self.request.query_params["brew"])
        return qs


class FermentationReadingViewSet(ExportModelViewSet):
    queryset = FermentationReading.objects.select_related("brew").all()
    serializer_class = FermentationReadingSerializer
    csv_filename = "gaerungsmessungen"
    csv_columns = [
        ("Sud", lambda o: o.brew.brew_number),
        ("Messzeitpunkt", "measured_at"),
        ("Temperatur (°C)", "temp_c"),
        ("Spindelwert (°P)", "gravity_plato"),
        ("pH", "ph"),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("brew"):
            qs = qs.filter(brew_id=self.request.query_params["brew"])
        return qs


class TankViewSet(ExportModelViewSet):
    queryset = Tank.objects.all()
    serializer_class = TankSerializer
    csv_filename = "tanks"
    csv_columns = [
        ("Name", "name"),
        ("Art", lambda o: o.get_kind_display()),
        ("Fassungsvermögen (l)", "capacity_l"),
        ("Standort", "location"),
        ("Aktiv", "active"),
        ("Notizen", "notes"),
    ]


class TankAssignmentViewSet(ExportModelViewSet):
    queryset = TankAssignment.objects.select_related("tank", "brew", "brew__recipe").all()
    serializer_class = TankAssignmentSerializer
    csv_filename = "tankbelegungen"
    csv_columns = [
        ("Tank", lambda o: o.tank.name),
        ("Sud", lambda o: o.brew.brew_number),
        ("Seit", "started_at"),
        ("Bis", "ended_at"),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("active") == "1":
            qs = qs.filter(ended_at__isnull=True)
        if params.get("tank"):
            qs = qs.filter(tank_id=params["tank"])
        if params.get("brew"):
            qs = qs.filter(brew_id=params["brew"])
        return qs

    @action(detail=True, methods=["post"], url_path="end")
    def end(self, request, pk=None):
        assignment = self.get_object()
        try:
            end_assignment(assignment)
        except Exception as exc:  # noqa: BLE001 – Klartext für die UI
            return Response({"detail": str(exc)}, status=400)
        return Response(self.get_serializer(assignment).data)
