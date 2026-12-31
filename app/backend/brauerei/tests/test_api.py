from decimal import Decimal

import pytest
from django.test import override_settings
from rest_framework.test import APIClient

from brauerei.models import Brew, InventoryItem, StockMovement, TaxEntry

pytestmark = pytest.mark.django_db


# ── Health / Auth ────────────────────────────────────────────────────────────
def test_health_is_public(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_api_requires_login(client):
    assert client.get("/api/recipes/").status_code in (401, 403)


def test_me_sets_csrf_cookie_and_reports_anonymous(client):
    response = client.get("/api/auth/me/")
    assert response.status_code == 200
    assert response.json()["authenticated"] is False
    assert "csrftoken" in response.cookies


def test_login_wrong_password(client, admin_user):
    response = client.post("/api/auth/login/", {"username": "admin", "password": "falsch"}, format="json")
    assert response.status_code == 400
    assert "falsch" in response.json()["detail"]


def test_login_logout_flow(client, admin_user):
    response = client.post("/api/auth/login/", {"username": "admin", "password": "SehrSicheresPasswort123"}, format="json")
    assert response.status_code == 200
    assert response.json()["authenticated"] is True
    assert client.get("/api/auth/me/").json()["authenticated"] is True

    assert client.post("/api/auth/logout/").status_code == 200
    assert client.get("/api/auth/me/").json()["authenticated"] is False


def test_change_password_flow(auth_client, admin_user, client):
    url = "/api/auth/change-password/"
    bad = auth_client.post(url, {"current_password": "falsch", "new_password": "NochSichereresPasswort456"}, format="json")
    assert bad.status_code == 400
    weak = auth_client.post(url, {"current_password": "SehrSicheresPasswort123", "new_password": "12345"}, format="json")
    assert weak.status_code == 400
    ok = auth_client.post(url, {"current_password": "SehrSicheresPasswort123", "new_password": "NochSichereresPasswort456"}, format="json")
    assert ok.status_code == 200
    admin_user.refresh_from_db()
    assert admin_user.check_password("NochSichereresPasswort456")


# ── Rezepte & Etiketten ──────────────────────────────────────────────────────
def test_recipe_crud_with_ingredients(auth_client):
    payload = {
        "name": "Helles Talbier",
        "style": "Helles",
        "batch_size_l": "20.0",
        "target_og_plato": "12.0",
        "ingredients": [
            {"kind": "malz", "name": "Pilsener Malz", "quantity": "4.2", "unit": "kg"},
            {"kind": "hopfen", "name": "Hallertauer", "quantity": "35", "unit": "g"},
        ],
    }
    created = auth_client.post("/api/recipes/", payload, format="json")
    assert created.status_code == 201, created.content
    data = created.json()
    assert len(data["ingredients"]) == 2
    assert data["has_label"] is False

    recipe_id = data["id"]
    updated = auth_client.put(
        f"/api/recipes/{recipe_id}/",
        {**payload, "name": "Helles Talbier v2", "ingredients": [{"kind": "malz", "name": "Wiener Malz", "quantity": "4", "unit": "kg"}]},
        format="json",
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Helles Talbier v2"
    assert len(updated.json()["ingredients"]) == 1

    assert auth_client.delete(f"/api/recipes/{recipe_id}/").status_code == 204


def test_recipe_csv_export(auth_client, recipe):
    response = auth_client.get("/api/recipes/?export=csv")
    assert response.status_code == 200
    assert response["Content-Type"].startswith("text/csv")
    body = response.content.decode("utf-8-sig")
    assert body.startswith("Name;Biersorte;")
    assert "Helles Talbier" in body


def test_label_get_put_and_pdf(auth_client, recipe):
    get = auth_client.get(f"/api/recipes/{recipe.id}/label/")
    assert get.status_code == 200
    assert get.json()["product_name"] == recipe.name
    assert get.json()["ingredients_text"]

    put = auth_client.put(
        f"/api/recipes/{recipe.id}/label/",
        {"product_name": "Talbräu Helles", "net_volume_ml": 500, "alcohol_percent": "5.0", "lot_number": "L-2026-01"},
        format="json",
    )
    assert put.status_code == 200
    assert put.json()["product_name"] == "Talbräu Helles"
    recipe.refresh_from_db()
    assert recipe.label.lot_number == "L-2026-01"

    pdf = auth_client.get(f"/api/recipes/{recipe.id}/label.pdf")
    assert pdf.status_code == 200
    assert pdf["Content-Type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")


# ── Sude, Protokoll, Gärung ──────────────────────────────────────────────────
def test_brew_crud_filter_and_protocol_pdf(auth_client, recipe):
    created = auth_client.post(
        "/api/brews/",
        {"brew_number": "S-2026-010", "recipe": recipe.id, "brewed_on": "2026-06-01", "status": "gebraut", "og_plato": "12.0"},
        format="json",
    )
    assert created.status_code == 201, created.content
    brew_id = created.json()["id"]
    assert auth_client.get("/api/brews/?status=gebraut").json()[0]["brew_number"] == "S-2026-010"

    pdf = auth_client.get(f"/api/brews/{brew_id}/protocol.pdf")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")


def test_brew_log_and_reading_api(auth_client, brew):
    log = auth_client.post("/api/brew-logs/", {"brew": brew.id, "step": "kochen", "note": "Hopfengabe 60 min"}, format="json")
    assert log.status_code == 201, log.content
    assert log.json()["brew_number"] == brew.brew_number

    reading = auth_client.post(
        "/api/fermentation-readings/",
        {"brew": brew.id, "temp_c": "18.5", "gravity_plato": "5.2", "note": "Spindel"},
        format="json",
    )
    assert reading.status_code == 201, reading.content
    assert auth_client.get(f"/api/fermentation-readings/?brew={brew.id}").json()[0]["gravity_plato"] == "5.20"

    empty = auth_client.post("/api/fermentation-readings/", {"brew": brew.id, "note": "nur Notiz"}, format="json")
    assert empty.status_code == 400


def test_tank_assignment_api(auth_client, tank, brew, recipe):
    other_brew = Brew.objects.create(brew_number="S-2026-020", recipe=recipe, status="gaert")
    first = auth_client.post("/api/tank-assignments/", {"tank": tank.id, "brew": brew.id}, format="json")
    assert first.status_code == 201, first.content
    second = auth_client.post("/api/tank-assignments/", {"tank": tank.id, "brew": other_brew.id}, format="json")
    assert second.status_code == 201
    active = auth_client.get("/api/tank-assignments/?active=1").json()
    assert len(active) == 1
    assert active[0]["brew_number"] == "S-2026-020"

    ended = auth_client.post(f"/api/tank-assignments/{second.json()['id']}/end/")
    assert ended.status_code == 200
    assert ended.json()["ended_at"] is not None
    assert auth_client.post(f"/api/tank-assignments/{second.json()['id']}/end/").status_code == 400


# ── Rohstoffe ────────────────────────────────────────────────────────────────
def test_inventory_initial_stock_and_movement(auth_client):
    created = auth_client.post(
        "/api/inventory-items/",
        {"name": "Cascade Hopfen", "category": "hopfen", "unit": "kg", "stock_quantity": "12.5", "reorder_level": "5"},
        format="json",
    )
    assert created.status_code == 201, created.content
    item = created.json()
    assert item["stock_quantity"] == "12.500"
    movement = StockMovement.objects.get(item_id=item["id"])
    assert movement.kind == "zugang"
    assert movement.note == "Anfangsbestand"

    moved = auth_client.post(
        "/api/stock-movements/", {"item": item["id"], "kind": "entnahme", "quantity": "2.5", "note": "Sud"}, format="json"
    )
    assert moved.status_code == 201, moved.content
    assert auth_client.get("/api/inventory-items/?low_stock=1").json() == []

    too_much = auth_client.post(
        "/api/stock-movements/", {"item": item["id"], "kind": "entnahme", "quantity": "999"}, format="json"
    )
    assert too_much.status_code == 400
    assert "Nicht genug Bestand" in too_much.json()["detail"]


def test_purchase_adds_stock_and_is_immutable(auth_client, item):
    purchase = auth_client.post(
        "/api/purchases/", {"item": item.id, "quantity": "20", "unit_price": "55.00", "supplier": "Malz Nord"}, format="json"
    )
    assert purchase.status_code == 201, purchase.content
    item.refresh_from_db()
    assert item.stock_quantity == Decimal("70")
    assert auth_client.put(f"/api/purchases/{purchase.json()['id']}/", {}, format="json").status_code == 405
    assert auth_client.delete(f"/api/purchases/{purchase.json()['id']}/").status_code == 405


def test_item_with_movements_cannot_be_deleted(auth_client, item):
    assert auth_client.delete(f"/api/inventory-items/{item.id}/").status_code == 204
    fresh = InventoryItem.objects.create(name="Frisch", category="malz", unit="kg")
    assert auth_client.delete(f"/api/inventory-items/{fresh.id}/").status_code == 204
    used = InventoryItem.objects.create(name="Benutzt", category="malz", unit="kg")
    auth_client.post("/api/stock-movements/", {"item": used.id, "kind": "zugang", "quantity": "1"}, format="json")
    blocked = auth_client.delete(f"/api/inventory-items/{used.id}/")
    assert blocked.status_code == 400
    assert "nicht gelöscht" in blocked.json()["detail"]


# ── Gebinde ──────────────────────────────────────────────────────────────────
def test_keg_fill_status_qr_and_trace(auth_client, brew, client):
    filled = auth_client.post(
        "/api/kegs/fill/", {"brew": brew.id, "count": 2, "capacity_l": "30", "kind": "keg"}, format="json"
    )
    assert filled.status_code == 201, filled.content
    kegs = filled.json()
    assert [k["code"] for k in kegs] == ["K-0001", "K-0002"]
    keg_id = kegs[0]["id"]

    status_response = auth_client.post(f"/api/kegs/{keg_id}/status/", {"status": "zugestellt"}, format="json")
    assert status_response.status_code == 200
    assert status_response.json()["status"] == "zugestellt"

    qr = auth_client.get(f"/api/kegs/{keg_id}/qr.svg")
    assert qr.status_code == 200
    assert qr["Content-Type"] == "image/svg+xml"
    assert b"<svg" in qr.content

    label = auth_client.get(f"/api/kegs/{keg_id}/label.pdf")
    assert label.status_code == 200
    assert label.content.startswith(b"%PDF")

    token = kegs[0]["token"]
    public = APIClient().get(f"/api/trace/{token}/")
    assert public.status_code == 200
    assert public.json()["brew"]["brew_number"] == brew.brew_number
    assert public.json()["recipe"]["name"] == brew.recipe.name
    assert APIClient().get("/api/trace/00000000-0000-0000-0000-000000000000/").status_code == 404


def test_keg_csv_export(auth_client, keg):
    body = auth_client.get("/api/kegs/?export=csv").content.decode("utf-8-sig")
    assert "Kennung;Art" in body
    assert "K-0001" in body


# ── Biersteuer ───────────────────────────────────────────────────────────────
def test_tax_entry_default_taxable_by_kind(auth_client):
    entnahme = auth_client.post(
        "/api/tax-entries/", {"kind": "entnahme", "volume_l": "100", "booked_on": "2026-04-01"}, format="json"
    )
    assert entnahme.status_code == 201, entnahme.content
    assert entnahme.json()["taxable"] is True
    assert entnahme.json()["tax_eur"] == "14.53"

    ausfuhr = auth_client.post(
        "/api/tax-entries/", {"kind": "ausfuhr", "volume_l": "50", "booked_on": "2026-04-02"}, format="json"
    )
    assert ausfuhr.status_code == 201
    assert ausfuhr.json()["taxable"] is False
    assert ausfuhr.json()["tax_eur"] == "0.00"


def test_tax_summary_csv_pdf(auth_client, brew):
    TaxEntry.objects.create(booked_on="2026-01-20", kind="entnahme", volume_l=Decimal("100"), taxable=True, brew=brew)
    summary = auth_client.get("/api/tax/summary/?year=2026")
    assert summary.status_code == 200
    data = summary.json()
    assert data["year"] == 2026
    assert data["totals"]["steuer_eur"] == 14.53
    assert len(data["months"]) == 12

    csv_response = auth_client.get("/api/tax/book.csv?year=2026")
    assert csv_response.status_code == 200
    body = csv_response.content.decode("utf-8-sig")
    assert "Bewegungsart" in body and "Entnahme" in body

    pdf = auth_client.get("/api/tax/book.pdf?year=2026")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")


# ── Kunden, Lieferungen, Rechnungen ─────────────────────────────────────────
def test_customer_delivery_invoice_flow(auth_client, customer, keg):
    delivery = auth_client.post(
        "/api/deliveries/",
        {
            "customer": customer.id,
            "delivered_on": "2026-06-01",
            "status": "geliefert",
            "items": [
                {"keg": keg.id, "description": "Keg Helles 30 l", "quantity": "1", "unit": "Keg", "unit_price": "85.00", "tax_rate": "19.00"}
            ],
        },
        format="json",
    )
    assert delivery.status_code == 201, delivery.content
    keg.refresh_from_db()
    assert keg.status == "zugestellt"
    delivery_id = delivery.json()["id"]

    invoice = auth_client.post(f"/api/deliveries/{delivery_id}/invoice/")
    assert invoice.status_code == 201, invoice.content
    invoice_data = invoice.json()
    assert invoice_data["number"].startswith("RE-")
    assert invoice_data["gross_total"] == "101.15"
    assert invoice_data["lines"][0]["description"] == "Keg Helles 30 l"

    again = auth_client.post(f"/api/deliveries/{delivery_id}/invoice/")
    assert again.status_code == 400

    pdf = auth_client.get(f"/api/invoices/{invoice_data['id']}/pdf")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")

    paid = auth_client.post(f"/api/invoices/{invoice_data['id']}/pay/")
    assert paid.status_code == 200
    assert paid.json()["status"] == "bezahlt"
    assert auth_client.delete(f"/api/invoices/{invoice_data['id']}/").status_code == 400
    assert auth_client.delete(f"/api/customers/{customer.id}/").status_code == 400


def test_create_invoice_directly(auth_client, customer):
    created = auth_client.post(
        "/api/invoices/",
        {
            "customer": customer.id,
            "issued_on": "2026-07-01",
            "lines": [{"description": "Fassbier", "quantity": "3", "unit": "Fass", "unit_price": "60.00", "tax_rate": "7.00"}],
        },
        format="json",
    )
    assert created.status_code == 201, created.content
    data = created.json()
    assert data["number"].startswith("RE-2026-")
    assert data["net_total"] == "180.00"
    assert data["tax_total"] == "12.60"
    assert data["gross_total"] == "192.60"


def test_settings_and_dashboard(auth_client, recipe, brew, tank):
    settings = auth_client.get("/api/settings/")
    assert settings.status_code == 200
    assert settings.json()["brewery_name"] == "Meine Brauerei"
    updated = auth_client.put("/api/settings/", {"brewery_name": "Talbräu Musterstadt"}, format="json")
    assert updated.json()["brewery_name"] == "Talbräu Musterstadt"

    dashboard = auth_client.get("/api/dashboard/")
    assert dashboard.status_code == 200
    data = dashboard.json()
    assert data["brewery_name"] == "Talbräu Musterstadt"
    assert data["counts"]["recipes"] == 1
    assert data["counts"]["brews"] == 1
    assert data["counts"]["active_tanks"] == 1


def test_tasting_note_crud(auth_client, brew):
    created = auth_client.post(
        "/api/tastings/",
        {"brew": brew.id, "title": "Helles Verkostung", "tasted_on": "2026-06-10", "score": 5, "taste": "malzig, feinherb"},
        format="json",
    )
    assert created.status_code == 201, created.content
    assert auth_client.get("/api/tastings/").json()[0]["score"] == 5
    invalid = auth_client.post("/api/tastings/", {"title": "X", "score": 9}, format="json")
    assert invalid.status_code == 400


def test_spa_fallback(auth_client, tmp_path):
    (tmp_path / "index.html").write_text("<!doctype html><div id=root>BrauKlar</div>", encoding="utf-8")
    with override_settings(FRONTEND_DIST=tmp_path):
        response = auth_client.get("/sude/S-2026-001")
        assert response.status_code == 200
        assert b"BrauKlar" in response.content
        assert response["Cache-Control"] == "no-cache"
    with override_settings(FRONTEND_DIST=tmp_path / "missing"):
        assert auth_client.get("/sude/").status_code == 503
