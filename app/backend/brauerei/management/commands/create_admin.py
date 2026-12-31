"""Admin-Konto anlegen oder Passwort setzen.

Das Passwort kommt bewusst nur über stdin (oder interaktiv), nie über
Kommandozeilen-Argumente – so taucht es nicht in `ps` oder Logs auf.
"""
from __future__ import annotations

import getpass
import sys

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Legt den BrauKlar-Admin an oder ändert sein Passwort (Passwort per stdin)."

    def add_arguments(self, parser):
        parser.add_argument("--username", default="admin", help="Benutzername (Standard: admin)")
        parser.add_argument(
            "--password-stdin",
            action="store_true",
            help="Passwort aus der ersten Zeile von stdin lesen",
        )
        parser.add_argument(
            "--if-missing",
            action="store_true",
            help="Bestehenden Benutzer nicht verändern (Update-Schutz)",
        )

    def _read_password(self, options) -> str:
        if options["password_stdin"]:
            line = sys.stdin.readline().rstrip("\n")
            if not line:
                raise CommandError("Kein Passwort auf stdin erhalten.")
            return line
        if not sys.stdin.isatty():
            line = sys.stdin.readline().rstrip("\n")
            if line:
                return line
        first = getpass.getpass("Passwort: ")
        second = getpass.getpass("Passwort wiederholen: ")
        if first != second:
            raise CommandError("Passwörter stimmen nicht überein.")
        return first

    def handle(self, *args, **options):
        username = options["username"].strip()
        User = get_user_model()
        user = User.objects.filter(username=username).first()

        if user is not None and options["if_missing"]:
            self.stdout.write(f"Benutzer '{username}' existiert bereits – Passwort bleibt unverändert.")
            return

        password = self._read_password(options)
        try:
            validate_password(password, user)
        except ValidationError as exc:
            raise CommandError("Passwort zu schwach: " + " ".join(exc.messages)) from exc

        if user is None:
            User.objects.create_user(username=username, password=password)
            self.stdout.write(self.style.SUCCESS(f"Benutzer '{username}' angelegt."))
        else:
            user.set_password(password)
            user.save(update_fields=["password"])
            self.stdout.write(self.style.SUCCESS(f"Passwort für '{username}' aktualisiert."))
