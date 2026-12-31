#!/usr/bin/env python3
"""Erzeugt die PWA-Icons für BrauKlar (lokale Assets, kein CDN).

Aufruf: .venv/bin/python tools/make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "frontend" / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

AMBER = (180, 83, 9, 255)
AMBER_DARK = (146, 64, 14, 255)
CREAM = (255, 247, 230, 255)
FOAM = (255, 255, 255, 255)
BEER = (253, 224, 71, 255)


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4  # supersampling für glatte Kanten
    s = size * scale
    img = Image.new("RGBA", (s, s), AMBER if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if not maskable:
        draw.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=AMBER)

    # Motiv: Bierkrug (Mug) – bei maskable nur in der zentralen 70-%-Safezone
    k = s * (0.56 if maskable else 0.68)
    left = (s - k) / 2
    top = (s - k) / 2
    w = k
    h = k

    # Krugkörper
    body = [left + w * 0.12, top + h * 0.22, left + w * 0.76, top + h * 0.86]
    draw.rounded_rectangle(body, radius=int(w * 0.08), fill=CREAM)
    # Bier im Krug
    beer = [left + w * 0.19, top + h * 0.44, left + w * 0.69, top + h * 0.79]
    draw.rounded_rectangle(beer, radius=int(w * 0.04), fill=BEER)
    # Griff
    draw.arc(
        [left + w * 0.62, top + h * 0.34, left + w * 1.0, top + h * 0.74],
        start=-80, end=80, fill=CREAM, width=int(w * 0.09),
    )
    # Schaum
    for cx, cy, r in [(0.3, 0.2, 0.15), (0.5, 0.15, 0.17), (0.68, 0.21, 0.13), (0.42, 0.27, 0.12), (0.58, 0.28, 0.12)]:
        draw.ellipse(
            [left + w * (cx - r), top + h * (cy - r * 0.9), left + w * (cx + r), top + h * (cy + r * 0.9)],
            fill=FOAM,
        )
    # Krug-Highlight
    draw.rounded_rectangle(
        [left + w * 0.18, top + h * 0.32, left + w * 0.23, top + h * 0.8],
        radius=int(w * 0.02), fill=AMBER_DARK,
    )
    return img.resize((size, size), Image.LANCZOS)


for name, size, maskable in [
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
    ("apple-touch-icon-180.png", 180, True),
]:
    img = draw_icon(size, maskable=maskable)
    if maskable:
        # apple-touch-icon: undurchsichtiger Hintergrund
        bg = Image.new("RGB", img.size, AMBER[:3])
        bg.paste(img, mask=img.split()[-1])
        img = bg.convert("RGB")
    img.save(OUT / name, optimize=True)
    print("geschrieben:", OUT / name)

favicon_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#b45309"/>
  <rect x="17" y="20" width="26" height="30" rx="4" fill="#fff7e6"/>
  <rect x="21" y="33" width="18" height="13" rx="2" fill="#fde047"/>
  <path d="M43 27c7 0 7 15 0 15" fill="none" stroke="#fff7e6" stroke-width="4" stroke-linecap="round"/>
  <circle cx="25" cy="19" r="6" fill="#fff"/>
  <circle cx="34" cy="17" r="7" fill="#fff"/>
  <circle cx="41" cy="20" r="5" fill="#fff"/>
</svg>
"""
(ROOT / "app" / "frontend" / "public" / "favicon.svg").write_text(favicon_svg, encoding="utf-8")
print("geschrieben: favicon.svg")
