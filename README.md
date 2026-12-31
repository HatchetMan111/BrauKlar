# 🍺 BrauKlar – Brauerei- und Biersteuerakte für kleine Brauereien

![Vorschaubild der Web-UI von BrauKlar](docs/preview.png)

<details>
<summary>Mobile Ansicht (390×844)</summary>

![Mobile Ansicht der BrauKlar-Web-UI](docs/preview-mobile.png)

</details>

**Selfhostbare Brauerei- und Biersteuerakte** für Kleinbrauereien, Craft-Brauereien und Gasthausbrauereien – als Ein-Klick-LXC für Proxmox VE. Rezepte, Sude, Gärüberwachung, Tankbelegung, Rohstoffe, Abfüllung mit QR-Kennzeichnung, Biersteuerbuch, Etiketten, Kunden, Lieferungen, Rechnungen und Verkostungsnotizen – lokal auf deinem Server, ohne Abo, ohne Cloud, ohne Tracker. Mit Offline-PWA fürs Sudhaus.

> **Warum?** Kleine Brauereien planen Sude, führen Rezepte, Gärung, Tankbelegung, Rohstoffbestand, Fass-/Keg-Rückläufer und das Biersteuerbuch – oft mit Spreadsheets oder teuren SaaS-Lösungen (Breww, BrewerSync ab ~45–99 €/Monat, GRS.BRAU als kommerzielle Lösung). Eine selfhostbare Open-Source-Brauereiakte fehlte.

## One-Liner (auf dem Proxmox-Host als root)

```bash
bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)"
```

Das Script legt einen **unprivilegierten Debian-LXC** an (2 vCPU, 2048 MB RAM, 8 GB Disk – erweiterbar mit `--disk 20`), installiert **Django 5 + PostgreSQL** sowie das vorgebaute **React/Vite-PWA-Frontend**, richtet den systemd-Service `brauklar` mit Sandbox ein, legt das Admin-Konto an und verifiziert Login und Web-UI. Ergebnis: `http://<CT-IP>:8840`.

### Optionen

```bash
... " --id 210 --ip 192.168.1.50/24 --gateway 192.168.1.1
... " --disk 20 --memory 2048 --cores 2 --storage local-lvm
... " --update     # Code + Abhängigkeiten aktualisieren, Daten und Passwort bleiben
... " --status     # Zustand, IP, Version, HTTP-Check
... " --uninstall  # Container samt Daten entfernen (mit --yes ohne Rückfrage)
... " --debug      # bash -x-Trace bei Problemen
... " --non-interactive
```

Nicht-interaktiv (Automation): `CTID=210 APP_PASSWORD='…' bash -c "$(wget --no-cache -qLO - <RAW-URL>)" -- --non-interactive`

## Funktionen

| Bereich | Was BrauKlar kann |
|---|---|
| **Rezepte** | Rezepte mit Biersorte, Sudmenge, Zielwerten (Stammwürze, Endvergärung, IBU, Alkohol), Kochzeit und Zutatenliste (Malz, Hopfen, Hefe, Sonstiges) |
| **Sude & Protokoll** | Sudnummer, Rezept, Braudatum, Status, Ausbeute, OG/FG, geschätzter Alkohol, Sudprotokoll-Einträge (Maischen, Läutern, Kochen, Whirlpool, Kühlen, Gärung, Abfüllung) – als PDF |
| **Gärüberwachung** | Temperatur, Spindelwert, pH und Notiz pro Sud – **offline im Sudhaus erfassbar**, Synchronisierung automatisch bei Verbindung |
| **Tanks** | Gär- und Lagertanks mit Fassungsvermögen, Standort, aktueller Belegung (Sud) und Belegungshistorie |
| **Rohstoffe** | Malz, Hopfen, Hefe & Co. mit Bestand, Meldebestand, Einkäufen (Charge, MHD, Lieferant, Preis) und lückenlosem Bestandsbuch (Zugang/Entnahme/Korrektur, optional mit Sud) |
| **Abfüllung & Gebinde** | Kegs, Fässer, Flaschen mit fortlaufender Kennung (K-0001, F-0001, FL-0001), Status-Workflow (Voll → Zugestellt → Leer → Zurück → Gereinigt), **QR-Code**, Label-PDF und öffentlicher Rückverfolgbarkeitsseite |
| **Biersteuerbuch** | Buchungen (Einlagerung, Entnahme steuerpflichtig, Ausfuhr steuerfrei, Vernichtung, Rückgabe, Sonstiges) mit Steuerbetrag, Monats-/Jahresauswertung, CSV- und PDF-Export (Erklärung) |
| **Etiketten** | Kennzeichnungsdaten (Produktname, Zutaten, Allergene, Alkohol, Stammwürze, Füllmenge, MHD, Los, Hersteller) mit Live-Vorschau und druckbarem PDF |
| **Kunden & Lieferungen** | Kunden mit Adresse/Kontakt, Lieferungen mit Positionen (optional Gebinde-Verknüpfung), automatische Gebinde-Statusänderung bei „Geliefert“, Rechnungs-Erstellung per Klick |
| **Rechnungen** | Fortlaufende Nummern (`RE-2026-0001`), Positionen mit Umsatzsteuer, Netto/USt./Brutto, PDF, Status offen/bezahlt/storniert |
| **Verkostung** | Sensorische Notizen (Duft, Aussehen, Geschmack, Abgang, Bewertung 1–5) je Sud |
| **Übersicht** | Dashboard mit Suden in Arbeit, Tanks, offenen Rechnungen, Meldebeständen, letzten Messwerten und Biersteuer-Kennzahlen |
| **Export** | CSV in allen Listen (Semikolon + UTF-8-BOM für deutsches Excel), PDFs für Protokolle, Rechnungen, Etiketten, Gebinde-Labels und Biersteuerbuch |
| **PWA** | Installierbar („Zum Home-Bildschirm“), Service Worker, App-Shell offline, zwischengespeicherte Listen mit Offline-Hinweis, Offline-Outbox für Messwerte und Sudnotizen |

## Ressourcen

| Profil | vCPU | RAM | Disk |
|---|---|---|---|
| Standard (kleine Brauerei, Django + PostgreSQL + 2 Gunicorn-Worker) | 2 | 2048 MB | 8 GB (Standard) |
| Viele Daten / lange Historie | 2 | 2048 MB | 20 GB (`--disk 20`) |

Standard ist bewusst **8 GB** Disk, weil der Referenz-Host (`ProxSmartHome`) auf `local` nur ~13 GB frei hat; bei mehr Platz kannst du mit `--disk 20` (oder größer) installieren. Der Installer wählt automatisch einen Storage mit genug Platz und Reserve (Thin-Pools zuerst, aber nur mit 25 %/min. 5 GB Rest; sonst `dir`/`lvm`).

## Nach dem Paste: Was passiert?

1. **Abfragen** (interaktiv): Container-ID (Default: nächste freie), CPU/RAM/Disk, unprivileged (Default ja), optional statische IP + Gateway, Root-Passwort (verdeckt, leer = generieren) und **Admin-Passwort für BrauKlar** (verdeckt, mind. 12 Zeichen, leer = generieren).
2. **Storage + Template**: Thin-Pool mit Reserve prüfen (Fallback `dir`/`lvm`), Debian-13-Template passend zur Architektur laden (Debian 12 als Fallback).
3. **Container**: `pct create` unprivileged mit `nesting=1,keyctl=1`, `onboot=1`, Start; IP/DNS prüfen.
4. **Installation im Container**: Python-venv, PostgreSQL, Code aus dem GitHub-Tarball, `pip install`, Datenbank/Rolle, Migrationen, Admin-Konto (Passwort per stdin – nie in `ps`/Logs), systemd-Service `brauklar` mit Sandbox.
5. **Verifikation**: Service `active`, HTTP 200 auf `/health`, **Login mit dem gewählten Admin-Passwort** über die echte API, danach Zusammenfassung mit URL, CTID, Ressourcen, Admin-Passwort (einmalig) und Update-/Status-/Uninstall-Befehlen.

## Offline-Verhalten & PWA

- **App-Shell und Bundles** sind per Service Worker vorgeladen (Icons, Manifest, CSS/JS). SPA-Deep-Links funktionieren offline.
- **API-GETs** werden network-first mit Cache-Fallback zwischengespeichert (nur HTTP 200, max. 400 Einträge/7 Tage); beim Logout wird der API-Cache gelöscht.
- **Offline-first im Sudhaus**: Gärungsmessungen (Gärüberwachung, Sud-Detail) und Sudprotokoll-Notizen werden bei fehlender Verbindung in einer **IndexedDB-Outbox** gespeichert, mit Banner/Queue-Anzeige („Wartet auf Synchronisierung“) und automatischer Übertragung, sobald der Server wieder erreichbar ist. Fehlerhafte Einträge werden klar angezeigt und nicht endlos wiederholt.
- **Wichtig (Secure Context):** Service Worker und Chrome-Install-Prompt brauchen **HTTPS oder localhost**. Im LAN-Modus `http://<CT-IP>:8840` funktionieren Manifest, Icons und iOS-Web-Clip („Zum Home-Bildschirm“), aber **kein Service Worker/Offline**. Für Offline auf dem Handy einen HTTPS-Reverse-Proxy (Caddy/nginx mit interner CA, gültigem Zertifikat oder Tailscale) davorschalten und im `.env` `BRAUKLAR_SECURE_COOKIES=1` setzen; zum Testen lokal per SSH-Tunnel `ssh -L 8840:<CT-IP>:8840 root@<PVE-Host>` und `http://localhost:8840` öffnen.

Getestet mit Playwright über `http://localhost`: App-Shell offline, Deep-Link `/gaerung` offline, Gärungsmessung offline erfasst und nach Wiederverbindung automatisch synchronisiert (Details im Live-Test unten).

## Update / Status / Deinstallieren

```bash
# Update (Code + Abhängigkeiten; PostgreSQL-Daten und Admin-Passwort bleiben erhalten)
CTID=<id> bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)" -- --update

# Status
CTID=<id> bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)" -- --status

# Entfernen (Container + Daten; Backups separat löschen)
CTID=<id> bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)" -- --uninstall --yes
```

## Produktiv nutzen – Schritt für Schritt

1. **Vorbereiten & sichern:** Auf dem Proxmox-Host `pvesm status` prüfen (genug Platz inkl. Reserve), Snapshots/Backups bestehender CTs/VMs anlegen (`vzdump`). Feste IP oder DHCP-Reservierung für BrauKlar einplanen.
2. **Installieren:** One-Liner als root ausführen, Abfragen beantworten, URL/CTID/Admin-Passwort notieren. Der Installer verifiziert Login und HTTP.
3. **Erster Login & Zugänge:** `http://<CT-IP>:8840` öffnen, Benutzer `admin` und das gewählte Passwort eingeben. Unter **Einstellungen → Passwort ändern** sofort ein eigenes Passwort setzen. Brauerei-Name, Anschrift, Steuernummer, **Biersteuersatz** (Regelsteuersatz 14,53 €/hl; ggf. ermäßigten Satz eintragen), Umsatzsteuer-Standard und Rechnungspräfix pflegen.
4. **Grundlagen anlegen:** Tanks (Gär-/Lagertanks), Rohstoffe (Anfangsbestand), Rezepte (mit Zutaten) und Kunden anlegen. Optional fiktive Demo-Daten testen: `pct exec <id> -- bash -c 'cd /opt/brauklar/backend && . /opt/brauklar/.env && /opt/brauklar/.venv/bin/python manage.py seed_demo'` (entfernen mit `seed_demo --clear`; alle Demo-Einträge sind mit „[Demo]“ gekennzeichnet).
5. **Netzwerk & Absicherung:** Port 8840 nur im LAN/VPN erreichbar lassen; keine Portfreigabe ins Internet. Für PWA-Offline/Installation auf Handys HTTPS-Reverse-Proxy (Caddy/nginx/Tailscale) davorschalten und `BRAUKLAR_SECURE_COOKIES=1` in `/opt/brauklar/.env` setzen, danach `systemctl restart brauklar`. PVE-/CT-Firewall prüfen.
6. **Backup einrichten & testen:** Daten liegen in PostgreSQL (Datenbank `brauklar`) und `/opt/brauklar/.env`. Nächtlicher `vzdump`-Job für den CT auf ein zweites Ziel ist der einfachste Weg. Zusätzlich logischer Dump:
   ```bash
   pct exec <id> -- bash -c 'runuser -u postgres -- pg_dump -Fc brauklar > /root/brauklar-$(date +%F).dump'
   pct pull <id> /root/brauklar-<datum>.dump /srv/backup/
   ```
   **Einmal eine Wiederherstellung proben** (z. B. in einem Test-CT: `pg_restore -c -d brauklar /root/brauklar-<datum>.dump`). 3-2-1-Regel beachten.
7. **Updates:** Regelmäßig den One-Liner mit `--update` ausführen (vorher Backup). Danach `--status` und Login prüfen; Passwort und Daten bleiben erhalten.
8. **Betrieb & Monitoring:** `--status` (Service/HTTP/Version), `pct status <id>`, `journalctl -u brauklar -n 50`, `pct reboot <id>` einmal testen (Autostart ist `onboot: 1`).
9. **Sicherheit regelmäßig prüfen:** starkes individuelles Admin-Passwort, keine Standard-Zugänge, OS-/App-Updates über `--update`, Backups auf unveränderlichem/offline Ziel, Zugriff aufs LAN/VPN beschränken. `.env` (Rechte 640, Besitzer root:brauklar) nicht teilen.
10. **Deinstallation / Datenlöschung:** `--uninstall --yes` entfernt Container und Daten. Eigene Backups/Snapshots separat löschen; Aufbewahrungsfristen (Biersteuerbuch, Rechnungen) beachten – ggf. vorher PDF/CSV-Exporte sichern.
11. **Rechtliches & Grenzen:** Siehe Abschnitt „Rechtliches“. Biersteuerbuch/Erklärung und Etiketten sind betriebliche Hilfen, keine amtlichen Formulare und keine Steuer-/Rechtsberatung.

## Bekannte Stolpersteine

- **HTTP im LAN ist kein Secure Context:** Service Worker/Chrome-Install-Prompt und Offline-Sync auf dem Handy brauchen HTTPS (siehe oben). Über `http://<CT-IP>` gehen Manifest, Icons, iOS-Web-Clip und normale Online-Nutzung.
- **PostgreSQL-Dienst:** Der CT startet PostgreSQL und BrauKlar über systemd; bei `pct reboot` braucht die App einige Sekunden nach dem Boot (systemd wartet auf `postgresql.service`). `--status` prüft den Service.
- **Speicherplatz:** PostgreSQL wächst mit der Historie; `--disk 20` bei mehr Daten einplanen, Backups auf separates Ziel.
- **Biersteuersatz:** Der Standardwert 14,53 €/hl ist der Regelsteuersatz; Kleinbrauereien mit ermäßigtem Satz müssen diesen unter Einstellungen eintragen. Der Steuerbetrag wird je Buchung mit dem hinterlegten Satz (oder dem Buchungs-Snapshot) berechnet.
- **PDF-Schriften:** PDFs nutzen die eingebauten Helvetica-Standardschriften (latin-1/WinAnsi, inkl. Umlaute und €) – keine externen Fonts nötig.
- **Template/Architektur:** Der Installer lädt das Debian-13-Template passend zur Host-Architektur (Fallback Debian 12). Bei fehlendem Netz im CT prüft er DNS und setzt einen Fallback.
- **Erster Start dauert:** `pip install` (Django, Reportlab u. a.) + PostgreSQL-Einrichtung + Migrationen dauern wenige Minuten.

## Rechtliches

- **Lizenz:** Eigener Code unter **MIT** (siehe [LICENSE](LICENSE)).
- **Drittkomponenten:** Django (BSD-3-Clause), Django REST Framework (BSD-3-Clause), psycopg (LGPL-3.0), gunicorn (MIT), WhiteNoise (MIT), ReportLab (BSD-3-Clause), qrcode (BSD-3-Clause), React / React DOM (MIT), React Router (MIT), lucide-react (ISC), Vite (MIT), vite-plugin-pwa/Workbox (MIT), TypeScript (Apache-2.0, Build-Tool), PostgreSQL (PostgreSQL License, Debian-Paket). Alle Bibliotheken werden lokal gebündelt bzw. im Container aus Quellen/PyPI installiert – **keine CDNs, keine externen Fonts, keine Tracker, keine Telemetrie**.
- **Datenschutz:** Alle Daten (Rezepte, Sude, Kunden, Lieferungen, Rechnungen, Buchungen) liegen ausschließlich lokal in PostgreSQL im Container; `.env` enthält nur App-Secrets. Es werden keine personenbezogenen Daten an Dritte übertragen; Cookies nur für Session/CSRF (technisch notwendig, kein Consent-Banner nötig). Löschung über `--uninstall` bzw. Datensätze in der UI; Export über CSV/PDF. Demo-Daten sind frei erfunden und mit „[Demo]“ markiert.
- **Haftung/Grenzen:** Biersteuerbuch/Erklärung und Etikettenfunktionen sind betriebliche Hilfsmittel. Sie ersetzen weder die amtlichen Vordrucke/Verfahren noch Steuer- oder Rechtsberatung. Für öffentlichen/gewerblichen Betrieb (Impressum, Datenschutzerklärung, ggf. AVV) ist der Betreiber verantwortlich.
- **Marken:** „BrauKlar“ ist ein freier Projektname; keine fremden Logos/Marken werden verwendet.

## Aufbau & Erweiterung

```
BrauKlar/
├── install/brauklar.sh          # Host-Installer (One-Liner) + eingebettetes In-Container-Setup
├── deploy/brauklar.service      # systemd-Unit (gunicorn, Sandbox)
├── app/backend/                 # Django 5 + DRF
│   ├── brauklar/                # settings, urls, wsgi, test_settings
│   └── brauerei/
│       ├── models/              # Domänenmodelle: recipes, brewing, inventory, packaging, tax, sales, tasting, settings
│       ├── serializers.py       # API-Verträge + Validierung
│       ├── views/               # Router-Viewsets, auth, files (PDF/QR), core (Dashboard/SPA)
│       ├── services/            # Fachlogik: stock, tanks, kegs, tax, invoices, pdf, qr, csv, settings
│       ├── management/commands/ # create_admin, seed_demo
│       └── tests/               # pytest (Services, API, Management)
├── app/frontend/                # React 18 + Vite + TypeScript + PWA
│   ├── src/components/          # Layout, ui, Toast, Auth/Outbox-Context, BrewFormModal
│   ├── src/pages/               # je Modul eine Seite (Dashboard, Recipes, Brews, …)
│   ├── src/lib/                 # api, offline (IndexedDB-Outbox), hooks, format, types
│   └── dist/                    # vorgebautes Frontend (vom Backend/WhiteNoise ausgeliefert)
├── harness/                     # run.sh (Mock-PVE), ui_check.py, crud_check.py
├── tools/make_icons.py          # erzeugt PWA-Icons lokal
└── docs/                        # Vorschau-Screenshots
```

**Entwickeln & Tests:**

```bash
# Backend (SQLite-Tests, kein PostgreSQL nötig)
cd app/backend && python -m venv ../../.venv && ../../.venv/bin/pip install -r requirements-dev.txt
../../.venv/bin/python -m pytest            # 47 Tests
../../.venv/bin/ruff check brauklar brauerei
# Frontend bauen (aktualisiert app/frontend/dist)
cd app/frontend && npm ci && npm run build  # tsc --noEmit + vite build inkl. Service Worker
# Installer-Harness + UI-Checks
bash harness/run.sh
python3 harness/ui_check.py --base-url http://127.0.0.1:8000 --password '…'
python3 harness/crud_check.py --base-url http://127.0.0.1:8000 --password '…'
```

**Erweiterungspunkte:** Neue Module bekommen ein Django-Modell unter `models/`, Serializer + ViewSet unter `views/`, eine Route in `brauklar/urls.py`, eine Seite in `app/frontend/src/pages/` und einen Eintrag in `NAV_GROUPS` in `Layout.tsx`. Fachlogik gehört in `services/` (Bestand immer über `apply_movement`, Tankbelegung über `assign_tank`, Gebinde über `fill_kegs`). Migrationen mit `python manage.py makemigrations` erzeugen. Offline-fähige Formulare nutzen `addOutbox` + `OutboxList` nach dem Muster in `FermentationPage.tsx`.

## Tests & Live-Nachweis

_Lokale Qualitätsgates (2026-12-31):_
- Backend: **47 pytest-Tests grün** (Services, API, Management-Command), `ruff check` grün, `django check` grün.
- Frontend: `tsc --noEmit` grün, `vite build` inkl. PWA-Service-Worker grün (17 Precache-Einträge).
- Installer: `bash -n`, `shellcheck -S warning` (Installer, extrahiertes Inner-Script, Harness) grün; Mock-PVE-Harness **alle Cases grün** (One-Liner-Formen, Storage-Fallback/Reserve/Abbruch, VM-ID-Kollision, Update, Status, Uninstall, Fehlerkette).
- UI (Playwright, lokal): 15 Routen × Desktop 768/1024/1280/1440/1920 px + Mobil 320/360/375/390/414/430 px ohne Überläufe/JS-Fehler; Inputs ≥ 16 px, Touch-Ziele ≥ 40 px; PWA-Manifest/Icons/Service-Worker; Offline-Shell, Deep-Link `/gaerung`, Offline-Gärungsmessung in der Outbox und automatische Synchronisierung; CRUD-Kernpfade über die echte UI (Rezept → Tank → Sud → Messung → Gebinde/QR → Rohstoff → Biersteuer → Kunde → Lieferung → Rechnung → Etikett → Verkostung) grün.

**Real auf Proxmox VE 9.1.1 getestet (2026-12-31, ProxSmartHome 10.120.1.11):**
- Frischer Install über den **veröffentlichten One-Liner** (`https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh`, Commit `771b53c`, Raw-SHA256 `7963669e6b6ec67b2e0d1a332d092a3d1f2940d8dac9bb7d07a8fa1b0f97a890`) → **Exit 0**
- **CT 112 `brauklar` @ `10.120.1.51:8840`** (DHCP), `unprivileged: 1`, `onboot: 1`, `features: nesting=1,keyctl=1`, Storage `local` (8 GB – der Host hatte auf `local` nur ~13 GB frei; Thin-Pool-Reserve griff korrekt), 2 vCPU / 2048 MB
- `systemctl is-active brauklar` = `active`; HTTP `/health` = `200`, `/` = `200`, `/manifest.webmanifest` = `200` (`application/manifest+json`), `/sw.js` = `200` (`text/javascript`), Icons 192/512/maskable + apple-touch-icon = `200`, SPA-Deep-Link `/sude/1` = `200`
- PostgreSQL 17 mit UTF-8 (`template1`, `template0`, `brauklar` = `UTF8`); `/opt/brauklar/.env` Rechte `640 root:brauklar`; Gunicorn-Service mit Sandbox aktiv; **erstmaliger Fehlschlag** (Cluster war durch `LC_ALL=C` SQL_ASCII) wurde im Installer behoben (Cluster-Reparatur/`LC_ALL=C.UTF-8`) und danach sauber neu installiert; `--uninstall --yes` über den veröffentlichten One-Liner entfernte den fehlerhaften CT (Exit 0) – dabei wurde auch das ungültige `pct stop --timeout` (PVE 9) gefixt
- **Login** mit dem im Installer gesetzten/gewählten Admin-Passwort (`admin`) über echte API und UI geprüft; falsches Passwort zeigt klare Fehlermeldung
- **Reboot-Test** (`pct reboot 112`): Service wieder `active`, HTTP `200`, IP unverändert `10.120.1.51`
- **Update-Test** (`--update` über denselben veröffentlichten One-Liner): Exit 0, Admin-Passwort unverändert (Login mit altem Passwort grün), Daten erhalten (vorher/nachher identisch: 3 Rezepte, 3 Sude, 6 Gebinde, 1 Rechnung, 4 Steuerbuchungen, 1 Admin), Service + HTTP grün
- **`--status`**: Exit 0 (`running`, `active`, IP `10.120.1.51`, Version `1.0.0`, HTTP `200`)
- **UI/PWA/Offline** (Playwright über SSH-Tunnel `localhost:18840` gegen die Live-Instanz): 15 Routen × Desktop 768/1024/1280/1440/1920 px + Mobil 320/360/375/390/414/430 px ohne horizontale Überläufe/JS-Fehler; Inputs ≥ 16 px, Touch-Ziele ≥ 40 px, `:focus-visible` sichtbar; PWA-Manifest + Icons (192/512/maskable) + `apple-touch-icon` 180 + Service Worker; **Offline**: App-Shell + Deep-Link `/gaerung` + Offline-Banner, Gärungsmessung in der IndexedDB-Outbox gespeichert, nach Wiederverbindung automatisch synchronisiert, Testeintrag per API verifiziert und wieder gelöscht (HTTP 204)
- **Live-API-Checks**: Sudprotokoll-, Rechnungs-, Etiketten-, Gebinde-Label- und Biersteuer-PDF = `200` (`%PDF`), QR-SVG = `200`, CSV-Exporte (Biersteuer, Gebinde) = `200`, öffentliche Rückverfolgung `/api/trace/<token>/` = `200` ohne Login (unbekannter Token `404`, Trace-SPA-Route `200`), unauthentifizierte API = `403`
- **Demo/Vorschau**: Die Live-Instanz enthält fiktive Demo-Daten („Talbräu Musterstadt“, alle Einträge mit „[Demo]“ markiert) aus `manage.py seed_demo` (entfernbar mit `seed_demo --clear`). `docs/preview.png` (1440×900) und `docs/preview-mobile.png` (390×844 @3x) sind echte Screenshots der Live-UI.
- PWA-Installierbarkeit/Offline auf dem Handy benötigt HTTPS (siehe „Offline-Verhalten“); im LAN-HTTP-Modus funktionieren Manifest, Icons, iOS-Web-Clip und die Online-App.
