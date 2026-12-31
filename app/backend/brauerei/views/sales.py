"""Kunden, Lieferungen und Rechnungen."""
from __future__ import annotations

from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import Customer, Delivery, Invoice
from ..serializers import CustomerSerializer, DeliverySerializer, InvoiceSerializer
from ..services.invoices import create_invoice_from_delivery
from .base import ExportModelViewSet


class CustomerViewSet(ExportModelViewSet):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    csv_filename = "kunden"
    csv_columns = [
        ("Name", "name"),
        ("Ansprechpartner", "contact_person"),
        ("Straße", "street"),
        ("PLZ", "zip_code"),
        ("Ort", "city"),
        ("E-Mail", "email"),
        ("Telefon", "phone"),
        ("Notizen", "notes"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("q"):
            qs = qs.filter(name__icontains=self.request.query_params["q"])
        return qs

    def destroy(self, request, *args, **kwargs):
        customer = self.get_object()
        if customer.deliveries.exists() or customer.invoices.exists():
            return Response(
                {"detail": "Dieser Kunde hat Lieferungen oder Rechnungen und kann nicht gelöscht werden."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


class DeliveryViewSet(ExportModelViewSet):
    queryset = Delivery.objects.select_related("customer").prefetch_related("items__keg", "invoices").all()
    serializer_class = DeliverySerializer
    csv_filename = "lieferungen"
    csv_columns = [
        ("Datum", "delivered_on"),
        ("Kunde", lambda o: o.customer.name),
        ("Status", lambda o: o.get_status_display()),
        ("Positionen", lambda o: "; ".join(f"{i.quantity} {i.unit} {i.description}" for i in o.items.all())),
        ("Notiz", "note"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("customer"):
            qs = qs.filter(customer_id=params["customer"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        return qs

    @action(detail=True, methods=["post"], url_path="invoice")
    def create_invoice(self, request, pk=None):
        delivery = self.get_object()
        existing = delivery.invoices.exclude(status="storniert").first()
        if existing:
            return Response(
                {"detail": f"Für diese Lieferung existiert bereits die Rechnung {existing.number}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not delivery.items.exists():
            return Response(
                {"detail": "Die Lieferung hat keine Positionen – bitte zuerst Positionen ergänzen."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        invoice = create_invoice_from_delivery(delivery)
        return Response(InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED)


class InvoiceViewSet(ExportModelViewSet):
    queryset = Invoice.objects.select_related("customer", "delivery").prefetch_related("lines").all()
    serializer_class = InvoiceSerializer
    csv_filename = "rechnungen"
    csv_columns = [
        ("Nummer", "number"),
        ("Kunde", lambda o: o.customer.name),
        ("Datum", "issued_on"),
        ("Fällig", "due_on"),
        ("Status", lambda o: o.get_status_display()),
        ("Netto (€)", "net_total"),
        ("Umsatzsteuer (€)", "tax_total"),
        ("Brutto (€)", "gross_total"),
    ]

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("customer"):
            qs = qs.filter(customer_id=params["customer"])
        if params.get("year"):
            qs = qs.filter(issued_on__year=params["year"])
        return qs

    def destroy(self, request, *args, **kwargs):
        invoice = self.get_object()
        if invoice.status == "bezahlt":
            return Response(
                {"detail": "Bezahlte Rechnungen können nicht gelöscht werden. Status ggf. auf „Storniert“ setzen."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="pay")
    def pay(self, request, pk=None):
        invoice = self.get_object()
        if invoice.status == "storniert":
            return Response({"detail": "Eine stornierte Rechnung kann nicht bezahlt werden."}, status=400)
        invoice.status = "bezahlt"
        invoice.save(update_fields=["status", "updated_at"])
        return Response(self.get_serializer(invoice).data)
