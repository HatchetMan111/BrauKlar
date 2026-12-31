"""PDF-Erzeugung (Rechnung, Sudprotokoll, Biersteuer-Erklärung, Etiketten, Gebinde-Label)."""
from __future__ import annotations

import io
from datetime import date
from decimal import Decimal

from django.http import HttpResponse
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..models import Brew, Invoice, Keg, Recipe
from .settings import get_settings
from .tax import tax_summary

ACCENT = colors.HexColor("#B45309")  # Brau-Gold/Bernstein
DARK = colors.HexColor("#1F2937")
MUTED = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")

MONTH_NAMES = [
    "Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember",
]


def fmt_num(value, places: int = 2) -> str:
    if value is None:
        return "–"
    number = Decimal(value)
    text = f"{number:,.{places}f}"
    return text.replace(",", "X").replace(".", ",").replace("X", ".")


def fmt_date(value) -> str:
    if not value:
        return "–"
    if isinstance(value, str):
        return value
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    return value.strftime("%d.%m.%Y %H:%M")


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("BTitle", parent=base["Title"], fontSize=18, leading=22, textColor=DARK, spaceAfter=2),
        "subtitle": ParagraphStyle("BSub", parent=base["Normal"], fontSize=10, leading=13, textColor=MUTED),
        "h2": ParagraphStyle("BH2", parent=base["Heading2"], fontSize=12, leading=15, textColor=ACCENT, spaceBefore=10, spaceAfter=4),
        "normal": ParagraphStyle("BNormal", parent=base["Normal"], fontSize=9.5, leading=13, textColor=DARK),
        "small": ParagraphStyle("BSmall", parent=base["Normal"], fontSize=8, leading=10.5, textColor=MUTED),
    }


def _response(buffer: io.BytesIO, filename: str) -> HttpResponse:
    pdf = buffer.getvalue()
    response = HttpResponse(pdf, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Content-Length"] = str(len(pdf))
    return response


def _build(buffer: io.BytesIO, title: str, header_right: str, elements: list) -> None:
    def decorate(canvas_obj, doc):
        canvas_obj.saveState()
        canvas_obj.setFillColor(ACCENT)
        canvas_obj.rect(0, A4[1] - 18 * mm, A4[0], 3 * mm, stroke=0, fill=1)
        canvas_obj.setFont("Helvetica-Bold", 9)
        canvas_obj.setFillColor(DARK)
        canvas_obj.drawString(doc.leftMargin, A4[1] - 14 * mm, title)
        canvas_obj.setFont("Helvetica", 8)
        canvas_obj.setFillColor(MUTED)
        canvas_obj.drawRightString(A4[0] - doc.rightMargin, A4[1] - 14 * mm, header_right)
        canvas_obj.setFont("Helvetica", 7.5)
        canvas_obj.setFillColor(MUTED)
        canvas_obj.drawString(doc.leftMargin, 10 * mm, "Erstellt mit BrauKlar – Brauerei- und Biersteuerakte")
        canvas_obj.restoreState()

    doc = SimpleDocTemplate(
        buffer, pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm, topMargin=26 * mm, bottomMargin=16 * mm,
        title=title,
    )
    doc.build(elements, onFirstPage=decorate, onLaterPages=decorate)


def _kv_table(rows: list[tuple[str, str]], col_widths=(45 * mm, 80 * mm)) -> Table:
    table = Table(rows, colWidths=list(col_widths))
    table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
                ("TEXTCOLOR", (1, 0), (1, -1), DARK),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("LINEBELOW", (0, 0), (-1, -1), 0.3, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    return table


# ── Rechnung ─────────────────────────────────────────────────────────────────
def invoice_pdf(invoice: Invoice) -> HttpResponse:
    settings = get_settings()
    styles = _styles()
    elements: list = []
    elements.append(Paragraph(f"Rechnung {invoice.number}", styles["title"]))
    elements.append(Spacer(1, 4 * mm))

    sender = [settings.brewery_name, settings.street, f"{settings.zip_code} {settings.city}".strip()]
    sender = [line for line in sender if line.strip()]
    elements.append(Paragraph("<br/>".join(sender), styles["small"]))
    elements.append(Spacer(1, 4 * mm))
    elements.append(Paragraph(invoice.customer.address_block.replace("\n", "<br/>"), styles["normal"]))
    elements.append(Spacer(1, 6 * mm))

    meta = [("Rechnungsnummer", invoice.number), ("Rechnungsdatum", fmt_date(invoice.issued_on))]
    if invoice.due_on:
        meta.append(("Fällig am", fmt_date(invoice.due_on)))
    if invoice.delivery:
        meta.append(("Lieferung", fmt_date(invoice.delivery.delivered_on)))
    if settings.tax_number:
        meta.append(("Steuernummer", settings.tax_number))
    elements.append(_kv_table(meta))
    elements.append(Spacer(1, 6 * mm))

    header = ["Beschreibung", "Menge", "Einheit", "Einzelpreis", "USt.", "Netto"]
    rows = [header]
    for line in invoice.lines.all():
        rows.append(
            [
                line.description,
                fmt_num(line.quantity, 2),
                line.unit,
                f"{fmt_num(line.unit_price)} €",
                f"{fmt_num(line.tax_rate, 1)} %",
                f"{fmt_num(line.line_net)} €",
            ]
        )
    table = Table(rows, colWidths=[62 * mm, 18 * mm, 16 * mm, 26 * mm, 16 * mm, 28 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TEXTCOLOR", (0, 0), (-1, 0), DARK),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 5 * mm))

    totals = [
        ["Netto gesamt", f"{fmt_num(invoice.net_total)} €"],
        ["Umsatzsteuer", f"{fmt_num(invoice.tax_total)} €"],
        ["Brutto gesamt", f"{fmt_num(invoice.gross_total)} €"],
    ]
    totals_table = Table(totals, colWidths=[45 * mm, 35 * mm])
    totals_table.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("LINEABOVE", (0, -1), (-1, -1), 0.6, DARK),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(totals_table)

    if invoice.note:
        elements.append(Spacer(1, 5 * mm))
        elements.append(Paragraph(invoice.note.replace("\n", "<br/>"), styles["normal"]))
    elements.append(Spacer(1, 8 * mm))
    note = ["Zahlbar ohne Abzug innerhalb von 14 Tagen."]
    if invoice.status == "bezahlt":
        note = ["Die Rechnung wurde bereits bezahlt – vielen Dank!"]
    elif invoice.status == "storniert":
        note = ["Diese Rechnung wurde storniert."]
    elements.append(Paragraph(" ".join(note), styles["small"]))

    buffer = io.BytesIO()
    _build(buffer, f"{settings.brewery_name} · Rechnung {invoice.number}", fmt_date(invoice.issued_on), elements)
    return _response(buffer, f"rechnung-{invoice.number}.pdf")


# ── Sudprotokoll ─────────────────────────────────────────────────────────────
def brew_protocol_pdf(brew: Brew) -> HttpResponse:
    settings = get_settings()
    styles = _styles()
    recipe = brew.recipe
    elements: list = []
    elements.append(Paragraph(f"Sudprotokoll {brew.brew_number}", styles["title"]))
    elements.append(Paragraph(f"{recipe.name} · {recipe.style or 'ohne Sortenangabe'}", styles["subtitle"]))
    elements.append(Spacer(1, 4 * mm))

    meta = [
        ("Braudatum", fmt_date(brew.brewed_on)),
        ("Status", brew.get_status_display()),
        ("Rezept", recipe.name),
        ("Ausbeute", f"{fmt_num(brew.volume_l, 1)} l" if brew.volume_l is not None else "–"),
        ("Stammwürze", f"{fmt_num(brew.og_plato, 2)} °P" if brew.og_plato is not None else "–"),
        ("Endvergärung", f"{fmt_num(brew.fg_plato, 2)} °P" if brew.fg_plato is not None else "–"),
        ("Alkohol (geschätzt)", f"{fmt_num(brew.calculated_abv, 1)} % vol" if brew.calculated_abv is not None else "–"),
        ("Kochzeit", f"{recipe.boil_time_min} min"),
    ]
    elements.append(_kv_table(meta))
    if brew.notes:
        elements.append(Spacer(1, 3 * mm))
        elements.append(Paragraph("Notizen", styles["h2"]))
        elements.append(Paragraph(brew.notes.replace("\n", "<br/>"), styles["normal"]))

    elements.append(Paragraph("Zutaten (Rezept)", styles["h2"]))
    rows = [["Art", "Zutat", "Menge", "Hinweis"]]
    for ing in recipe.ingredients.all():
        rows.append([ing.get_kind_display(), ing.name, f"{fmt_num(ing.quantity, 3)} {ing.unit}", ing.note or ""])
    if len(rows) == 1:
        rows.append(["–", "Keine Zutaten hinterlegt", "", ""])
    table = Table(rows, colWidths=[24 * mm, 62 * mm, 30 * mm, 50 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    elements.append(table)

    elements.append(Paragraph("Gärüberwachung", styles["h2"]))
    readings = list(brew.readings.order_by("measured_at", "id"))
    rows = [["Zeitpunkt", "Temperatur", "Spindelwert", "pH", "Notiz"]]
    for reading in readings:
        rows.append(
            [
                fmt_date(reading.measured_at),
                f"{fmt_num(reading.temp_c, 1)} °C" if reading.temp_c is not None else "–",
                f"{fmt_num(reading.gravity_plato, 2)} °P" if reading.gravity_plato is not None else "–",
                fmt_num(reading.ph, 2) if reading.ph is not None else "–",
                reading.note or "",
            ]
        )
    if len(rows) == 1:
        rows.append(["–", "Noch keine Messwerte", "", "", ""])
    table = Table(rows, colWidths=[38 * mm, 28 * mm, 30 * mm, 20 * mm, 50 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    elements.append(table)

    logs = list(brew.logs.order_by("at", "id"))
    if logs:
        elements.append(Paragraph("Sudprotokoll", styles["h2"]))
        rows = [["Zeitpunkt", "Schritt", "Notiz"]]
        for log in logs:
            rows.append([fmt_date(log.at), log.get_step_display(), log.note])
        table = Table(rows, colWidths=[38 * mm, 30 * mm, 98 * mm], repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                    ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
                ]
            )
        )
        elements.append(table)

    buffer = io.BytesIO()
    _build(
        buffer,
        f"{settings.brewery_name} · Sudprotokoll {brew.brew_number}",
        fmt_date(timezone.localdate()),
        elements,
    )
    return _response(buffer, f"sudprotokoll-{brew.brew_number}.pdf")


# ── Biersteuer-Erklärung ─────────────────────────────────────────────────────
def tax_year_pdf(year: int) -> HttpResponse:
    settings = get_settings()
    styles = _styles()
    summary = tax_summary(year)
    elements: list = []
    elements.append(Paragraph(f"Biersteuerbuch {year}", styles["title"]))
    elements.append(
        Paragraph(
            f"{settings.brewery_name} · Regelsteuersatz {fmt_num(summary['rate'])} €/hl", styles["subtitle"]
        )
    )
    elements.append(Spacer(1, 4 * mm))

    headers = ["Monat", "Einlagerung (l)", "Steuerpflichtig (l)", "Steuerfrei (l)", "Steuer (€)"]
    rows = [headers]
    for month in summary["months"]:
        if month["buchungen"] == 0:
            continue
        rows.append(
            [
                MONTH_NAMES[month["month"] - 1],
                fmt_num(month["einlagerung_l"]),
                fmt_num(month["steuerpflichtig_l"]),
                fmt_num(month["steuerfrei_l"]),
                fmt_num(month["steuer_eur"]),
            ]
        )
    totals = summary["totals"]
    rows.append(
        [
            "Gesamt",
            fmt_num(totals["einlagerung_l"]),
            fmt_num(totals["steuerpflichtig_l"]),
            fmt_num(totals["steuerfrei_l"]),
            fmt_num(totals["steuer_eur"]),
        ]
    )
    table = Table(rows, colWidths=[30 * mm, 34 * mm, 40 * mm, 30 * mm, 30 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                ("LINEABOVE", (0, -1), (-1, -1), 0.6, DARK),
                ("LINEBELOW", (0, 1), (-1, -2), 0.25, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 6 * mm))
    elements.append(
        Paragraph(
            f"Summe steuerpflichtige Menge: {fmt_num(totals['steuerpflichtig_l'])} l "
            f"({fmt_num(totals['steuerpflichtig_l'] / Decimal('100'), 2)} hl) · "
            f"Berechnete Biersteuer: {fmt_num(totals['steuer_eur'])} €",
            styles["normal"],
        )
    )
    elements.append(Spacer(1, 8 * mm))

    elements.append(Paragraph("Buchungen", styles["h2"]))
    from ..models import TaxEntry

    entries = list(TaxEntry.objects.filter(booked_on__year=year).select_related("brew").order_by("booked_on", "id"))
    rows = [["Datum", "Bewegungsart", "Menge (l)", "Steuerpflichtig", "Satz (€/hl)", "Steuer (€)", "Beleg / Notiz"]]
    for entry in entries:
        rate = entry.tax_rate if entry.tax_rate is not None else summary["rate"]
        from .tax import entry_tax

        rows.append(
            [
                fmt_date(entry.booked_on),
                entry.get_kind_display(),
                fmt_num(entry.volume_l),
                "ja" if entry.taxable else "nein",
                fmt_num(rate),
                fmt_num(entry_tax(entry, summary["rate"])),
                entry.note or (entry.brew.brew_number if entry.brew else ""),
            ]
        )
    if len(rows) == 1:
        rows.append(["–", "Keine Buchungen", "", "", "", "", ""])
    table = Table(rows, colWidths=[20 * mm, 38 * mm, 20 * mm, 20 * mm, 20 * mm, 20 * mm, 40 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (2, 1), (5, -1), "RIGHT"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT),
                ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 6 * mm))
    elements.append(
        Paragraph(
            "Hinweis: Diese Auswertung ist eine betriebliche Hilfe aus dem Biersteuerbuch und ersetzt weder die "
            "amtlichen Vordrucke noch eine steuerliche Beratung. Bitte Steuersatz und Buchungen vor der Abgabe prüfen.",
            styles["small"],
        )
    )
    buffer = io.BytesIO()
    _build(buffer, f"{settings.brewery_name} · Biersteuerbuch {year}", fmt_date(timezone.localdate()), elements)
    return _response(buffer, f"biersteuerbuch-{year}.pdf")


# ── Etikettendaten / Label-Vorschau ──────────────────────────────────────────
def label_defaults(recipe: Recipe) -> dict:
    label = getattr(recipe, "label", None)
    return {
        "product_name": (label.product_name if label and label.product_name else recipe.name),
        "beer_style": (label.beer_style if label and label.beer_style else recipe.style),
        "ingredients_text": (label.ingredients_text if label else "Wasser, Gerstenmalz, Hopfen, Hefe"),
        "allergens": (label.allergens if label else "Glutenhaltiges Getreide (Gerste)"),
        "alcohol_percent": (label.alcohol_percent if label and label.alcohol_percent is not None else recipe.target_abv),
        "original_gravity": (
            label.original_gravity if label and label.original_gravity is not None else recipe.target_og_plato
        ),
        "net_volume_ml": (label.net_volume_ml if label else 500),
        "best_before_months": (label.best_before_months if label else 6),
        "lot_number": (label.lot_number if label else ""),
        "manufacturer_name": (label.manufacturer_name if label else ""),
        "manufacturer_address": (label.manufacturer_address if label else ""),
        "additional_info": (label.additional_info if label else ""),
    }


def label_pdf(recipe: Recipe) -> HttpResponse:
    settings = get_settings()
    data = label_defaults(recipe)
    buffer = io.BytesIO()
    width, height = A4
    c = canvas.Canvas(buffer, pagesize=A4)
    c.setTitle(f"Etikett {data['product_name']}")
    # Label card 120 × 80 mm centered on A4
    card_w, card_h = 120 * mm, 80 * mm
    x = (width - card_w) / 2
    y = (height - card_h) / 2
    c.setFillColor(colors.white)
    c.setStrokeColor(DARK)
    c.setLineWidth(0.8)
    c.roundRect(x, y, card_w, card_h, 4 * mm, stroke=1, fill=1)
    c.setFillColor(ACCENT)
    c.rect(x, y + card_h - 5 * mm, card_w, 5 * mm, stroke=0, fill=1)

    c.setFillColor(DARK)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(x + 7 * mm, y + card_h - 19 * mm, str(data["product_name"])[:34])
    c.setFont("Helvetica", 11)
    c.setFillColor(MUTED)
    c.drawString(x + 7 * mm, y + card_h - 25 * mm, str(data["beer_style"] or ""))

    c.setFont("Helvetica", 9)
    c.setFillColor(DARK)
    lines = []
    if data["alcohol_percent"] is not None:
        lines.append(f"Alkohol: {fmt_num(data['alcohol_percent'], 1)} % vol")
    if data["original_gravity"] is not None:
        lines.append(f"Stammwürze: {fmt_num(data['original_gravity'], 1)} °P")
    lines.append(f"Nennfüllmenge: {data['net_volume_ml']} ml")
    if data["lot_number"]:
        lines.append(f"Los: {data['lot_number']}")
    lines.append(f"Mindestens haltbar: {data['best_before_months']} Monate ab Abfüllung")
    yy = y + card_h - 34 * mm
    for line in lines:
        c.drawString(x + 7 * mm, yy, line)
        yy -= 4.5 * mm

    c.setFont("Helvetica-Bold", 8)
    c.drawString(x + 7 * mm, y + 22 * mm, "Zutaten:")
    c.setFont("Helvetica", 8)
    text_obj = c.beginText(x + 22 * mm, y + 22 * mm)
    text_obj.setLeading(10)
    ingredients = str(data["ingredients_text"] or "")
    text_obj.textLine(ingredients[:80])
    c.drawText(text_obj)
    if data["allergens"]:
        c.setFont("Helvetica-Bold", 8)
        c.drawString(x + 7 * mm, y + 15 * mm, f"Allergene: {data['allergens']}")
    c.setFont("Helvetica", 7.5)
    c.setFillColor(MUTED)
    manufacturer = " ".join(
        part for part in [data["manufacturer_name"] or settings.brewery_name,
                          " ".join(p for p in [settings.street, f"{settings.zip_code} {settings.city}".strip()] if p)]
        if part
    )
    c.drawString(x + 7 * mm, y + 9 * mm, manufacturer[:95])
    if data["additional_info"]:
        c.drawString(x + 7 * mm, y + 5 * mm, str(data["additional_info"])[:110])
    c.showPage()
    c.save()
    return _response(buffer, f"etikett-{recipe.pk}.pdf")


# ── Gebinde-QR-Label ─────────────────────────────────────────────────────────
def keg_label_pdf(keg: Keg, trace_url: str) -> HttpResponse:
    from .qr import qr_matrix

    buffer = io.BytesIO()
    width, height = A4
    c = canvas.Canvas(buffer, pagesize=A4)
    c.setTitle(f"Gebinde {keg.code}")
    card_w, card_h = 100 * mm, 70 * mm
    x = (width - card_w) / 2
    y = (height - card_h) / 2
    c.setFillColor(colors.white)
    c.setStrokeColor(DARK)
    c.setLineWidth(0.8)
    c.roundRect(x, y, card_w, card_h, 4 * mm, stroke=1, fill=1)
    c.setFillColor(ACCENT)
    c.rect(x, y + card_h - 4 * mm, card_w, 4 * mm, stroke=0, fill=1)

    c.setFillColor(DARK)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(x + 6 * mm, y + card_h - 16 * mm, keg.code)
    c.setFont("Helvetica", 10)
    c.setFillColor(MUTED)
    c.drawString(x + 6 * mm, y + card_h - 22 * mm, f"{keg.get_kind_display()} · {fmt_num(keg.capacity_l, 1)} l")

    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(DARK)
    c.drawString(x + 6 * mm, y + card_h - 32 * mm, keg.brew.recipe.name[:36])
    c.setFont("Helvetica", 9)
    c.drawString(x + 6 * mm, y + card_h - 38 * mm, f"Sud {keg.brew.brew_number}")
    if keg.filled_at:
        c.drawString(x + 6 * mm, y + card_h - 43 * mm, f"Abfüllung {fmt_date(keg.filled_at)}")

    matrix = qr_matrix(trace_url)
    modules = len(matrix)
    qr_size = 36 * mm
    cell = qr_size / modules
    qx = x + card_w - qr_size - 6 * mm
    qy = y + 6 * mm
    c.setFillColor(colors.black)
    for row_idx, row in enumerate(matrix):
        for col_idx, dark in enumerate(row):
            if dark:
                c.rect(qx + col_idx * cell, qy + (modules - 1 - row_idx) * cell, cell, cell, stroke=0, fill=1)
    c.setFont("Helvetica", 7)
    c.setFillColor(MUTED)
    c.drawString(x + 6 * mm, y + 6 * mm, "Rückverfolgbarkeit per QR-Code scannen")
    c.showPage()
    c.save()
    return _response(buffer, f"gebinde-{keg.code}.pdf")


def keg_trace_url(request, keg: Keg) -> str:
    return request.build_absolute_uri(f"/trace/{keg.token}")
