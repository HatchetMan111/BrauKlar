"""Rezepte inkl. Etikettendaten und Label-PDF."""
from __future__ import annotations

from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import LabelData, Recipe
from ..serializers import LabelDataSerializer, RecipeSerializer, recipe_label_payload
from .base import ExportModelViewSet


class RecipeViewSet(ExportModelViewSet):
    queryset = Recipe.objects.prefetch_related("ingredients").select_related("label").all()
    serializer_class = RecipeSerializer
    csv_filename = "rezepte"
    csv_columns = [
        ("Name", "name"),
        ("Biersorte", "style"),
        ("Sudmenge (l)", "batch_size_l"),
        ("Stammwürze (°P)", "target_og_plato"),
        ("Endvergärung (°P)", "target_fg_plato"),
        ("IBU", "target_ibu"),
        ("Alkohol (% vol)", "target_abv"),
        ("Kochzeit (min)", "boil_time_min"),
        ("Zutaten", lambda o: ", ".join(f"{i.quantity} {i.unit} {i.name}" for i in o.ingredients.all())),
        ("Notizen", "notes"),
    ]

    @action(detail=True, methods=["get", "put"], url_path="label")
    def label(self, request, pk=None):
        recipe = self.get_object()
        if request.method == "PUT":
            label = getattr(recipe, "label", None)
            if label is None:
                label = LabelData(recipe=recipe)
            serializer = LabelDataSerializer(label, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save(recipe=recipe)
        return Response(recipe_label_payload(recipe))
