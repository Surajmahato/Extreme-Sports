"""Convert your own photos into the website's image files.

1. Put your photos in the folder  photos-to-add/  named exactly as listed in photos-to-add/README.txt
   (any of .jpg .jpeg .png .webp), for example  p-full-face-helmet.jpg
2. Install Pillow once:   pip install pillow
3. Run:                   python tools/prepare_images.py
Each photo is cropped to the right shape, resized and saved as WebP into public/images/,
replacing the illustration. The script prints the final size so you can keep each file under 100 KB.
"""
import os, sys
from PIL import Image, ImageOps
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, DST = os.path.join(ROOT, "photos-to-add"), os.path.join(ROOT, "public", "images")
SIZES = {"hero": (1600, 700), "about": (1200, 600), "cat-mtb": (800, 500), "cat-boards": (800, 500)}
def size_for(name): return SIZES.get(name, (800, 600))
done = 0
for f in sorted(os.listdir(SRC)):
    base, ext = os.path.splitext(f)
    if ext.lower() not in (".jpg", ".jpeg", ".png", ".webp"): continue
    im = ImageOps.exif_transpose(Image.open(os.path.join(SRC, f))).convert("RGB")
    im = ImageOps.fit(im, size_for(base), Image.LANCZOS)
    out = os.path.join(DST, base + ".webp")
    for q in (82, 74, 66, 58, 50):
        im.save(out, "WEBP", quality=q, method=6)
        if os.path.getsize(out) < 100 * 1024: break
    print(f"{base}.webp  {im.size[0]}x{im.size[1]}  {os.path.getsize(out)/1024:.1f} KB"); done += 1
print(done, "image(s) converted. Refresh the browser to see them.")
