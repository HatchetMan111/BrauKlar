"""Gebinde/Abfüllung: Füllen, Status, QR-Code, Etikett und Rückverfolgbarkeit."""
from __future__ import annotations

from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import Keg
from ..serializers import KegFillSerializer, KegSerializer, KegStatusSerializer
from ..services.kegs import set_keg_status
from .base import ExportModelViewSet


class KegViewSet(ExportModelViewSet):
    queryset = Keg.objects.select_related("brew", "brew__recipe").all()
    serializer_class = KegSerializer
    csv_filename = "gebinde"
    csv_columns = [
        ("Kennung", "code"),
        ("Art", lambda o: o.get_kind_display()),
        ("Füllmenge (l)", "capacity_l"),
        ("Sud", lambda o: o.brew.brew_number),
        ("Rezept", lambda o: o.brew.recipe.name),
        ("Abgefüllt", "filled_at"),
        ("Status", lambda o: o.get_status_display()),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("brew"):
            qs = qs.filter(brew_id=params["brew"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("kind"):
            qs = qs.filter(kind=params["kind"])
        if params.get("q"):
            qs = qs.filter(code__icontains=params["q"])
        return qs

    @action(detail=False, methods=["post"], url_path="fill")
    def fill(self, request):
        serializer = KegFillSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        kegs = serializer.save()
        return Response(KegSerializer(kegs, many=True).data, status=201)

    @action(detail=True, methods=["post"], url_path="status")
    def status(self, request, pk=None):
        keg = self.get_object()
        serializer = KegStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        set_keg_status(keg, serializer.validated_data["status"])
        return Response(self.get_serializer(keg).data)
