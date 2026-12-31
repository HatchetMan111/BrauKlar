"""Gemeinsame View-Bausteine."""
from __future__ import annotations

from rest_framework.viewsets import ModelViewSet

from ..services.csv_export import csv_response


class CsvExportMixin:
    """`GET …?export=csv` liefert die gefilterte Liste als CSV (Semikolon, UTF-8-BOM)."""

    csv_filename = "export"
    csv_columns: list[tuple[str, object]] = []

    def list(self, request, *args, **kwargs):
        if request.query_params.get("export") == "csv":
            queryset = self.filter_queryset(self.get_queryset())
            rows = []
            for obj in queryset:
                row = []
                for _header, accessor in self.csv_columns:
                    row.append(accessor(obj) if callable(accessor) else getattr(obj, accessor))
                rows.append(row)
            return csv_response(f"{self.csv_filename}.csv", [h for h, _ in self.csv_columns], rows)
        return super().list(request, *args, **kwargs)


class ExportModelViewSet(CsvExportMixin, ModelViewSet):
    pass
