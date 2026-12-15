# Draws the Deadline app icon: a progress arc closing in on a flag-topped finish tick.
from PIL import Image, ImageDraw, ImageFont
import os, sys
out = sys.argv[1]
S = 1024
img = Image.new('RGB', (S, S), (14, 15, 18))
d = ImageDraw.Draw(img)
# subtle radial glow
for r in range(520, 0, -8):
    a = int(22 * (1 - r / 520))
    d.ellipse([S/2 - r, S/2 - r, S/2 + r, S/2 + r], fill=(14 + a, 15 + a // 2, 18))
pad, w = 210, 74
box = [pad, pad, S - pad, S - pad]
d.arc(box, 0, 360, fill=(40, 42, 48), width=w)
d.arc(box, -90, 215, fill=(255, 91, 46), width=w)
# rounded caps
import math
cx = cy = S / 2; R = (S - 2 * pad) / 2 - w / 2
for ang in (-90, 215):
    x = cx + R * math.cos(math.radians(ang)); y = cy + R * math.sin(math.radians(ang))
    d.ellipse([x - w/2, y - w/2, x + w/2, y + w/2], fill=(255, 91, 46))
# "D"
font = None
for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
    if os.path.exists(f): font = ImageFont.truetype(f, 380)
d.text((cx + 6, cy + 10), 'D', font=font, fill=(255, 255, 255), anchor='mm')
img.save(os.path.join(out, 'icon-1024.png'))
for size, name in [(512, 'icon-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png'), (32, 'favicon-32.png')]:
    img.resize((size, size), Image.LANCZOS).save(os.path.join(out, name))
