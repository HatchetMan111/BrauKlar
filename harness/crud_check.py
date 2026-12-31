#!/usr/bin/env python3
"""Kernpfad-Test für BrauKlar über die echte UI (Playwright).

Legt Testdaten mit Präfix „E2E " an. Nur für Test-/Demo-Instanzen gedacht.
Aufruf: python3 harness/crud_check.py --base-url http://127.0.0.1:8000 --username admin --password '…'
"""
from __future__ import annotations

import argparse
import sys

from playwright.sync_api import Page, expect, sync_playwright


def step(name: str) -> None:
    print(f"→ {name}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--username", default="admin")
    parser.add_argument("--password", required=True)
    args = parser.parse_args()
    base = args.base_url.rstrip("/")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(f"{base}/login", wait_until="domcontentloaded")
        page.get_by_label("Benutzername").fill(args.username)
        page.get_by_label("Passwort").fill(args.password)
        page.get_by_role("button", name="Anmelden").click()
        page.wait_for_function("() => location.pathname !== '/login' && !!document.querySelector('.page-header h1')")

        # 1) Rezept
        step("Rezept anlegen")
        page.goto(f"{base}/rezepte", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neues Rezept").click()
        modal = page.locator(".modal")
        modal.get_by_label("Name").fill("E2E Testbier")
        modal.get_by_label("Biersorte").fill("Kellerbier")
        modal.get_by_role("button", name="Zutat hinzufügen").click()
        modal.get_by_label("Zutat", exact=True).fill("Pilsener Malz")
        modal.get_by_label("Menge", exact=True).fill("4.5")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Testbier").first).to_be_visible()

        # 2) Tank + Sud
        step("Tank anlegen")
        page.goto(f"{base}/tanks", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neuer Tank").click()
        modal = page.locator(".modal")
        modal.get_by_label("Name").fill("E2E Tank")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Tank").first).to_be_visible()

        step("Sud anlegen und Tank zuweisen")
        page.goto(f"{base}/sude?neu=1", wait_until="domcontentloaded")
        page.wait_for_selector(".modal")
        modal = page.locator(".modal")
        modal.get_by_label("Sudnummer").fill("E2E-001")
        modal.get_by_label("Rezept").select_option(label="E2E Testbier")
        modal.get_by_label("Status").select_option("gaert")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_url("**/sude/*")
        page.wait_for_selector(".page-header h1")
        page.get_by_label("Freien Tank wählen").select_option(label="E2E Tank (Gärtank, 50 l)")
        page.get_by_role("button", name="Tank zuweisen").click()
        expect(page.get_by_text("E2E Tank").first).to_be_visible()

        step("Messung und Protokolleintrag erfassen")
        readings_section = page.locator("section.card").filter(has_text="Gärüberwachung")
        readings_section.get_by_label("Temperatur (°C)").fill("18.5")
        readings_section.get_by_label("Spindelwert (°P)").fill("6.2")
        readings_section.get_by_role("button", name="Messung speichern").click()
        expect(readings_section.get_by_text("18,5 °C").first).to_be_visible()
        log_section = page.locator("section.card").filter(has_text="Sudprotokoll")
        log_section.get_by_label("Notiz").fill("E2E Hopfengabe")
        log_section.get_by_role("button", name="Eintrag speichern").click()
        expect(log_section.get_by_text("E2E Hopfengabe").first).to_be_visible()

        # 3) Gebinde
        step("Gebinde abfüllen + QR/Label")
        page.goto(f"{base}/abfuellung?neu=1&brew=" + page.url.split("/")[-1], wait_until="domcontentloaded")
        page.wait_for_selector(".modal")
        modal = page.locator(".modal")
        modal.get_by_label("Sud").select_option(label="E2E-001 · E2E Testbier (Gärung)")
        modal.get_by_label("Anzahl").fill("2")
        modal.locator(".modal-footer").get_by_role("button", name="Abfüllen").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Testbier").first).to_be_visible()
        page.locator("tr", has_text="E2E Testbier").first.get_by_role("button", name="QR / Label").click()
        page.wait_for_selector(".qr-box img")
        page.wait_for_function("() => { const img = document.querySelector('.qr-box img'); return img && img.complete && img.naturalWidth > 0; }")
        page.locator(".modal").get_by_role("button", name="Dialog schließen").click()

        # 4) Rohstoff + Einkauf + Entnahme
        step("Rohstoff, Einkauf und Entnahme buchen")
        page.goto(f"{base}/rohstoffe", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neuer Rohstoff").click()
        modal = page.locator(".modal")
        modal.get_by_label("Bezeichnung").fill("E2E Hopfen")
        modal.get_by_label("Kategorie").select_option("hopfen")
        modal.get_by_label("Anfangsbestand").fill("10")
        modal.get_by_label("Meldebestand").fill("2")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        row = page.locator("tr", has_text="E2E Hopfen").first
        expect(row).to_be_visible()
        row.get_by_role("button", name="Einkauf").click()
        modal = page.locator(".modal")
        modal.get_by_label("Menge (kg)").fill("5")
        modal.get_by_label("Preis gesamt (€)").fill("30")
        modal.get_by_role("button", name="Einkauf buchen").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.locator("tr", has_text="E2E Hopfen").first).to_contain_text("15,00 kg")
        page.locator("tr", has_text="E2E Hopfen").first.get_by_role("button", name="Entnahme").click()
        modal = page.locator(".modal")
        modal.get_by_label("Menge (kg)").fill("1")
        modal.get_by_role("button", name="Buchen").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.locator("tr", has_text="E2E Hopfen").first).to_contain_text("14,00 kg")

        # 5) Biersteuer
        step("Biersteuerbuchung anlegen")
        page.goto(f"{base}/biersteuer", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neue Buchung").click()
        modal = page.locator(".modal")
        modal.get_by_label("Bewegungsart").select_option("entnahme")
        modal.get_by_label("Menge (l)").fill("50")
        modal.get_by_label("Notiz / Beleg").fill("E2E Steuerbuchung")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Steuerbuchung").first).to_be_visible()

        # 6) Kunde, Lieferung, Rechnung
        step("Kunde, Lieferung und Rechnung")
        page.goto(f"{base}/kunden", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neuer Kunde").click()
        modal = page.locator(".modal")
        modal.get_by_label("Name").fill("E2E Gasthaus")
        modal.get_by_label("Ort").fill("Teststadt")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Gasthaus").first).to_be_visible()

        page.goto(f"{base}/lieferungen", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neue Lieferung").click()
        modal = page.locator(".modal")
        modal.get_by_label("Kunde").select_option(label="E2E Gasthaus")
        modal.get_by_label("Status").select_option("geliefert")
        modal.get_by_label("Beschreibung").first.fill("E2E Keg Testbier")
        modal.get_by_label("Preis (€)").first.fill("80")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        row = page.locator("tr", has_text="E2E Gasthaus").first
        expect(row).to_be_visible()
        row.get_by_role("button", name="Rechnung").click()
        page.wait_for_timeout(800)
        expect(page.locator("tr", has_text="E2E Gasthaus").first).to_contain_text("RE-")

        page.goto(f"{base}/rechnungen", wait_until="domcontentloaded")
        page.wait_for_selector(".page-header h1")
        row = page.locator("tr", has_text="E2E Gasthaus").first
        expect(row).to_be_visible()
        row.get_by_role("button", name="Öffnen").click()
        page.wait_for_selector(".modal")
        modal = page.locator(".modal")
        expect(modal.get_by_text("E2E Keg Testbier")).to_be_visible()
        href = modal.locator("a", has_text="PDF öffnen").get_attribute("href")
        pdf_status = page.evaluate("async (href) => (await fetch(href, {credentials: 'same-origin'})).status", href)
        if pdf_status != 200:
            raise AssertionError(f"Rechnungs-PDF HTTP {pdf_status}")
        modal.get_by_role("button", name="Dialog schließen").click()

        # 7) Etikett & Verkostung
        step("Etikettendaten und Verkostung")
        page.goto(f"{base}/etiketten", wait_until="domcontentloaded")
        page.locator("tr", has_text="E2E Testbier").first.get_by_role("button", name="Bearbeiten").click()
        page.wait_for_selector(".modal")
        modal = page.locator(".modal")
        expect(modal.get_by_text("Vorschau")).to_be_visible()
        modal.get_by_label("Produktname").fill("E2E Testbier Spezial")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")

        page.goto(f"{base}/verkostung", wait_until="domcontentloaded")
        page.get_by_role("button", name="Neue Verkostung").click()
        modal = page.locator(".modal")
        modal.get_by_label("Bezeichnung").fill("E2E Verkostung")
        modal.get_by_label("Geschmack").fill("Süffig")
        modal.get_by_role("button", name="Speichern").click()
        page.wait_for_selector(".modal", state="detached")
        expect(page.get_by_text("E2E Verkostung").first).to_be_visible()

        if errors:
            raise AssertionError(f"JS-Fehler: {errors[:3]}")
        browser.close()

    print("ERGEBNIS: ALLE KERN PFAD-CHECKS GRÜN".replace("KERN PFAD", "KERN-PFAD"))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"FEHLGESCHLAGEN: {exc}")
        sys.exit(1)
