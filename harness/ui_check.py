#!/usr/bin/env python3
"""UI-/PWA-/Offline-Prüfung für BrauKlar mit Playwright.

Prüft Login, alle Routen auf Desktop- (1024–1920 px) und Mobilbreiten
(320–430 px), horizontales Scrollen, Input-Schriftgrößen, Touch-Ziele,
PWA-Bausteine (Manifest, Icons, Service Worker) und – auf localhost/HTTPS –
Offline-Shell + Offline-Erfassung einer Gärungsmessung inkl. Synchronisierung.

Aufruf:
    python3 harness/ui_check.py --base-url http://127.0.0.1:8000 \
        --username admin --password '…' --out-dir /tmp/brauklar-ui
Exit-Code 0 = alle Checks grün, 1 = mindestens ein Fehler.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

MOBILE_WIDTHS = [(320, 568), (360, 640), (375, 667), (390, 844), (414, 896), (430, 932)]
DESKTOP_WIDTHS = [(768, 1024), (1024, 768), (1280, 800), (1440, 900), (1920, 1080)]
SCREENSHOT_ROUTES = ["/", "/rezepte", "/sude", "/gaerung", "/tanks", "/abfuellung", "/rohstoffe", "/biersteuer", "/etiketten", "/lieferungen", "/rechnungen"]

failures: list[str] = []
notes: list[str] = []


def fail(message: str) -> None:
    failures.append(message)
    print(f"FAIL: {message}")


def ok(message: str) -> None:
    print(f"PASS: {message}")


def login(page: Page, base_url: str, username: str, password: str) -> None:
    page.goto(f"{base_url}/", wait_until="domcontentloaded")
    page.wait_for_selector('input[autocomplete="username"]', timeout=10000)
    page.get_by_label("Benutzername").fill(username)
    page.get_by_label("Passwort").fill(password)
    page.get_by_role("button", name="Anmelden").click()
    page.wait_for_function("() => location.pathname !== '/login' && !!document.querySelector('.page-header h1')", timeout=12000)
    page.wait_for_timeout(400)


OVERFLOW_JS = """
() => {
  const doc = document.documentElement;
  const vw = window.innerWidth;
  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (style.position === 'fixed') continue;
    if (el.closest('.table-wrap')) continue;
    if (rect.right > vw + 0.5 || rect.left < -0.5) {
      offenders.push({
        tag: el.tagName,
        cls: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
        left: Math.round(rect.left), right: Math.round(rect.right),
        text: (el.textContent || '').trim().slice(0, 30),
      });
      if (offenders.length >= 6) break;
    }
  }
  window.scrollTo(300, 0);
  const scrollX = window.scrollX;
  window.scrollTo(0, 0);
  return {
    scrollWidth: doc.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: vw,
    scrollX,
    overflowX: getComputedStyle(doc).overflowX,
    overscrollBehaviorX: getComputedStyle(doc).overscrollBehaviorX,
    offenders,
  };
}
"""

INPUT_FONT_JS = """
() => {
  const bad = [];
  for (const el of document.querySelectorAll('input, select, textarea')) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (el.offsetParent === null) continue;
    const fs = parseFloat(style.fontSize);
    if (fs < 16) bad.push({tag: el.tagName, type: el.getAttribute('type'), fs, label: el.getAttribute('aria-label') || ''});
  }
  return bad;
}
"""

TOUCH_JS = """
() => {
  const bad = [];
  const sel = 'button, a.btn, .bottom-link, .tab, .icon-btn, .nav-link, .more-link';
  for (const el of document.querySelectorAll(sel)) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (rect.height < 39.5 || rect.width < 39.5) {
      bad.push({
        tag: el.tagName,
        cls: (typeof el.className === 'string' ? el.className : '').slice(0, 50),
        w: Math.round(rect.width), h: Math.round(rect.height),
        text: (el.textContent || '').trim().slice(0, 24),
      });
      if (bad.length >= 8) break;
    }
  }
  return bad;
}
"""


def get_brew_ids(page: Page, base_url: str) -> list[int]:
    ids = page.evaluate(
        "async () => { const r = await fetch('/api/brews/', {credentials: 'same-origin'}); if (!r.ok) return []; const d = await r.json(); return d.map(b => b.id); }"
    )
    return ids or []


ROUTES = [
    "/", "/rezepte", "/sude", "/gaerung", "/tanks", "/abfuellung", "/rohstoffe",
    "/biersteuer", "/kunden", "/lieferungen", "/rechnungen", "/etiketten", "/verkostung", "/einstellungen",
]


def check_viewport(browser, base_url: str, username: str, password: str, width: int, height: int, mobile: bool, out_dir: Path, brew_ids: list[int], state: dict | None) -> dict | None:
    label = f"{'mobil' if mobile else 'desktop'} {width}x{height}"
    context = browser.new_context(
        viewport={"width": width, "height": height},
        is_mobile=mobile,
        has_touch=mobile,
        device_scale_factor=3 if mobile else 1,
        storage_state=state,
    )
    page = context.new_page()
    console_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

    routes = list(ROUTES)
    if brew_ids:
        routes.insert(3, f"/sude/{brew_ids[0]}")

    if state is None:
        login(page, base_url, username, password)
        state_out = context.storage_state()
    else:
        state_out = None

    for route in routes:
        page.goto(f"{base_url}{route}", wait_until="domcontentloaded")
        try:
            page.wait_for_selector(".page-header h1", timeout=8000)
        except Exception:  # noqa: BLE001
            fail(f"{label} {route}: keine Überschrift geladen (URL: {page.url})")
            continue
        page.wait_for_timeout(350)
        result = page.evaluate(OVERFLOW_JS)
        if result["scrollWidth"] > result["innerWidth"] + 0.5 or result["scrollX"] != 0:
            fail(f"{label} {route}: horizontales Scrollen (scrollWidth={result['scrollWidth']} > {result['innerWidth']}, scrollX={result['scrollX']})")
        if result["offenders"]:
            fail(f"{label} {route}: Überläufer {result['offenders'][:3]}")
        if mobile:
            if result["overflowX"] != "clip":
                fail(f"{label} {route}: overflow-x ist {result['overflowX']} statt clip")
            if result["overscrollBehaviorX"] != "none":
                fail(f"{label} {route}: overscroll-behavior-x ist {result['overscrollBehaviorX']} statt none")
            bad_inputs = page.evaluate(INPUT_FONT_JS)
            if bad_inputs:
                fail(f"{label} {route}: Inputs < 16px {bad_inputs[:3]}")
            bad_touch = page.evaluate(TOUCH_JS)
            if bad_touch:
                fail(f"{label} {route}: Touch-Ziele < 40px {bad_touch[:3]}")

        if route in SCREENSHOT_ROUTES and width in (1440, 390, 320):
            page.screenshot(path=str(out_dir / f"{'m' if mobile else 'd'}{width}-{route.strip('/').replace('/', '-') or 'dashboard'}.png"))

    # Modal auf schmalem/breitem Viewport
    if width in (320, 390, 1440):
        page.goto(f"{base_url}/sude", wait_until="domcontentloaded")
        page.wait_for_selector(".page-header h1", timeout=8000)
        page.wait_for_timeout(300)
        new_button = page.get_by_role("button", name="Neuer Sud")
        if new_button.count():
            new_button.first.click()
            page.wait_for_selector(".modal", timeout=5000)
            page.wait_for_timeout(250)
            modal_result = page.evaluate(OVERFLOW_JS)
            if modal_result["scrollWidth"] > modal_result["innerWidth"] + 0.5:
                fail(f"{label} Modal Neuer Sud: horizontales Scrollen")
            page.screenshot(path=str(out_dir / f"{'m' if mobile else 'd'}{width}-modal-sud.png"))
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

    if not mobile and width == 1440:
        # Fokus-Sichtbarkeit per Tab prüfen
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector(".page-header h1", timeout=8000)
        page.wait_for_timeout(300)
        focus_ok = False
        for _ in range(6):
            page.keyboard.press("Tab")
            info = page.evaluate("() => { const el = document.activeElement; if (!el) return null; const s = getComputedStyle(el); return {tag: el.tagName, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth}; }")
            if info and info["outlineStyle"] != "none" and info["outlineWidth"] not in ("0px", ""):
                focus_ok = True
                break
        if not focus_ok:
            fail("Desktop 1440: :focus-visible nicht sichtbar bei Tab-Navigation")
        sidebar_visible = page.evaluate("() => { const el = document.querySelector('.sidebar'); return el ? getComputedStyle(el).display !== 'none' : false; }")
        if not sidebar_visible:
            fail("Desktop 1440: Sidebar nicht sichtbar")
        page.screenshot(path=str(out_dir / "preview-desktop.png"))

    if mobile and width == 390:
        bottom_visible = page.evaluate("() => { const el = document.querySelector('.bottom-nav'); return el ? getComputedStyle(el).display !== 'none' : false; }")
        if not bottom_visible:
            fail("Mobil 390: Bottom-Navigation nicht sichtbar")
        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector(".page-header h1", timeout=8000)
        page.wait_for_timeout(400)
        page.screenshot(path=str(out_dir / "preview-mobile.png"))

    if console_errors:
        fail(f"{label}: Konsole/JS-Fehler: {console_errors[:4]}")
    else:
        ok(f"{label}: {len(routes)} Routen ohne Überläufe/JS-Fehler geprüft")

    context.close()
    return state_out


def check_pwa(browser, base_url: str, out_dir: Path) -> None:
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    page.goto(f"{base_url}/login", wait_until="domcontentloaded")
    info = page.evaluate(
        """async () => {
  const link = document.querySelector('link[rel="manifest"]');
  const out = { manifestLink: link ? link.href : null, manifest: null, icons: [], apple: null, meta: {} };
  out.meta.viewport = (document.querySelector('meta[name="viewport"]') || {}).content || '';
  out.meta.themeColor = (document.querySelector('meta[name="theme-color"]') || {}).content || '';
  out.meta.appleCapable = (document.querySelector('meta[name="apple-mobile-web-app-capable"]') || {}).content || '';
  out.meta.appleTitle = (document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || '';
  const appleLink = document.querySelector('link[rel="apple-touch-icon"]');
  if (appleLink) {
    const img = new Image(); img.src = appleLink.href;
    await new Promise(res => { img.onload = res; img.onerror = res; });
    out.apple = { href: appleLink.href, naturalWidth: img.naturalWidth };
  }
  if (link) {
    try {
      const res = await fetch(link.href); out.manifestStatus = res.status; out.manifest = await res.json();
    } catch (e) { out.manifestError = String(e); }
    if (out.manifest) {
      for (const icon of out.manifest.icons || []) {
        const img = new Image(); img.src = icon.src;
        await new Promise(res => { img.onload = res; img.onerror = res; });
        const r = await fetch(icon.src);
        out.icons.push({ src: icon.src, sizes: icon.sizes, purpose: icon.purpose || 'any', status: r.status, naturalWidth: img.naturalWidth });
      }
    }
  }
  try { const r = await fetch('/sw.js'); out.swStatus = r.status; } catch (e) { out.swError = String(e); }
  return out;
}"""
    )
    m = info.get("manifest") or {}
    required = ["name", "short_name", "start_url", "display", "theme_color", "background_color"]
    missing = [key for key in required if not m.get(key)]
    if not info.get("manifestLink") or info.get("manifestStatus") != 200 or missing:
        fail(f"PWA: Manifest unvollständig (link={info.get('manifestLink')}, status={info.get('manifestStatus')}, fehlt={missing})")
    else:
        if m.get("display") != "standalone":
            fail(f"PWA: display ist {m.get('display')} statt standalone")
        sizes = {icon["sizes"] for icon in info["icons"]}
        purposes = {icon.get("purpose", "any") for icon in info["icons"]}
        if "192x192" not in sizes or "512x512" not in sizes or "maskable" not in purposes:
            fail(f"PWA: Icons unvollständig (sizes={sizes}, purposes={purposes})")
        bad_icons = [icon for icon in info["icons"] if icon["status"] != 200 or icon["naturalWidth"] == 0]
        if bad_icons:
            fail(f"PWA: Icon nicht ladbar: {bad_icons}")
        ok("PWA: Manifest + Icons (192/512/maskable) vorhanden")
    apple = info.get("apple") or {}
    if not apple.get("href") or apple.get("naturalWidth") != 180:
        fail(f"PWA: apple-touch-icon fehlt oder nicht 180px: {apple}")
    meta = info.get("meta", {})
    if "viewport-fit=cover" not in meta.get("viewport", "") or not meta.get("themeColor") or meta.get("appleCapable") != "yes":
        fail(f"PWA: Meta-Tags unvollständig: {meta}")
    if info.get("swStatus") != 200:
        fail(f"PWA: /sw.js Status {info.get('swStatus')}")
    else:
        ok("PWA: sw.js, apple-touch-icon, Meta-Tags vorhanden")
    context.close()


def check_offline(browser, base_url: str, out_dir: Path, state: dict) -> None:
    context = browser.new_context(viewport={"width": 1280, "height": 800}, storage_state=state)
    page = context.new_page()
    page.goto(f"{base_url}/", wait_until="networkidle")
    try:
        page.evaluate("() => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))])")
    except Exception:  # noqa: BLE001
        fail("Offline: Service Worker nicht bereit (Secure Context nötig – localhost/HTTPS)")
        context.close()
        return
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(600)
    controlled = page.evaluate("() => Boolean(navigator.serviceWorker.controller)")
    if not controlled:
        fail("Offline: Seite wird nach Reload nicht vom Service Worker kontrolliert")
        context.close()
        return

    page.goto(f"{base_url}/gaerung", wait_until="networkidle")
    page.wait_for_timeout(500)
    page.goto(f"{base_url}/", wait_until="networkidle")
    page.wait_for_timeout(500)

    context.set_offline(True)
    try:
        page.goto(f"{base_url}/gaerung", wait_until="domcontentloaded", timeout=15000)
        page.wait_for_timeout(1200)
        body = page.inner_text("body")
        if "Gärüberwachung" not in body:
            fail("Offline: App-Shell/Deep-Link /gaerung lädt offline nicht")
        elif "Offline" not in body and "nicht erreichbar" not in body:
            fail("Offline: Kein Offline-Hinweis sichtbar")
        else:
            ok("Offline: App-Shell + Deep-Link + Offline-Banner funktionieren")

        if "Wartet auf Synchronisierung" in body:
            notes.append("Offline: Queue war bereits gefüllt")

        buttons = page.get_by_role("button", name="Messung erfassen")
        if buttons.count() == 0:
            fail("Offline: Kein aktiver Sud mit 'Messung erfassen' vorhanden (Demo-Daten nötig)")
        else:
            buttons.first.click()
            page.wait_for_selector(".modal", timeout=5000)
            page.locator(".modal").get_by_label("Temperatur (°C)").fill("17.9")
            page.locator(".modal").get_by_label("Notiz").fill("Offline-Test")
            page.locator(".modal-footer button[type=submit]").click()
            try:
                page.wait_for_selector("text=Wartet auf Synchronisierung", timeout=6000)
                queued_text = page.inner_text("body")
                if "Offline-Test" in queued_text or "Gärungsmessung" in queued_text:
                    ok("Offline: Gärungsmessung wurde lokal in der Outbox gespeichert")
                else:
                    fail("Offline: Queue-Eintrag nicht sichtbar")
            except Exception:  # noqa: BLE001
                fail("Offline: Messung wurde nicht in der Outbox gespeichert")
            page.screenshot(path=str(out_dir / "offline-queue.png"))

            context.set_offline(False)
            try:
                page.wait_for_function("() => !document.body.innerText.includes('Wartet auf Synchronisierung')", timeout=20000)
                page.wait_for_timeout(1200)
                verify = page.evaluate(
                    """async () => {
  const r = await fetch('/api/fermentation-readings/', {credentials: 'same-origin'});
  const list = await r.json();
  const found = list.find(x => x.note === 'Offline-Test');
  if (!found) return { found: false };
  const csrf = (document.cookie.split('; ').find(c => c.startsWith('csrftoken=')) || '').split('=')[1] || '';
  const del = await fetch('/api/fermentation-readings/' + found.id + '/', {method: 'DELETE', credentials: 'same-origin', headers: {'X-CSRFToken': decodeURIComponent(csrf)}});
  return { found: true, deleted: del.status };
}"""
                )
                if verify.get("found"):
                    ok(f"Offline: Synchronisierung nach Wiederverbindung erfolgreich (Testeintrag aufgeräumt: HTTP {verify.get('deleted')})")
                else:
                    fail("Offline: Nach Synchronisierung keine Messung auf dem Server gefunden")
            except Exception as exc:  # noqa: BLE001
                fail(f"Offline: Synchronisierung nach Wiederverbindung fehlgeschlagen ({exc})")
    finally:
        try:
            context.set_offline(False)
        except Exception:  # noqa: BLE001
            pass
        context.close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--username", default="admin")
    parser.add_argument("--password", required=True)
    parser.add_argument("--out-dir", default="/tmp/brauklar-ui")
    parser.add_argument("--skip-offline", action="store_true")
    args = parser.parse_args()

    base_url = args.base_url.rstrip("/")
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # Login-Fehlerfall + Erfolg auf frischem Kontext testen
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        page.goto(f"{base_url}/login", wait_until="domcontentloaded")
        page.get_by_label("Benutzername").fill(args.username)
        page.get_by_label("Passwort").fill("falsches-passwort")
        page.get_by_role("button", name="Anmelden").click()
        try:
            page.wait_for_selector(".form-error-box", timeout=5000)
            ok("Login: falsches Passwort zeigt klare Fehlermeldung")
        except Exception:  # noqa: BLE001
            fail("Login: falsches Passwort zeigt keine Fehlermeldung")
        page.get_by_label("Passwort").fill(args.password)
        page.get_by_role("button", name="Anmelden").click()
        try:
            page.wait_for_function("() => location.pathname !== '/login' && !!document.querySelector('.page-header h1')", timeout=12000)
            ok("Login: Anmeldung mit Admin-Passwort erfolgreich")
        except Exception:  # noqa: BLE001
            fail("Login: Anmeldung mit Admin-Passwort fehlgeschlagen")
        state = context.storage_state()
        brew_ids = get_brew_ids(page, base_url)
        context.close()

        check_pwa(browser, base_url, out_dir)

        # Desktop- und Mobilbreiten
        check_viewport(browser, base_url, args.username, args.password, 1440, 900, False, out_dir, brew_ids, state)
        for width, height in [(1024, 768), (1280, 800), (1920, 1080)]:
            check_viewport(browser, base_url, args.username, args.password, width, height, False, out_dir, brew_ids, state)
        mobile_state = None
        for width, height in MOBILE_WIDTHS:
            state_in = mobile_state or state
            result_state = check_viewport(browser, base_url, args.username, args.password, width, height, True, out_dir, brew_ids, state_in)
            if result_state:
                mobile_state = result_state
        # 768 px Tablet
        check_viewport(browser, base_url, args.username, args.password, 768, 1024, False, out_dir, brew_ids, state)

        is_secure = base_url.startswith("https://") or "localhost" in base_url or "127.0.0.1" in base_url
        if args.skip_offline:
            notes.append("Offline-Test übersprungen (--skip-offline)")
        elif not is_secure:
            notes.append("Offline-Test übersprungen: http://<IP> ist kein Secure Context (nur localhost/HTTPS)")
        else:
            check_offline(browser, base_url, out_dir, state)

        browser.close()

    summary = {"failures": failures, "notes": notes, "checks": len(failures) + len(notes)}
    (out_dir / "ui-check-result.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print("\n=== ERGEBNIS ===")
    if failures:
        print(f"FEHLGESCHLAGEN: {len(failures)} Fehler")
        for item in failures:
            print(" -", item)
        return 1
    print("ALLE UI-/PWA-/OFFLINE-CHECKS GRÜN")
    for item in notes:
        print(" -", item)
    return 0


if __name__ == "__main__":
    sys.exit(main())
