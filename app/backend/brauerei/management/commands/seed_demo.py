"""Legt fiktive Demo-Daten für BrauKlar an (oder entfernt sie wieder).

Alle Demo-Datensätze tragen in Notiz/Name den Hinweis „[Demo]", damit sie in
der UI klar als Beispieldaten erkennbar sind und mit `--clear` sicher entfernt
werden können. Die Brauerei „Talbräu Musterstadt“ und alle Personen sind frei
erfunden.
"""
from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from brauerei.models import (
    Brew,
    BrewLog,
    Customer,
    Delivery,
    DeliveryItem,
    FermentationReading,
    InventoryItem,
    Invoice,
    Keg,
    LabelData,
    Purchase,
    Recipe,
    RecipeIngredient,
    Tank,
    TastingNote,
    TaxEntry,
)
from brauerei.services.invoices import create_invoice_from_delivery
from brauerei.services.kegs import fill_kegs, set_keg_status
from brauerei.services.settings import get_settings
from brauerei.services.stock import apply_movement, record_purchase
from brauerei.services.tanks import assign_tank

MARK = "[Demo]"
DEMO_RECIPES = ["Helles Talbier", "Pilsener Talquell", "Weizen Talgold"]
DEMO_TANKS = ["Gärtank 1", "Lagertank 2", "Gärtank 2"]
DEMO_ITEMS = ["Pilsener Malz", "Münchner Malz", "Weizenmalz", "Hallertauer Hopfen", "Tettnanger Hopfen", "Brauhefe"]
DEMO_BREWS = ["S-2026-001", "S-2026-002", "S-2026-003"]
DEMO_CUSTOMER = "Gasthaus Zur Sonne (Demo)"


class Command(BaseCommand):
    help = "Fiktive Demo-Daten für BrauKlar anlegen oder mit --clear entfernen."

    def add_arguments(self, parser):
        parser.add_argument("--clear", action="store_true", help="Nur Demo-Datensätze entfernen")

    def handle(self, *args, **options):
        if options["clear"]:
            self._clear()
        else:
            self._seed()

    # ── Demo anlegen ────────────────────────────────────────────────────────
    @transaction.atomic
    def _seed(self):
        today = timezone.localdate()
        settings = get_settings()
        if settings.brewery_name == "Meine Brauerei":
            settings.brewery_name = "Talbräu Musterstadt"
            settings.street = "Brauweg 7"
            settings.zip_code = "12345"
            settings.city = "Musterstadt"
            settings.tax_number = "DEMO/123/45678"
            settings.save()

        recipes = {}
        recipe_specs = [
            ("Helles Talbier", "Helles", 20, "12.0", "2.5", "20", "5.0", 60, "Feinherbes Helles mit dezenter Hopfennote."),
            ("Pilsener Talquell", "Pils", 20, "11.5", "2.3", "32", "4.8", 60, "Klar und frisch, betont hopfig."),
            ("Weizen Talgold", "Weizen", 15, "12.5", "3.0", "14", "5.2", 60, "Hefeweizen mit feiner Bananennote."),
        ]
        for name, style, batch, og, fg, ibu, abv, boil, desc in recipe_specs:
            recipe, created = Recipe.objects.get_or_create(
                name=name,
                defaults={
                    "style": style, "batch_size_l": Decimal(batch), "target_og_plato": Decimal(og),
                    "target_fg_plato": Decimal(fg), "target_ibu": Decimal(ibu), "target_abv": Decimal(abv),
                    "boil_time_min": boil, "description": desc,
                },
            )
            recipes[name] = recipe
            if created:
                ingredients = {
                    "Helles Talbier": [
                        ("malz", "Pilsener Malz", "4.0", "kg"), ("malz", "Münchner Malz", "0.5", "kg"),
                        ("hopfen", "Hallertauer Mittelfrüh", "35", "g"), ("hefe", "W34/70 Trockenhefe", "1", "Stk"),
                    ],
                    "Pilsener Talquell": [
                        ("malz", "Pilsener Malz", "4.2", "kg"), ("hopfen", "Tettnanger", "55", "g"),
                        ("hefe", "W34/70 Trockenhefe", "1", "Stk"),
                    ],
                    "Weizen Talgold": [
                        ("malz", "Weizenmalz", "3.5", "kg"), ("malz", "Pilsener Malz", "1.5", "kg"),
                        ("hopfen", "Hallertauer Mittelfrüh", "20", "g"), ("hefe", "Hefeweizen Hefe", "1", "Stk"),
                    ],
                }[name]
                for kind, ing_name, quantity, unit in ingredients:
                    RecipeIngredient.objects.create(
                        recipe=recipe, kind=kind, name=ing_name, quantity=Decimal(quantity), unit=unit
                    )

        helles = recipes["Helles Talbier"]
        if not hasattr(helles, "label"):
            LabelData.objects.create(
                recipe=helles, product_name="Talbräu Helles", beer_style="Helles", alcohol_percent=Decimal("5.0"),
                original_gravity=Decimal("12.0"), net_volume_ml=500, best_before_months=6,
                lot_number="L-2026-07", manufacturer_name="Talbräu Musterstadt",
                manufacturer_address="Brauweg 7\n12345 Musterstadt",
            )

        tanks = {}
        for name, capacity, kind in [("Gärtank 1", 50, "gaertank"), ("Lagertank 2", 100, "lagertank"), ("Gärtank 2", 50, "gaertank")]:
            tank, _ = Tank.objects.get_or_create(name=name, defaults={"capacity_l": Decimal(capacity), "kind": kind})
            tanks[name] = tank

        brews = {}
        brew_specs = [
            ("S-2026-001", "Helles Talbier", today - timedelta(days=10), "gaert", "20.0", "12.1", "3.1"),
            ("S-2026-002", "Pilsener Talquell", today - timedelta(days=21), "reift", "20.0", "11.4", "2.4"),
            ("S-2026-003", "Weizen Talgold", today - timedelta(days=30), "abgefuellt", "15.0", "12.5", "3.0"),
        ]
        for number, recipe_name, brewed_on, status, volume, og, fg in brew_specs:
            brew, created = Brew.objects.get_or_create(
                brew_number=number,
                defaults={
                    "recipe": recipes[recipe_name], "brewed_on": brewed_on, "status": status,
                    "volume_l": Decimal(volume), "og_plato": Decimal(og), "fg_plato": Decimal(fg),
                    "notes": f"Demo-Sud für die UI-Vorschau {MARK}",
                },
            )
            brews[number] = brew
            if created:
                if number == "S-2026-001":
                    assign_tank(tank=tanks["Gärtank 1"], brew=brew, note=f"Gärung {MARK}")
                    FermentationReading.objects.create(brew=brew, measured_at=timezone.now() - timedelta(days=8), temp_c=Decimal("19.5"), gravity_plato=Decimal("11.0"), note=f"Angestellt {MARK}")
                    FermentationReading.objects.create(brew=brew, measured_at=timezone.now() - timedelta(days=5), temp_c=Decimal("18.8"), gravity_plato=Decimal("8.4"), note=f"Hauptgärung {MARK}")
                    FermentationReading.objects.create(brew=brew, measured_at=timezone.now() - timedelta(days=2), temp_c=Decimal("18.2"), gravity_plato=Decimal("5.2"), ph=Decimal("4.4"), note=f"Spindel gezogen {MARK}")
                    BrewLog.objects.create(brew=brew, at=timezone.now() - timedelta(days=10, hours=-2), step="maischen", note=f"Einmaischen bei 63 °C {MARK}")
                    BrewLog.objects.create(brew=brew, at=timezone.now() - timedelta(days=10, hours=-1), step="kochen", note=f"Hopfengabe 60 min: 25 g Hallertauer {MARK}")
                    BrewLog.objects.create(brew=brew, at=timezone.now() - timedelta(days=10), step="kuehlen", note=f"Auf 18 °C gekühlt, Hefe angestellt {MARK}")
                elif number == "S-2026-002":
                    assign_tank(tank=tanks["Lagertank 2"], brew=brew, note=f"Reifung {MARK}")
                    FermentationReading.objects.create(brew=brew, measured_at=timezone.now() - timedelta(days=6), temp_c=Decimal("14.0"), gravity_plato=Decimal("3.2"), note=f"Reifung {MARK}")
                else:
                    brew.status = status
            if not brew.tank_assignments.exists() and number in ("S-2026-001", "S-2026-002"):
                assign_tank(tank=tanks["Gärtank 1" if number == "S-2026-001" else "Lagertank 2"], brew=brew, note=f"Gärung {MARK}")

        item_specs = [
            ("Pilsener Malz", "malz", "kg", "120", "40", "Malzwerk Musterstadt"),
            ("Münchner Malz", "malz", "kg", "25", "10", "Malzwerk Musterstadt"),
            ("Weizenmalz", "malz", "kg", "30", "10", "Malzwerk Musterstadt"),
            ("Hallertauer Hopfen", "hopfen", "kg", "1.2", "2", "Hopfenhandel Musterstadt"),
            ("Tettnanger Hopfen", "hopfen", "kg", "2.4", "1", "Hopfenhandel Musterstadt"),
            ("Brauhefe", "hefe", "Stk", "8", "3", "Hefekontor Musterstadt"),
        ]
        items = {}
        for name, category, unit, stock, reorder, supplier in item_specs:
            item, created = InventoryItem.objects.get_or_create(
                name=name, defaults={"category": category, "unit": unit, "stock_quantity": Decimal("0"), "reorder_level": Decimal(reorder), "supplier": supplier},
            )
            items[name] = item
            if created:
                apply_movement(item=item, kind="zugang", quantity=Decimal(stock), note=f"Anfangsbestand {MARK}")

        malt = items["Pilsener Malz"]
        if not malt.purchases.filter(note__contains=MARK).exists():
            record_purchase(
                item=malt, quantity=Decimal("50"), unit_price=Decimal("62.00"), supplier="Malzwerk Musterstadt",
                lot_number="M-2026-14", note=f"Nachbestellung {MARK}",
            )
        if not malt.movements.filter(brew=brews["S-2026-001"]).exists():
            apply_movement(item=malt, kind="entnahme", quantity=Decimal("4.0"), brew=brews["S-2026-001"], note=f"Einmaischen S-2026-001 {MARK}")

        kegs = list(Keg.objects.filter(note__contains=MARK))
        if not kegs:
            kegs = fill_kegs(brew=brews["S-2026-003"], count=6, capacity_l=Decimal("30"), kind="keg", filled_at=today - timedelta(days=14), note=f"Abfüllung S-2026-003 {MARK}")
            set_keg_status(kegs[0], "zugestellt")
            set_keg_status(kegs[1], "zugestellt")
            set_keg_status(kegs[2], "leer")
        kegs = list(Keg.objects.filter(note__contains=MARK).order_by("code"))

        customer, _ = Customer.objects.get_or_create(
            name=DEMO_CUSTOMER,
            defaults={
                "contact_person": "Wirtschaftsleitung", "street": "Dorfplatz 1", "zip_code": "12345",
                "city": "Musterstadt", "phone": "01234 56789", "email": "sonne@example.invalid",
                "notes": f"Fiktiver Demo-Kunde {MARK}",
            },
        )
        delivery = Delivery.objects.filter(note__contains=MARK).first()
        if delivery is None and kegs:
            delivery = Delivery.objects.create(customer=customer, delivered_on=today - timedelta(days=12), status="geliefert", note=f"Demo-Lieferung {MARK}")
            DeliveryItem.objects.create(delivery=delivery, keg=kegs[0], description="Keg Weizen Talgold 30 l", quantity=Decimal("1"), unit="Keg", unit_price=Decimal("85.00"), tax_rate=Decimal("19.00"))
            DeliveryItem.objects.create(delivery=delivery, description="Pfandrückgabe Leergut", quantity=Decimal("1"), unit="Stk", unit_price=Decimal("15.00"), tax_rate=Decimal("19.00"))
        if delivery is not None and not delivery.invoices.exists():
            invoice = create_invoice_from_delivery(delivery)
            invoice.note = f"Rechnung zur Demo-Lieferung {MARK}"
            invoice.save(update_fields=["note"])

        tax_specs = [
            (today - timedelta(days=30), "einlagerung", "15.00", False, "Einlagerung S-2026-003"),
            (today - timedelta(days=12), "entnahme", "30.00", True, "Auslieferung Gasthaus Zur Sonne"),
            (today - timedelta(days=6), "entnahme", "30.00", True, "Fasslieferung Wochenmarkt"),
            (today - timedelta(days=3), "ausfuhr", "10.00", False, "Verkostungsmuster Export"),
        ]
        for booked_on, kind, volume, taxable, note in tax_specs:
            TaxEntry.objects.get_or_create(
                booked_on=booked_on, kind=kind, volume_l=Decimal(volume), note=f"{note} {MARK}",
                defaults={"taxable": taxable, "brew": brews["S-2026-003"]},
            )

        TastingNote.objects.get_or_create(
            title="Weizen Talgold – Verkostung",
            defaults={
                "brew": brews["S-2026-003"], "tasted_on": today - timedelta(days=8), "score": 4,
                "aroma": "Banane, Nelke, dezente Zitrusnote",
                "appearance": "Goldgelb, naturtrüb, feinporiger Schaum",
                "taste": "Malzig-süß, ausgewogen, angenehme Kohlensäure",
                "finish": "Mild und rund", "note": f"Demo-Verkostungsnotiz {MARK}",
            },
        )

        self.stdout.write(self.style.SUCCESS(
            "Demo-Daten angelegt: 3 Rezepte, 3 Sude, 3 Tanks, 6 Rohstoffe, 6 Gebinde, 1 Kunde, 1 Lieferung, 1 Rechnung, "
            "4 Biersteuerbuchungen, 1 Verkostung – alle mit „[Demo]“ gekennzeichnet."
        ))

    # ── Demo entfernen ──────────────────────────────────────────────────────
    @transaction.atomic
    def _clear(self):
        demo_deliveries = Delivery.objects.filter(note__contains=MARK)
        Invoice.objects.filter(delivery__in=demo_deliveries).delete()
        demo_deliveries.delete()
        Keg.objects.filter(note__contains=MARK).delete()
        TastingNote.objects.filter(note__contains=MARK).delete()
        TaxEntry.objects.filter(note__contains=MARK).delete()
        Brew.objects.filter(notes__contains=MARK).delete()
        for name in DEMO_RECIPES:
            Recipe.objects.filter(name=name, brews__isnull=True).delete()
        for name in DEMO_TANKS:
            Tank.objects.filter(name=name, assignments__isnull=True).delete()
        Purchase.objects.filter(note__contains=MARK).delete()
        for name in DEMO_ITEMS:
            for item in InventoryItem.objects.filter(name=name):
                if not item.purchases.exists():
                    item.delete()
        Customer.objects.filter(name=DEMO_CUSTOMER, deliveries__isnull=True, invoices__isnull=True).delete()
        self.stdout.write(self.style.SUCCESS("Demo-Daten entfernt (übrige Daten bleiben unberührt)."))
