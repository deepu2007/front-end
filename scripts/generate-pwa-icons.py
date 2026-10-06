#!/usr/bin/env python3
"""Regenerate public/icons/* from src/assets/previu-logo-white.png.

Run: python3 scripts/generate-pwa-icons.py   (needs Pillow)

PLACEHOLDER ICONS: the wordmark is centred on --brand-dark (#0d1e35). A square
app-icon mark from design should replace these (drop PNGs of the same names into
public/icons/ and stop running this script). Manifests and icon files cannot read
CSS variables, so the colour is duplicated here and in public/manifest.json.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src/assets/previu-logo-white.png"
OUT = ROOT / "public/icons"
NAVY = (13, 30, 53, 255)  # --brand-dark

logo = Image.open(SRC).convert("RGBA")


def icon(size, width_fill):
    """Square icon with the wordmark spanning `width_fill` of the canvas width."""
    canvas = Image.new("RGBA", (size, size), NAVY)
    w = round(size * width_fill)
    h = round(logo.height * w / logo.width)
    canvas.alpha_composite(logo.resize((w, h), Image.LANCZOS), ((size - w) // 2, (size - h) // 2))
    return canvas.convert("RGB")


OUT.mkdir(parents=True, exist_ok=True)
icon(192, 0.82).save(OUT / "icon-192.png", optimize=True)
icon(512, 0.82).save(OUT / "icon-512.png", optimize=True)
# Maskable: platforms crop to a circle/squircle; keep the wordmark inside the safe zone.
icon(512, 0.62).save(OUT / "icon-maskable-512.png", optimize=True)
icon(180, 0.82).save(OUT / "apple-touch-icon.png", optimize=True)
icon(32, 0.92).save(OUT / "favicon-32.png", optimize=True)
