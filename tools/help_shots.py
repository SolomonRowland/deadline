# Turns the PNGs from tools/help_shots.js into the small WebP files the Help Center loads.
# Usage: python3 tools/help_shots.py [png folder] [repo folder]
import glob, os, sys
from PIL import Image
src = sys.argv[1] if len(sys.argv) > 1 else '/tmp/help-shots'
out = os.path.join(sys.argv[2] if len(sys.argv) > 2 else '.', 'help', 'img')
os.makedirs(out, exist_ok=True)
total = 0
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    im = Image.open(f).convert('RGB')
    im.thumbnail((640, 2000), Image.LANCZOS)  # sharp on a phone at the size the guides show them
    to = os.path.join(out, os.path.splitext(os.path.basename(f))[0] + '.webp')
    im.save(to, 'WEBP', quality=78, method=6)
    total += os.path.getsize(to)
    print(os.path.basename(to), im.size, os.path.getsize(to))
print('total bytes', total)
