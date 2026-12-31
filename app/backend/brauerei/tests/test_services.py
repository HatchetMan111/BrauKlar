from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError

from brauerei.models import (
    Brew,
    Delivery,
    DeliveryItem,
    Invoice,
    InvoiceLine,
    Tank,
    TankAssignment,
    TaxEntry,
)
from brauerei.services.invoices import create_invoice_from_delivery, next_invoice_number, recalculate_invoice
from brauerei.services.kegs import fill_kegs, next_keg_code, set_keg_status, trace_payload
from brauerei.services.stock import apply_movement, record_purchase
from brauerei.services.tanks import assign_tank, end_assignment
from brauerei.services.tax import entry_tax, tax_summary

pytestmark = pytest.mark.django_db


# ── Bestand ──────────────────────────────────────────────────────────────────
def test_movement_adds_and_subtracts(item):
    apply_movement(item=item, kind="zugang", quantity=Decimal("10"))
    item.refresh_from_db()
    assert item.stock_quantity == Decimal("60")

    apply_movement(item=item, kind="entnahme", quantity=Decimal("15"))
    item.refresh_from_db()
    assert item.stock_quantity == Decimal("45")


def test_movement_correction_can_be_negative(item):
    apply_movement(item=item, kind="korrektur", quantity=Decimal("-5"))
    item.refresh_from_db()
    assert item.stock_quantity == Decimal("45")


def test_movement_blocks_negative_stock(item):
    with pytest.raises(ValidationError) as exc:
        apply_movement(item=item, kind="entnahme", quantity=Decimal("999"))
    assert "Nicht genug Bestand" in str(exc.value)
    item.refresh_from_db()
    assert item.stock_quantity == Decimal("50")


def test_purchase_adds_stock_and_movement(item):
    purchase = record_purchase(item=item, quantity=Decimal("25"), supplier="Malzhandlung Nord")
    item.refresh_from_db()
    movement = item.movements.get()
    assert purchase.quantity == Decimal("25")
    assert item.stock_quantity == Decimal("75")
    assert movement.kind == "zugang"
    assert item.low_stock is False


def test_low_stock_flag(item):
    item.stock_quantity = Decimal("10")
    assert item.low_stock is True
    item.reorder_level = Decimal("0")
    assert item.low_stock is False


# ── Tankbelegung ─────────────────────────────────────────────────────────────
def test_assign_tank_ends_previous_assignments(tank, brew, recipe):
    other_brew = Brew.objects.create(brew_number="S-2026-002", recipe=recipe, status="gaert")
    first = assign_tank(tank=tank, brew=brew)
    second = assign_tank(tank=tank, brew=other_brew)
    first.refresh_from_db()
    assert first.ended_at is not None
    assert second.ended_at is None
    assert TankAssignment.objects.filter(tank=tank, ended_at__isnull=True).count() == 1


def test_assign_tank_ends_brews_previous_tank(tank, brew):
    other_tank = Tank.objects.create(name="Lagertank 2", capacity_l=100)
    first = assign_tank(tank=tank, brew=brew)
    second = assign_tank(tank=other_tank, brew=brew)
    first.refresh_from_db()
    assert first.ended_at is not None
    assert second.ended_at is None


def test_end_assignment_twice_raises(tank, brew):
    assignment = assign_tank(tank=tank, brew=brew)
    end_assignment(assignment)
    with pytest.raises(ValidationError):
        end_assignment(assignment)


# ── Abfüllung & Rückverfolgbarkeit ───────────────────────────────────────────
def test_keg_codes_are_sequential_per_kind(brew):
    kegs = fill_kegs(brew=brew, count=3, capacity_l=Decimal("30"), kind="keg")
    assert [k.code for k in kegs] == ["K-0001", "K-0002", "K-0003"]
    flasche = fill_kegs(brew=brew, count=1, capacity_l=Decimal("0.5"), kind="flasche")[0]
    assert flasche.code == "FL-0001"
    assert next_keg_code("keg") == "K-0004"


def test_fill_kegs_validates_count(brew):
    with pytest.raises(ValidationError):
        fill_kegs(brew=brew, count=0, capacity_l=Decimal("30"))


def test_set_keg_status(keg):
    set_keg_status(keg, "zugestellt")
    assert keg.status == "zugestellt"
    with pytest.raises(ValidationError):
        set_keg_status(keg, "quatsch")


def test_trace_payload_contains_brew_and_recipe(keg, recipe):
    payload = trace_payload(keg)
    assert payload["code"] == "K-0001"
    assert payload["brew"]["brew_number"] == "S-2026-001"
    assert payload["recipe"]["name"] == recipe.name
    assert payload["brew"]["abv"] == Decimal("4.8")


# ── Biersteuer ───────────────────────────────────────────────────────────────
def test_tax_entry_tax_calculation():
    entry = TaxEntry(booked_on="2026-03-01", kind="entnahme", volume_l=Decimal("250"), taxable=True)
    assert entry_tax(entry, Decimal("14.53")) == Decimal("36.33")


def test_tax_entry_non_taxable_is_zero():
    entry = TaxEntry(booked_on="2026-03-01", kind="ausfuhr", volume_l=Decimal("100"), taxable=False)
    assert entry_tax(entry, Decimal("14.53")) == Decimal("0.00")


def test_tax_summary_monthly_totals():
    TaxEntry.objects.create(booked_on="2026-01-10", kind="einlagerung", volume_l=Decimal("200"), taxable=False)
    TaxEntry.objects.create(booked_on="2026-01-20", kind="entnahme", volume_l=Decimal("100"), taxable=True)
    TaxEntry.objects.create(booked_on="2026-01-25", kind="ausfuhr", volume_l=Decimal("50"), taxable=False)
    TaxEntry.objects.create(booked_on="2026-02-02", kind="entnahme", volume_l=Decimal("300"), taxable=True)
    TaxEntry.objects.create(booked_on="2025-12-31", kind="entnahme", volume_l=Decimal("999"), taxable=True)

    summary = tax_summary(2026)
    jan = summary["months"][0]
    assert jan["einlagerung_l"] == Decimal("200")
    assert jan["steuerpflichtig_l"] == Decimal("100")
    assert jan["steuerfrei_l"] == Decimal("50")
    assert jan["steuer_eur"] == Decimal("14.53")
    feb = summary["months"][1]
    assert feb["steuerpflichtig_l"] == Decimal("300")
    assert feb["steuer_eur"] == Decimal("43.59")
    assert summary["totals"]["steuerpflichtig_l"] == Decimal("400")
    assert summary["totals"]["steuer_eur"] == Decimal("58.12")
    assert summary["totals"]["buchungen"] == 4


def test_tax_summary_uses_entry_rate_snapshot():
    TaxEntry.objects.create(
        booked_on="2026-01-10", kind="entnahme", volume_l=Decimal("100"), taxable=True, tax_rate=Decimal("10.00")
    )
    assert tax_summary(2026)["months"][0]["steuer_eur"] == Decimal("10.00")


# ── Rechnungen ───────────────────────────────────────────────────────────────
def test_invoice_number_increments(customer):
    first = Invoice.objects.create(number=next_invoice_number(), customer=customer)
    second_number = next_invoice_number()
    assert first.number.endswith("-0001")
    assert second_number.endswith("-0002")


def test_recalculate_invoice_totals(customer):
    invoice = Invoice.objects.create(number="RE-2026-0001", customer=customer)
    InvoiceLine.objects.create(invoice=invoice, description="Keg Helles", quantity=Decimal("2"), unit_price=Decimal("100"), tax_rate=Decimal("19"))
    InvoiceLine.objects.create(invoice=invoice, description="Fass Pils", quantity=Decimal("1"), unit_price=Decimal("50"), tax_rate=Decimal("7"))
    recalculate_invoice(invoice)
    assert invoice.net_total == Decimal("250.00")
    assert invoice.tax_total == Decimal("41.50")
    assert invoice.gross_total == Decimal("291.50")


def test_invoice_from_delivery(customer, keg):
    delivery = Delivery.objects.create(customer=customer, delivered_on="2026-06-01", status="geliefert")
    DeliveryItem.objects.create(delivery=delivery, keg=keg, description="Keg Helles 30 l", quantity=1, unit="Keg",
                                unit_price=Decimal("85.00"), tax_rate=Decimal("19.00"))
    invoice = create_invoice_from_delivery(delivery)
    assert invoice.customer == customer
    assert invoice.lines.count() == 1
    assert invoice.net_total == Decimal("85.00")
    assert invoice.tax_total == Decimal("16.15")
    assert invoice.gross_total == Decimal("101.15")


def test_brew_calculated_abv(brew):
    assert brew.calculated_abv == Decimal("4.8")
    brew.fg_plato = None
    assert brew.calculated_abv is None
