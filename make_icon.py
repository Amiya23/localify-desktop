"""Generate Localify app icon: black rounded square, red disc, white play glyph."""
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

RED = (229, 9, 47, 255)
BG = (11, 11, 11, 255)
WHITE = (255, 255, 255, 255)
DARK = (18, 18, 18, 255)

# rounded square background
pad = 56
r = 210
d.rounded_rectangle([pad, pad, S - pad, S - pad], radius=r, fill=BG)

# outer red ring (vinyl / disc)
cx, cy = S // 2, S // 2
outer = 372
d.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], fill=RED)

# inner dark disc
inner = 300
d.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], fill=DARK)

# play triangle (optically centered: shift right by ~4% of width)
tri_w, tri_h = 210, 246
left = cx - tri_w // 2 + 20
top = cy - tri_h // 2
d.polygon(
    [(left, top), (left, top + tri_h), (left + tri_w, cy)],
    fill=WHITE,
)

img.save("build/icon.png")

sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
img.save("build/icon.ico", sizes=sizes)
print("icon.png + icon.ico written")
