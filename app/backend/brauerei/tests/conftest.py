import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from brauerei.models import Brew, Customer, InventoryItem, Keg, Recipe, Tank


@pytest.fixture
def admin_user(db):
    return get_user_model().objects.create_user(username="admin", password="SehrSicheresPasswort123")


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def auth_client(client, admin_user):
    client.force_authenticate(user=admin_user)
    return client


@pytest.fixture
def recipe(db):
    return Recipe.objects.create(
        name="Helles Talbier", style="Helles", batch_size_l=20, target_og_plato=12.0, target_fg_plato=2.5,
        target_abv=5.0, target_ibu=20, boil_time_min=60,
    )


@pytest.fixture
def brew(db, recipe):
    return Brew.objects.create(
        brew_number="S-2026-001", recipe=recipe, brewed_on="2026-05-01", status="gaert",
        volume_l=20, og_plato=12.0, fg_plato=2.8,
    )


@pytest.fixture
def tank(db):
    return Tank.objects.create(name="Gärtank 1", capacity_l=50, kind="gaertank")


@pytest.fixture
def item(db):
    return InventoryItem.objects.create(name="Pilsener Malz", category="malz", unit="kg", stock_quantity=50,
                                        reorder_level=10)


@pytest.fixture
def customer(db):
    return Customer.objects.create(name="Gasthaus Zur Sonne", street="Hauptstraße 1", zip_code="12345", city="Musterstadt")


@pytest.fixture
def keg(db, brew):
    return Keg.objects.create(brew=brew, code="K-0001", kind="keg", capacity_l=30)
