import io

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

pytestmark = pytest.mark.django_db


def test_create_admin_creates_user(monkeypatch):
    monkeypatch.setattr("sys.stdin", io.StringIO("EinSicheresPasswort123\n"))
    call_command("create_admin", username="braumeister", password_stdin=True)
    user = get_user_model().objects.get(username="braumeister")
    assert user.check_password("EinSicheresPasswort123")


def test_create_admin_if_missing_keeps_password(monkeypatch):
    User = get_user_model()
    User.objects.create_user(username="admin", password="AltesSicheresPasswort123")
    monkeypatch.setattr("sys.stdin", io.StringIO("NeuesSicheresPasswort456\n"))
    call_command("create_admin", username="admin", password_stdin=True, if_missing=True)
    user = User.objects.get(username="admin")
    assert user.check_password("AltesSicheresPasswort123")
    assert not user.check_password("NeuesSicheresPasswort456")


def test_create_admin_rejects_weak_password(monkeypatch):
    monkeypatch.setattr("sys.stdin", io.StringIO("12345\n"))
    with pytest.raises(CommandError):
        call_command("create_admin", username="admin", password_stdin=True)
    assert not get_user_model().objects.filter(username="admin").exists()
