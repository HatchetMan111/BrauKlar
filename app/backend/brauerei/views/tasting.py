"""Verkostungsnotizen."""
from __future__ import annotations

from ..models import TastingNote
from ..serializers import TastingNoteSerializer
from .base import ExportModelViewSet


class TastingNoteViewSet(ExportModelViewSet):
    queryset = TastingNote.objects.select_related("brew", "brew__recipe").all()
    serializer_class = TastingNoteSerializer
    csv_filename = "verkostungen"
    csv_columns = [
        ("Datum", "tasted_on"),
        ("Bezeichnung", "title"),
        ("Sud", lambda o: o.brew.brew_number if o.brew_id else ""),
        ("Bewertung (1–5)", "score"),
        ("Duft", "aroma"),
        ("Aussehen", "appearance"),
        ("Geschmack", "taste"),
        ("Abgang", "finish"),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("brew"):
            qs = qs.filter(brew_id=self.request.query_params["brew"])
        return qs
