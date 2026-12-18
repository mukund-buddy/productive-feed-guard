#!/usr/bin/env python3
"""Generate Productive Feed Guard icons (16/48/128 PNG) with Pillow."""
from PIL import Image, ImageDraw
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
os.makedirs(OUT, exist_ok=True)

S = 512  # draw at 4x for crisp downscale
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Rounded dark background
d.rounded_rectangle([16, 16, S - 16, S - 16], radius=112, fill=(15, 23, 42, 255), outline=(30, 45, 70, 255), width=8)

# Soft glow behind shield
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([110, 70, 402, 400], fill=(52, 211, 153, 46))
img = Image.alpha_composite(img, glow)
d = ImageDraw.Draw(img)

# Shield (outer emerald, inner deep teal)
outer = [(256, 78), (416, 134), (416, 276), (388, 344), (334, 402), (256, 438), (178, 402), (124, 344), (96, 276), (96, 134)]
inner = [(256, 112), (382, 156), (382, 272), (360, 326), (318, 372), (256, 400), (194, 372), (152, 326), (130, 272), (130, 156)]
d.polygon(outer, fill=(52, 211, 153, 255))
d.polygon(inner, fill=(6, 95, 70, 255))

# Check mark
pts = [(178, 258), (232, 312), (346, 192)]
d.line(pts, fill=(236, 253, 245, 255), width=48, joint="curve")
for p in (pts[0], pts[-1]):
    r = 24
    d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(236, 253, 245, 255))

for size in (128, 48, 16):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"icon{size}.png"))

print("icons written to", OUT)
