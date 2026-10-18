import sys, glob, pathlib
from PIL import Image
page, lang, out = sys.argv[1], sys.argv[2], sys.argv[3]
files = sorted(glob.glob(str(pathlib.Path(__file__).resolve().parents[2] / f".context/app-store-pages/out/{page}/{lang}/*-1320.jpg")))
ims = [Image.open(f) for f in files]
w = 1320 * len(ims) + 30 * (len(ims) - 1)
s = Image.new("RGB", (w, 2868), (60, 60, 60))
for i, im in enumerate(ims):
    s.paste(im, (i * 1350, 0))
s.thumbnail((int(sys.argv[4]) if len(sys.argv) > 4 else 2400, 3000))
s.save(out, quality=88)
