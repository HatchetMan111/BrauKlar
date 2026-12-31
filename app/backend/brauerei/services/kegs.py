"""Abfüllung, Gebinde-Kennungen und Rückverfolgbarkeit."""
from __future__ import annotations

import re
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from ..models import Brew, Keg, LabelData

CODE_PREFIX = {"keg": "K", "fass": "F", "flasche": "FL"}


def next_keg_code(kind: str = "keg") -> str:
    prefix = CODE_PREFIX.get(kind, "K")
    pattern = re.compile(rf"^{prefix}-(\d+)$")
    highest = 0
    for code in Keg.objects.filter(code__startswith=f"{prefix}-").values_list("code", flat=True):
        match = pattern.match(code)
        if match:
            highest = max(highest, int(match.group(1)))
    return f"{prefix}-{highest + 1:04d}"


@transaction.atomic
def fill_kegs(
    *,
    brew: Brew,
    count: int,
    capacity_l: Decimal,
    kind: str = "keg",
    filled_at=None,
    note: str = "",
) -> list[Keg]:
    if count < 1 or count > 500:
        raise ValidationError("Bitte 1 bis 500 Gebinde auf einmal anlegen.")
    if capacity_l <= 0:
        raise ValidationError("Die Füllmenge muss größer als 0 sein.")
    if kind not in CODE_PREFIX:
        raise ValidationError("Unbekannte Gebindeart.")

    filled_at = filled_at or timezone.localdate()
    created: list[Keg] = []
    for _ in range(count):
        code = next_keg_code(kind)
        created.append(
            Keg.objects.create(
                brew=brew,
                code=code,
                kind=kind,
                capacity_l=capacity_l,
                filled_at=filled_at,
                status="voll",
                note=note,
            )
        )
    return created


def set_keg_status(keg: Keg, status: str) -> Keg:
    valid = dict(Keg.STATUS_CHOICES)
    if status not in valid:
        raise ValidationError("Unbekannter Gebinde-Status.")
    keg.status = status
    keg.save(update_fields=["status", "updated_at"])
    return keg


def trace_payload(keg: Keg) -> dict:
    """Öffentlich lesbare Rückverfolgbarkeit (ohne Kunden- oder Preisdaten)."""
    brew = keg.brew
    recipe = brew.recipe
    label = LabelData.objects.filter(recipe=recipe).first()
    assignments = list(
        brew.tank_assignments.select_related("tank").order_by("started_at").values(
            "tank__name", "started_at", "ended_at"
        )
    )
    return {
        "code": keg.code,
        "kind": keg.get_kind_display(),
        "capacity_l": keg.capacity_l,
        "filled_at": keg.filled_at,
        "status": keg.get_status_display(),
        "brew": {
            "brew_number": brew.brew_number,
            "brewed_on": brew.brewed_on,
            "og_plato": brew.og_plato,
            "fg_plato": brew.fg_plato,
            "abv": brew.calculated_abv,
            "volume_l": brew.volume_l,
        },
        "recipe": {
            "name": recipe.name,
            "style": recipe.style,
            "description": recipe.description,
            "ingredients": [
                {
                    "kind": ing.get_kind_display(),
                    "name": ing.name,
                    "quantity": ing.quantity,
                    "unit": ing.unit,
                }
                for ing in recipe.ingredients.all()
            ],
        },
        "tanks": [
            {
                "name": a["tank__name"],
                "started_at": a["started_at"],
                "ended_at": a["ended_at"],
            }
            for a in assignments
        ],
        "label": {
            "product_name": label.product_name if label and label.product_name else recipe.name,
            "beer_style": (label.beer_style if label and label.beer_style else recipe.style),
            "ingredients_text": label.ingredients_text if label else "",
            "allergens": label.allergens if label else "",
            "alcohol_percent": label.alcohol_percent if label else None,
            "original_gravity": label.original_gravity if label else None,
            "manufacturer_name": label.manufacturer_name if label else "",
            "manufacturer_address": label.manufacturer_address if label else "",
        },
    }
