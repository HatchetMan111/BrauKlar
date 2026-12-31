"""Bestandsführung: jede Änderung am Rohstoffbestand läuft über eine Bewegung."""
from __future__ import annotations

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction

from ..models import InventoryItem, Purchase, StockMovement


def signed_quantity(kind: str, quantity: Decimal) -> Decimal:
    """Zugang/Entnahme sind immer positiv eingegeben; Korrektur darf vorzeichenbehaftet sein."""
    if kind == StockMovement.KIND_CHOICES[0][0]:  # zugang
        return abs(quantity)
    if kind == StockMovement.KIND_CHOICES[1][0]:  # entnahme
        return -abs(quantity)
    return quantity


@transaction.atomic
def apply_movement(
    *,
    item: InventoryItem,
    kind: str,
    quantity: Decimal,
    moved_on=None,
    brew=None,
    note: str = "",
) -> StockMovement:
    """Legt die Bewegung an und aktualisiert den Bestand; verhindert negativen Bestand."""
    if quantity == 0:
        raise ValidationError("Die Menge darf nicht 0 sein.")
    if kind not in dict(StockMovement.KIND_CHOICES):
        raise ValidationError("Unbekannte Bewegungsart.")

    locked = InventoryItem.objects.select_for_update().get(pk=item.pk)
    delta = signed_quantity(kind, quantity)
    new_stock = locked.stock_quantity + delta
    if new_stock < 0:
        raise ValidationError(
            f"Nicht genug Bestand für „{locked.name}“: vorhanden {locked.stock_quantity} {locked.unit}, "
            f"benötigt {abs(delta)} {locked.unit}."
        )

    movement = StockMovement.objects.create(
        item=locked,
        kind=kind,
        quantity=quantity,
        moved_on=moved_on or StockMovement._meta.get_field("moved_on").get_default(),
        brew=brew,
        note=note,
    )
    locked.stock_quantity = new_stock
    locked.save(update_fields=["stock_quantity", "updated_at"])
    return movement


@transaction.atomic
def record_purchase(*, item: InventoryItem, quantity: Decimal, **fields) -> Purchase:
    if quantity <= 0:
        raise ValidationError("Die Einkaufsmenge muss größer als 0 sein.")
    purchase = Purchase.objects.create(item=item, quantity=quantity, **fields)
    apply_movement(
        item=item,
        kind="zugang",
        quantity=quantity,
        moved_on=purchase.purchased_on,
        note=f"Einkauf {purchase.supplier or ''}".strip(),
    )
    return purchase
