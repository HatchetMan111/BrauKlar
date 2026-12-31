"""DRF-Serializer mit Validierung an der API-Grenze."""
from __future__ import annotations

from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .models import (
    AppSettings,
    Brew,
    BrewLog,
    Customer,
    Delivery,
    DeliveryItem,
    FermentationReading,
    InventoryItem,
    Invoice,
    InvoiceLine,
    Keg,
    LabelData,
    Purchase,
    Recipe,
    RecipeIngredient,
    StockMovement,
    Tank,
    TankAssignment,
    TastingNote,
    TaxEntry,
)
from .services.invoices import next_invoice_number, recalculate_invoice
from .services.kegs import fill_kegs, set_keg_status
from .services.pdf import label_defaults
from .services.settings import get_settings
from .services.stock import apply_movement, record_purchase
from .services.tanks import assign_tank
from .services.tax import entry_tax


class AppSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = AppSettings
        fields = [
            "id", "brewery_name", "street", "zip_code", "city", "phone", "email", "website",
            "tax_number", "tax_rate_per_hl", "default_tax_percent", "invoice_prefix", "notes",
        ]


class RecipeIngredientSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = RecipeIngredient
        fields = ["id", "kind", "kind_display", "name", "quantity", "unit", "note", "recipe"]
        extra_kwargs = {"recipe": {"read_only": True}}


class LabelDataSerializer(serializers.ModelSerializer):
    class Meta:
        model = LabelData
        exclude = ["recipe", "created_at", "updated_at"]


class RecipeSerializer(serializers.ModelSerializer):
    ingredients = RecipeIngredientSerializer(many=True, required=False)
    has_label = serializers.SerializerMethodField()
    brews_count = serializers.SerializerMethodField()

    class Meta:
        model = Recipe
        fields = [
            "id", "name", "style", "description", "batch_size_l", "target_og_plato", "target_fg_plato",
            "target_ibu", "target_abv", "boil_time_min", "notes", "ingredients", "has_label",
            "brews_count", "created_at", "updated_at",
        ]

    def get_has_label(self, obj) -> bool:
        return hasattr(obj, "label")

    def get_brews_count(self, obj) -> int:
        return obj.brews.count()

    def _save_ingredients(self, recipe, ingredients_data):
        recipe.ingredients.all().delete()
        for item in ingredients_data:
            RecipeIngredient.objects.create(recipe=recipe, **item)

    @transaction.atomic
    def create(self, validated_data):
        ingredients = validated_data.pop("ingredients", [])
        recipe = Recipe.objects.create(**validated_data)
        self._save_ingredients(recipe, ingredients)
        return recipe

    @transaction.atomic
    def update(self, instance, validated_data):
        ingredients = validated_data.pop("ingredients", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if ingredients is not None:
            self._save_ingredients(instance, ingredients)
        return instance


class TankSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    active_assignment = serializers.SerializerMethodField()

    class Meta:
        model = Tank
        fields = [
            "id", "name", "capacity_l", "kind", "kind_display", "location", "active", "notes",
            "active_assignment", "created_at",
        ]

    def get_active_assignment(self, obj):
        assignment = obj.assignments.filter(ended_at__isnull=True).select_related("brew", "brew__recipe").first()
        if not assignment:
            return None
        return {
            "id": assignment.id,
            "brew": assignment.brew_id,
            "brew_number": assignment.brew.brew_number,
            "recipe_name": assignment.brew.recipe.name,
            "started_at": assignment.started_at,
            "note": assignment.note,
        }


class BrewLogSerializer(serializers.ModelSerializer):
    step_display = serializers.CharField(source="get_step_display", read_only=True)
    brew_number = serializers.CharField(source="brew.brew_number", read_only=True)

    class Meta:
        model = BrewLog
        fields = ["id", "brew", "brew_number", "at", "step", "step_display", "note", "created_at"]
        extra_kwargs = {"at": {"required": False}}


class FermentationReadingSerializer(serializers.ModelSerializer):
    brew_number = serializers.CharField(source="brew.brew_number", read_only=True)

    class Meta:
        model = FermentationReading
        fields = [
            "id", "brew", "brew_number", "measured_at", "temp_c", "gravity_plato", "ph", "note", "created_at",
        ]
        extra_kwargs = {"measured_at": {"required": False}}

    def validate(self, attrs):
        temp = attrs.get("temp_c", getattr(self.instance, "temp_c", None))
        gravity = attrs.get("gravity_plato", getattr(self.instance, "gravity_plato", None))
        ph = attrs.get("ph", getattr(self.instance, "ph", None))
        if temp is None and gravity is None and ph is None:
            raise serializers.ValidationError(
                "Bitte mindestens einen Messwert eintragen: Temperatur, Spindelwert oder pH-Wert."
            )
        return attrs


class BrewSerializer(serializers.ModelSerializer):
    recipe_name = serializers.CharField(source="recipe.name", read_only=True)
    recipe_style = serializers.CharField(source="recipe.style", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    calculated_abv = serializers.DecimalField(max_digits=4, decimal_places=1, read_only=True)
    active_tank = serializers.SerializerMethodField()
    readings_count = serializers.SerializerMethodField()
    kegs_count = serializers.SerializerMethodField()
    latest_reading = serializers.SerializerMethodField()

    class Meta:
        model = Brew
        fields = [
            "id", "brew_number", "recipe", "recipe_name", "recipe_style", "brewed_on", "status",
            "status_display", "volume_l", "og_plato", "fg_plato", "calculated_abv", "notes",
            "active_tank", "readings_count", "kegs_count", "latest_reading", "created_at", "updated_at",
        ]

    def _active_assignment(self, obj):
        return obj.tank_assignments.filter(ended_at__isnull=True).select_related("tank").first()

    def get_active_tank(self, obj):
        assignment = self._active_assignment(obj)
        if not assignment:
            return None
        return {
            "id": assignment.id,
            "tank": assignment.tank_id,
            "tank_name": assignment.tank.name,
            "started_at": assignment.started_at,
        }

    def get_readings_count(self, obj) -> int:
        return obj.readings.count()

    def get_kegs_count(self, obj) -> int:
        return obj.kegs.count()

    def get_latest_reading(self, obj):
        reading = obj.readings.order_by("-measured_at", "-id").first()
        if not reading:
            return None
        return FermentationReadingSerializer(reading).data


class TankAssignmentSerializer(serializers.ModelSerializer):
    tank_name = serializers.CharField(source="tank.name", read_only=True)
    brew_number = serializers.CharField(source="brew.brew_number", read_only=True)
    recipe_name = serializers.CharField(source="brew.recipe.name", read_only=True)
    is_active = serializers.BooleanField(read_only=True)

    class Meta:
        model = TankAssignment
        fields = [
            "id", "tank", "tank_name", "brew", "brew_number", "recipe_name", "started_at",
            "ended_at", "is_active", "note", "created_at",
        ]
        read_only_fields = ["started_at", "ended_at"]

    def create(self, validated_data):
        try:
            return assign_tank(
                tank=validated_data["tank"], brew=validated_data["brew"], note=validated_data.get("note", "")
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": "; ".join(exc.messages)}) from exc


class InventoryItemSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(source="get_category_display", read_only=True)
    low_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = InventoryItem
        fields = [
            "id", "name", "category", "category_display", "unit", "stock_quantity", "reorder_level",
            "supplier", "notes", "low_stock", "created_at", "updated_at",
        ]
        read_only_fields = ["stock_quantity"]

    def create(self, validated_data):
        initial_stock = self.initial_data.get("stock_quantity")
        try:
            initial_stock = Decimal(str(initial_stock)) if initial_stock not in (None, "") else Decimal("0")
        except Exception as exc:  # noqa: BLE001
            raise serializers.ValidationError({"stock_quantity": "Bitte eine gültige Zahl eingeben."}) from exc
        if initial_stock < 0:
            raise serializers.ValidationError({"stock_quantity": "Der Anfangsbestand darf nicht negativ sein."})
        with transaction.atomic():
            item = InventoryItem.objects.create(**validated_data)
            if initial_stock > 0:
                apply_movement(item=item, kind="zugang", quantity=initial_stock, note="Anfangsbestand")
                item.refresh_from_db()
        return item


class PurchaseSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.name", read_only=True)
    item_unit = serializers.CharField(source="item.unit", read_only=True)

    class Meta:
        model = Purchase
        fields = [
            "id", "item", "item_name", "item_unit", "purchased_on", "quantity", "unit_price",
            "supplier", "lot_number", "best_before", "note", "created_at",
        ]
        extra_kwargs = {"purchased_on": {"required": False}}

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("Die Einkaufsmenge muss größer als 0 sein.")
        return value

    def create(self, validated_data):
        try:
            return record_purchase(**validated_data)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": "; ".join(exc.messages)}) from exc


class StockMovementSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.name", read_only=True)
    item_unit = serializers.CharField(source="item.unit", read_only=True)
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    brew_number = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = [
            "id", "item", "item_name", "item_unit", "moved_on", "kind", "kind_display", "quantity",
            "brew", "brew_number", "note", "created_at",
        ]
        extra_kwargs = {"moved_on": {"required": False}}

    def get_brew_number(self, obj):
        return obj.brew.brew_number if obj.brew_id else None

    def create(self, validated_data):
        try:
            return apply_movement(**validated_data)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": "; ".join(exc.messages)}) from exc


class KegSerializer(serializers.ModelSerializer):
    brew_number = serializers.CharField(source="brew.brew_number", read_only=True)
    recipe_name = serializers.CharField(source="brew.recipe.name", read_only=True)
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    trace_path = serializers.SerializerMethodField()

    class Meta:
        model = Keg
        fields = [
            "id", "brew", "brew_number", "recipe_name", "code", "kind", "kind_display", "capacity_l",
            "filled_at", "status", "status_display", "token", "trace_path", "note", "created_at", "updated_at",
        ]
        read_only_fields = ["token"]
        extra_kwargs = {"code": {"required": False}, "filled_at": {"required": False}}

    def get_trace_path(self, obj) -> str:
        return f"/trace/{obj.token}"

    def create(self, validated_data):
        if not validated_data.get("code"):
            from .services.kegs import next_keg_code

            validated_data["code"] = next_keg_code(validated_data.get("kind", "keg"))
        return super().create(validated_data)


class KegFillSerializer(serializers.Serializer):
    brew = serializers.PrimaryKeyRelatedField(queryset=Brew.objects.all())
    count = serializers.IntegerField(min_value=1, max_value=500)
    capacity_l = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0.01"))
    kind = serializers.ChoiceField(choices=[c[0] for c in Keg.KIND_CHOICES], default="keg")
    filled_at = serializers.DateField(required=False)
    note = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")

    def create(self, validated_data):
        try:
            kegs = fill_kegs(**validated_data)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": "; ".join(exc.messages)}) from exc
        return kegs


class KegStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=[c[0] for c in Keg.STATUS_CHOICES])


class TaxEntrySerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    brew_number = serializers.SerializerMethodField()
    tax_eur = serializers.SerializerMethodField()

    class Meta:
        model = TaxEntry
        fields = [
            "id", "booked_on", "kind", "kind_display", "volume_l", "taxable", "tax_rate", "brew",
            "brew_number", "note", "tax_eur", "created_at", "updated_at",
        ]
        extra_kwargs = {"booked_on": {"required": False}, "taxable": {"required": False}}

    def get_brew_number(self, obj):
        return obj.brew.brew_number if obj.brew_id else None

    def get_tax_eur(self, obj):
        tax = entry_tax(obj, get_settings().tax_rate_per_hl)
        return f"{tax:.2f}"

    def validate_volume_l(self, value):
        if value <= 0:
            raise serializers.ValidationError("Die Menge muss größer als 0 sein.")
        return value

    def create(self, validated_data):
        if "taxable" not in validated_data:
            validated_data["taxable"] = TaxEntry.KIND_DEFAULT_TAXABLE.get(validated_data.get("kind"), True)
        return super().create(validated_data)


class CustomerSerializer(serializers.ModelSerializer):
    address_block = serializers.CharField(read_only=True)

    class Meta:
        model = Customer
        fields = [
            "id", "name", "contact_person", "street", "zip_code", "city", "email", "phone",
            "notes", "address_block", "created_at",
        ]


class DeliveryItemSerializer(serializers.ModelSerializer):
    keg_code = serializers.SerializerMethodField()
    line_net = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = DeliveryItem
        fields = [
            "id", "keg", "keg_code", "description", "quantity", "unit", "unit_price", "tax_rate", "line_net",
        ]
        extra_kwargs = {"keg": {"required": False, "allow_null": True}}

    def get_keg_code(self, obj):
        return obj.keg.code if obj.keg_id else None

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("Die Menge muss größer als 0 sein.")
        return value


class DeliverySerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    items = DeliveryItemSerializer(many=True)
    invoices = serializers.SerializerMethodField()

    class Meta:
        model = Delivery
        fields = [
            "id", "customer", "customer_name", "delivered_on", "status", "status_display", "note",
            "items", "invoices", "created_at",
        ]
        extra_kwargs = {"delivered_on": {"required": False}}

    def get_invoices(self, obj):
        return [{"id": inv.id, "number": inv.number, "status": inv.status} for inv in obj.invoices.all()]

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("Bitte mindestens eine Position angeben.")
        return value

    def _apply_status_to_kegs(self, delivery):
        if delivery.status != "geliefert":
            return
        for item in delivery.items.select_related("keg").filter(keg__isnull=False):
            if item.keg.status == "voll":
                set_keg_status(item.keg, "zugestellt")

    def _save_items(self, delivery, items_data):
        delivery.items.all().delete()
        for item in items_data:
            DeliveryItem.objects.create(delivery=delivery, **item)

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("items", [])
        delivery = Delivery.objects.create(**validated_data)
        self._save_items(delivery, items)
        self._apply_status_to_kegs(delivery)
        return delivery

    @transaction.atomic
    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if items is not None:
            self._save_items(instance, items)
        self._apply_status_to_kegs(instance)
        return instance


class InvoiceLineSerializer(serializers.ModelSerializer):
    line_net = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    line_tax = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    line_gross = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = InvoiceLine
        fields = ["id", "description", "quantity", "unit", "unit_price", "tax_rate", "line_net", "line_tax", "line_gross"]

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("Die Menge muss größer als 0 sein.")
        return value


class InvoiceSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    lines = InvoiceLineSerializer(many=True, required=False)
    delivery_date = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id", "number", "customer", "customer_name", "issued_on", "due_on", "status",
            "status_display", "delivery", "delivery_date", "note", "lines", "net_total", "tax_total",
            "gross_total", "created_at",
        ]
        read_only_fields = ["number", "net_total", "tax_total", "gross_total"]
        extra_kwargs = {"issued_on": {"required": False}, "status": {"required": False}}

    def get_delivery_date(self, obj):
        return obj.delivery.delivered_on if obj.delivery_id else None

    def validate_lines(self, value):
        if not value:
            raise serializers.ValidationError("Bitte mindestens eine Position angeben.")
        return value

    def _save_lines(self, invoice, lines_data):
        invoice.lines.all().delete()
        for line in lines_data:
            InvoiceLine.objects.create(invoice=invoice, **line)
        recalculate_invoice(invoice)

    @transaction.atomic
    def create(self, validated_data):
        lines = validated_data.pop("lines", [])
        if not validated_data.get("number"):
            validated_data["number"] = next_invoice_number(validated_data.get("issued_on"))
        invoice = Invoice.objects.create(**validated_data)
        self._save_lines(invoice, lines)
        return invoice

    @transaction.atomic
    def update(self, instance, validated_data):
        lines = validated_data.pop("lines", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if lines is not None:
            self._save_lines(instance, lines)
        return instance


class TastingNoteSerializer(serializers.ModelSerializer):
    brew_number = serializers.SerializerMethodField()

    class Meta:
        model = TastingNote
        fields = [
            "id", "brew", "brew_number", "title", "tasted_on", "aroma", "appearance", "taste",
            "finish", "score", "note", "created_at",
        ]
        extra_kwargs = {"tasted_on": {"required": False}}

    def get_brew_number(self, obj):
        return obj.brew.brew_number if obj.brew_id else None


def recipe_label_payload(recipe: Recipe) -> dict:
    """Etikettendaten inkl. Vorgaben aus Rezept/Betriebsdaten (ohne Datensatz anzulegen)."""
    settings = get_settings()
    defaults = label_defaults(recipe)
    if not defaults["manufacturer_name"]:
        defaults["manufacturer_name"] = settings.brewery_name
    if not defaults["manufacturer_address"]:
        defaults["manufacturer_address"] = "\n".join(
            line for line in [settings.street, f"{settings.zip_code} {settings.city}".strip()] if line.strip()
        )
    return defaults
