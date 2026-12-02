# contact sheet: python3 tools/sheet.py prefix out.png  (frames prefix_00.png ..)
import sys, glob
from PIL import Image, ImageDraw
fr = sorted(glob.glob(sys.argv[1] + '_*.png')); n = len(fr); cols = 6; rows = (n + cols - 1) // cols
sheet = Image.new('RGB', (cols * 240, rows * 252), (10, 10, 14)); d = ImageDraw.Draw(sheet)
for i, f in enumerate(fr):
    im = Image.open(f).convert('RGB'); x, y = (i % cols) * 240, (i // cols) * 252; sheet.paste(im, (x, y + 12)); d.text((x + 4, y), f'#{i}', fill=(200, 200, 200))
sheet.save(sys.argv[2]); print(sys.argv[2], n, 'frames')
