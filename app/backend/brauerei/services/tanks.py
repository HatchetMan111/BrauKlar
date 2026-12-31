"""Tankbelegung: ein Tank und ein Sud sind jeweils nur einmal aktiv belegt."""
from __future__ import annotations

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from ..models import Brew, Tank, TankAssignment


@transaction.atomic
def assign_tank(*, tank: Tank, brew: Brew, note: str = "") -> TankAssignment:
    now = timezone.now()
    TankAssignment.objects.filter(tank=tank, ended_at__isnull=True).update(ended_at=now)
    TankAssignment.objects.filter(brew=brew, ended_at__isnull=True).update(ended_at=now)
    return TankAssignment.objects.create(tank=tank, brew=brew, started_at=now, note=note)


@transaction.atomic
def end_assignment(assignment: TankAssignment) -> TankAssignment:
    if assignment.ended_at is not None:
        raise ValidationError("Diese Tankbelegung ist bereits beendet.")
    assignment.ended_at = timezone.now()
    assignment.save(update_fields=["ended_at", "updated_at"])
    return assignment
